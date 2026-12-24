import hashlib
import hmac
import os
import secrets
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

DATABASE = Path(os.environ.get("RETAIL_DB_PATH", Path(__file__).with_name("retail.sqlite3")))


@contextmanager
def database(path=DATABASE):
    with closing(sqlite3.connect(path, timeout=10)) as connection:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        with connection:
            yield connection


def _ensure_columns(connection, table, columns):
    existing = {row["name"] for row in connection.execute(f"PRAGMA table_info({table})")}
    for name, definition in columns:
        if name not in existing:
            connection.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")


def initialize(path=DATABASE):
    with database(path) as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        connection.executescript(Path(__file__).with_name("schema.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("catalog.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("inventory.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("forecast.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("replenishment.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("workspace.sql").read_text("utf-8"))
        connection.executescript(Path(__file__).with_name("signals.sql").read_text("utf-8"))
        # Backward-compatible migrations for existing SQLite databases
        _ensure_columns(connection, "SUPPLIER", [
            ("contactName", "TEXT"),
            ("contactEmail", "TEXT"),
            ("phone", "TEXT"),
            ("defaultLeadTimeDays", "INTEGER"),
        ])
        _ensure_columns(connection, "PRODUCT_SUPPLIER", [
            ("orderCutoffTime", "TEXT"),
            ("receivingDays", "TEXT"),
            ("unitCost", "REAL"),
        ])
        _ensure_columns(connection, "INVENTORY_MOVEMENT", [
            ("supplierId", "INTEGER REFERENCES SUPPLIER"),
        ])
        _ensure_columns(connection, "PLANNING_SCENARIO", [
            ("applyMarketSignals", "INTEGER NOT NULL DEFAULT 0"),
            ("avgMarketSignalPct", "REAL NOT NULL DEFAULT 0"),
        ])
        _ensure_columns(connection, "DEMAND_FORECAST", [
            ("marketSignalPct", "REAL NOT NULL DEFAULT 0"),
            ("signalDrivers", "TEXT NOT NULL DEFAULT ''"),
        ])
        # Upgrade INVENTORY_MOVEMENT CHECK constraint if created before ADJUSTMENT support
        tbl_sql = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='INVENTORY_MOVEMENT'"
        ).fetchone()
        if tbl_sql and "'ADJUSTMENT'" not in (tbl_sql["sql"] or ""):
            connection.execute("PRAGMA foreign_keys = OFF")
            connection.executescript("""
                ALTER TABLE INVENTORY_MOVEMENT RENAME TO INVENTORY_MOVEMENT_OLD;
                CREATE TABLE INVENTORY_MOVEMENT (
                    movementId INTEGER PRIMARY KEY,
                    requestId TEXT NOT NULL UNIQUE,
                    kind TEXT NOT NULL CHECK(kind IN ('RECEIPT','ISSUE','TRANSFER','ADJUSTMENT')),
                    skuId INTEGER NOT NULL REFERENCES PRODUCT_SKU,
                    fromId INTEGER REFERENCES INVENTORY_LOCATION,
                    toId INTEGER REFERENCES INVENTORY_LOCATION,
                    supplierId INTEGER REFERENCES SUPPLIER,
                    quantity INTEGER NOT NULL CHECK(quantity > 0),
                    note TEXT NOT NULL,
                    postedBy INTEGER NOT NULL REFERENCES USER_ACCOUNT,
                    postedAt TEXT NOT NULL,
                    CHECK (
                        (kind = 'RECEIPT' AND fromId IS NULL AND toId IS NOT NULL) OR
                        (kind = 'ISSUE' AND fromId IS NOT NULL AND toId IS NULL) OR
                        (kind = 'TRANSFER' AND fromId IS NOT NULL AND toId IS NOT NULL AND fromId <> toId) OR
                        (kind = 'ADJUSTMENT' AND ((fromId IS NULL AND toId IS NOT NULL) OR (fromId IS NOT NULL AND toId IS NULL)))
                    )
                );
                INSERT INTO INVENTORY_MOVEMENT (movementId,requestId,kind,skuId,fromId,toId,supplierId,quantity,note,postedBy,postedAt)
                SELECT movementId,requestId,kind,skuId,fromId,toId,supplierId,quantity,note,postedBy,postedAt FROM INVENTORY_MOVEMENT_OLD;
                DROP TABLE INVENTORY_MOVEMENT_OLD;
                CREATE INDEX IF NOT EXISTS inventory_movement_from ON INVENTORY_MOVEMENT(fromId,skuId);
                CREATE INDEX IF NOT EXISTS inventory_movement_to ON INVENTORY_MOVEMENT(toId,skuId);
                CREATE INDEX IF NOT EXISTS inventory_movement_date ON INVENTORY_MOVEMENT(postedAt);
            """)
            connection.execute("PRAGMA foreign_keys = ON")


def derive_password(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024**2
    ).hex()


def hash_password(password):
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}:{derive_password(password, salt)}"


def check_password(password, stored_hash):
    salt, expected = stored_hash.split(":", 1)
    return hmac.compare_digest(derive_password(password, bytes.fromhex(salt)), expected)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()
