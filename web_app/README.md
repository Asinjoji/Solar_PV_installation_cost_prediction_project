# Solar PV Installation Cost Prediction — Web Application

A Flask web application serving interactive solar PV installation cost predictions, historical dataset analytics, persistent prediction history, and model evaluation benchmarks built directly on the existing NYSERDA machine learning project in `../reference_project/`.

## Project Structure

```text
Solar_PV_Cost_/
├── reference_project/             # Original untouched notebooks, dataset, reports, and models
│   ├── data/processed/
│   ├── models/
│   │   └── random_forest.joblib   # Trained Random Forest pipeline (Test R² = 0.927)
│   └── reports/
└── web_app/
    ├── app.py                     # Flask routes, REST API, SQLite history storage
    ├── predictor.py               # Exact notebook-02 preprocessing + pipeline inference
    ├── data/
    │   ├── analytics.json         # Real metrics precomputed from solar_clean.csv (185,405 rows)
    │   ├── metadata.json          # Valid categorical options & training ranges
    │   └── history.db             # Created automatically on first run
    ├── static/
    │   ├── css/styles.css         # Custom responsive design system (no frontend frameworks)
    │   ├── images/solar-array.jpg # Solar PV array photography
    │   └── js/
    │       ├── vendor/chart.umd.min.js  # Bundled Chart.js 4.4.7 (works offline)
    │       ├── main.js
    │       ├── dashboard.js
    │       ├── predict.js
    │       ├── analytics.js
    │       └── history.js
    ├── templates/
    │   ├── base.html
    │   ├── dashboard.html
    │   ├── predict.html
    │   ├── analytics.html
    │   ├── history.html
    │   └── about.html
    ├── requirements.txt
    └── README.md
```

## Key Features

- **Dashboard (`/`)**: Cost-per-watt benchmark gauge, interactive yearly trend chart (`$/W`, average cost, volume), dataset KPIs, NYSERDA snapshot, leading counties, cost distribution, capacity vs. cost scatter plot, sector comparison, and aggregated Random Forest feature importance.
- **Cost Prediction (`/predict`)**: Validated 13-feature form feeding the trained `random_forest.joblib` pipeline with exact `log1p` / uppercase / regex brand normalization.
- **Data Analytics (`/analytics`)**: Deep exploration of the 185,405 cleaned NYSERDA projects (2000–2026) including yearly volume vs. unit price, economies of scale by size band, Spearman feature correlations, purchase type pricing, top 15 New York counties, and full model evaluation table.
- **Prediction History (`/history`)**: SQLite-backed history table with live search filtering, row deletion, clear-all, and CSV export (`/api/history/export`).
- **About Project (`/about`)**: Methodology, preprocessing workflow, dataset summary, feature importances, and evaluation results.

## Prerequisites

- Python **3.15** (or matching environment with the pinned versions in `requirements.txt` so `joblib` unpickles the trained scikit-learn pipelines cleanly without version mismatch warnings).
- The trained model files present in `../reference_project/models/*.joblib`. (Note: GitHub's `.gitignore` excludes `models/*.joblib`, so keep the local model directory intact when running.)

## Installation & Running Locally

```powershell
cd web_app
# Install dependencies (if not already installed in your Python environment)
C:\Users\asinj\AppData\Local\Python\pythoncore-3.15-64\python.exe -m pip install -r requirements.txt

# Start the Flask server
C:\Users\asinj\AppData\Local\Python\pythoncore-3.15-64\python.exe app.py
```

Open **http://127.0.0.1:5000** in your browser.

*(Startup takes ~10–15 seconds because `random_forest.joblib` (~323 MB) is loaded once into memory and reused across requests.)*

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Model load status and stored prediction count |
| `GET` | `/api/analytics` | Real precomputed dataset & model evaluation JSON |
| `GET` | `/api/options` | Valid dropdown options & training ranges |
| `POST` | `/api/predict` | Run installation cost prediction using the trained Random Forest pipeline |
| `GET` | `/api/history` | List saved predictions |
| `DELETE` | `/api/history/<id>` | Delete a saved prediction |
| `POST` | `/api/history/clear` | Clear all saved predictions |
| `GET` | `/api/history/export` | Download history as CSV |

## Verification & Model Performance

All metrics are sourced directly from `reference_project/reports/`:

| Evaluation Split | R² (log) | MAE ($) | RMSE ($) | Median % Error |
|---|---:|---:|---:|---:|
| 3-Fold Cross-Validation | 0.927 | $13,565 | — | 9.07% |
| **Held-Out Test Set** | 0.927 | $11,842 | $126,748 | 8.68% |
| Time-Based Split (2024+) | 0.893 | $34,799 | — | 16.56% |
