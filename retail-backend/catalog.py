import csv
import io
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from import_demo import import_demo
from storage import database

ProductType = Literal["T_SHIRT", "POLO", "SHIRT", "HOODIE", "JACKET", "PANTS", "SHORTS"]
ImportEntity = Literal[
    "products", "suppliers", "product_suppliers",
    "store_inventory", "warehouse_inventory", "historical_demand",
]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] | None
MANAGER = "INVENTORY_AND_WAREHOUSE_MANAGER"
OWNER = "STORE_OWNER"
PLANNER = "DEMAND_PLANNER"
PRODUCT_FIELDS = """SELECT p.skuId,p.skuCode,p.skuName,p.color,p.size,p.unitPrice,p.isActive,
    t.styleName,t.segment,t.productType,t.productTypeSource,c.categoryName
    FROM PRODUCT_SKU p JOIN PRODUCT_STYLE t USING(styleId) JOIN PRODUCT_CATEGORY c USING(categoryId)"""


class ProductUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    skuName: Name
    unitPrice: Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)]
    isActive: bool
    productType: ProductType


class SupplierCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    supplierCode: Code
    supplierName: Name
    contactName: OptionalText = None
    contactEmail: OptionalText = None
    phone: OptionalText = None
    defaultLeadTimeDays: Annotated[int, Field(strict=True, ge=1, le=3650)] | None = None
    isActive: bool = True


class SupplierUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    supplierName: Name
    contactName: OptionalText = None
    contactEmail: OptionalText = None
    phone: OptionalText = None
    defaultLeadTimeDays: Annotated[int, Field(strict=True, ge=1, le=3650)] | None = None
    isActive: bool


class ProductSupplierCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    supplierId: Annotated[int, Field(ge=1)]
    leadTimeDays: Annotated[int, Field(ge=1, le=3650)]
    isPreferred: bool = False
    orderCutoffTime: OptionalText = None
    receivingDays: OptionalText = None
    unitCost: Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)] | None = None


class LeadTimeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    leadTimeDays: Annotated[int, Field(ge=1, le=3650)]
    isPreferred: bool | None = None
    orderCutoffTime: OptionalText = None
    receivingDays: OptionalText = None
    unitCost: Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)] | None = None


class CsvImportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    entity: ImportEntity
    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    csvText: Annotated[str, Field(min_length=1, max_length=10_000_000)]


def _parse_bool(value, default=True):
    if value is None or str(value).strip() == "":
        return default
    lowered = str(value).strip().lower()
    if lowered in ("true", "1", "yes"):
        return True
    if lowered in ("false", "0", "no"):
        return False
    return None


def _parse_nonneg_int(value):
    try:
        num = int(str(value).strip())
        return num if num >= 0 else None
    except (ValueError, TypeError):
        return None


def _parse_nonneg_float(value):
    try:
        dec = Decimal(str(value).strip())
        if not dec.is_finite() or dec < 0:
            return None
        return float(dec)
    except (InvalidOperation, ValueError, TypeError):
        return None


def _parse_date(value):
    try:
        return date.fromisoformat(str(value).strip()).isoformat()
    except (ValueError, TypeError):
        return None


def _ensure_default_locations(db):
    db.execute(
        "INSERT OR IGNORE INTO INVENTORY_LOCATION(code,name,locationType,source) VALUES (?,?,?,?)",
        ("S01", "Saigon Flagship Store (S01)", "STORE", "synthetic"),
    )
    db.execute(
        "INSERT OR IGNORE INTO INVENTORY_LOCATION(code,name,locationType,source) VALUES (?,?,?,?)",
        ("W01", "Ho Chi Minh Central Warehouse (W01)", "WAREHOUSE", "synthetic"),
    )


