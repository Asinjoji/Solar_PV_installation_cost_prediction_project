"""Prediction service wrapping the existing trained NYSERDA solar PV cost pipelines.

Reuses the saved scikit-learn Pipeline artifacts in `reference_project/models/`
without retraining or altering them. Preprocessing steps mirror
`reference_project/notebooks/02_data_cleaning_preprocessing.ipynb`.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
MODELS_DIR = PROJECT_ROOT / "reference_project" / "models"
DATA_DIR = BASE_DIR / "data"

# Exact regex normalization maps from notebook 02_data_cleaning_preprocessing.ipynb (Cell 8)
INVERTER_MAP = [
    (re.compile(r"^ENPHASE"), "ENPHASE ENERGY"),
    (re.compile(r"^SOLAREDGE"), "SOLAREDGE TECHNOLOGIES"),
    (re.compile(r"^SMA\b"), "SMA"),
    (re.compile(r"^FRONIUS"), "FRONIUS"),
    (re.compile(r"^TESLA"), "TESLA"),
    (re.compile(r"^SUNPOWER"), "SUNPOWER"),
    (re.compile(r"^ALTENERGY"), "ALTENERGY POWER SYSTEM"),
    (re.compile(r"^(?:NINGBO )?GINLONG"), "GINLONG"),
    (re.compile(r"SOLECTRIA"), "YASKAWA SOLECTRIA"),
]

MODULE_MAP = [
    (re.compile(r"^(?:HANWHA ?)?Q[ .-]?CELLS|^HANWHA"), "HANWHA Q CELLS"),
    (re.compile(r"^SUNPOWER"), "SUNPOWER"),
    (re.compile(r"^TRINA"), "TRINA SOLAR"),
    (re.compile(r"^LG "), "LG ELECTRONICS"),
    (re.compile(r"^REC (?:SOLAR|GROUP)"), "REC"),
    (re.compile(r"^(?:CANADIAN S|CSI SOLAR)"), "CANADIAN SOLAR"),
    (re.compile(r"^JINKO"), "JINKO SOLAR"),
    (re.compile(r"^SILFAB"), "SILFAB"),
    (re.compile(r"^YINGLI"), "YINGLI"),
    (re.compile(r"^(?:HD )?HYUNDAI"), "HYUNDAI"),
]

CONTRACTOR_MAP = [
    (re.compile(r"^VIVINT SOLAR"), "VIVINT SOLAR"),
    (re.compile(r"^SOLAR LIBERTY"), "SOLAR LIBERTY"),
    (re.compile(r"^TRINITY SOLAR"), "TRINITY SOLAR"),
    (re.compile(r"^(?:NY STATE SOLAR \(DBA FOR NYSS|NYSS LLC)"), "NYSS LLC"),
]

FEATURE_ORDER = [
    "log_kw",
    "total_inverter_quantity",
    "total_pv_module_quantity",
    "application_year",
    "sector",
    "purchase_type",
    "county",
    "electric_utility",
    "program_type",
    "contractor",
    "primary_inverter_manufacturer",
    "primary_pv_module_manufacturer",
    "community_distributed_generation",
]

MODEL_SPECS = {
    "random_forest": {
        "file": "random_forest.joblib",
        "label": "Random Forest",
        "median_pct_error": 8.68,
        "r2_log": 0.927,
        "mae_dollars": 11842.29,
        "is_primary": True,
    },
}


def _clean_text(value: Any, pattern_map: list[tuple[re.Pattern[str], str]] | None = None) -> Any:
    """Strip, uppercase, convert blank/'UNKNOWN'/'MISSING' sentinels to NaN, and merge brand aliases."""
    if value is None:
        return np.nan
    s = str(value).strip().upper()
    if not s or s in {"UNKNOWN", "MISSING", "NOT SPECIFIED", "OTHER", "N/A", "NONE"}:
        return np.nan
    if pattern_map:
        for pat, canonical in pattern_map:
            if pat.search(s):
                return canonical
    return s


def _parse_optional_positive_float(value: Any, field_name: str, max_val: float | None = None) -> float:
    """Parse an optional numeric count where blank or 0 becomes NaN (matching notebook 02)."""
    if value is None or str(value).strip() == "":
        return float("nan")
    try:
        num = float(str(value).replace(",", "").strip())
    except ValueError as exc:
        raise ValueError(f"{field_name} must be a valid number.") from exc
    if not math.isfinite(num):
        raise ValueError(f"{field_name} must be a finite number.")
    if num < 0:
        raise ValueError(f"{field_name} cannot be negative.")
    if max_val is not None and num > max_val:
        raise ValueError(f"{field_name} must be at most {max_val:,.0f}.")
    if num == 0:
        return float("nan")
    return num


class SolarCostPredictor:
    """Loads existing trained joblib pipelines once and serves validated predictions."""

    def __init__(self, models_dir: Path = MODELS_DIR) -> None:
        self.models_dir = models_dir
        self.models: dict[str, Any] = {}
        self.load_errors: dict[str, str] = {}
        self.metadata = json.loads((DATA_DIR / "metadata.json").read_text(encoding="utf-8"))
        self._load_models()

    def _load_models(self) -> None:
        for key, spec in MODEL_SPECS.items():
            path = self.models_dir / spec["file"]
            if not path.exists():
                self.load_errors[key] = f"Model file missing: {path}"
                continue
            try:
                pipeline = joblib.load(path)
                # Override n_jobs in memory for fast single-row Flask inference and no joblib warning flood
                estimator = getattr(pipeline, "named_steps", {}).get("model")
                if estimator is not None and hasattr(estimator, "n_jobs"):
                    estimator.n_jobs = 1
                self.models[key] = pipeline
            except Exception as exc:  # pragma: no cover - surfaced via /api/health
                self.load_errors[key] = str(exc)

    @property
    def primary_loaded(self) -> bool:
        return "random_forest" in self.models

    def status(self) -> dict[str, Any]:
        return {
            "primary_model": "random_forest",
            "primary_loaded": self.primary_loaded,
            "loaded_models": list(self.models.keys()),
            "load_errors": self.load_errors,
            "models_dir": str(self.models_dir),
        }

    def prepare_input(self, payload: dict[str, Any]) -> tuple[pd.DataFrame, dict[str, Any], list[str]]:
        """Validate raw JSON payload and return (model_df, clean_summary, warnings)."""
        warnings_list: list[str] = []

        # Required: system capacity in kW DC
        raw_kw = payload.get("kw_dc")
        if raw_kw is None or str(raw_kw).strip() == "":
            raise ValueError("System capacity (kW DC) is required.")
        try:
            kw_dc = float(str(raw_kw).replace(",", "").strip())
        except ValueError as exc:
            raise ValueError("System capacity (kW DC) must be a valid number.") from exc
        if not math.isfinite(kw_dc):
            raise ValueError("System capacity (kW DC) must be a finite number.")
        if kw_dc <= 0:
            raise ValueError("System capacity (kW DC) must be greater than 0.")
        if kw_dc > 25000:
            raise ValueError("System capacity must be 25,000 kW DC or less.")

        if kw_dc < 0.25 or kw_dc > 8310.96:
            warnings_list.append(
                f"System capacity ({kw_dc:,.2f} kW) is outside the training range (0.25–8,311 kW DC)."
            )

        # Optional: application_year (defaults to 2026 or user entry)
        raw_year = payload.get("application_year")
        if raw_year is None or str(raw_year).strip() == "":
            application_year = 2026
            warnings_list.append("Application year was omitted; defaulted to 2026.")
        else:
            try:
                application_year = int(str(raw_year).strip())
            except ValueError as exc:
                raise ValueError("Application year must be a whole number (e.g. 2025).") from exc
            if application_year < 1995 or application_year > 2035:
                raise ValueError("Application year must be between 1995 and 2035.")
            if application_year < 2000 or application_year > 2026:
                warnings_list.append(
                    f"Application year {application_year} is outside the historical NYSERDA range (2000–2026)."
                )

        inv_qty = _parse_optional_positive_float(payload.get("total_inverter_quantity"), "Inverter quantity", 15000)
        mod_qty = _parse_optional_positive_float(payload.get("total_pv_module_quantity"), "PV module quantity", 60000)

        # Categoricals (exact uppercase normalization + regex brand merging)
        sector = _clean_text(payload.get("sector"))
        purchase_type = _clean_text(payload.get("purchase_type"))
        county = _clean_text(payload.get("county"))
        electric_utility = _clean_text(payload.get("electric_utility"))
        program_type = _clean_text(payload.get("program_type"))
        contractor = _clean_text(payload.get("contractor"), CONTRACTOR_MAP)
        inverter_mfr = _clean_text(payload.get("primary_inverter_manufacturer"), INVERTER_MAP)
        module_mfr = _clean_text(payload.get("primary_pv_module_manufacturer"), MODULE_MAP)
        cdg = _clean_text(payload.get("community_distributed_generation"))

        if pd.isna(sector):
            raise ValueError("Sector is required (Residential or Non-Residential).")
        if pd.isna(county):
            raise ValueError("County is required.")
        if pd.isna(electric_utility):
            raise ValueError("Electric utility is required.")
        if pd.isna(program_type):
            program_type = "RESIDENTIAL/SMALL COMMERCIAL"
        if pd.isna(cdg):
            cdg = "NO"

        # Build exact 13-column DataFrame matching feature_names_in_
        row = {
            "log_kw": float(np.log1p(kw_dc)),
            "total_inverter_quantity": inv_qty,
            "total_pv_module_quantity": mod_qty,
            "application_year": np.int32(application_year),
            "sector": sector,
            "purchase_type": purchase_type,
            "county": county,
            "electric_utility": electric_utility,
            "program_type": program_type,
            "contractor": contractor,
            "primary_inverter_manufacturer": inverter_mfr,
            "primary_pv_module_manufacturer": module_mfr,
            "community_distributed_generation": cdg,
        }
        df = pd.DataFrame([row], columns=FEATURE_ORDER)
        for cat_col in FEATURE_ORDER[4:]:
            df[cat_col] = df[cat_col].astype(object)

        # Clean summary for display & SQLite history storage
        clean_summary = {
            "kw_dc": round(kw_dc, 2),
            "application_year": application_year,
            "total_inverter_quantity": None if np.isnan(inv_qty) else int(round(inv_qty)),
            "total_pv_module_quantity": None if np.isnan(mod_qty) else int(round(mod_qty)),
            "sector": str(sector).title(),
            "purchase_type": "Not Specified" if pd.isna(purchase_type) else str(purchase_type).title(),
            "county": str(county).title(),
            "electric_utility": str(electric_utility).title(),
            "program_type": str(program_type).title(),
            "contractor": "Not Specified" if pd.isna(contractor) else str(contractor).title(),
            "primary_inverter_manufacturer": "Not Specified" if pd.isna(inverter_mfr) else str(inverter_mfr).title(),
            "primary_pv_module_manufacturer": "Not Specified" if pd.isna(module_mfr) else str(module_mfr).title(),
            "community_distributed_generation": str(cdg).title(),
        }

        if np.isnan(inv_qty):
            warnings_list.append("Inverter quantity left blank — imputed using training median (2).")
        if np.isnan(mod_qty):
            warnings_list.append("Module quantity left blank — imputed using training median (23).")

        return df, clean_summary, warnings_list

    def predict(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.primary_loaded:
            raise RuntimeError(
                "Primary trained model (random_forest.joblib) is not loaded. "
                + self.load_errors.get("random_forest", "")
            )

        df, clean_summary, warnings_list = self.prepare_input(payload)
        kw_dc = clean_summary["kw_dc"]

        rf_model = self.models["random_forest"]
        pred_log = float(rf_model.predict(df)[0])
        predicted_cost = float(np.expm1(pred_log))
        cost_per_watt = predicted_cost / (kw_dc * 1000.0)

        spec = MODEL_SPECS["random_forest"]
        band = spec["median_pct_error"] / 100.0
        typical_low = predicted_cost * (1.0 - band)
        typical_high = predicted_cost * (1.0 + band)

        return {
            "model_key": "random_forest",
            "model_name": spec["label"],
            "predicted_cost": round(predicted_cost, 2),
            "cost_per_watt": round(cost_per_watt, 2),
            "predicted_log_cost": round(pred_log, 4),
            "typical_range_low": round(typical_low, 2),
            "typical_range_high": round(typical_high, 2),
            "median_pct_error": spec["median_pct_error"],
            "inputs": clean_summary,
            "warnings": warnings_list,
        }
