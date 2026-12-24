from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from inventory import BALANCE, MANAGER, OWNER, STAFF, PAGE_SIZE, Page, Search
from replenishment import Risk, rows_for_planning, timestamp
from storage import database

PLANNER = "DEMAND_PLANNER"
Report = Literal["SALES","STOCK","MOVEMENTS","TRANSFERS"]
Location = Literal["S01","W01"]

NOTICES = """WITH visible AS (
    SELECT r.*,p.skuCode FROM TRANSFER_REQUEST r JOIN PRODUCT_SKU p USING(skuId)
    WHERE ? <> 'DEMAND_PLANNER' AND (? <> 'STORE_STAFF' OR r.requestedBy=?)
), events AS (
    SELECT 'request:'||transferId AS notificationKey,transferId,skuCode,quantity,
           requestedAt AS occurredAt,'TRANSFER_CREATED' AS kind FROM visible WHERE ? <> 'STORE_STAFF'
    UNION ALL SELECT 'confirm:'||transferId,transferId,skuCode,quantity,confirmedAt,'TRANSFER_CONFIRMED'
           FROM visible WHERE confirmedAt IS NOT NULL
    UNION ALL SELECT 'decision:'||transferId,transferId,skuCode,quantity,decidedAt,
           CASE WHEN status='APPROVED' THEN 'TRANSFER_APPROVED' ELSE 'TRANSFER_REJECTED' END
           FROM visible WHERE decidedAt IS NOT NULL
    UNION ALL SELECT 'scenario:'||s.scenarioId,s.scenarioId,p.skuCode,s.horizonDays,s.createdAt,'SCENARIO_SAVED'
           FROM PLANNING_SCENARIO s JOIN PRODUCT_SKU p USING(skuId) WHERE ?='DEMAND_PLANNER' AND s.createdBy=?
)
SELECT events.*, n.readAt FROM events LEFT JOIN NOTIFICATION_READ n
    ON n.notificationKey=events.notificationKey AND n.userId=?
"""


class MarkRead(BaseModel):
    model_config=ConfigDict(extra="forbid")
    notificationKey: Annotated[str,Field(pattern=r"^(request|confirm|decision|scenario):[1-9][0-9]{0,17}$")] | None = None


def reports_for(role):
    if role==PLANNER:
        return ["SALES"]
    if role==OWNER:
        return ["SALES","STOCK","MOVEMENTS","TRANSFERS"]
    return ["STOCK","MOVEMENTS","TRANSFERS"]


def range_for(db,kind,start,end,error):
    today=datetime.now(timezone(timedelta(hours=7))).date()
    latest=None
    if kind=="SALES":
        latest=db.execute("""SELECT max(demandDate) FROM HISTORICAL_DEMAND h
            JOIN INVENTORY_LOCATION l ON h.storeId=l.locationId WHERE l.code='S01'""").fetchone()[0]
    end=end or (date.fromisoformat(latest) if latest else today)
    start=start or end-timedelta(days=min(29,end.toordinal()-1))
    if not 0 <= (end-start).days <= 365:
        raise error(422,"REPORT_RANGE","Choose a date range of up to 366 days.")
    return start.isoformat(),end.isoformat()