def catalog_router(db_path, current_user, error):
    router = APIRouter()
    signed_in = Depends(current_user)

    def supplier_reader(user=signed_in):
        if user.role not in (OWNER, MANAGER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def import_reader(user=signed_in):
        if user.role not in (OWNER, MANAGER, PLANNER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def import_writer(user=signed_in):
        if user.role not in (OWNER, MANAGER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def manager(user=signed_in):
        if user.role != MANAGER:
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    @router.get("/catalog/products", dependencies=[signed_in])
    def products(q: Annotated[str, Query(max_length=120)] = "",
                 category: Annotated[str, Query(max_length=120)] = "",
                 page: Annotated[int, Query(ge=1, le=100000)] = 1,
                 pageSize: Annotated[int, Query(ge=1, le=100)] = 20):
        query = q.strip()
        where = """ WHERE (? = '' OR c.categoryName = ?)
            AND (? = '' OR instr(lower(p.skuCode), lower(?)) > 0 OR instr(lower(p.skuName), lower(?)) > 0)"""
        bindings = (category, category, query, query, query)
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute(f"SELECT count(*) FROM ({PRODUCT_FIELDS + where})", bindings).fetchone()[0]
            items = db.execute(PRODUCT_FIELDS + where + " ORDER BY p.skuId LIMIT ? OFFSET ?",
                               (*bindings, pageSize, (page - 1) * pageSize)).fetchall()
            categories = [row[0] for row in db.execute("SELECT categoryName FROM PRODUCT_CATEGORY ORDER BY categoryName")]
            return {"items": [dict(row) for row in items], "total": total, "categories": categories}

    @router.get("/catalog/products/{sku_id}")
    def product(sku_id: int, user=signed_in):
        with database(db_path) as db:
            row = db.execute(PRODUCT_FIELDS + " WHERE p.skuId = ?", (sku_id,)).fetchone()
            if row is None:
                raise error(404, "NOT_FOUND", "Product not found.")
            suppliers = []
            if user.role in (OWNER, MANAGER):
                suppliers = [dict(item) for item in db.execute("""SELECT s.supplierId,s.supplierCode,s.supplierName,
                    s.contactName,s.contactEmail,s.phone,s.isActive,x.leadTimeDays,x.isPreferred,x.source,
                    x.orderCutoffTime,x.receivingDays,x.unitCost FROM PRODUCT_SUPPLIER x
                    JOIN SUPPLIER s USING(supplierId) WHERE x.skuId = ? ORDER BY x.isPreferred DESC,s.supplierCode""", (sku_id,))]
            return {**dict(row), "suppliers": suppliers}

    @router.patch("/catalog/products/{sku_id}", status_code=204, dependencies=[Depends(manager)])
    def update_product(sku_id: int, payload: ProductUpdate):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("""SELECT p.styleId,t.productType FROM PRODUCT_SKU p
                JOIN PRODUCT_STYLE t USING(styleId) WHERE skuId = ?""", (sku_id,)).fetchone()
            if row is None:
                raise error(404, "NOT_FOUND", "Product not found.")
            db.execute("UPDATE PRODUCT_SKU SET skuName=?,unitPrice=?,isActive=? WHERE skuId=?",
                       (payload.skuName, payload.unitPrice, int(payload.isActive), sku_id))
            if row["productType"] != payload.productType:
                db.execute("UPDATE PRODUCT_STYLE SET productType=?,productTypeSource='manual' WHERE styleId=?",
                           (payload.productType, row["styleId"]))

    @router.get("/catalog/suppliers", dependencies=[Depends(supplier_reader)])
    def suppliers():
        with database(db_path) as db:
            rows = db.execute("""SELECT s.supplierId,s.supplierCode,s.supplierName,
                s.contactName,s.contactEmail,s.phone,s.defaultLeadTimeDays,s.isActive,s.source,
                count(x.skuId) AS productCount,
                min(x.leadTimeDays) AS minLeadTimeDays,
                max(x.leadTimeDays) AS maxLeadTimeDays,
                round(avg(x.leadTimeDays), 1) AS avgLeadTimeDays,
                round(avg(x.unitCost), 2) AS avgUnitCost,
                group_concat(DISTINCT x.orderCutoffTime) AS cutoffTimes,
                group_concat(DISTINCT x.receivingDays) AS receivingDaysSummary
                FROM SUPPLIER s
                LEFT JOIN PRODUCT_SUPPLIER x USING(supplierId)
                GROUP BY s.supplierId ORDER BY s.supplierCode""").fetchall()
            out = []
            for row in rows:
                d = dict(row)
                d["missingLeadTime"] = 1 if (d["defaultLeadTimeDays"] is None and d["minLeadTimeDays"] is None) else 0
                out.append(d)
            return out

    @router.post("/catalog/suppliers", status_code=201, dependencies=[Depends(manager)])
    def create_supplier(payload: SupplierCreate):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM SUPPLIER WHERE lower(supplierCode)=lower(?)", (payload.supplierCode,)).fetchone():
                raise error(409, "DUPLICATE_SUPPLIER_CODE", "Supplier code already exists.")
            supplier_id = db.execute(
                """INSERT INTO SUPPLIER (supplierCode,supplierName,contactName,contactEmail,phone,defaultLeadTimeDays,isActive,source)
                VALUES (?,?,?,?,?,?,?,?)""",
                (
                    payload.supplierCode, payload.supplierName,
                    payload.contactName or None, payload.contactEmail or None, payload.phone or None,
                    payload.defaultLeadTimeDays, int(payload.isActive), "manual",
                ),
            ).lastrowid
            row = db.execute("""SELECT s.supplierId,s.supplierCode,s.supplierName,
                s.contactName,s.contactEmail,s.phone,s.defaultLeadTimeDays,s.isActive,s.source,
                0 AS productCount, NULL AS minLeadTimeDays, NULL AS maxLeadTimeDays,
                NULL AS avgLeadTimeDays, NULL AS avgUnitCost, NULL AS cutoffTimes,
                NULL AS receivingDaysSummary,
                CASE WHEN s.defaultLeadTimeDays IS NULL THEN 1 ELSE 0 END AS missingLeadTime
                FROM SUPPLIER s WHERE s.supplierId=?""", (supplier_id,)).fetchone()
            return dict(row)

    @router.patch("/catalog/suppliers/{supplier_id}", status_code=204, dependencies=[Depends(manager)])
    def update_supplier(supplier_id: int, payload: SupplierUpdate):
        with database(db_path) as db:
            updated = db.execute(
                """UPDATE SUPPLIER SET supplierName=?,contactName=?,contactEmail=?,phone=?,defaultLeadTimeDays=?,isActive=?
                WHERE supplierId=?""",
                (
                    payload.supplierName, payload.contactName or None, payload.contactEmail or None,
                    payload.phone or None, payload.defaultLeadTimeDays, int(payload.isActive), supplier_id,
                ),
            )
            if not updated.rowcount:
                raise error(404, "NOT_FOUND", "Supplier not found.")

    @router.delete("/catalog/suppliers/{supplier_id}", status_code=204, dependencies=[Depends(manager)])
    def delete_supplier(supplier_id: int):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM SUPPLIER WHERE supplierId=?", (supplier_id,)).fetchone():
                raise error(404, "NOT_FOUND", "Supplier not found.")
            if db.execute("SELECT 1 FROM INVENTORY_MOVEMENT WHERE supplierId=?", (supplier_id,)).fetchone():
                raise error(409, "SUPPLIER_IN_USE", "Cannot delete supplier with recorded inventory receipts.")
            db.execute("DELETE FROM PRODUCT_SUPPLIER WHERE supplierId=?", (supplier_id,))
            db.execute("DELETE FROM SUPPLIER WHERE supplierId=?", (supplier_id,))

    @router.post("/catalog/products/{sku_id}/suppliers", status_code=201, dependencies=[Depends(manager)])
    def add_product_supplier(sku_id: int, payload: ProductSupplierCreate):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM PRODUCT_SKU WHERE skuId=?", (sku_id,)).fetchone():
                raise error(404, "NOT_FOUND", "Product not found.")
            if not db.execute("SELECT 1 FROM SUPPLIER WHERE supplierId=?", (payload.supplierId,)).fetchone():
                raise error(404, "NOT_FOUND", "Supplier not found.")
            if db.execute("SELECT 1 FROM PRODUCT_SUPPLIER WHERE skuId=? AND supplierId=?", (sku_id, payload.supplierId)).fetchone():
                raise error(409, "SUPPLIER_ALREADY_LINKED", "Supplier is already linked to this product.")
            has_preferred = db.execute("SELECT 1 FROM PRODUCT_SUPPLIER WHERE skuId=? AND isPreferred=1", (sku_id,)).fetchone()
            preferred = 1 if (payload.isPreferred or not has_preferred) else 0
            if preferred:
                db.execute("UPDATE PRODUCT_SUPPLIER SET isPreferred=0 WHERE skuId=?", (sku_id,))
            db.execute(
                """INSERT INTO PRODUCT_SUPPLIER
                (skuId,supplierId,leadTimeDays,isPreferred,source,orderCutoffTime,receivingDays,unitCost)
                VALUES (?,?,?,?,?,?,?,?)""",
                (
                    sku_id, payload.supplierId, payload.leadTimeDays, preferred, "manual",
                    payload.orderCutoffTime or None, payload.receivingDays or None, payload.unitCost,
                ),
            )
            row = db.execute("""SELECT s.supplierId,s.supplierCode,s.supplierName,s.contactName,s.contactEmail,
                s.phone,s.isActive,x.leadTimeDays,x.isPreferred,x.source,x.orderCutoffTime,x.receivingDays,x.unitCost
                FROM PRODUCT_SUPPLIER x JOIN SUPPLIER s USING(supplierId)
                WHERE x.skuId=? AND x.supplierId=?""", (sku_id, payload.supplierId)).fetchone()
            return dict(row)

    @router.patch("/catalog/products/{sku_id}/suppliers/{supplier_id}", status_code=204,
                  dependencies=[Depends(manager)])
    def update_lead_time(sku_id: int, supplier_id: int, payload: LeadTimeUpdate):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute(
                "SELECT * FROM PRODUCT_SUPPLIER WHERE skuId=? AND supplierId=?", (sku_id, supplier_id)
            ).fetchone()
            if existing is None:
                raise error(404, "NOT_FOUND", "Supplier link not found.")
            if payload.isPreferred is True:
                db.execute("UPDATE PRODUCT_SUPPLIER SET isPreferred=0 WHERE skuId=?", (sku_id,))
            next_pref = existing["isPreferred"] if payload.isPreferred is None else int(payload.isPreferred)
            next_cutoff = existing["orderCutoffTime"] if "orderCutoffTime" not in payload.model_fields_set else (payload.orderCutoffTime or None)
            next_recv = existing["receivingDays"] if "receivingDays" not in payload.model_fields_set else (payload.receivingDays or None)
            next_cost = existing["unitCost"] if "unitCost" not in payload.model_fields_set else payload.unitCost
            db.execute(
                """UPDATE PRODUCT_SUPPLIER
                SET leadTimeDays=?,isPreferred=?,source='manual',orderCutoffTime=?,receivingDays=?,unitCost=?
                WHERE skuId=? AND supplierId=?""",
                (payload.leadTimeDays, next_pref, next_cutoff, next_recv, next_cost, sku_id, supplier_id),
            )

    @router.delete("/catalog/products/{sku_id}/suppliers/{supplier_id}", status_code=204,
                   dependencies=[Depends(manager)])
    def remove_product_supplier(sku_id: int, supplier_id: int):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute(
                "SELECT isPreferred FROM PRODUCT_SUPPLIER WHERE skuId=? AND supplierId=?", (sku_id, supplier_id)
            ).fetchone()
            if existing is None:
                raise error(404, "NOT_FOUND", "Supplier link not found.")
            db.execute("DELETE FROM PRODUCT_SUPPLIER WHERE skuId=? AND supplierId=?", (sku_id, supplier_id))
            if existing["isPreferred"]:
                fallback = db.execute(
                    "SELECT supplierId FROM PRODUCT_SUPPLIER WHERE skuId=? ORDER BY leadTimeDays ASC LIMIT 1", (sku_id,)
                ).fetchone()
                if fallback:
                    db.execute(
                        "UPDATE PRODUCT_SUPPLIER SET isPreferred=1 WHERE skuId=? AND supplierId=?",
                        (sku_id, fallback["supplierId"]),
                    )

    @router.get("/data/imports/demo", dependencies=[Depends(import_reader)])
    def demo_status():
        with database(db_path) as db:
            db.execute("BEGIN")
            imported = db.execute("SELECT importedAt FROM DATA_IMPORT ORDER BY importedAt DESC LIMIT 1").fetchone()
            summary = db.execute("""SELECT count(*) AS demandRows,min(demandDate) AS firstDate,
                max(demandDate) AS lastDate FROM HISTORICAL_DEMAND""").fetchone()
            return {
                **dict(summary),
                "importedAt": imported[0] if imported else None,
                "products": db.execute("SELECT count(*) FROM PRODUCT_SKU").fetchone()[0],
                "suppliers": db.execute("SELECT count(*) FROM SUPPLIER").fetchone()[0],
                "storeSnapshots": db.execute("""SELECT count(*) FROM INVENTORY_SNAPSHOT
                    JOIN INVENTORY_LOCATION USING(locationId) WHERE code='S01'""").fetchone()[0],
                "warehouseSnapshots": db.execute("""SELECT count(*) FROM INVENTORY_SNAPSHOT
                    JOIN INVENTORY_LOCATION USING(locationId) WHERE code='W01'""").fetchone()[0],
            }

    @router.post("/data/imports/demo")
    def seed(user=Depends(import_writer)):
        return {"imported": import_demo(db_path, user.userId)}

    @router.post("/data/imports/csv")
    def upload_csv(payload: CsvImportInput, user=Depends(import_writer)):
        text = payload.csvText.lstrip("\ufeff")
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise error(422, "EMPTY_CSV", "CSV header is missing.")
        headers = {h.strip() for h in reader.fieldnames if h}
        rows = list(reader)
        if not rows:
            raise error(422, "EMPTY_CSV", "CSV file contains no data rows.")

        required_columns = {
            "products": {"skuCode", "skuName", "categoryName", "unitPrice"},
            "suppliers": {"supplierCode", "supplierName"},
            "product_suppliers": {"skuCode", "supplierCode", "leadTimeDays"},
            "store_inventory": {"skuCode", "snapshotDate", "onHandQty"},
            "warehouse_inventory": {"skuCode", "snapshotDate", "onHandQty"},
            "historical_demand": {"skuCode", "demandDate", "observedSalesQty"},
        }[payload.entity]
        missing_cols = sorted(required_columns - headers)
        if missing_cols:
            raise error(422, "MISSING_COLUMNS", f"Missing required columns: {', '.join(missing_cols)}")

        valid_types = {"T_SHIRT", "POLO", "SHIRT", "HOODIE", "JACKET", "PANTS", "SHORTS"}
        errors = []
        parsed = []

        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            _ensure_default_locations(db)
            locations = {r["code"]: r["locationId"] for r in db.execute("SELECT code,locationId FROM INVENTORY_LOCATION")}
            existing_skus = {r["skuCode"]: r["skuId"] for r in db.execute("SELECT skuCode,skuId FROM PRODUCT_SKU")}
            existing_suppliers = {r["supplierCode"]: r["supplierId"] for r in db.execute("SELECT supplierCode,supplierId FROM SUPPLIER")}
            seen_keys = set()

            for idx, raw in enumerate(rows, start=2):
                r = {(k.strip() if k else ""): (v.strip() if v is not None else "") for k, v in raw.items()}
                if payload.entity == "products":
                    code, name, cat = r.get("skuCode", ""), r.get("skuName", ""), r.get("categoryName", "")
                    price = _parse_nonneg_float(r.get("unitPrice", ""))
                    cogs = _parse_nonneg_float(r.get("sourceUnitCogs", "")) if r.get("sourceUnitCogs") else None
                    ptype = (r.get("productType") or "T_SHIRT").upper()
                    active = _parse_bool(r.get("isActive"), True)
                    if not code or not name or not cat:
                        errors.append({"row": idx, "message": "Missing skuCode, skuName, or categoryName."})
                        continue
                    if code.lower() in seen_keys:
                        errors.append({"row": idx, "message": f"Duplicate skuCode in file: {code}"})
                        continue
                    if price is None:
                        errors.append({"row": idx, "message": f"Invalid unitPrice for {code}"})
                        continue
                    if ptype not in valid_types:
                        errors.append({"row": idx, "message": f"Invalid productType '{ptype}' for {code}"})
                        continue
                    if active is None:
                        errors.append({"row": idx, "message": f"Invalid isActive flag for {code}"})
                        continue
                    seen_keys.add(code.lower())
                    parsed.append((
                        code, name, cat, r.get("segment") or "Standard",
                        r.get("color") or "default", r.get("size") or "M",
                        price, cogs, ptype, int(active),
                    ))
                elif payload.entity == "suppliers":
                    code, name = r.get("supplierCode", ""), r.get("supplierName", "")
                    active = _parse_bool(r.get("isActive"), True)
                    if not code or not name:
                        errors.append({"row": idx, "message": "Missing supplierCode or supplierName."})
                        continue
                    if code.lower() in seen_keys:
                        errors.append({"row": idx, "message": f"Duplicate supplierCode in file: {code}"})
                        continue
                    if active is None:
                        errors.append({"row": idx, "message": f"Invalid isActive flag for {code}"})
                        continue
                    seen_keys.add(code.lower())
                    parsed.append((
                        code, name, r.get("contactName") or None,
                        r.get("contactEmail") or None, r.get("phone") or None, int(active),
                    ))
                elif payload.entity == "product_suppliers":
                    sku_code, sup_code = r.get("skuCode", ""), r.get("supplierCode", "")
                    lt = _parse_nonneg_int(r.get("leadTimeDays", ""))
                    pref = _parse_bool(r.get("isPreferred"), False)
                    cost = _parse_nonneg_float(r.get("unitCost", "")) if r.get("unitCost") else None
                    if sku_code not in existing_skus:
                        errors.append({"row": idx, "message": f"Unknown skuCode: {sku_code}"})
                        continue
                    if sup_code not in existing_suppliers:
                        errors.append({"row": idx, "message": f"Unknown supplierCode: {sup_code}"})
                        continue
                    if lt is None or lt < 1:
                        errors.append({"row": idx, "message": f"leadTimeDays must be >= 1 for {sku_code}/{sup_code}"})
                        continue
                    if pref is None:
                        errors.append({"row": idx, "message": f"Invalid isPreferred for {sku_code}/{sup_code}"})
                        continue
                    key = (sku_code, sup_code)
                    if key in seen_keys:
                        errors.append({"row": idx, "message": f"Duplicate link in file: {sku_code}/{sup_code}"})
                        continue
                    seen_keys.add(key)
                    parsed.append((
                        existing_skus[sku_code], existing_suppliers[sup_code], lt, int(pref),
                        r.get("orderCutoffTime") or None, r.get("receivingDays") or None, cost,
                    ))
                elif payload.entity in ("store_inventory", "warehouse_inventory"):
                    loc_code = "S01" if payload.entity == "store_inventory" else "W01"
                    sku_code = r.get("skuCode", "")
                    snap = _parse_date(r.get("snapshotDate", ""))
                    on_hand = _parse_nonneg_int(r.get("onHandQty", ""))
                    incoming = _parse_nonneg_int(r.get("incomingQty") or "0")
                    reserved = _parse_nonneg_int(r.get("reservedQty") or "0")
                    if sku_code not in existing_skus:
                        errors.append({"row": idx, "message": f"Unknown skuCode: {sku_code}"})
                        continue
                    if snap is None:
                        errors.append({"row": idx, "message": f"Invalid snapshotDate (YYYY-MM-DD) for {sku_code}"})
                        continue
                    if on_hand is None or incoming is None or reserved is None:
                        errors.append({"row": idx, "message": f"Quantities must be non-negative integers for {sku_code}"})
                        continue
                    key = (sku_code, snap)
                    if key in seen_keys:
                        errors.append({"row": idx, "message": f"Duplicate snapshot in file: {sku_code} on {snap}"})
                        continue
                    seen_keys.add(key)
                    parsed.append((existing_skus[sku_code], locations[loc_code], snap, on_hand, incoming, reserved))
                else:  # historical_demand
                    sku_code = r.get("skuCode", "")
                    ddate = _parse_date(r.get("demandDate", ""))
                    qty = _parse_nonneg_int(r.get("observedSalesQty", ""))
                    if sku_code not in existing_skus:
                        errors.append({"row": idx, "message": f"Unknown skuCode: {sku_code}"})
                        continue
                    if ddate is None:
                        errors.append({"row": idx, "message": f"Invalid demandDate (YYYY-MM-DD) for {sku_code}"})
                        continue
                    if qty is None:
                        errors.append({"row": idx, "message": f"Invalid observedSalesQty for {sku_code}"})
                        continue
                    key = (sku_code, ddate)
                    if key in seen_keys:
                        errors.append({"row": idx, "message": f"Duplicate demand row in file: {sku_code} on {ddate}"})
                        continue
                    seen_keys.add(key)
                    parsed.append((existing_skus[sku_code], locations["S01"], ddate, qty))

                if len(errors) >= 50:
                    break

            if errors:
                raise error(422, "IMPORT_VALIDATION_FAILED", f"Validation failed with {len(errors)} error(s).", headers=None) if False else (
                    HTTPException(
                        422, detail={"code": "IMPORT_VALIDATION_FAILED", "message": "Validation failed.", "errors": errors}
                    )
                )

            if payload.entity == "products":
                for code, name, cat, seg, color, size, price, cogs, ptype, active in parsed:
                    db.execute("INSERT OR IGNORE INTO PRODUCT_CATEGORY(categoryName) VALUES (?)", (cat,))
                    cat_id = db.execute("SELECT categoryId FROM PRODUCT_CATEGORY WHERE categoryName=?", (cat,)).fetchone()[0]
                    db.execute(
                        """INSERT OR IGNORE INTO PRODUCT_STYLE(categoryId,styleName,segment,productType,productTypeSource)
                        VALUES (?,?,?,?,'manual')""",
                        (cat_id, name, seg, ptype),
                    )
                    style_id = db.execute(
                        "SELECT styleId FROM PRODUCT_STYLE WHERE categoryId=? AND styleName=? AND segment=?",
                        (cat_id, name, seg),
                    ).fetchone()[0]
                    db.execute(
                        """INSERT INTO PRODUCT_SKU(styleId,skuCode,skuName,color,size,unitPrice,isActive,sourceUnitCogs,source)
                        VALUES (?,?,?,?,?,?,?,?,'csv_upload')
                        ON CONFLICT(skuCode) DO UPDATE SET
                            skuName=excluded.skuName, color=excluded.color, size=excluded.size,
                            unitPrice=excluded.unitPrice, isActive=excluded.isActive,
                            sourceUnitCogs=coalesce(excluded.sourceUnitCogs, PRODUCT_SKU.sourceUnitCogs)""",
                        (style_id, code, name, color, size, price, active, cogs),
                    )
            elif payload.entity == "suppliers":
                for code, name, cname, cemail, phone, active in parsed:
                    db.execute(
                        """INSERT INTO SUPPLIER(supplierCode,supplierName,contactName,contactEmail,phone,isActive,source)
                        VALUES (?,?,?,?,?,?,'csv_upload')
                        ON CONFLICT(supplierCode) DO UPDATE SET
                            supplierName=excluded.supplierName, contactName=excluded.contactName,
                            contactEmail=excluded.contactEmail, phone=excluded.phone, isActive=excluded.isActive""",
                        (code, name, cname, cemail, phone, active),
                    )
            elif payload.entity == "product_suppliers":
                for sku_id, sup_id, lt, pref, cutoff, recv, cost in parsed:
                    if pref:
                        db.execute("UPDATE PRODUCT_SUPPLIER SET isPreferred=0 WHERE skuId=?", (sku_id,))
                    db.execute(
                        """INSERT INTO PRODUCT_SUPPLIER(skuId,supplierId,leadTimeDays,isPreferred,source,orderCutoffTime,receivingDays,unitCost)
                        VALUES (?,?,?,?,'csv_upload',?,?,?)
                        ON CONFLICT(skuId,supplierId) DO UPDATE SET
                            leadTimeDays=excluded.leadTimeDays, isPreferred=excluded.isPreferred,
                            orderCutoffTime=excluded.orderCutoffTime, receivingDays=excluded.receivingDays,
                            unitCost=excluded.unitCost""",
                        (sku_id, sup_id, lt, pref, cutoff, recv, cost),
                    )
            elif payload.entity in ("store_inventory", "warehouse_inventory"):
                db.executemany(
                    """INSERT INTO INVENTORY_SNAPSHOT(skuId,locationId,snapshotDate,onHandQty,incomingQty,reservedQty,stockSource,locationSource)
                    VALUES (?,?,?,?,?,?,'csv_upload','csv_upload')
                    ON CONFLICT(skuId,locationId,snapshotDate) DO UPDATE SET
                        onHandQty=excluded.onHandQty, incomingQty=excluded.incomingQty, reservedQty=excluded.reservedQty""",
                    parsed,
                )
            else:
                db.executemany(
                    """INSERT INTO HISTORICAL_DEMAND(skuId,storeId,demandDate,observedSalesQty,quantitySource,locationSource)
                    VALUES (?,?,?,?,'csv_upload','csv_upload')
                    ON CONFLICT(skuId,storeId,demandDate) DO UPDATE SET observedSalesQty=excluded.observedSalesQty""",
                    parsed,
                )

            stamp = datetime.now(timezone.utc).isoformat(timespec="microseconds")
            db.execute(
                "INSERT INTO DATA_IMPORT(dataset,importedAt,importedBy) VALUES (?,?,?)",
                (f"csv:{payload.entity}:{stamp}", stamp, user.userId),
            )
            return {"importedRows": len(parsed), "entity": payload.entity, "filename": payload.filename, "importedAt": stamp}

    return router
