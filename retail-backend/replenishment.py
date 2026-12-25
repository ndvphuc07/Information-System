from datetime import date, datetime, timedelta, timezone
from math import ceil, isfinite, sqrt
from statistics import fmean, stdev
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from inventory import BALANCE, MANAGER, OWNER, STAFF, PAGE_SIZE, Page, Search, record_movement
from storage import database

Status = Literal["PENDING", "CONFIRMED", "APPROVED", "REJECTED"]
Risk = Literal["LOW", "OVERSTOCK", "NORMAL", "UNAVAILABLE"]
LocationCode = Literal["S01", "W01"]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]

REQUESTS = """SELECT r.transferId,r.skuId,p.skuCode,p.skuName,f.code AS fromLocation,t.code AS toLocation,
    r.quantity,r.note,r.status,r.requestedAt,r.confirmedAt,r.decidedAt,r.rejectionReason,r.movementId,
    sender.username AS requestedBy, reviewer.username AS confirmedBy, decider.username AS decidedBy
    FROM TRANSFER_REQUEST r JOIN PRODUCT_SKU p USING(skuId)
    JOIN INVENTORY_LOCATION f ON r.fromId=f.locationId JOIN INVENTORY_LOCATION t ON r.toId=t.locationId
    JOIN USER_ACCOUNT sender ON r.requestedBy=sender.userId
    LEFT JOIN USER_ACCOUNT reviewer ON r.confirmedBy=reviewer.userId
    LEFT JOIN USER_ACCOUNT decider ON r.decidedBy=decider.userId"""


class TransferInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    requestId: UUID
    skuId: Annotated[int, Field(strict=True, ge=1)]
    quantity: Annotated[int, Field(strict=True, ge=1, le=1_000_000)]
    note: Note


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["CONFIRM", "APPROVE", "REJECT"]
    reason: Note | None = None

    @model_validator(mode="after")
    def check_reason(self):
        if (self.action == "REJECT") != bool(self.reason):
            raise ValueError("A reason is required for rejection only.")
        return self


WEEKDAY_MAP = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def parse_receiving_weekdays(text: str | None) -> set[int]:
    if not text:
        return set()
    days: set[int] = set()
    for part in text.replace(";", ",").split(","):
        token = part.strip().lower()
        if not token:
            continue
        if "-" in token:
            a, b = [t.strip()[:3] for t in token.split("-", 1)]
            if a in WEEKDAY_MAP and b in WEEKDAY_MAP:
                start_d, end_d = WEEKDAY_MAP[a], WEEKDAY_MAP[b]
                cur = start_d
                for _ in range(7):
                    days.add(cur)
                    if cur == end_d:
                        break
                    cur = (cur + 1) % 7
        else:
            key = token[:3]
            if key in WEEKDAY_MAP:
                days.add(WEEKDAY_MAP[key])
    return days


def next_order_and_receiving(lead_days: int | None, cutoff_str: str | None, receiving_str: str | None):
    if not lead_days or lead_days <= 0:
        return None, None
    now_vn = datetime.now(timezone(timedelta(hours=7)))
    order_day = now_vn.date()
    if cutoff_str and ":" in cutoff_str:
        try:
            hh, mm = [int(x) for x in cutoff_str.strip().split(":", 1)]
            if (now_vn.hour, now_vn.minute) > (hh, mm):
                order_day = order_day + timedelta(days=1)
        except ValueError:
            pass
    arrival = order_day + timedelta(days=lead_days)
    allowed = parse_receiving_weekdays(receiving_str)
    if allowed:
        for offset in range(7):
            cand = arrival + timedelta(days=offset)
            if cand.weekday() in allowed:
                arrival = cand
                break
    return order_day.isoformat(), arrival.isoformat()




POStatus = Literal["ORDERED", "RECEIVED", "CANCELLED"]


class PurchaseOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skuId: Annotated[int, Field(strict=True, ge=1)]
    supplierId: Annotated[int, Field(strict=True, ge=1)]
    quantity: Annotated[int, Field(strict=True, ge=1, le=1_000_000)]
    orderDate: date | None = None
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class PurchaseOrderReceiveInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    receivedDate: date | None = None
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