def workspace_router(db_path,current_user,error):
    router=APIRouter(prefix="/workspace",tags=["Workspace"])

    def notice_params(user):
        return user.role,user.role,user.userId,user.role,user.role,user.userId,user.userId

    @router.get("/dashboard")
    def dashboard(user=Depends(current_user)):
        metrics=[]
        with database(db_path) as db:
            db.execute("BEGIN")
            if user.role in (OWNER,PLANNER):
                summary=db.execute("""SELECT count(DISTINCT h.skuId),min(h.demandDate),max(h.demandDate),coalesce(sum(h.observedSalesQty),0)
                    FROM HISTORICAL_DEMAND h JOIN INVENTORY_LOCATION l ON h.storeId=l.locationId WHERE l.code='S01'""").fetchone()
                cases=db.execute("SELECT count(*) FROM PLANNING_SCENARIO WHERE (? IS NULL OR createdBy=?)",
                                 (user.userId if user.role==PLANNER else None,user.userId)).fetchone()[0]
                metrics.extend([{"key":"salesSkus","value":summary[0]},{"key":"salesUnits","value":summary[3]},
                                {"key":"scenarios","value":cases}])
            else:
                summary=(None,None,None,None)
            if user.role!=PLANNER:
                for code in (("S01",) if user.role==STAFF else ("S01","W01")):
                    count,available=db.execute(f"SELECT count(*),coalesce(sum(availableQty),0) FROM ({BALANCE}) WHERE location=?",
                                               (code,)).fetchone()
                    metrics.append({"key":"stockS01" if code=="S01" else "stockW01","value":available})
                    if code=="S01":
                        metrics.append({"key":"inventorySkus","value":count})
                scope=user.userId if user.role==STAFF else None
                pending,approved=db.execute("""SELECT coalesce(sum(status IN ('PENDING','CONFIRMED')),0),
                    coalesce(sum(status='APPROVED'),0) FROM TRANSFER_REQUEST WHERE (? IS NULL OR requestedBy=?)""",
                    (scope,scope)).fetchone()
                risk_rows = list(rows_for_planning(db, "", location=("S01" if user.role == STAFF else None)))
                low_risk = sum(1 for r in risk_rows if r["risk"] == "LOW")
                overstock_risk = sum(1 for r in risk_rows if r["risk"] == "OVERSTOCK")
                metrics.extend([
                    {"key":"lowRiskSkus","value":low_risk},
                    {"key":"overstockSkus","value":overstock_risk},
                    {"key":"openTransfers","value":pending},
                    {"key":"approvedTransfers","value":approved},
                ])
        return {"metrics":metrics,"firstSalesDate":summary[1],"lastSalesDate":summary[2]}

    @router.get("/reports")
    def report(kind: Report, location: Location | None = None, start: date | None = None, end: date | None = None,
               q: Search = "", risk: Risk | None = None, user=Depends(current_user)):
        if kind not in reports_for(user.role) or (user.role==STAFF and location=="W01"):
            raise error(403,"FORBIDDEN","Access denied.")
        term = q.strip()
        with database(db_path) as db:
            db.execute("BEGIN")
            if kind=="STOCK":
                code="S01" if user.role==STAFF else location
                balances = {
                    (r["skuId"], r["location"]): dict(r)
                    for r in db.execute(f"SELECT * FROM ({BALANCE}) WHERE (? IS NULL OR location=?)", (code, code))
                }
                categories = dict(db.execute("SELECT p.skuId, c.categoryName FROM PRODUCT_SKU p JOIN PRODUCT_STYLE st USING(styleId) JOIN PRODUCT_CATEGORY c USING(categoryId)").fetchall())
                items = []
                for plan in rows_for_planning(db, term, location=code):
                    if risk is not None and plan["risk"] != risk:
                        continue
                    bal = balances.get((plan["skuId"], plan["location"]))
                    if bal is None:
                        continue
                    items.append({
                        "location": plan["location"],
                        "skuCode": plan["skuCode"],
                        "skuName": plan["skuName"],
                        "category": categories.get(plan["skuId"], ""),
                        "onHandQty": bal["onHandQty"],
                        "availableQty": bal["availableQty"],
                        "reservedQty": bal["reservedQty"],
                        "incomingQty": bal["incomingQty"],
                        "safetyStock": plan["safetyStock"],
                        "reorderPoint": plan["reorderPoint"],
                        "risk": plan["risk"],
                    })
                return {"items": items, "start": None, "end": None}
            first,last=range_for(db,kind,start,end,error)
            if kind=="SALES":
                if location=="W01":
                    raise error(422,"REPORT_LOCATION","Sales are recorded at S01.")
                rows=db.execute("""SELECT p.skuCode,p.skuName,c.categoryName AS category,
                    count(CASE WHEN h.observedSalesQty > 0 THEN 1 END) AS activeDays,
                    sum(h.observedSalesQty) AS quantity,
                    round(avg(h.observedSalesQty), 2) AS avgDailyQty
                    FROM HISTORICAL_DEMAND h JOIN PRODUCT_SKU p USING(skuId)
                    JOIN PRODUCT_STYLE st USING(styleId)
                    JOIN PRODUCT_CATEGORY c USING(categoryId)
                    JOIN INVENTORY_LOCATION l ON h.storeId=l.locationId
                    WHERE l.code='S01' AND h.demandDate BETWEEN ? AND ?
                    AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0)
                    GROUP BY p.skuId ORDER BY quantity DESC, p.skuCode ASC""",
                    (first,last,term,term)).fetchall()
            elif kind=="MOVEMENTS":
                code="S01" if user.role==STAFF else location
                rows=db.execute("""SELECT date(m.postedAt,'+7 hours') AS day,m.kind,p.skuCode,p.skuName,
                    coalesce(f.code, '') AS fromLocation,coalesce(t.code, '') AS toLocation,
                    coalesce(s.supplierCode, '') AS supplierCode,coalesce(s.supplierName, '') AS supplierName,
                    m.quantity,u.username AS postedBy,m.note
                    FROM INVENTORY_MOVEMENT m JOIN PRODUCT_SKU p USING(skuId)
                    JOIN USER_ACCOUNT u ON m.postedBy=u.userId
                    LEFT JOIN INVENTORY_LOCATION f ON m.fromId=f.locationId
                    LEFT JOIN INVENTORY_LOCATION t ON m.toId=t.locationId
                    LEFT JOIN SUPPLIER s ON m.supplierId=s.supplierId
                    WHERE (? IS NULL OR f.code=? OR t.code=?) AND day BETWEEN ? AND ?
                    AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0)
                    ORDER BY m.movementId DESC""",
                    (code,code,code,first,last,term,term)).fetchall()
            else:
                scope=user.userId if user.role==STAFF else None
                rows=db.execute("""SELECT date(r.requestedAt,'+7 hours') AS day,p.skuCode,p.skuName,
                    r.quantity,r.status,sender.username AS requestedBy,
                    coalesce(decider.username, '') AS decidedBy,
                    coalesce(r.rejectionReason, r.note) AS note
                    FROM TRANSFER_REQUEST r JOIN PRODUCT_SKU p USING(skuId)
                    JOIN USER_ACCOUNT sender ON r.requestedBy=sender.userId
                    LEFT JOIN USER_ACCOUNT decider ON r.decidedBy=decider.userId
                    WHERE (? IS NULL OR r.requestedBy=?) AND day BETWEEN ? AND ?
                    AND (instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0)
                    ORDER BY r.transferId DESC""",
                    (scope,scope,first,last,term,term)).fetchall()
        return {"items":[dict(row) for row in rows],"start":first,"end":last}

    @router.get("/notifications")
    def notifications(page: Page = 1, unread:bool=False,user=Depends(current_user)):
        args=notice_params(user)
        query=f"SELECT * FROM ({NOTICES}) WHERE (?=0 OR readAt IS NULL)"
        with database(db_path) as db:
            db.execute("BEGIN")
            total=db.execute(f"SELECT count(*) FROM ({query})",(*args,unread)).fetchone()[0]
            remaining=db.execute(f"SELECT count(*) FROM ({NOTICES}) WHERE readAt IS NULL",args).fetchone()[0]
            rows=db.execute(query+" ORDER BY occurredAt DESC,notificationKey DESC LIMIT ? OFFSET ?",
                            (*args,unread,PAGE_SIZE,(page-1)*PAGE_SIZE)).fetchall()
        return {"items":[dict(row) for row in rows],"total":total,"unread":remaining,"pageSize":PAGE_SIZE}

    @router.post("/notifications/read",status_code=204)
    def mark_read(payload:MarkRead,user=Depends(current_user)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            if payload.notificationKey and db.execute(f"SELECT 1 FROM ({NOTICES}) WHERE notificationKey=?",
                    (*notice_params(user),payload.notificationKey)).fetchone() is None:
                raise error(404,"NOT_FOUND","Notification not found.")
            db.execute(f"""INSERT INTO NOTIFICATION_READ(userId,notificationKey,readAt)
                SELECT ?,notificationKey,? FROM ({NOTICES}) WHERE readAt IS NULL AND (? IS NULL OR notificationKey=?)
                ON CONFLICT(userId,notificationKey) DO NOTHING""",
                (user.userId,timestamp(),*notice_params(user),payload.notificationKey,payload.notificationKey))

    return router
