import csv
import io
import json
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from statistics import fmean
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from storage import database

PLANNER = "DEMAND_PLANNER"
OWNER = "STORE_OWNER"
CHANNELS = ("WEATHER", "TREND", "CALENDAR")

# Default sensitivity profiles tailored to the 4 product categories in catalog
CATEGORY_PROFILES = {
    "Outdoor": {
        "WEATHER": {"weight": 0.45, "rainImpactPct": 12.0, "heatImpactPct": -4.0, "trendSensitivity": 0.4, "saleImpactPct": 12.0},
        "TREND": {"weight": 0.30, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.45, "saleImpactPct": 12.0},
        "CALENDAR": {"weight": 0.25, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.4, "saleImpactPct": 12.0},
    },
    "Streetwear": {
        "WEATHER": {"weight": 0.15, "rainImpactPct": -3.0, "heatImpactPct": 2.0, "trendSensitivity": 0.65, "saleImpactPct": 20.0},
        "TREND": {"weight": 0.50, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.65, "saleImpactPct": 20.0},
        "CALENDAR": {"weight": 0.35, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.65, "saleImpactPct": 20.0},
    },
    "GenZ": {
        "WEATHER": {"weight": 0.10, "rainImpactPct": -2.0, "heatImpactPct": 3.0, "trendSensitivity": 0.80, "saleImpactPct": 22.0},
        "TREND": {"weight": 0.55, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.80, "saleImpactPct": 22.0},
        "CALENDAR": {"weight": 0.35, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.80, "saleImpactPct": 22.0},
    },
    "Casual": {
        "WEATHER": {"weight": 0.35, "rainImpactPct": -4.0, "heatImpactPct": 8.0, "trendSensitivity": 0.35, "saleImpactPct": 12.0},
        "TREND": {"weight": 0.30, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.35, "saleImpactPct": 12.0},
        "CALENDAR": {"weight": 0.35, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.35, "saleImpactPct": 12.0},
    },
}

DEFAULT_PROFILE = {
    "WEATHER": {"weight": 0.30, "rainImpactPct": 0.0, "heatImpactPct": 2.0, "trendSensitivity": 0.5, "saleImpactPct": 15.0},
    "TREND": {"weight": 0.40, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.5, "saleImpactPct": 15.0},
    "CALENDAR": {"weight": 0.30, "rainImpactPct": 0.0, "heatImpactPct": 0.0, "trendSensitivity": 0.5, "saleImpactPct": 15.0},
}

OPEN_METEO_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude=10.8231&longitude=106.6297"
    "&daily=temperature_2m_max,precipitation_sum"
    "&timezone=Asia%2FHo_Chi_Minh&past_days=14&forecast_days=16"
)

SAMPLE_CSV_TEMPLATE = """signalDate,channel,targetType,targetCode,rawValue,sourceNote
2026-12-15,TREND,CATEGORY,Streetwear,82,Google Trends VN: ao khoac streetwear
2026-12-16,TREND,CATEGORY,GenZ,90,TikTok trend: phoi do GenZ
2026-12-17,TREND,CATEGORY,Outdoor,74,Google Trends VN: do du lich ngoai troi
2026-12-18,TREND,SKU,SKU-1,88,Flash sale luot tim kiem tang cao
"""


def clamp(value: float, low: float = -30.0, high: float = 50.0) -> float:
    return round(max(low, min(high, value)), 2)


def ensure_default_rules(db):
    cats = db.execute("SELECT categoryId, categoryName FROM PRODUCT_CATEGORY").fetchall()
    for cat in cats:
        profile = CATEGORY_PROFILES.get(cat["categoryName"], DEFAULT_PROFILE)
        for channel, cfg in profile.items():
            db.execute(
                """INSERT OR IGNORE INTO SIGNAL_CATEGORY_RULE
                (categoryId, channel, weight, rainImpactPct, heatImpactPct, trendSensitivity, saleImpactPct, minImpactPct, maxImpactPct)
                VALUES (?, ?, ?, ?, ?, ?, ?, -30, 50)""",
                (
                    cat["categoryId"],
                    channel,
                    cfg["weight"],
                    cfg["rainImpactPct"],
                    cfg["heatImpactPct"],
                    cfg["trendSensitivity"],
                    cfg["saleImpactPct"],
                ),
            )