PO_SELECT = """
    SELECT po.poId, po.skuId, p.skuCode, p.skuName,
           po.supplierId, s.supplierCode, s.supplierName,
           po.quantity, po.leadTimeDays, po.orderDate, po.expectedDate,
           po.status, po.receivedDate, po.delayDays, po.note,
           po.createdAt, po.receivedAt, po.movementId,
           cu.username AS createdBy, ru.username AS receivedBy
      FROM SUPPLIER_PURCHASE_ORDER po
      JOIN PRODUCT_SKU p USING(skuId)
      JOIN SUPPLIER s USING(supplierId)
      JOIN USER_ACCOUNT cu ON po.createdBy = cu.userId
      LEFT JOIN USER_ACCOUNT ru ON po.receivedBy = ru.userId
"""


def _format_po(row):
    item = dict(row)
    today_vn = datetime.now(timezone(timedelta(hours=7))).date()
    exp = date.fromisoformat(item["expectedDate"])
    if item["status"] == "ORDERED":
        overdue_days = max(0, (today_vn - exp).days)
        item["overdueDays"] = overdue_days
        item["isOverdue"] = overdue_days > 0
    elif item["status"] == "RECEIVED":
        item["overdueDays"] = int(item["delayDays"] or 0)
        item["isOverdue"] = item["overdueDays"] > 0
    else:
        item["overdueDays"] = 0
        item["isOverdue"] = False
    return item


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def rows_for_planning(db, query, sku_id=None, location: LocationCode | None = None):
    settings = db.execute("SELECT targetServiceLevel,zScore,overstockThresholdPct FROM PLANNING_SETTING").fetchone()
    stocks = {(r["skuId"], r["location"]): r for r in db.execute(BALANCE)}
    history = {}
    for row in db.execute("""SELECT h.skuId,h.demandDate,h.observedSalesQty FROM HISTORICAL_DEMAND h
        JOIN INVENTORY_LOCATION l ON h.storeId=l.locationId WHERE l.code='S01'
        AND (? IS NULL OR h.skuId=?) ORDER BY h.skuId,h.demandDate""", (sku_id, sku_id)):
        history.setdefault(row["skuId"], []).append((date.fromisoformat(row["demandDate"]), row["observedSalesQty"]))
    pending = dict(db.execute("""SELECT skuId,sum(quantity) FROM TRANSFER_REQUEST
        WHERE status IN ('PENDING','CONFIRMED') GROUP BY skuId""").fetchall())
    records = db.execute("""SELECT p.skuId,p.skuCode,p.skuName,s.supplierName,
        coalesce(x.leadTimeDays, s.defaultLeadTimeDays) AS leadTimeDays,
        x.source AS leadSource,x.orderCutoffTime,x.receivingDays
        FROM PRODUCT_SKU p LEFT JOIN PRODUCT_SUPPLIER x ON x.skuId=p.skuId AND x.isPreferred=1
        LEFT JOIN SUPPLIER s ON s.supplierId=x.supplierId AND s.isActive=1
        WHERE p.isActive=1 AND (? IS NULL OR p.skuId=?)
        AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0)
        ORDER BY p.skuId""", (sku_id, sku_id, query, query))
    target_locations = (location,) if location else ("S01", "W01")

    for record in records:
        key = record["skuId"]
        store, warehouse = stocks.get((key, "S01")), stocks.get((key, "W01"))
        observations = history.get(key, [])

        # Compute demand statistics once per SKU (shared for S01 and W01 in single-store/single-warehouse model)
        stats_warning = None
        average = deviation = buffer = point = target = None
        if not settings or not isfinite(settings["zScore"]) or settings["zScore"] <= 0 or not 50 < settings["targetServiceLevel"] <= 99.99:
            stats_warning = "INVALID_SETTINGS"
        elif not record["supplierName"] or not record["leadTimeDays"] or record["leadTimeDays"] <= 0:
            stats_warning = "NO_LEAD_TIME"
        elif len(observations) < 2 or (observations[-1][0] - observations[0][0]).days + 1 != len(observations):
            stats_warning = "INSUFFICIENT_HISTORY"
        else:
            quantities = [qty for _, qty in observations]
            average, deviation = fmean(quantities), stdev(quantities)
            lead = record["leadTimeDays"]
            raw_buffer = settings["zScore"] * deviation * sqrt(lead)
            buffer = ceil(raw_buffer)
            point = ceil(average * lead + raw_buffer)
            target = point

        for loc in target_locations:
            loc_stock = store if loc == "S01" else warehouse
            position = loc_stock["availableQty"] + loc_stock["incomingQty"] if loc_stock else None
            loc_pending = pending.get(key, 0) if loc == "S01" else 0
            row = {
                **dict(record),
                "location": loc,
                "storeAvailable": store["availableQty"] if store else None,
                "warehouseAvailable": warehouse["availableQty"] if warehouse else None,
                "availableQty": loc_stock["availableQty"] if loc_stock else None,
                "inventoryPosition": position,
                "pendingQty": loc_pending,
                "historyDays": len(observations),
                "historyStart": observations[0][0].isoformat() if observations else None,
                "historyEnd": observations[-1][0].isoformat() if observations else None,
                "serviceLevel": settings["targetServiceLevel"] if settings else None,
                "zScore": settings["zScore"] if settings else None,
                "averageDemand": average,
                "demandStdDev": deviation,
                "safetyStock": buffer,
                "reorderPoint": point,
                "targetQty": target,
                "suggestedQty": 0,
                "netNeed": 0,
                "daysOfCover": round(position / average, 1) if (position is not None and average and average > 0) else None,
                "nextOrderDate": None,
                "nextReceivingDate": None,
                "risk": "UNAVAILABLE",
                "warning": stats_warning,
            }
            if stats_warning is None:
                if position is None:
                    row["warning"] = "STOCK_NOT_FOUND"
                else:
                    need = max(0, target - position - loc_pending)
                    threshold = settings["overstockThresholdPct"]
                    category = (
                        "LOW" if position < target else
                        "OVERSTOCK" if threshold is not None and position > point * (1 + threshold / 100)
                        else "NORMAL"
                    )
                    suggested = (
                        min(1_000_000, need, max(0, row["warehouseAvailable"] or 0))
                        if loc == "S01"
                        else min(1_000_000, need)
                    )
                    n_ord, n_rec = next_order_and_receiving(
                        record["leadTimeDays"], record["orderCutoffTime"], record["receivingDays"]
                    )
                    row.update(
                        risk=category, netNeed=need, suggestedQty=suggested,
                        nextOrderDate=n_ord, nextReceivingDate=n_rec,
                    )
            yield row


