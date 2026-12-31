"""Flask web application for Solar PV Installation Cost Prediction.

Serves the multi-page dashboard UI, dataset analytics computed from the real
NYSERDA cleaned dataset (`solar_clean.csv`), live cost predictions via the
existing trained `random_forest.joblib` pipeline, and persistent SQLite
prediction history.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from flask import Flask, Response, jsonify, render_template, request

from predictor import SolarCostPredictor

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "history.db"

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False

# Load precomputed real analytics and dropdown metadata
ANALYTICS: dict[str, Any] = json.loads((DATA_DIR / "analytics.json").read_text(encoding="utf-8"))
METADATA: dict[str, Any] = json.loads((DATA_DIR / "metadata.json").read_text(encoding="utf-8"))
COUNTY_ANALYTICS: dict[str, Any] = json.loads((DATA_DIR / "county_analytics.json").read_text(encoding="utf-8"))

# Load trained joblib pipelines once at startup
PREDICTOR = SolarCostPredictor()


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with _get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                model_name TEXT NOT NULL,
                kw_dc REAL NOT NULL,
                application_year INTEGER NOT NULL,
                sector TEXT NOT NULL,
                purchase_type TEXT NOT NULL,
                county TEXT NOT NULL,
                electric_utility TEXT NOT NULL,
                program_type TEXT NOT NULL,
                contractor TEXT NOT NULL,
                inverter_mfr TEXT NOT NULL,
                module_mfr TEXT NOT NULL,
                inverter_qty INTEGER,
                module_qty INTEGER,
                cdg TEXT NOT NULL,
                predicted_cost REAL NOT NULL,
                cost_per_watt REAL NOT NULL,
                predicted_log_cost REAL NOT NULL,
                typical_low REAL NOT NULL,
                typical_high REAL NOT NULL
            )
            """
        )
        conn.commit()


def _save_prediction(result: dict[str, Any]) -> dict[str, Any]:
    inp = result["inputs"]
    ts = datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M")
    with _get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO predictions (
                created_at, model_name, kw_dc, application_year, sector, purchase_type,
                county, electric_utility, program_type, contractor, inverter_mfr,
                module_mfr, inverter_qty, module_qty, cdg, predicted_cost,
                cost_per_watt, predicted_log_cost, typical_low, typical_high
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts,
                result["model_name"],
                inp["kw_dc"],
                inp["application_year"],
                inp["sector"],
                inp["purchase_type"],
                inp["county"],
                inp["electric_utility"],
                inp["program_type"],
                inp["contractor"],
                inp["primary_inverter_manufacturer"],
                inp["primary_pv_module_manufacturer"],
                inp["total_inverter_quantity"],
                inp["total_pv_module_quantity"],
                inp["community_distributed_generation"],
                result["predicted_cost"],
                result["cost_per_watt"],
                result["predicted_log_cost"],
                result["typical_range_low"],
                result["typical_range_high"],
            ),
        )
        conn.commit()
        new_id = cur.lastrowid
    result["id"] = new_id
    result["created_at"] = ts
    return result


def _fetch_latest_prediction() -> dict[str, Any] | None:
    with _get_db() as conn:
        row = conn.execute(
            "SELECT * FROM predictions ORDER BY id DESC LIMIT 1"
        ).fetchone()
    return dict(row) if row else None


def _fetch_history(limit: int = 200) -> list[dict[str, Any]]:
    with _get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM predictions ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def _history_count() -> int:
    with _get_db() as conn:
        return int(conn.execute("SELECT COUNT(*) FROM predictions").fetchone()[0])


_init_db()


# ---------------------------------------------------------------------------
# Template helpers
# ---------------------------------------------------------------------------
@app.context_processor
def inject_globals() -> dict[str, Any]:
    return {
        "model_status": PREDICTOR.status(),
        "dataset_summary": ANALYTICS["summary"],
        "history_count": _history_count(),
    }


# ---------------------------------------------------------------------------
# HTML Page Routes
# ---------------------------------------------------------------------------
@app.route("/")
def dashboard() -> str:
    recent = _fetch_history(limit=2)
    latest = recent[0] if len(recent) >= 1 else None
    previous = recent[1] if len(recent) >= 2 else None
    return render_template(
        "dashboard.html",
        active_page="dashboard",
        page_title="Dashboard",
        latest_prediction=latest,
        previous_prediction=previous,
        summary=ANALYTICS["summary"],
        rf_metrics=ANALYTICS["model_metrics"][0],
        top_counties=ANALYTICS["top_counties"][:6],
        sectors=ANALYTICS["sectors"],
    )


