from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from storage import database

Location = Literal["S01", "W01"]
Kind = Literal["RECEIPT", "ISSUE", "TRANSFER", "ADJUSTMENT"]
OWNER = "STORE_OWNER"
MANAGER = "INVENTORY_AND_WAREHOUSE_MANAGER"
STAFF = "STORE_STAFF"
PAGE_SIZE = 20
Page = Annotated[int, Query(ge=1, le=100000)]
Search = Annotated[str, Query(max_length=120)]

BALANCE = """
    WITH base AS (
        SELECT *, row_number() OVER (
            PARTITION BY skuId,locationId ORDER BY snapshotDate DESC
        ) AS latest FROM INVENTORY_SNAPSHOT
    ), deltas AS (
        SELECT skuId, fromId AS locationId, -quantity AS delta
          FROM INVENTORY_MOVEMENT WHERE fromId IS NOT NULL
        UNION ALL
        SELECT skuId, toId AS locationId, quantity AS delta
          FROM INVENTORY_MOVEMENT WHERE toId IS NOT NULL
    ), totals AS (
        SELECT skuId,locationId,sum(delta) AS delta FROM deltas GROUP BY skuId,locationId
    ), po_incoming AS (
        SELECT skuId, warehouseId AS locationId, sum(quantity) AS qty
          FROM SUPPLIER_PURCHASE_ORDER
         WHERE status = 'ORDERED'
         GROUP BY skuId, warehouseId
    )
    SELECT p.skuId,p.skuCode,p.skuName,p.isActive,l.code AS location,
           b.snapshotDate,b.onHandQty+coalesce(t.delta,0) AS onHandQty,
           b.reservedQty,b.incomingQty+coalesce(po.qty,0) AS incomingQty,
           b.onHandQty+coalesce(t.delta,0)-b.reservedQty AS availableQty
      FROM base b JOIN PRODUCT_SKU p USING(skuId) JOIN INVENTORY_LOCATION l USING(locationId)
      LEFT JOIN totals t USING(skuId,locationId)
      LEFT JOIN po_incoming po USING(skuId,locationId)
     WHERE b.latest=1
"""

MOVEMENTS = """
    SELECT m.movementId,m.kind,p.skuCode,p.skuName,f.code AS fromLocation,t.code AS toLocation,
           m.supplierId,s.supplierCode,s.supplierName,
           m.quantity,m.note,m.postedAt,u.username AS postedBy
      FROM INVENTORY_MOVEMENT m JOIN PRODUCT_SKU p USING(skuId)
      LEFT JOIN INVENTORY_LOCATION f ON m.fromId=f.locationId
      LEFT JOIN INVENTORY_LOCATION t ON m.toId=t.locationId
      LEFT JOIN SUPPLIER s ON m.supplierId=s.supplierId
      JOIN USER_ACCOUNT u ON m.postedBy=u.userId
"""


class MovementInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    requestId: UUID
    kind: Literal["RECEIPT", "ISSUE", "ADJUSTMENT"]
    direction: Literal["IN", "OUT"] = "IN"
    skuId: Annotated[int, Field(strict=True, ge=1)]
    location: Location
    quantity: Annotated[int, Field(strict=True, ge=1, le=1_000_000)]
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    supplierId: Annotated[int, Field(strict=True, ge=1)] | None = None