def replenishment_router(db_path, current_user, error):
    router = APIRouter(prefix="/replenishment", tags=["Replenishment"])

    def reader(user=Depends(current_user)):
        if user.role not in (OWNER, MANAGER, STAFF):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def manager(user=Depends(reader)):
        if user.role != MANAGER:
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def staff(user=Depends(reader)):
        if user.role != STAFF:
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def get_request(db, transfer_id, user):
        row = db.execute(REQUESTS + """ WHERE r.transferId=? AND (? IS NULL OR r.requestedBy=?)""",
                         (transfer_id, user.userId if user.role == STAFF else None, user.userId)).fetchone()
        if row is None:
            raise error(404, "NOT_FOUND", "Transfer request not found.")
        return dict(row)

    @router.get("/planning")
    def planning(page: Page = 1, q: Search = "", risk: Risk | None = None,
                 location: LocationCode | None = None, user=Depends(reader)):
        if user.role == STAFF:
            if location == "W01":
                raise error(403, "FORBIDDEN", "Access denied.")
            location = "S01"
        with database(db_path) as db:
            db.execute("BEGIN")
            rows = [
                row for row in rows_for_planning(db, q.strip(), location=location)
                if risk is None or row["risk"] == risk
            ]
            rank_order = {"LOW": 0, "OVERSTOCK": 1, "NORMAL": 2, "UNAVAILABLE": 3}
            def urgency_key(r):
                grp = rank_order.get(r["risk"], 3)
                if r["risk"] == "LOW":
                    doc = r["daysOfCover"] if r["daysOfCover"] is not None else 999999.0
                    return (grp, doc, -r["netNeed"], r["skuId"], r["location"])
                if r["risk"] == "OVERSTOCK":
                    excess = (r["inventoryPosition"] or 0) - (r["targetQty"] or 0)
                    return (grp, -excess, 0, r["skuId"], r["location"])
                return (grp, 0, 0, r["skuId"], r["location"])
            rows.sort(key=urgency_key)
        first = (page - 1) * PAGE_SIZE
        result = rows[first:first + PAGE_SIZE]
        if user.role == STAFF:
            for row in result:
                row.pop("warehouseAvailable", None)
                row["serviceLevel"] = row["zScore"] = None
        return {"items": result, "total": len(rows), "pageSize": PAGE_SIZE}

    @router.post("/planning/{sku_id}/recalculate", dependencies=[Depends(manager)])
    def recalculate(sku_id: int, location: LocationCode = "S01"):
        with database(db_path) as db:
            db.execute("BEGIN")
            result = next(rows_for_planning(db, "", sku_id, location=location), None)
        if result is None:
            raise error(404, "NOT_FOUND", "Active SKU not found.")
        return result

    @router.get("/transfers")
    def requests(q: Search = "", status: Status | None = None, page: Page = 1, user=Depends(reader)):
        query = REQUESTS + """ WHERE (? IS NULL OR r.requestedBy=?) AND (? IS NULL OR r.status=?)
            AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0)"""
        actor = user.userId if user.role == STAFF else None
        params = (actor, actor, status, status, q.strip(), q.strip())
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute(f"SELECT count(*) FROM ({query})", params).fetchone()[0]
            rows = db.execute(query + " ORDER BY r.transferId DESC LIMIT ? OFFSET ?",
                              (*params, PAGE_SIZE, (page - 1) * PAGE_SIZE)).fetchall()
        return {"items": [dict(row) for row in rows], "total": total, "pageSize": PAGE_SIZE}

    @router.post("/transfers", status_code=201)
    def request_transfer(payload: TransferInput, user=Depends(staff)):
        key = str(payload.requestId)
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute("SELECT * FROM TRANSFER_REQUEST WHERE requestId=?", (key,)).fetchone()
            if previous is not None:
                if (previous["requestedBy"], previous["skuId"], previous["quantity"], previous["note"]) != (
                        user.userId, payload.skuId, payload.quantity, payload.note):
                    raise error(409, "REQUEST_CONFLICT", "This request identifier has already been used.")
                return get_request(db, previous["transferId"], user)
            stock = db.execute(f"""SELECT * FROM ({BALANCE})
                WHERE skuId=? AND location IN ('W01','S01')""", (payload.skuId,)).fetchall()
            if len(stock) != 2:
                raise error(404, "STOCK_NOT_FOUND", "Stock record not found.")
            if not stock[0]["isActive"]:
                raise error(409, "INACTIVE_SKU", "The SKU is inactive.")
            locations = dict(db.execute("SELECT code,locationId FROM INVENTORY_LOCATION WHERE code IN ('S01','W01')"))
            transfer_id = db.execute("""INSERT INTO TRANSFER_REQUEST
                (requestId,skuId,fromId,toId,quantity,note,status,requestedBy,requestedAt)
                VALUES (?,?,?,?,?,?,'PENDING',?,?)""",
                (key, payload.skuId, locations["W01"], locations["S01"], payload.quantity, payload.note,
                 user.userId, timestamp())).lastrowid
            return get_request(db, transfer_id, user)

    @router.get("/transfers/{transfer_id}")
    def read_transfer(transfer_id: int, user=Depends(reader)):
        with database(db_path) as db:
            return get_request(db, transfer_id, user)

    @router.post("/transfers/{transfer_id}/decision")
    def decide(transfer_id: int, payload: Decision, user=Depends(manager)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            row = get_request(db, transfer_id, user)
            status = row["status"]
            now = timestamp()
            if payload.action == "CONFIRM":
                if status in ("CONFIRMED", "APPROVED"):
                    return row
                if status != "PENDING":
                    raise error(409, "INVALID_STATUS", "The request is already closed.")
                db.execute("""UPDATE TRANSFER_REQUEST SET status='CONFIRMED',confirmedBy=?,confirmedAt=?
                    WHERE transferId=?""", (user.userId, now, transfer_id))
            elif payload.action == "APPROVE":
                if status == "APPROVED":
                    return row
                if status != "CONFIRMED":
                    raise error(409, "INVALID_STATUS", "Confirm the request before approving.")
                movement_id = record_movement(
                    db, error, request_id=f"transfer:{transfer_id}", kind="TRANSFER", sku_id=row["skuId"],
                    origin=row["fromLocation"], destination=row["toLocation"], quantity=row["quantity"],
                    note=row["note"], user_id=user.userId)
                db.execute("""UPDATE TRANSFER_REQUEST SET status='APPROVED',decidedBy=?,decidedAt=?,movementId=?
                    WHERE transferId=?""", (user.userId, now, movement_id, transfer_id))
            else:
                if status == "REJECTED" and row["rejectionReason"] == payload.reason:
                    return row
                if status not in ("PENDING", "CONFIRMED"):
                    raise error(409, "INVALID_STATUS", "The request is already closed.")
                db.execute("""UPDATE TRANSFER_REQUEST SET status='REJECTED',decidedBy=?,decidedAt=?,rejectionReason=?
                    WHERE transferId=?""", (user.userId, now, payload.reason, transfer_id))
            return get_request(db, transfer_id, user)

    
    def manager_or_owner(user=Depends(reader)):
        if user.role not in (OWNER, MANAGER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    @router.get("/purchase-orders", dependencies=[Depends(manager_or_owner)])
    def list_purchase_orders(q: Search = "", status: POStatus | None = None, page: Page = 1):
        query = PO_SELECT + """ WHERE (? IS NULL OR po.status=?)
            AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0 OR instr(lower(s.supplierName),lower(?))>0)"""
        params = (status, status, q.strip(), q.strip(), q.strip())
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute(f"SELECT count(*) FROM ({query})", params).fetchone()[0]
            rows = db.execute(query + " ORDER BY CASE WHEN po.status='ORDERED' THEN 0 ELSE 1 END, po.poId DESC LIMIT ? OFFSET ?",
                              (*params, PAGE_SIZE, (page - 1) * PAGE_SIZE)).fetchall()
            overdue_count = db.execute(
                "SELECT count(*) FROM SUPPLIER_PURCHASE_ORDER WHERE status='ORDERED' AND expectedDate < ?",
                (datetime.now(timezone(timedelta(hours=7))).date().isoformat(),),
            ).fetchone()[0]
        return {"items": [_format_po(r) for r in rows], "total": total, "pageSize": PAGE_SIZE, "overdueCount": overdue_count}

    @router.post("/purchase-orders", status_code=201)
    def create_purchase_order(payload: PurchaseOrderInput, user=Depends(manager)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            wh = db.execute("SELECT locationId FROM INVENTORY_LOCATION WHERE code='W01'").fetchone()
            if not wh:
                raise error(404, "STOCK_NOT_FOUND", "Warehouse W01 not found.")
            sku = db.execute("SELECT skuId, isActive FROM PRODUCT_SKU WHERE skuId=?", (payload.skuId,)).fetchone()
            if not sku:
                raise error(404, "STOCK_NOT_FOUND", "SKU not found.")
            if not sku["isActive"]:
                raise error(409, "INACTIVE_SKU", "The SKU is inactive.")
            sup = db.execute("SELECT supplierId, isActive, defaultLeadTimeDays FROM SUPPLIER WHERE supplierId=?", (payload.supplierId,)).fetchone()
            if not sup:
                raise error(404, "SUPPLIER_NOT_FOUND", "Supplier not found.")
            if not sup["isActive"]:
                raise error(409, "INACTIVE_SUPPLIER", "The supplier is inactive.")
            link = db.execute(
                "SELECT leadTimeDays FROM PRODUCT_SUPPLIER WHERE skuId=? AND supplierId=?",
                (payload.skuId, payload.supplierId),
            ).fetchone()
            lead_days = int(link["leadTimeDays"]) if link else int(sup["defaultLeadTimeDays"] or 0)
            ord_date = payload.orderDate or datetime.now(timezone(timedelta(hours=7))).date()
            exp_date = ord_date + timedelta(days=lead_days)
            po_id = db.execute(
                """INSERT INTO SUPPLIER_PURCHASE_ORDER
                (skuId, warehouseId, supplierId, quantity, leadTimeDays, orderDate, expectedDate, status, note, createdBy, createdAt)
                VALUES (?,?,?,?,?,?,?,'ORDERED',?,?,?)""",
                (payload.skuId, wh["locationId"], payload.supplierId, payload.quantity, lead_days,
                 ord_date.isoformat(), exp_date.isoformat(), payload.note or "Đặt hàng bổ sung kho W01",
                 user.userId, timestamp()),
            ).lastrowid
            row = db.execute(PO_SELECT + " WHERE po.poId=?", (po_id,)).fetchone()
            return _format_po(row)

    @router.post("/purchase-orders/{po_id}/receive")
    def receive_purchase_order(po_id: int, payload: PurchaseOrderReceiveInput, user=Depends(manager)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            po = db.execute("SELECT * FROM SUPPLIER_PURCHASE_ORDER WHERE poId=?", (po_id,)).fetchone()
            if not po:
                raise error(404, "NOT_FOUND", "Purchase order not found.")
            if po["status"] != "ORDERED":
                raise error(409, "INVALID_STATUS", "Purchase order is already closed.")
            rec_date = payload.receivedDate or datetime.now(timezone(timedelta(hours=7))).date()
            exp_date = date.fromisoformat(po["expectedDate"])
            delay_days = max(0, (rec_date - exp_date).days)
            receipt_note = payload.note or po["note"] or f"Nhận hàng đơn đặt #{po_id}"
            if delay_days > 0:
                receipt_note = f"{receipt_note} (Trễ lead time {delay_days} ngày)"
            movement_id = record_movement(
                db, error,
                request_id=f"po:{po_id}",
                kind="RECEIPT",
                sku_id=po["skuId"],
                origin=None,
                destination="W01",
                quantity=po["quantity"],
                note=receipt_note[:300],
                user_id=user.userId,
                supplier_id=po["supplierId"],
            )
            db.execute(
                """UPDATE SUPPLIER_PURCHASE_ORDER
                SET status='RECEIVED', receivedDate=?, delayDays=?, receivedBy=?, receivedAt=?, movementId=?
                WHERE poId=?""",
                (rec_date.isoformat(), delay_days, user.userId, timestamp(), movement_id, po_id),
            )
            row = db.execute(PO_SELECT + " WHERE po.poId=?", (po_id,)).fetchone()
            return _format_po(row)

    @router.post("/purchase-orders/{po_id}/cancel")
    def cancel_purchase_order(po_id: int, user=Depends(manager)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            po = db.execute("SELECT * FROM SUPPLIER_PURCHASE_ORDER WHERE poId=?", (po_id,)).fetchone()
            if not po:
                raise error(404, "NOT_FOUND", "Purchase order not found.")
            if po["status"] != "ORDERED":
                raise error(409, "INVALID_STATUS", "Purchase order is already closed.")
            db.execute("UPDATE SUPPLIER_PURCHASE_ORDER SET status='CANCELLED' WHERE poId=?", (po_id,))
            row = db.execute(PO_SELECT + " WHERE po.poId=?", (po_id,)).fetchone()
            return _format_po(row)

    return router