@app.route("/predict")
def predict_page() -> str:
    return render_template(
        "predict.html",
        active_page="predict",
        page_title="Cost Prediction",
        options=METADATA["options"],
        ranges=METADATA["numeric_ranges"],
        summary=ANALYTICS["summary"],
        latest_prediction=_fetch_latest_prediction(),
    )


@app.route("/analytics")
def analytics_page() -> str:
    return render_template(
        "analytics.html",
        active_page="analytics",
        page_title="Data Analytics",
        summary=ANALYTICS["summary"],
        sectors=ANALYTICS["sectors"],
        purchase_types=ANALYTICS["purchase_types"],
        utilities=ANALYTICS["utilities"],
        top_counties=ANALYTICS["top_counties"],
        top_equipment=ANALYTICS["top_equipment"],
        rf_metrics=ANALYTICS["model_metrics"][0],
    )


@app.route("/history")
def history_page() -> str:
    records = _fetch_history(limit=500)
    return render_template(
        "history.html",
        active_page="history",
        page_title="Prediction History",
        records=records,
    )


@app.route("/about")
def about_page() -> str:
    return render_template(
        "about.html",
        active_page="about",
        page_title="About Project",
        summary=ANALYTICS["summary"],
        rf_metrics=ANALYTICS["model_metrics"][0],
        feature_importance=ANALYTICS["feature_importance"],
    )


# ---------------------------------------------------------------------------
# REST API Endpoints
# ---------------------------------------------------------------------------
@app.route("/api/health")
def api_health() -> Response:
    status = PREDICTOR.status()
    code = 200 if status["primary_loaded"] else 503
    return jsonify({
        "status": "ok" if status["primary_loaded"] else "degraded",
        "model": status,
        "predictions_stored": _history_count(),
    }), code


@app.route("/api/analytics")
def api_analytics() -> Response:
    return jsonify(ANALYTICS)


@app.route("/api/county/<county_name>")
def api_county(county_name: str) -> Response:
    key = county_name.strip().upper()
    data = COUNTY_ANALYTICS.get(key)
    if not data:
        return jsonify({"error": f"No precomputed analytics for county '{county_name}'."}), 404
    return jsonify(data)


@app.route("/api/options")
def api_options() -> Response:
    return jsonify(METADATA)


@app.route("/api/predict", methods=["POST"])
def api_predict() -> Response:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON request body."}), 400

    try:
        result = PREDICTOR.predict(payload)
        result = _save_prediction(result)
        return jsonify(result), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503
    except Exception:
        app.logger.exception("Unexpected error during prediction")
        return jsonify({"error": "An unexpected error occurred while generating the prediction."}), 500


@app.route("/api/history", methods=["GET"])
def api_history() -> Response:
    return jsonify({"records": _fetch_history(limit=500)})


@app.route("/api/history/<int:record_id>", methods=["DELETE"])
def api_delete_history(record_id: int) -> Response:
    with _get_db() as conn:
        cur = conn.execute("DELETE FROM predictions WHERE id = ?", (record_id,))
        conn.commit()
    if cur.rowcount == 0:
        return jsonify({"error": "Prediction record not found."}), 404
    return jsonify({"deleted": record_id, "remaining": _history_count()})


@app.route("/api/history/clear", methods=["POST"])
def api_clear_history() -> Response:
    with _get_db() as conn:
        conn.execute("DELETE FROM predictions")
        conn.commit()
    return jsonify({"cleared": True, "remaining": 0})


@app.route("/api/history/export")
def api_export_history() -> Response:
    rows = _fetch_history(limit=2000)
    buf = io.StringIO()
    cols = [
        "id", "created_at", "model_name", "kw_dc", "application_year", "sector",
        "purchase_type", "county", "electric_utility", "program_type", "contractor",
        "inverter_mfr", "module_mfr", "inverter_qty", "module_qty", "cdg",
        "predicted_cost", "cost_per_watt", "typical_low", "typical_high",
    ]
    writer = csv.DictWriter(buf, fieldnames=cols)
    writer.writeheader()
    for r in rows:
        writer.writerow({c: r.get(c, "") for c in cols})

    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=solar_pv_prediction_history.csv"},
    )


@app.errorhandler(404)
def not_found(_err: Any) -> tuple[str, int]:
    return render_template("about.html", active_page="", page_title="Not Found",
                           summary=ANALYTICS["summary"], rf_metrics=ANALYTICS["model_metrics"][0],
                           feature_importance=ANALYTICS["feature_importance"],
                           not_found_error=True), 404


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
