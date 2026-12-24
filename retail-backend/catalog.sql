CREATE TABLE IF NOT EXISTS PRODUCT_CATEGORY (
    categoryId INTEGER PRIMARY KEY,
    categoryName TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS PRODUCT_STYLE (
    styleId INTEGER PRIMARY KEY,
    categoryId INTEGER NOT NULL REFERENCES PRODUCT_CATEGORY,
    styleName TEXT NOT NULL,
    segment TEXT NOT NULL,
    productType TEXT NOT NULL CHECK (productType IN ('T_SHIRT','POLO','SHIRT','HOODIE','JACKET','PANTS','SHORTS')),
    productTypeSource TEXT NOT NULL CHECK (productTypeSource IN ('assumed','manual')),
    UNIQUE(categoryId, styleName, segment)
);
CREATE TABLE IF NOT EXISTS PRODUCT_SKU (
    skuId INTEGER PRIMARY KEY,
    styleId INTEGER NOT NULL REFERENCES PRODUCT_STYLE,
    skuCode TEXT NOT NULL UNIQUE,
    skuName TEXT NOT NULL,
    color TEXT NOT NULL,
    size TEXT NOT NULL,
    unitPrice REAL NOT NULL CHECK (unitPrice >= 0),
    isActive INTEGER NOT NULL DEFAULT 1 CHECK (isActive IN (0,1)),
    sourceProductId TEXT UNIQUE,
    sourceUnitCogs REAL CHECK (sourceUnitCogs >= 0),
    source TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS SUPPLIER (
    supplierId INTEGER PRIMARY KEY,
    supplierCode TEXT NOT NULL UNIQUE,
    supplierName TEXT NOT NULL,
    contactName TEXT,
    contactEmail TEXT,
    phone TEXT,
    defaultLeadTimeDays INTEGER CHECK (defaultLeadTimeDays IS NULL OR defaultLeadTimeDays > 0),
    isActive INTEGER NOT NULL CHECK (isActive IN (0,1)),
    source TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS PRODUCT_SUPPLIER (
    skuId INTEGER NOT NULL REFERENCES PRODUCT_SKU,
    supplierId INTEGER NOT NULL REFERENCES SUPPLIER,
    leadTimeDays INTEGER NOT NULL CHECK (leadTimeDays > 0),
    isPreferred INTEGER NOT NULL CHECK (isPreferred IN (0,1)),
    source TEXT NOT NULL,
    orderCutoffTime TEXT,
    receivingDays TEXT,
    unitCost REAL CHECK (unitCost IS NULL OR unitCost >= 0),
    PRIMARY KEY (skuId, supplierId)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_preferred_supplier
    ON PRODUCT_SUPPLIER(skuId) WHERE isPreferred = 1;
CREATE TABLE IF NOT EXISTS INVENTORY_LOCATION (
    locationId INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    locationType TEXT NOT NULL CHECK (locationType IN ('STORE','WAREHOUSE')),
    source TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS INVENTORY_SNAPSHOT (
    skuId INTEGER NOT NULL REFERENCES PRODUCT_SKU,
    locationId INTEGER NOT NULL REFERENCES INVENTORY_LOCATION,
    snapshotDate TEXT NOT NULL,
    onHandQty INTEGER NOT NULL CHECK (onHandQty >= 0),
    incomingQty INTEGER NOT NULL CHECK (incomingQty >= 0),
    reservedQty INTEGER NOT NULL CHECK (reservedQty >= 0),
    stockSource TEXT NOT NULL,
    locationSource TEXT NOT NULL,
    PRIMARY KEY (skuId, locationId, snapshotDate)
);
CREATE TABLE IF NOT EXISTS HISTORICAL_DEMAND (
    skuId INTEGER NOT NULL REFERENCES PRODUCT_SKU,
    storeId INTEGER NOT NULL REFERENCES INVENTORY_LOCATION,
    demandDate TEXT NOT NULL,
    observedSalesQty INTEGER NOT NULL CHECK (observedSalesQty >= 0),
    estimatedUnobservedQty INTEGER CHECK (estimatedUnobservedQty >= 0),
    isStockoutDay INTEGER CHECK (isStockoutDay IN (0,1)),
    quantitySource TEXT NOT NULL,
    locationSource TEXT NOT NULL,
    PRIMARY KEY (skuId, storeId, demandDate)
);
CREATE INDEX IF NOT EXISTS historical_demand_store_date ON HISTORICAL_DEMAND(storeId, demandDate);
CREATE TABLE IF NOT EXISTS DATA_IMPORT (
    dataset TEXT PRIMARY KEY,
    importedAt TEXT NOT NULL,
    importedBy INTEGER REFERENCES USER_ACCOUNT
);
