import json
import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from inventory import MANAGER, OWNER, PAGE_SIZE, Page, Search
from replenishment import timestamp
from storage import database, hash_password

Role = Literal["STORE_OWNER","DEMAND_PLANNER","INVENTORY_AND_WAREHOUSE_MANAGER","STORE_STAFF"]
Password = Annotated[str, StringConstraints(min_length=12,max_length=1024)]
AuditKind = Literal["SETTINGS","ACCOUNT","MOVEMENT","TRANSFER"]
ACCOUNT_COLUMNS = "userId,username,email,roleName AS role,isActive"

AUDIT_CHANGE = """SELECT 'change:'||a.auditId AS eventKey,
    CASE WHEN a.entityName='USER_ACCOUNT' THEN 'ACCOUNT' ELSE 'SETTINGS' END AS kind,
    a.recordId AS recordId,a.changedAt AS occurredAt,u.username AS actor,
    a.fieldName AS action,a.oldValue,a.newValue,
    CASE WHEN a.entityName='USER_ACCOUNT' THEN target.username ELSE NULL END AS subject
    FROM AUDIT_CHANGE_LOG a JOIN USER_ACCOUNT u ON a.changedBy=u.userId
    LEFT JOIN USER_ACCOUNT target ON a.entityName='USER_ACCOUNT' AND a.recordId=target.userId
    WHERE a.entityName IN ('USER_ACCOUNT','PLANNING_SETTING')"""
AUDIT_MOVEMENT = """SELECT 'movement:'||m.movementId,'MOVEMENT',m.movementId,m.postedAt,u.username,
    m.kind,NULL,CAST(m.quantity AS TEXT),p.skuCode FROM INVENTORY_MOVEMENT m
    JOIN USER_ACCOUNT u ON u.userId=m.postedBy JOIN PRODUCT_SKU p USING(skuId)"""
AUDIT_TRANSFER = """SELECT 'request:'||r.transferId,'TRANSFER',r.transferId,r.requestedAt,u.username,
    'REQUESTED',NULL,NULL,p.skuCode FROM TRANSFER_REQUEST r
    JOIN USER_ACCOUNT u ON u.userId=r.requestedBy JOIN PRODUCT_SKU p USING(skuId)
    UNION ALL SELECT 'confirm:'||r.transferId,'TRANSFER',r.transferId,r.confirmedAt,u.username,
    'CONFIRMED',NULL,NULL,p.skuCode FROM TRANSFER_REQUEST r
    JOIN USER_ACCOUNT u ON u.userId=r.confirmedBy JOIN PRODUCT_SKU p USING(skuId)
    UNION ALL SELECT 'decision:'||r.transferId,'TRANSFER',r.transferId,r.decidedAt,u.username,
    r.status,NULL,NULL,p.skuCode FROM TRANSFER_REQUEST r
    JOIN USER_ACCOUNT u ON u.userId=r.decidedBy JOIN PRODUCT_SKU p USING(skuId)"""


class AccountCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    username: Annotated[str, StringConstraints(strip_whitespace=True,min_length=1,max_length=64)]
    email: Annotated[str, StringConstraints(strip_whitespace=True,min_length=3,max_length=254)]
    role: Role
    password: Password


class AccountPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    role: Role | None = None
    isActive: bool | None = None
    password: Password | None = None

    @model_validator(mode="after")
    def require_value(self):
        if not self.model_fields_set or any(getattr(self,field) is None for field in self.model_fields_set):
            raise ValueError("Supply at least one change.")
        return self


def log_account(db, user_id, target_id, changes):
    occurred = timestamp()
    db.executemany("""INSERT INTO AUDIT_CHANGE_LOG
        (changedBy,entityName,recordId,fieldName,oldValue,newValue,changedAt)
        VALUES (?,'USER_ACCOUNT',?,?,?,?,?)""",
        [(user_id,target_id,field,json.dumps(old),json.dumps(new),occurred) for field,old,new in changes])


