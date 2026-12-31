/* Data Analytics page visualizations with live Dark/Light theme switching */

(function () {
  "use strict";

  let cachedData = null;
  const charts = {};

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
  }

  function renderYearlyCombo(data) {
    const canvas = document.getElementById("analyticsYearlyChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("yearly");
    charts.yearly = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.yearly.years,
        datasets: [
          {
            type: "bar",
            label: "Completed Projects",
            data: data.yearly.projects,
            backgroundColor: C.champagneSoft,
            borderColor: C.champagne,
            borderWidth: 1,
            borderRadius: 4,
            yAxisID: "yVol",
          },
          {
            type: "line",
            label: "Median $/W",
            data: data.yearly.median_cpw,
            borderColor: C.brand,
            backgroundColor: C.brand,
            borderWidth: 2.3,
            tension: 0.3,
            pointRadius: 2.5,
            yAxisID: "yCpw",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", align: "end", labels: { color: C.text } },
          tooltip: {
            callbacks: {
              label: (c) =>
                c.dataset.yAxisID === "yVol"
                  ? ` Projects: ${window.fmtNum(c.parsed.y)}`
                  : ` Median $/W: $${c.parsed.y.toFixed(2)}/W`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 10, color: C.text } },
          yVol: {
            type: "linear",
            position: "left",
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => (v >= 1000 ? v / 1000 + "k" : v) },
          },
          yCpw: {
            type: "linear",
            position: "right",
            beginAtZero: true,
            grid: { drawOnChartArea: false },
            ticks: { color: C.text, callback: (v) => "$" + v.toFixed(0) },
          },
        },
      },
    });
  }

  function renderSizeCurve(data) {
    const canvas = document.getElementById("sizeCurveChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("sizeCurve");
    charts.sizeCurve = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.size_curve.map((s) => s.band),
        datasets: [
          {
            label: "Median $/W DC",
            data: data.size_curve.map((s) => s.median_cpw),
            backgroundColor: C.champagne,
            borderRadius: 6,
            maxBarThickness: 46,
          },
          {
            label: "Mean $/W DC",
            data: data.size_curve.map((s) => s.avg_cpw),
            backgroundColor: C.brand,
            borderRadius: 6,
            maxBarThickness: 46,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "end", labels: { color: C.text } },
          tooltip: {
            callbacks: {
              label: (c) => ` ${c.dataset.label}: $${c.parsed.y.toFixed(2)}/W`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          y: {
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => "$" + v.toFixed(2) },
          },
        },
      },
    });
  }

  function renderCostDist(data) {
    const canvas = document.getElementById("analyticsCostDistChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("costDist");
    charts.costDist = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.cost_dist.labels,
        datasets: [
          {
            label: "Projects",
            data: data.cost_dist.counts,
            backgroundColor: C.brand,
            hoverBackgroundColor: C.champagne,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => ` ${window.fmtNum(c.parsed.y)} projects` } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          y: {
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => (v >= 1000 ? v / 1000 + "k" : v) },
          },
        },
      },
    });
  }

  function renderCorrelation(data) {
    const canvas = document.getElementById("correlationChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("corr");
    charts.corr = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.correlations.labels,
        datasets: [
          {
            label: "Spearman r",
            data: data.correlations.values,
            backgroundColor: data.correlations.values.map((v) => (v >= 0 ? C.brand : C.champagne)),
            borderRadius: 5,
            maxBarThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => ` Spearman r = ${c.parsed.x.toFixed(3)}` } },
        },
        scales: {
          x: { min: -0.6, max: 1.0, grid: { color: C.grid }, ticks: { color: C.text } },
          y: { grid: { display: false }, ticks: { color: C.text } },
        },
      },
    });
  }

  function renderPurchaseType(data) {
    const canvas = document.getElementById("purchaseTypeChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("purchase");
    charts.purchase = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.purchase_types.map((p) => p.purchase_type),
        datasets: [
          {
            label: "Median $/W",
            data: data.purchase_types.map((p) => p.median_cpw),
            backgroundColor: [C.brand, C.champagne, C.rust, C.slate],
            borderRadius: 6,
            maxBarThickness: 48,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => {
                const row = data.purchase_types[c.dataIndex];
                return ` $${c.parsed.y.toFixed(2)}/W · ${window.fmtNum(row.projects)} projects`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          y: {
            beginAtZero: true,
            suggestedMax: 5.5,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => "$" + v.toFixed(2) },
          },
        },
      },
    });
  }

  function renderCounties(data) {
    const canvas = document.getElementById("countyChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("counties");
    charts.counties = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.top_counties.map((c) => c.county),
        datasets: [
          {
            label: "Projects",
            data: data.top_counties.map((c) => c.projects),
            backgroundColor: C.brand,
            borderRadius: 5,
            yAxisID: "yVol",
          },
          {
            label: "Median $/W",
            data: data.top_counties.map((c) => c.median_cpw),
            type: "line",
            borderColor: C.champagne,
            backgroundColor: C.champagne,
            borderWidth: 2,
            pointRadius: 3.5,
            yAxisID: "yCpw",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", align: "end", labels: { color: C.text } },
          tooltip: {
            callbacks: {
              label: (c) =>
                c.dataset.yAxisID === "yVol"
                  ? ` Projects: ${window.fmtNum(c.parsed.y)}`
                  : ` Median $/W: $${c.parsed.y.toFixed(2)}/W`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          yVol: {
            type: "linear",
            position: "left",
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => (v >= 1000 ? v / 1000 + "k" : v) },
          },
          yCpw: {
            type: "linear",
            position: "right",
            beginAtZero: true,
            suggestedMax: 6,
            grid: { drawOnChartArea: false },
            ticks: { color: C.text, callback: (v) => "$" + v.toFixed(2) },
          },
        },
      },
    });
  }

  function renderAll(data) {
    renderYearlyCombo(data);
    renderSizeCurve(data);
    renderCostDist(data);
    renderCorrelation(data);
    renderPurchaseType(data);
    renderCounties(data);
  }

  async function init() {
    try {
      cachedData = await window.fetchAnalytics();
      renderAll(cachedData);
    } catch (err) {
      console.error("Analytics chart error:", err);
    }

    window.addEventListener("solarcost:themechange", () => {
      if (cachedData) renderAll(cachedData);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