def _upsert_signal(db, signal_date, channel, scope_type, category_id, sku_id, raw_value, normalized_score, impact_pct, source_note, fetched_at):
    db.execute(
        """INSERT INTO EXTERNAL_DEMAND_SIGNAL
        (signalDate, channel, scopeType, categoryId, skuId, rawValue, normalizedScore, impactPct, sourceNote, fetchedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(signalDate, channel, scopeType, COALESCE(categoryId, 0), COALESCE(skuId, 0))
        DO UPDATE SET
            rawValue = excluded.rawValue,
            normalizedScore = excluded.normalizedScore,
            impactPct = excluded.impactPct,
            sourceNote = excluded.sourceNote,
            fetchedAt = excluded.fetchedAt""",
        (
            signal_date,
            channel,
            scope_type,
            category_id,
            sku_id,
            round(float(raw_value), 2),
            round(float(normalized_score), 2),
            clamp(float(impact_pct)),
            source_note[:240],
            fetched_at,
        ),
    )


def _vn_calendar_event(day: date) -> tuple[float, str]:
    """Return (multiplier_of_sale_impact, label) for Vietnam retail calendar."""
    m, d = day.month, day.day
    if (m, d) == (1, 1):
        return 1.0, "Tết Dương lịch & Double-Day 1/1"
    if (m, d) in ((4, 30), (5, 1)):
        return 0.9, "Lễ 30/4 – 1/5"
    if (m, d) == (9, 2):
        return 0.9, "Lễ Quốc khánh 2/9"
    if (m, d) in ((12, 24), (12, 25)):
        return 0.85, "Giáng sinh"
    if m == d:
        return 1.0, f"Double-Day Sale {d}/{m}"
    # Black Friday: 4th Friday of November
    if m == 11 and day.weekday() == 4 and 22 <= d <= 28:
        return 1.1, "Black Friday"
    if day.weekday() in (5, 6):
        return 0.35, "Cuối tuần"
    return 0.0, ""


def seed_calendar_signals(db, fetched_at: str | None = None) -> int:
    ensure_default_rules(db)
    stamp = fetched_at or datetime.now(timezone.utc).isoformat(timespec="seconds")
    today = datetime.now(timezone(timedelta(hours=7))).date()
    latest_row = db.execute("SELECT max(demandDate) FROM HISTORICAL_DEMAND").fetchone()
    latest_data = date.fromisoformat(latest_row[0]) if latest_row and latest_row[0] else today
    start_day = min(today, latest_data) - timedelta(days=2)
    end_day = max(today, latest_data) + timedelta(days=60)

    rules = db.execute(
        """SELECT r.categoryId, c.categoryName, r.saleImpactPct, r.minImpactPct, r.maxImpactPct
        FROM SIGNAL_CATEGORY_RULE r JOIN PRODUCT_CATEGORY c USING(categoryId)
        WHERE r.channel = 'CALENDAR'"""
    ).fetchall()

    count = 0
    cursor = start_day
    while cursor <= end_day:
        mult, label = _vn_calendar_event(cursor)
        if mult > 0:
            iso = cursor.isoformat()
            for r in rules:
                impact = clamp(r["saleImpactPct"] * mult, r["minImpactPct"], r["maxImpactPct"])
                _upsert_signal(
                    db, iso, "CALENDAR", "CATEGORY", r["categoryId"], None,
                    mult * 100.0, mult * 100.0, impact, label, stamp,
                )
                count += 1
        cursor += timedelta(days=1)
    return count