def record_movement(
    db, error, *, request_id, kind, sku_id, origin, destination, quantity, note, user_id, supplier_id=None
):
    """Post one movement inside a transaction that already holds the write lock."""
    locations = {row["code"]: row["locationId"] for row in db.execute("SELECT * FROM INVENTORY_LOCATION")}
    previous = db.execute("SELECT * FROM INVENTORY_MOVEMENT WHERE requestId=?", (request_id,)).fetchone()
    if previous is not None:
        stored = tuple(
            previous[key] for key in ("kind", "skuId", "fromId", "toId", "supplierId", "quantity", "note", "postedBy")
        )
        repeated = origin in (None, *locations) and destination in (None, *locations)
        if repeated and stored == (
            kind, sku_id, locations.get(origin), locations.get(destination), supplier_id, quantity, note, user_id
        ):
            return previous["movementId"]
        raise error(409, "REQUEST_CONFLICT", "The request has already been used.")

    if supplier_id is not None:
        sup = db.execute("SELECT supplierId, isActive FROM SUPPLIER WHERE supplierId=?", (supplier_id,)).fetchone()
        if sup is None:
            raise error(404, "SUPPLIER_NOT_FOUND", "Supplier not found.")
        if not sup["isActive"]:
            raise error(409, "INACTIVE_SUPPLIER", "The supplier is inactive.")

    for location in (origin, destination):
        if location is None:
            continue
        balance = db.execute(f"SELECT * FROM ({BALANCE}) WHERE skuId=? AND location=?", (sku_id, location)).fetchone()
        if balance is None:
            raise error(404, "STOCK_NOT_FOUND", "Stock record not found.")
        if not balance["isActive"]:
            raise error(409, "INACTIVE_SKU", "The SKU is inactive.")
        if location == origin and quantity > balance["availableQty"]:
            raise error(409, "INSUFFICIENT_STOCK", "Not enough available stock.")

    return db.execute("""INSERT INTO INVENTORY_MOVEMENT
        (requestId,kind,skuId,fromId,toId,supplierId,quantity,note,postedBy,postedAt) VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (request_id, kind, sku_id, locations.get(origin), locations.get(destination), supplier_id, quantity, note, user_id,
         datetime.now(timezone.utc).isoformat(timespec="microseconds"))).lastrowid


def inventory_router(db_path, current_user, error):
    router = APIRouter(prefix="/inventory", tags=["Inventory"])

    def reader(user=Depends(current_user)):
        if user.role not in (OWNER, MANAGER, STAFF):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def writer(user=Depends(reader)):
        if user.role not in (MANAGER, STAFF):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def allowed_location(user, location):
        if user.role == STAFF:
            if location == "W01":
                raise error(403, "FORBIDDEN", "Access denied.")
            return "S01"
        return location

    def paginate(query, params, order, page):
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute(f"SELECT count(*) FROM ({query})", params).fetchone()[0]
            items = db.execute(f"{query} ORDER BY {order} LIMIT ? OFFSET ?",
                               (*params, PAGE_SIZE, (page-1)*PAGE_SIZE)).fetchall()
            return {"items": [dict(row) for row in items], "total": total, "pageSize": PAGE_SIZE}

    @router.get("/stock")
    def stock(location: Location | None = None, q: Search = "", page: Page = 1, user=Depends(reader)):
        location = allowed_location(user, location)
        query = f"""SELECT * FROM ({BALANCE}) WHERE (? IS NULL OR location=?)
            AND (instr(lower(skuCode),lower(?))>0 OR instr(lower(skuName),lower(?))>0)"""
        return paginate(query, (location, location, q.strip(), q.strip()), "location,skuId", page)

    @router.get("/transactions")
    def transactions(location: Location | None = None, q: Search = "", kind: Kind | None = None,
                     start: date | None = None, end: date | None = None, page: Page = 1, user=Depends(reader)):
        location = allowed_location(user, location)
        if start and end and start > end:
            raise error(422, "INVALID_DATES", "The start date must precede the end date.")
        start_day = start.isoformat() if start else None
        end_day = end.isoformat() if end else None
        query = f"""SELECT * FROM ({MOVEMENTS})
            WHERE (? IS NULL OR fromLocation=? OR toLocation=?) AND (? IS NULL OR kind=?)
            AND (? IS NULL OR date(postedAt,'+7 hours')>=?) AND (? IS NULL OR date(postedAt,'+7 hours')<=?)
            AND (instr(lower(skuCode),lower(?))>0 OR instr(lower(skuName),lower(?))>0)"""
        return paginate(query, (location, location, location, kind, kind, start_day, start_day, end_day, end_day,
                                q.strip(), q.strip()), "movementId DESC", page)

    @router.post("/transactions", status_code=201)
    def post_transaction(payload: MovementInput, user=Depends(writer)):
        if user.role == STAFF:
            if payload.location != "S01" or payload.kind not in ("ISSUE", "ADJUSTMENT") or payload.supplierId is not None:
                raise error(403, "FORBIDDEN", "Store staff can only record stock issues or adjustments at S01.")
        else:
            if payload.kind == "RECEIPT" and payload.location != "W01":
                raise error(422, "RECEIPT_WAREHOUSE_ONLY", "Receipts are only allowed at central warehouse W01.")
            if payload.location == "W01" and payload.kind == "RECEIPT":
                if payload.supplierId is None:
                    raise error(422, "SUPPLIER_REQUIRED", "Supplier is required for warehouse receipts.")
            elif payload.supplierId is not None:
                raise error(422, "INVALID_SUPPLIER", "Supplier can only be specified for warehouse receipts at W01.")

        if payload.kind == "RECEIPT":
            origin, destination = None, payload.location
        elif payload.kind == "ISSUE":
            origin, destination = payload.location, None
        else:
            origin = payload.location if payload.direction == "OUT" else None
            destination = payload.location if payload.direction == "IN" else None
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            movement_id = record_movement(
                db, error, request_id=str(payload.requestId), kind=payload.kind, sku_id=payload.skuId,
                origin=origin, destination=destination, quantity=payload.quantity, note=payload.note,
                user_id=user.userId, supplier_id=payload.supplierId,
            )
            return dict(db.execute(MOVEMENTS + " WHERE m.movementId=?", (movement_id,)).fetchone())

    return router
