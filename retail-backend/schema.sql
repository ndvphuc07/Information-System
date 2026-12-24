CREATE TABLE IF NOT EXISTS USER_ACCOUNT (
    userId INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    passwordHash TEXT NOT NULL,
    roleName TEXT NOT NULL CHECK (roleName IN (
        'STORE_OWNER', 'DEMAND_PLANNER', 'INVENTORY_AND_WAREHOUSE_MANAGER', 'STORE_STAFF'
    )),
    isActive INTEGER NOT NULL DEFAULT 1 CHECK (isActive IN (0, 1))
);

CREATE TABLE IF NOT EXISTS USER_SESSION (
    tokenHash TEXT PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES USER_ACCOUNT(userId),
    createdAt INTEGER NOT NULL,
    lastSeenAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS user_session_last_seen ON USER_SESSION(lastSeenAt);

CREATE TABLE IF NOT EXISTS LOGIN_ATTEMPT (
    ipAddress TEXT PRIMARY KEY,
    windowStart INTEGER NOT NULL,
    attempts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS PLANNING_SETTING (
    settingId INTEGER PRIMARY KEY CHECK (settingId = 1),
    targetServiceLevel REAL NOT NULL CHECK (targetServiceLevel > 50 AND targetServiceLevel <= 99.99),
    zScore REAL NOT NULL CHECK (zScore > 0),
    trendSpikeThreshold REAL,
    overstockThresholdPct REAL,
    forecastErrorThreshold REAL,
    forecastBiasThreshold REAL,
    sessionIdleTimeoutMin INTEGER NOT NULL CHECK (sessionIdleTimeoutMin >= 1),
    updatedBy INTEGER REFERENCES USER_ACCOUNT(userId),
    updatedAt TEXT
);

INSERT INTO PLANNING_SETTING (settingId, targetServiceLevel, zScore, sessionIdleTimeoutMin)
VALUES (1, 95, 1.6448536269514715, 30)
ON CONFLICT(settingId) DO NOTHING;

CREATE TABLE IF NOT EXISTS AUDIT_CHANGE_LOG (
    auditId INTEGER PRIMARY KEY,
    changedBy INTEGER NOT NULL REFERENCES USER_ACCOUNT(userId),
    entityName TEXT NOT NULL,
    recordId INTEGER NOT NULL,
    fieldName TEXT NOT NULL,
    oldValue TEXT NOT NULL,
    newValue TEXT NOT NULL,
    changedAt TEXT NOT NULL
);