def _fetch_open_meteo(timeout: int = 8) -> dict:
    req = urllib.request.Request(
        OPEN_METEO_URL,
        headers={"User-Agent": "InventoryDemandApp/1.0 (+https://open-meteo.com)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sync_realtime_signals(db, fetch_weather_fn=_fetch_open_meteo) -> dict:
    ensure_default_rules(db)
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    cal_count = seed_calendar_signals(db, fetched_at=stamp)

    weather_days = 0
    weather_synced = False
    warning = None

    rules = db.execute(
        """SELECT r.categoryId, c.categoryName, r.rainImpactPct, r.heatImpactPct, r.minImpactPct, r.maxImpactPct
        FROM SIGNAL_CATEGORY_RULE r JOIN PRODUCT_CATEGORY c USING(categoryId)
        WHERE r.channel = 'WEATHER'"""
    ).fetchall()

    try:
        payload = fetch_weather_fn()
        daily = payload.get("daily") or {}
        dates = daily.get("time") or []
        temps = daily.get("temperature_2m_max") or []
        rains = daily.get("precipitation_sum") or []

        for iso, tmax, rain in zip(dates, temps, rains):
            if tmax is None and rain is None:
                continue
            t_val = float(tmax or 0.0)
            r_val = float(rain or 0.0)
            day_obj = date.fromisoformat(iso)
            note = f"TP.HCM: {t_val:.1f}°C, mưa {r_val:.1f}mm"

            for r in rules:
                impact = 0.0
                if r_val >= 15.0:
                    impact += r["rainImpactPct"]
                elif r_val >= 5.0:
                    impact += r["rainImpactPct"] * 0.5
                if t_val >= 35.0:
                    impact += r["heatImpactPct"]
                elif r["categoryName"] == "Outdoor" and r_val < 2.0 and t_val <= 33.0 and day_obj.weekday() in (5, 6):
                    impact += 4.0

                impact = clamp(impact, r["minImpactPct"], r["maxImpactPct"])
                norm_score = clamp(50.0 + impact, 0.0, 100.0)
                _upsert_signal(
                    db, iso, "WEATHER", "CATEGORY", r["categoryId"], None,
                    r_val if r_val >= 5.0 else t_val, norm_score, impact, note, stamp,
                )
            weather_days += 1
        weather_synced = weather_days > 0
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError) as exc:
        warning = f"Không thể kết nối Open-Meteo ({exc}); đã cập nhật lịch lễ/sale."

    threshold_row = db.execute("SELECT trendSpikeThreshold FROM PLANNING_SETTING WHERE settingId = 1").fetchone()
    threshold = float(threshold_row["trendSpikeThreshold"]) if (threshold_row and threshold_row["trendSpikeThreshold"] is not None) else 20.0
    spikes = db.execute(
        "SELECT count(*) FROM EXTERNAL_DEMAND_SIGNAL WHERE abs(impactPct) >= ?",
        (threshold,),
    ).fetchone()[0]
    total = db.execute("SELECT count(*) FROM EXTERNAL_DEMAND_SIGNAL").fetchone()[0]

    return {
        "weatherSynced": weather_synced,
        "weatherSource": "Open-Meteo (TP.HCM)",
        "weatherDays": weather_days,
        "calendarSignals": cal_count,
        "totalSignals": total,
        "spikeCount": spikes,
        "spikeThreshold": threshold,
        "lastSyncedAt": stamp,
        "warning": warning,
    }


def import_signals_csv(db, csv_text: str) -> dict:
    ensure_default_rules(db)
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    required = {"signalDate", "channel", "targetType", "targetCode", "rawValue"}
    if not reader.fieldnames or not required.issubset({f.strip() for f in reader.fieldnames}):
        return {
            "imported": 0,
            "errors": [{"row": 1, "message": "CSV phải có các cột: signalDate, channel, targetType, targetCode, rawValue (tùy chọn: sourceNote, impactPct)."}],
        }

    cats = {r["categoryName"].casefold(): r["categoryId"] for r in db.execute("SELECT categoryId, categoryName FROM PRODUCT_CATEGORY")}
    skus = {
        r["skuCode"].casefold(): (r["skuId"], r["categoryId"])
        for r in db.execute("""SELECT p.skuId, p.skuCode, st.categoryId
            FROM PRODUCT_SKU p JOIN PRODUCT_STYLE st USING(styleId)""")
    }
    sens_map = {
        (r["categoryId"], r["channel"]): (r["trendSensitivity"], r["minImpactPct"], r["maxImpactPct"])
        for r in db.execute("SELECT categoryId, channel, trendSensitivity, minImpactPct, maxImpactPct FROM SIGNAL_CATEGORY_RULE")
    }

    imported = 0
    errors = []
    for idx, raw_row in enumerate(reader, start=2):
        row = {k.strip(): (v.strip() if v is not None else "") for k, v in raw_row.items() if k is not None}
        if not any(row.values()):
            continue
        try:
            sig_date = date.fromisoformat(row["signalDate"]).isoformat()
        except ValueError:
            errors.append({"row": idx, "message": f"Ngày không hợp lệ: '{row.get('signalDate', '')}' (cần YYYY-MM-DD)."})
            continue

        channel = row["channel"].upper()
        if channel not in CHANNELS:
            errors.append({"row": idx, "message": f"Kênh không hợp lệ: '{channel}' (chọn WEATHER, TREND hoặc CALENDAR)."})
            continue

        target_type = row["targetType"].upper()
        target_code = row["targetCode"]
        category_id = None
        sku_id = None
        if target_type == "CATEGORY":
            category_id = cats.get(target_code.casefold())
            if category_id is None:
                errors.append({"row": idx, "message": f"Không tìm thấy danh mục '{target_code}'."})
                continue
        elif target_type == "SKU":
            found = skus.get(target_code.casefold())
            if found is None:
                errors.append({"row": idx, "message": f"Không tìm thấy mã SKU '{target_code}'."})
                continue
            sku_id, category_id = found
        else:
            errors.append({"row": idx, "message": f"targetType phải là CATEGORY hoặc SKU (nhận '{target_type}')."})
            continue

        try:
            raw_val = float(row["rawValue"])
        except ValueError:
            errors.append({"row": idx, "message": f"rawValue phải là số (nhận '{row.get('rawValue', '')}')."})
            continue

        sens, lo, hi = sens_map.get((category_id, channel), (0.5, -30.0, 50.0))
        if row.get("impactPct"):
            try:
                impact_pct = clamp(float(row["impactPct"]), lo, hi)
            except ValueError:
                errors.append({"row": idx, "message": f"impactPct phải là số (nhận '{row['impactPct']}')."})
                continue
        else:
            # Normalize 0-100 index against baseline 50 (e.g. Google Trends / Social score)
            impact_pct = clamp(((raw_val - 50.0) / 50.0) * 100.0 * sens, lo, hi)

        norm_score = clamp(raw_val, 0.0, 100.0)
        note = row.get("sourceNote") or f"CSV {channel} ({raw_val:g})"
        _upsert_signal(
            db, sig_date, channel, target_type, category_id if target_type == "CATEGORY" else None, sku_id,
            raw_val, norm_score, impact_pct, note, stamp,
        )
        imported += 1

    return {"imported": imported, "errors": errors[:50]}


def compute_sku_daily_signals(db, sku_id: int, dates: list[date]) -> dict[str, dict]:
    """Compute weighted, clamped daily market signal % and driver notes for a SKU."""
    if not dates:
        return {}
    ensure_default_rules(db)
    cat_row = db.execute(
        """SELECT st.categoryId, c.categoryName FROM PRODUCT_SKU p
        JOIN PRODUCT_STYLE st USING(styleId) JOIN PRODUCT_CATEGORY c USING(categoryId)
        WHERE p.skuId = ?""",
        (sku_id,),
    ).fetchone()
    if not cat_row:
        return {}
    cat_id = cat_row["categoryId"]

    weights = {
        r["channel"]: (float(r["weight"]), float(r["minImpactPct"]), float(r["maxImpactPct"]))
        for r in db.execute(
            "SELECT channel, weight, minImpactPct, maxImpactPct FROM SIGNAL_CATEGORY_RULE WHERE categoryId = ?",
            (cat_id,),
        )
    }
    start_iso = min(dates).isoformat()
    end_iso = max(dates).isoformat()
    rows = db.execute(
        """SELECT signalDate, channel, scopeType, impactPct, sourceNote
        FROM EXTERNAL_DEMAND_SIGNAL
        WHERE signalDate BETWEEN ? AND ?
          AND ((scopeType = 'SKU' AND skuId = ?) OR (scopeType = 'CATEGORY' AND categoryId = ?))""",
        (start_iso, end_iso, sku_id, cat_id),
    ).fetchall()

    # SKU-level overrides Category-level for the same (date, channel)
    by_day_chan: dict[tuple[str, str], dict] = {}
    for r in rows:
        key = (r["signalDate"], r["channel"])
        existing = by_day_chan.get(key)
        if existing is None or (existing["scopeType"] == "CATEGORY" and r["scopeType"] == "SKU"):
            by_day_chan[key] = dict(r)

    result: dict[str, dict] = {}
    for day in dates:
        iso = day.isoformat()
        drivers = []
        weighted_sum = 0.0
        for ch in CHANNELS:
            item = by_day_chan.get((iso, ch))
            if not item:
                continue
            w, _, _ = weights.get(ch, (0.33, -30.0, 50.0))
            imp = float(item["impactPct"])
            if abs(imp) < 0.01:
                continue
            weighted_sum += imp * w
            drivers.append({
                "channel": ch,
                "impactPct": round(imp, 2),
                "weightedPct": round(imp * w, 2),
                "note": item["sourceNote"],
            })
        result[iso] = {
            "impactPct": clamp(weighted_sum, -30.0, 50.0),
            "drivers": drivers,
        }
    return result


class CsvImportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    csvText: Annotated[str, Field(min_length=1, max_length=2_000_000)]


def signals_router(db_path, current_user, error):
    router = APIRouter(prefix="/signals", tags=["Market signals"])

    def allowed(user=Depends(current_user)):
        if user.role not in (OWNER, PLANNER):
            raise error(403, "FORBIDDEN", "Access denied.")
        return user

    @router.get("/status", dependencies=[Depends(allowed)])
    def status():
        with database(db_path) as db:
            db.execute("BEGIN")
            ensure_default_rules(db)
            counts = {
                r["channel"]: r["cnt"]
                for r in db.execute("SELECT channel, count(*) AS cnt FROM EXTERNAL_DEMAND_SIGNAL GROUP BY channel")
            }
            last_row = db.execute("SELECT max(fetchedAt) AS lastAt, min(signalDate) AS minDate, max(signalDate) AS maxDate FROM EXTERNAL_DEMAND_SIGNAL").fetchone()
            threshold_row = db.execute("SELECT trendSpikeThreshold FROM PLANNING_SETTING WHERE settingId = 1").fetchone()
            threshold = float(threshold_row["trendSpikeThreshold"]) if (threshold_row and threshold_row["trendSpikeThreshold"] is not None) else 20.0
            spikes = db.execute("SELECT count(*) FROM EXTERNAL_DEMAND_SIGNAL WHERE abs(impactPct) >= ?", (threshold,)).fetchone()[0]
            return {
                "totalSignals": sum(counts.values()),
                "byChannel": {"WEATHER": counts.get("WEATHER", 0), "TREND": counts.get("TREND", 0), "CALENDAR": counts.get("CALENDAR", 0)},
                "lastSyncedAt": last_row["lastAt"],
                "minDate": last_row["minDate"],
                "maxDate": last_row["maxDate"],
                "spikeCount": spikes,
                "spikeThreshold": threshold,
                "sampleCsv": SAMPLE_CSV_TEMPLATE,
            }

    @router.get("", dependencies=[Depends(allowed)])
    def list_signals(
        channel: Literal["WEATHER", "TREND", "CALENDAR"] | None = None,
        fromDate: date | None = None,
        toDate: date | None = None,
        limit: Annotated[int, Query(ge=1, le=200)] = 50,
    ):
        with database(db_path) as db:
            db.execute("BEGIN")
            clauses = ["1=1"]
            params: list = []
            if channel:
                clauses.append("s.channel = ?")
                params.append(channel)
            if fromDate:
                clauses.append("s.signalDate >= ?")
                params.append(fromDate.isoformat())
            if toDate:
                clauses.append("s.signalDate <= ?")
                params.append(toDate.isoformat())
            sql = f"""SELECT s.signalId, s.signalDate, s.channel, s.scopeType,
                c.categoryName, p.skuCode, s.rawValue, s.normalizedScore, s.impactPct, s.sourceNote, s.fetchedAt
                FROM EXTERNAL_DEMAND_SIGNAL s
                LEFT JOIN PRODUCT_CATEGORY c ON s.categoryId = c.categoryId
                LEFT JOIN PRODUCT_SKU p ON s.skuId = p.skuId
                WHERE {' AND '.join(clauses)}
                ORDER BY s.signalDate DESC, abs(s.impactPct) DESC
                LIMIT ?"""
            rows = db.execute(sql, (*params, limit)).fetchall()
            return {"items": [dict(r) for r in rows]}

    @router.post("/sync", dependencies=[Depends(allowed)])
    def sync():
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            return sync_realtime_signals(db)

    @router.post("/import-csv", dependencies=[Depends(allowed)])
    def import_csv(payload: CsvImportInput):
        with database(db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            return import_signals_csv(db, payload.csvText)

    return router
