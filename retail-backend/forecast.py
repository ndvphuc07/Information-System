from datetime import date, datetime, timedelta, timezone
from math import ceil
from statistics import fmean
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

import json
from signals import compute_sku_daily_signals
from storage import database

Method = Literal["MEAN_7", "MEAN_28", "WEEKDAY_28"]
METHODS = ("MEAN_7", "MEAN_28", "WEEKDAY_28")
WINDOWS = {"MEAN_7": 7, "MEAN_28": 28, "WEEKDAY_28": 28}
SkuId = Annotated[int, Field(strict=True, ge=1)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
DayCount = Annotated[int, Field(strict=True, ge=1, le=180)]
PLANNER = "DEMAND_PLANNER"
OWNER = "STORE_OWNER"
MIN_DATE = date(1900, 1, 1)
MAX_DATE = date(9998, 12, 31)


class ForecastInput(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    skuId: SkuId
    asOfDate: date | None = Field(default=None, ge=MIN_DATE, le=MAX_DATE)
    horizonDays: DayCount = 7
    method: Method = "MEAN_28"
    adjustmentPct: Annotated[float, Field(strict=True, ge=-100, le=300)] = 0
    eventStart: date | None = Field(default=None, ge=MIN_DATE, le=MAX_DATE)
    eventEnd: date | None = Field(default=None, ge=MIN_DATE, le=MAX_DATE)
    applyMarketSignals: bool = False

    @model_validator(mode="after")
    def check_event(self):
        if (self.eventStart is None) != (self.eventEnd is None):
            raise ValueError("Both event dates are required.")
        if self.eventStart and self.eventStart > self.eventEnd:
            raise ValueError("The event start date must precede the end date.")
        return self


class ScenarioInput(ForecastInput):
    name: Name


class ScenarioRename(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name


class EvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skuId: SkuId
    testDays: Literal[7, 14, 21, 30, 90, 180] = 14


class CategoryEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    testDays: Literal[7, 14, 21, 30, 90, 180] = 14


def history(db, sku_id, error):
    sku = db.execute("SELECT skuId,skuCode,skuName FROM PRODUCT_SKU WHERE skuId=?", (sku_id,)).fetchone()
    if sku is None:
        raise error(404, "NOT_FOUND", "Product not found.")
    store = db.execute("SELECT locationId FROM INVENTORY_LOCATION WHERE code='S01' AND locationType='STORE'").fetchone()
    if not store:
        raise error(422, "NO_HISTORY", "There is no sales history.")
    rows = db.execute("""SELECT demandDate,observedSalesQty,quantitySource FROM HISTORICAL_DEMAND
        WHERE skuId=? AND storeId=? ORDER BY demandDate""", (sku_id, store[0])).fetchall()
    if not rows:
        raise error(422, "NO_HISTORY", "There is no sales history.")
    return dict(sku), store[0], {
        date.fromisoformat(row["demandDate"]): (row["observedSalesQty"], row["quantitySource"]) for row in rows
    }


def days_after(start, count):
    return [start + timedelta(days=offset) for offset in range(1, count+1)]


def training_window(observations, cutoff, method, error):
    count = WINDOWS[method]
    dates = days_after(cutoff - timedelta(days=count), count)
    if any(day not in observations for day in dates):
        raise error(422, "INSUFFICIENT_HISTORY", "The training window is incomplete.")
    return {day: observations[day][0] for day in dates}


def fit(series, method):
    average = fmean(series.values())
    if method != "WEEKDAY_28":
        return [average] * 7
    return [fmean(qty for day, qty in series.items() if day.weekday() == weekday) for weekday in range(7)]


def calculate(db, payload, error):
    sku, store_id, observations = history(db, payload.skuId, error)
    cutoff = payload.asOfDate or max(observations)
    training = training_window(observations, cutoff, payload.method, error)
    future = days_after(cutoff, payload.horizonDays)
    if payload.eventStart and (payload.eventStart < future[0] or payload.eventEnd > future[-1]):
        raise error(422, "EVENT_OUTSIDE_HORIZON", "Event dates must fall within the forecast window.")
    fitted = fit(training, payload.method)
    daily_signals = compute_sku_daily_signals(db, payload.skuId, future) if payload.applyMarketSignals else {}
    values = []
    for day in future:
        iso = day.isoformat()
        baseline = fitted[day.weekday()]
        sig = daily_signals.get(iso) if payload.applyMarketSignals else None
        market_pct = float(sig["impactPct"]) if sig else 0.0
        drivers = sig["drivers"] if sig else []
        applies = not payload.eventStart or payload.eventStart <= day <= payload.eventEnd
        manual_mult = (1 + payload.adjustmentPct / 100) if applies else 1.0
        adjusted = max(0.0, baseline * (1 + market_pct / 100) * manual_mult)
        values.append({
            "date": iso,
            "baselineQty": baseline,
            "marketSignalPct": round(market_pct, 2),
            "signalDrivers": drivers,
            "forecastQty": adjusted,
        })
    recent_dates = days_after(cutoff - timedelta(days=28), 28)
    recent = [
        {"date": day.isoformat(), "qty": observations[day][0] if day in observations else None,
         "source": observations[day][1] if day in observations else None}
        for day in recent_dates if day >= min(observations)
    ]
    result = {"sku": sku, "store": "S01", "asOfDate": cutoff.isoformat(),
              "latestDataDate": max(observations).isoformat(), "trainingStart": min(training).isoformat(),
              "method": payload.method, "horizonDays": payload.horizonDays, "history": recent, "points": values,
              "applyMarketSignals": payload.applyMarketSignals,
              "avgMarketSignalPct": round(fmean(row["marketSignalPct"] for row in values), 2) if values else 0.0,
              "baselineTotal": ceil(sum(row["baselineQty"] for row in values)),
              "forecastTotal": ceil(sum(row["forecastQty"] for row in values))}
    return result, store_id


def score(actual, predicted):
    errors = [prediction - observed for observed, prediction in zip(actual, predicted)]
    volume = sum(actual)
    return {"mae": fmean(abs(error) for error in errors),
            "wapePct": 100 * sum(abs(error) for error in errors) / volume if volume else None,
            "biasPct": 100 * sum(errors) / volume if volume else None}


SCENARIO_SELECT = """SELECT s.scenarioId,s.name,s.asOfDate,s.horizonDays,s.method,s.adjustmentPct,
    s.applyMarketSignals,s.avgMarketSignalPct,
    s.createdAt,s.eventStart,s.eventEnd,p.skuId,p.skuCode,p.skuName,u.username AS createdByUsername
    FROM PLANNING_SCENARIO s JOIN PRODUCT_SKU p USING(skuId)
    JOIN USER_ACCOUNT u ON s.createdBy=u.userId"""


def forecast_router(db_path, current_user, error):
    router = APIRouter(prefix="/forecast", tags=["Demand forecast"])

    def analyst(user=Depends(current_user)):
        if user.role != PLANNER:
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def evaluator(user=Depends(current_user)):
        if user.role not in (OWNER, PLANNER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    def scenario(db, scenario_id, user_id=None):
        if user_id is None:
            row = db.execute(SCENARIO_SELECT + " WHERE s.scenarioId=?", (scenario_id,)).fetchone()
        else:
            row = db.execute(SCENARIO_SELECT + " WHERE s.scenarioId=? AND s.createdBy=?",
                             (scenario_id, user_id)).fetchone()
        if row is None:
            raise error(404, "NOT_FOUND", "Scenario not found.")
        item = dict(row)
        item['applyMarketSignals'] = bool(item.get('applyMarketSignals'))
        return item

    def unique_name(db, name, user_id, ignored_id=0):
        if db.execute("""SELECT 1 FROM PLANNING_SCENARIO WHERE createdBy=? AND name=? COLLATE NOCASE
            AND scenarioId<>?""", (user_id, name, ignored_id)).fetchone():
            raise error(409, "SCENARIO_NAME_USED", "Scenario name already exists.")

    @router.get("/products", dependencies=[Depends(evaluator)])
    def products(q: Annotated[str, Query(max_length=120)] = "",
                 page: Annotated[int, Query(ge=1, le=100000)] = 1,
                 pageSize: Annotated[int, Query(ge=1, le=1000)] = 500):
        with database(db_path) as db:
            db.execute("BEGIN")
            query = """SELECT p.skuId,p.skuCode,p.skuName,min(h.demandDate) AS firstDate,max(h.demandDate) AS lastDate
                FROM PRODUCT_SKU p LEFT JOIN HISTORICAL_DEMAND h ON h.skuId=p.skuId
                AND h.storeId=(SELECT locationId FROM INVENTORY_LOCATION WHERE code='S01')
                WHERE instr(lower(p.skuCode),lower(?))>0 OR instr(lower(p.skuName),lower(?))>0 GROUP BY p.skuId"""
            params = (q.strip(), q.strip())
            total = db.execute(f"SELECT count(*) FROM ({query})", params).fetchone()[0]
            results = db.execute(query + " ORDER BY p.skuId LIMIT ? OFFSET ?", (*params, pageSize, (page - 1) * pageSize)).fetchall()
            return {"items": [dict(row) for row in results], "total": total, "pageSize": pageSize}

    @router.post("/preview", dependencies=[Depends(analyst)])
    def preview(payload: ForecastInput):
        with database(db_path) as db:
            db.execute("BEGIN")
            result, _ = calculate(db, payload, error)
            return result

    @router.post("/evaluation", dependencies=[Depends(evaluator)])
    def evaluate(payload: EvaluationInput):
        with database(db_path) as db:
            db.execute("BEGIN")
            sku, _, observations = history(db, payload.skuId, error)
        end = max(observations)
        cutoff = end - timedelta(days=payload.testDays)
        test_dates = days_after(cutoff, payload.testDays)
        if any(day not in observations for day in test_dates):
            raise error(422, "INSUFFICIENT_HISTORY", "The evaluation window is incomplete.")
        actual = [observations[day][0] for day in test_dates]
        predicted = {}
        metrics = []
        for method in METHODS:
            series = training_window(observations, cutoff, method, error)
            values = fit(series, method)
            predicted[method] = [values[day.weekday()] for day in test_dates]
            metrics.append({"method": method, **score(actual, predicted[method])})
        best = min(metrics, key=lambda m: (m["wapePct"] if m["wapePct"] is not None else float("inf"), m["mae"]))
        return {"sku": sku, "store": "S01", "trainingEnd": cutoff.isoformat(),
                "firstDate": test_dates[0].isoformat(), "lastDate": end.isoformat(),
                "bestMethod": best["method"], "metrics": metrics,
                "points": [{"date": day.isoformat(), "actualQty": actual[i],
                            "predicted": {method: predicted[method][i] for method in METHODS}}
                           for i, day in enumerate(test_dates)]}


    @router.post("/evaluation/by-category", dependencies=[Depends(evaluator)])
    def evaluate_by_category(payload: CategoryEvaluationInput):
        with database(db_path) as db:
            db.execute("BEGIN")
            store = db.execute("SELECT locationId FROM INVENTORY_LOCATION WHERE code='S01' AND locationType='STORE'").fetchone()
            if not store:
                raise error(422, "NO_HISTORY", "There is no sales history.")
            sku_cats = {
                row["skuId"]: row["categoryName"]
                for row in db.execute("""SELECT p.skuId, c.categoryName FROM PRODUCT_SKU p
                    JOIN PRODUCT_STYLE st USING(styleId) JOIN PRODUCT_CATEGORY c USING(categoryId)
                    WHERE p.isActive=1""")
            }
            all_hist = {}
            for row in db.execute("""SELECT skuId, demandDate, observedSalesQty FROM HISTORICAL_DEMAND
                WHERE storeId=? ORDER BY skuId, demandDate""", (store[0],)):
                all_hist.setdefault(row["skuId"], {})[date.fromisoformat(row["demandDate"])] = (row["observedSalesQty"], "")
        buckets = {}
        global_first = global_last = global_cutoff = None
        for sku_id, obs in all_hist.items():
            cat = sku_cats.get(sku_id)
            if not cat or not obs:
                continue
            end = max(obs)
            cutoff = end - timedelta(days=payload.testDays)
            test_dates = days_after(cutoff, payload.testDays)
            if any(day not in obs for day in test_dates):
                continue
            actual = [obs[day][0] for day in test_dates]
            method_preds = {}
            valid = True
            for method in METHODS:
                count = WINDOWS[method]
                tr_dates = days_after(cutoff - timedelta(days=count), count)
                if any(day not in obs for day in tr_dates):
                    valid = False
                    break
                series = {day: obs[day][0] for day in tr_dates}
                fitted = fit(series, method)
                method_preds[method] = [fitted[day.weekday()] for day in test_dates]
            if not valid:
                continue
            if global_first is None or test_dates[0] < global_first:
                global_first = test_dates[0]
            if global_last is None or end > global_last:
                global_last = end
            if global_cutoff is None or cutoff > global_cutoff:
                global_cutoff = cutoff
            b = buckets.setdefault(cat, {"skuCount": 0, "actual": [], "pred": {m: [] for m in METHODS}})
            b["skuCount"] += 1
            b["actual"].extend(actual)
            for m in METHODS:
                b["pred"][m].extend(method_preds[m])
        if not buckets:
            raise error(422, "INSUFFICIENT_HISTORY", "The evaluation window is incomplete.")
        items = []
        for cat in sorted(buckets):
            b = buckets[cat]
            metrics = [{"method": m, **score(b["actual"], b["pred"][m])} for m in METHODS]
            best = min(metrics, key=lambda m: (m["wapePct"] if m["wapePct"] is not None else float("inf"), m["mae"]))
            items.append({
                "category": cat,
                "skuCount": b["skuCount"],
                "bestMethod": best["method"],
                "metrics": metrics,
            })
        return {
            "store": "S01",
            "testDays": payload.testDays,
            "trainingEnd": global_cutoff.isoformat(),
            "firstDate": global_first.isoformat(),
            "lastDate": global_last.isoformat(),
            "items": items,
        }

    @router.get("/scenarios")
    def scenarios(page: Annotated[int, Query(ge=1, le=100000)] = 1, user=Depends(evaluator)):
        owner_scope = None if user.role == OWNER else user.userId
        with database(db_path) as db:
            db.execute("BEGIN")
            total = db.execute(
                "SELECT count(*) FROM PLANNING_SCENARIO WHERE (? IS NULL OR createdBy=?)",
                (owner_scope, owner_scope),
            ).fetchone()[0]
            rows = db.execute(
                SCENARIO_SELECT + " WHERE (? IS NULL OR s.createdBy=?) ORDER BY s.scenarioId DESC LIMIT 20 OFFSET ?",
                (owner_scope, owner_scope, (page - 1) * 20),
            ).fetchall()
            return {"items": [{**dict(row), "applyMarketSignals": bool(row["applyMarketSignals"])} for row in rows], "total": total, "pageSize": 20}

    @router.get("/scenarios/compare")
    def compare_scenarios(leftId: Annotated[int, Query(ge=1)], rightId: Annotated[int, Query(ge=1)], user=Depends(evaluator)):
        owner_scope = None if user.role == OWNER else user.userId
        def load_full(db, sid):
            summary = scenario(db, sid, owner_scope)
            pts = [{**dict(row), "signalDrivers": json.loads(row["signalDrivers"]) if row["signalDrivers"] else []} for row in db.execute("""SELECT forecastDate AS date,baselineQty,marketSignalPct,signalDrivers,forecastQty
                FROM DEMAND_FORECAST WHERE scenarioId=? ORDER BY forecastDate""", (sid,))]
            return {
                **summary,
                "points": pts,
                "baselineTotal": ceil(sum(pt["baselineQty"] for pt in pts)),
                "forecastTotal": ceil(sum(pt["forecastQty"] for pt in pts)),
            }
        with database(db_path) as db:
            db.execute("BEGIN")
            left = load_full(db, leftId)
            right = load_full(db, rightId)
        return {
            "left": left,
            "right": right,
            "diff": {
                "sameSku": left["skuId"] == right["skuId"],
                "sameMethod": left["method"] == right["method"],
                "horizonDiff": right["horizonDays"] - left["horizonDays"],
                "adjustmentDiff": round(right["adjustmentPct"] - left["adjustmentPct"], 2),
                "baselineTotalDiff": right["baselineTotal"] - left["baselineTotal"],
                "forecastTotalDiff": right["forecastTotal"] - left["forecastTotal"],
            },
        }

    @router.get("/scenarios/{scenario_id}")
    def read_scenario(scenario_id: int, user=Depends(evaluator)):
        owner_scope = None if user.role == OWNER else user.userId
        with database(db_path) as db:
            db.execute("BEGIN")
            summary = scenario(db, scenario_id, owner_scope)
            points = [{**dict(row), "signalDrivers": json.loads(row["signalDrivers"]) if row["signalDrivers"] else []} for row in db.execute("""SELECT forecastDate AS date,baselineQty,marketSignalPct,signalDrivers,forecastQty
                FROM DEMAND_FORECAST WHERE scenarioId=? ORDER BY forecastDate""", (scenario_id,))]
            return {**summary, "points": points,
                    "baselineTotal": ceil(sum(point["baselineQty"] for point in points)),
                    "forecastTotal": ceil(sum(point["forecastQty"] for point in points))}

    @router.post("/scenarios", status_code=201)
    def save_scenario(payload: ScenarioInput, user=Depends(analyst)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            unique_name(db, payload.name, user.userId)
            result, store_id = calculate(db, payload, error)
            stamp = datetime.now(timezone.utc).isoformat(timespec="microseconds")
            case_id = db.execute("""INSERT INTO PLANNING_SCENARIO
                (createdBy,skuId,storeId,name,asOfDate,horizonDays,method,adjustmentPct,eventStart,eventEnd,createdAt,applyMarketSignals,avgMarketSignalPct)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""", (user.userId, payload.skuId, store_id, payload.name, result["asOfDate"],
                payload.horizonDays, payload.method, payload.adjustmentPct,
                payload.eventStart.isoformat() if payload.eventStart else None,
                payload.eventEnd.isoformat() if payload.eventEnd else None, stamp,
                int(payload.applyMarketSignals), result["avgMarketSignalPct"])).lastrowid
            db.executemany(
                "INSERT INTO DEMAND_FORECAST (scenarioId,forecastDate,baselineQty,forecastQty,marketSignalPct,signalDrivers) VALUES (?,?,?,?,?,?)",
                ((case_id, point["date"], point["baselineQty"], point["forecastQty"],
                  point["marketSignalPct"], json.dumps(point["signalDrivers"], ensure_ascii=False)) for point in result["points"]),
            )
            return scenario(db, case_id, user.userId)

    @router.patch("/scenarios/{scenario_id}")
    def rename_scenario(scenario_id: int, payload: ScenarioRename, user=Depends(analyst)):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            scenario(db, scenario_id, user.userId)
            unique_name(db, payload.name, user.userId, scenario_id)
            db.execute("UPDATE PLANNING_SCENARIO SET name=? WHERE scenarioId=?", (payload.name, scenario_id))
            return scenario(db, scenario_id, user.userId)

    return router