def admin_router(db_path, current_user, error):
    router = APIRouter(prefix="/administration",tags=["Administration"])

    def owner(user=Depends(current_user)):
        if user.role != OWNER:
            raise error(403,"FORBIDDEN","Access denied.")
        return user

    def audited_user(user=Depends(current_user)):
        if user.role not in (OWNER,MANAGER):
            raise error(403,"FORBIDDEN","Access denied.")
        return user

    def assert_owner(db,user):
        active = db.execute("SELECT 1 FROM USER_ACCOUNT WHERE userId=? AND isActive=1 AND roleName=?",
                            (user.userId,OWNER)).fetchone()
        if active is None:
            raise error(403,"FORBIDDEN","Access denied.")

    @router.get("/accounts",dependencies=[Depends(owner)])
    def accounts(q: Search = "", page: Page = 1):
        term = q.strip().casefold()
        where = " WHERE instr(username,?)>0 OR instr(email,?)>0"
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute("SELECT count(*) FROM USER_ACCOUNT"+where,(term,term)).fetchone()[0]
            rows = db.execute(f"SELECT {ACCOUNT_COLUMNS} FROM USER_ACCOUNT"+where+" ORDER BY userId LIMIT ? OFFSET ?",
                              (term,term,PAGE_SIZE,(page-1)*PAGE_SIZE)).fetchall()
        return {"items":[dict(row) for row in rows],"total":total,"pageSize":PAGE_SIZE}

    @router.post("/accounts",status_code=201)
    def create(payload: AccountCreate, user=Depends(owner)):
        username,email=payload.username.casefold(),payload.email.casefold()
        if not re.fullmatch(r"[a-z0-9_.-]{1,64}",username) or len(email)>254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+",email):
            raise error(422,"INVALID_ACCOUNT","Invalid username or email.")
        password_hash=hash_password(payload.password)
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            assert_owner(db,user)
            if db.execute("SELECT 1 FROM USER_ACCOUNT WHERE username=? OR email=?",(username,email)).fetchone():
                raise error(409,"ACCOUNT_EXISTS","Username or email already exists.")
            target=db.execute("""INSERT INTO USER_ACCOUNT(username,email,passwordHash,roleName,isActive)
                VALUES (?,?,?,?,1)""",(username,email,password_hash,payload.role)).lastrowid
            log_account(db,user.userId,target,[("CREATED",None,payload.role)])
            return dict(db.execute(f"SELECT {ACCOUNT_COLUMNS} FROM USER_ACCOUNT WHERE userId=?",(target,)).fetchone())

    @router.patch("/accounts/{user_id}")
    def update(user_id:int,payload:AccountPatch,user=Depends(owner)):
        password_hash=hash_password(payload.password) if payload.password is not None else None
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            assert_owner(db,user)
            target=db.execute(f"SELECT {ACCOUNT_COLUMNS} FROM USER_ACCOUNT WHERE userId=?",(user_id,)).fetchone()
            if target is None:
                raise error(404,"NOT_FOUND","Account not found.")
            role=payload.role or target["role"]
            active=bool(target["isActive"]) if payload.isActive is None else payload.isActive
            if user_id==user.userId and (role!=OWNER or not active):
                raise error(409,"LOCKOUT","You cannot remove your own administrative access.")
            changes=[]
            if role!=target["role"]:
                changes.append(("ROLE",target["role"],role))
            if active!=bool(target["isActive"]):
                changes.append(("ACTIVE",bool(target["isActive"]),active))
            if password_hash:
                changes.append(("PASSWORD_RESET",None,None))
            if changes:
                db.execute("""UPDATE USER_ACCOUNT SET roleName=?,isActive=?,passwordHash=coalesce(?,passwordHash)
                    WHERE userId=?""",(role,int(active),password_hash,user_id))
                db.execute("DELETE FROM USER_SESSION WHERE userId=?",(user_id,))
                log_account(db,user.userId,user_id,changes)
            return dict(db.execute(f"SELECT {ACCOUNT_COLUMNS} FROM USER_ACCOUNT WHERE userId=?",(user_id,)).fetchone())

    @router.get("/audit")
    def audit(kind: AuditKind | None = None, q: Search = "", page: Page = 1, user=Depends(audited_user)):
        if user.role == MANAGER and kind in ("ACCOUNT","SETTINGS"):
            raise error(403,"FORBIDDEN","Access denied.")
        # Use the first SELECT's aliases even when the owner-only source is unavailable.
        first=AUDIT_CHANGE if user.role==OWNER else AUDIT_CHANGE+" AND 0"
        union=f"{first} UNION ALL {AUDIT_MOVEMENT} UNION ALL {AUDIT_TRANSFER}"
        query=f"""SELECT * FROM ({union}) WHERE (? IS NULL OR kind=?)
            AND (instr(lower(actor),lower(?))>0 OR instr(lower(coalesce(subject,'')),lower(?))>0)"""
        params=(kind,kind,q.strip(),q.strip())
        with database(db_path) as db:
            db.execute("BEGIN")
            total=db.execute(f"SELECT count(*) FROM ({query})",params).fetchone()[0]
            rows=db.execute(query+" ORDER BY occurredAt DESC,eventKey DESC LIMIT ? OFFSET ?",
                            (*params,PAGE_SIZE,(page-1)*PAGE_SIZE)).fetchall()
        return {"items":[dict(row) for row in rows],"total":total,"pageSize":PAGE_SIZE}

    return router
