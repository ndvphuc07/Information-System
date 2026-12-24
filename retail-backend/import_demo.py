import csv
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

import os
from signals import seed_calendar_signals
from storage import DATABASE, database, hash_password, initialize

DATASET = "s01-w01-demo-v2"
DIRECTORY = Path(__file__).with_name("demo_data")


def rows(filename):
    with (DIRECTORY / f"{filename}.csv").open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def flag(value):
    return {"true": 1, "false": 0}[str(value).strip().lower()]


def opt_float(value):
    if value is None or str(value).strip() == "":
        return None
    return float(Decimal(str(value).strip()))


def import_demo(db_path=DATABASE, user_id=None):
    with database(db_path) as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM DATA_IMPORT WHERE dataset = ?", (DATASET,)).fetchone():
            return False

        for row in rows("locations"):
            db.execute(
                "INSERT OR IGNORE INTO INVENTORY_LOCATION(code,name,locationType,source) VALUES (?,?,?,?)",
                (row["code"], row["name"], row["locationType"], row["source"]),
            )
        locations = {r["code"]: r["locationId"] for r in db.execute("SELECT * FROM INVENTORY_LOCATION")}
        categories, styles, skus, suppliers = {}, {}, {}, {}
        for row in rows("sku_catalog"):
            category, name, segment = (row[field] for field in ("categoryName", "skuName", "segment"))
            if category not in categories:
                db.execute("INSERT OR IGNORE INTO PRODUCT_CATEGORY(categoryName) VALUES (?)", (category,))
                categories[category] = db.execute(
                    "SELECT categoryId FROM PRODUCT_CATEGORY WHERE categoryName=?", (category,)
                ).fetchone()[0]
            style_key = (category, name, segment)
            if style_key not in styles:
                db.execute(
                    """INSERT OR IGNORE INTO PRODUCT_STYLE
                    (categoryId,styleName,segment,productType,productTypeSource) VALUES (?,?,?,?,?)""",
                    (categories[category], name, segment, row["productType"], row["productTypeSource"]),
                )
                styles[style_key] = db.execute(
                    "SELECT styleId FROM PRODUCT_STYLE WHERE categoryId=? AND styleName=? AND segment=?",
                    (categories[category], name, segment),
                ).fetchone()[0]
            db.execute(
                """INSERT OR IGNORE INTO PRODUCT_SKU
                (styleId,skuCode,skuName,color,size,unitPrice,sourceProductId,sourceUnitCogs,source)
                VALUES (?,?,?,?,?,?,?,?,?)""",
                (
                    styles[style_key], row["skuCode"], name, row["color"], row["size"],
                    float(Decimal(row["unitPrice"])), row["sourceProductId"],
                    float(Decimal(row["sourceUnitCogs"])), row["source"],
                ),
            )
            skus[row["skuCode"]] = db.execute(
                "SELECT skuId FROM PRODUCT_SKU WHERE skuCode=?", (row["skuCode"],)
            ).fetchone()[0]

        for row in rows("suppliers"):
            db.execute(
                """INSERT OR IGNORE INTO SUPPLIER
                (supplierCode,supplierName,contactName,contactEmail,phone,isActive,source)
                VALUES (?,?,?,?,?,?,?)""",
                (
                    row["supplierCode"], row["supplierName"],
                    row.get("contactName") or None, row.get("contactEmail") or None, row.get("phone") or None,
                    flag(row["isActive"]), row["source"],
                ),
            )
            suppliers[row["supplierCode"]] = db.execute(
                "SELECT supplierId FROM SUPPLIER WHERE supplierCode=?", (row["supplierCode"],)
            ).fetchone()[0]

        db.executemany(
            """INSERT OR IGNORE INTO PRODUCT_SUPPLIER
            (skuId,supplierId,leadTimeDays,isPreferred,source,orderCutoffTime,receivingDays,unitCost)
            VALUES (?,?,?,?,?,?,?,?)""",
            (
                (
                    skus[r["skuCode"]], suppliers[r["supplierCode"]], int(r["leadTimeDays"]),
                    flag(r["isPreferred"]), r["source"],
                    r.get("orderCutoffTime") or None, r.get("receivingDays") or None, opt_float(r.get("unitCost")),
                )
                for r in rows("product_suppliers")
            ),
        )
        for file, code in (("store_inventory", "storeCode"), ("warehouse_inventory", "warehouseCode")):
            db.executemany(
                "INSERT OR IGNORE INTO INVENTORY_SNAPSHOT VALUES (?,?,?,?,?,?,?,?)",
                (
                    (
                        skus[r["skuCode"]], locations[r[code]], date.fromisoformat(r["snapshotDate"]).isoformat(),
                        int(r["onHandQty"]), int(r["incomingQty"]), int(r["reservedQty"]),
                        r.get("stockSource", r.get("source")), r.get("locationIncomingReservedSource", r.get("source")),
                    )
                    for r in rows(file)
                ),
            )
        db.executemany(
            """INSERT OR IGNORE INTO HISTORICAL_DEMAND
            (skuId,storeId,demandDate,observedSalesQty,quantitySource,locationSource) VALUES (?,?,?,?,?,?)""",
            (
                (
                    skus[r["skuCode"]], locations[r["storeCode"]], date.fromisoformat(r["demandDate"]).isoformat(),
                    int(r["observedSalesQty"]), r["quantitySource"], r["locationSource"],
                )
                for r in rows("historical_demand")
            ),
        )
        db.execute("""UPDATE SUPPLIER SET defaultLeadTimeDays = (
            SELECT CAST(round(avg(x.leadTimeDays)) AS INTEGER)
            FROM PRODUCT_SUPPLIER x WHERE x.supplierId = SUPPLIER.supplierId
        ) WHERE defaultLeadTimeDays IS NULL""")
        seed_calendar_signals(db)
        db.execute(
            "INSERT INTO DATA_IMPORT VALUES (?,?,?)",
            (DATASET, datetime.now(timezone.utc).isoformat(), user_id),
        )
        return True




DEFAULT_DEMO_ACCOUNTS = (
    ("owner", "owner@example.com", "STORE_OWNER"),
    ("planner", "planner@example.com", "DEMAND_PLANNER"),
    ("manager", "manager@example.com", "INVENTORY_AND_WAREHOUSE_MANAGER"),
    ("staff", "staff@example.com", "STORE_STAFF"),
)


def seed_default_accounts(db_path=DATABASE):
    """Create the 4 demo accounts if USER_ACCOUNT is completely empty."""
    password = os.getenv("RETAIL_DEMO_PASSWORD", "DemoPassword123!")
    with database(db_path) as db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT COUNT(*) FROM USER_ACCOUNT").fetchone()[0]
        if existing > 0:
            return False
        pw_hash = hash_password(password)
        db.executemany(
            """INSERT OR IGNORE INTO USER_ACCOUNT
            (username, email, passwordHash, roleName, isActive)
            VALUES (?, ?, ?, ?, 1)""",
            [(u, e, pw_hash, r) for u, e, r in DEFAULT_DEMO_ACCOUNTS],
        )
        return True


if __name__ == "__main__":
    initialize()
    print("Demo data imported." if import_demo() else "Demo data already imported.")
