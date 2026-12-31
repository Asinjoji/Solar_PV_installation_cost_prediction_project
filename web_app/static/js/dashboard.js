/* Dashboard visualizations with theme reactivity & smooth solar animations */

(function () {
  "use strict";

  let cachedData = null;
  let activeTrendSource = null;
  let activeCounty = null;
  let activeYearlyMode = "median_cpw";
  let currentNeedleVal = null;
  const charts = {};

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
  }

  // Custom half-arc pointer plugin with optional translucent ghost needle
  const gaugeNeedlePlugin = {
    id: "gaugeNeedle",
    afterDatasetDraw(chart) {
      const value = chart.config.options._needleCurrent;
      const prevValue = chart.config.options._needlePrev;
      const min = chart.config.options._needleMin;
      const max = chart.config.options._needleMax;
      if (value == null) return;

      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || !meta.data[0]) return;
      const arc = meta.data[0];
      const cx = arc.x;
      const cy = arc.y;
      const radius = arc.outerRadius - (arc.outerRadius - arc.innerRadius) * 0.52;
      const C = window.getSolarPalette();
      const ctx = chart.ctx;

      // Draw translucent ghost needle for previous estimate behind primary needle
      if (prevValue != null && Number.isFinite(prevValue)) {
        const pClamped = Math.max(min, Math.min(max, prevValue));
        const pAngle = Math.PI + ((pClamped - min) / (max - min)) * Math.PI;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(pAngle);
        ctx.globalAlpha = C.theme === "dark" ? 0.36 : 0.32;
        ctx.beginPath();
        ctx.moveTo(-4, -2.5);
        ctx.lineTo(radius * 0.94, 0);
        ctx.lineTo(-4, 2.5);
        ctx.closePath();
        ctx.fillStyle = C.ghostNeedle;
        ctx.fill();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = C.ghostNeedle;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      const clamped = Math.max(min, Math.min(max, value));
      const ratio = (clamped - min) / (max - min);
      const angle = Math.PI + ratio * Math.PI;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(radius, 0);
      ctx.lineTo(-6, 3);
      ctx.closePath();
      ctx.fillStyle = C.needle;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = C.needle;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = C.needleCenter;
      ctx.fill();
    },
  };

  function getTier(val) {
    if (val < 3.5) return "low";
    if (val > 5.5) return "high";
    return "typical";
  }

  // Slight spring ease-out for the benchmark gauge needle sweep
  function easeOutBack(t) {
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function animateNeedleTo(targetVal, fromVal) {
    const chart = charts.gauge;
    if (!chart) return;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startVal = Number.isFinite(fromVal) ? fromVal : 0.5;
    if (reduced) {
      chart.config.options._needleCurrent = Math.max(0.5, Math.min(10.0, targetVal));
      chart.draw();
      currentNeedleVal = targetVal;
      return;
    }
    const start = performance.now();
    const dur = 760;
    const runId = (chart._sweepRunId = (chart._sweepRunId || 0) + 1);
    const tick = (now) => {
      if (charts.gauge !== chart || chart._sweepRunId !== runId) return;
      const t = Math.min(1, (now - start) / dur);
      const eased = easeOutBack(t);
      const val = startVal + (targetVal - startVal) * eased;
      chart.config.options._needleCurrent = Math.max(0.5, Math.min(10.0, val));
      chart.draw();
      if (t < 1) requestAnimationFrame(tick);
      else currentNeedleVal = targetVal;
    };
    requestAnimationFrame(tick);
  }

  function renderGauge(animate) {
    const canvas = document.getElementById("costGaugeChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    const targetVal = parseFloat(canvas.dataset.value || "4.16");
    const rawPrev = canvas.dataset.prevValue;
    const prevVal = rawPrev !== undefined && rawPrev !== "" ? parseFloat(rawPrev) : null;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shouldAnimate = animate && !reduced;

    // Dynamically tint the soft sunlight glow behind the gauge by tier
    const benchCard = document.getElementById("benchmarkCard");
    if (benchCard) benchCard.setAttribute("data-tier", getTier(targetVal));

    destroyChart("gauge");
    const chart = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: ["Low ($0.50–$3.50/W)", "Typical ($3.50–$5.50/W)", "High ($5.50–$10.00/W)"],
        datasets: [
          {
            data: [3.0, 2.0, 4.5],
            backgroundColor: [C.champagne, C.brand, C.rust],
            borderColor: C.surface,
            borderWidth: 3,
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        rotation: -90,
        circumference: 180,
        cutout: "74%",
        animation: shouldAnimate ? { duration: 480 } : false,
        _needleCurrent: shouldAnimate ? 0.5 : targetVal,
        _needlePrev: prevVal,
        _needleMin: 0.5,
        _needleMax: 10.0,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => " " + ctx.label,
            },
          },
        },
      },
      plugins: [gaugeNeedlePlugin],
    });
    charts.gauge = chart;
    currentNeedleVal = targetVal;

    if (shouldAnimate) {
      animateNeedleTo(targetVal, 0.5);
    }
  }

  // Interactive hover crosshair + glowing active data point plugin
  const crosshairPlugin = {
    id: "yearlyCrosshair",
    afterDatasetsDraw(chart) {
      const C = window.getSolarPalette();
      const ctx = chart.ctx;

      // Subtle glowing halo around the latest estimate marker dot (if plotted)
      if (chart.data.datasets.length > 1) {
        const markerMeta = chart.getDatasetMeta(1);
        const markerEl = markerMeta && markerMeta.data && markerMeta.data.find((el) => el && !el.skip);
        if (markerEl && Number.isFinite(markerEl.x) && Number.isFinite(markerEl.y)) {
          ctx.save();
          const mGlow = ctx.createRadialGradient(markerEl.x, markerEl.y, 2, markerEl.x, markerEl.y, 16);
          mGlow.addColorStop(0, C.glowSecondary);
          mGlow.addColorStop(1, "rgba(226, 199, 153, 0)");
          ctx.fillStyle = mGlow;
          ctx.beginPath();
          ctx.arc(markerEl.x, markerEl.y, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      const active = chart.getActiveElements ? chart.getActiveElements() : [];
      if (!active || !active.length) return;
      const primaryActive = active.find((a) => a.datasetIndex === 0) || active[0];
      const pt = primaryActive.element;
      if (!pt) return;

      const { top, bottom } = chart.chartArea;
      const color = chart.data.datasets[primaryActive.datasetIndex].borderColor;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = C.crosshair;
      ctx.moveTo(pt.x, top);
      ctx.lineTo(pt.x, bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      // Soft glowing halo around hovered data point
      const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 16);
      glow.addColorStop(0, C.glowPrimary);
      glow.addColorStop(1, "rgba(234, 88, 12, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    },
  };

  function renderYearly(data, mode) {
    const canvas = document.getElementById("yearlyTrendChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    activeYearlyMode = mode;

    const latestYear = parseInt(canvas.dataset.latestYear || "", 10);
    const latestCpw = parseFloat(canvas.dataset.latestCpw || "");
    const latestCost = parseFloat(canvas.dataset.latestCost || "");

    const configs = {
      median_cpw: {
        label: "Median Cost per Watt ($/W)",
        values: data.yearly.median_cpw,
        color: C.brand,
        fill: C.brandSoft,
        tickFmt: (v) => "$" + v.toFixed(1),
        tipFmt: (v) => "$" + v.toFixed(2) + "/W",
        markerVal: Number.isFinite(latestCpw) ? latestCpw : null,
      },
      avg_cost: {
        label: "Average Installation Cost ($)",
        values: data.yearly.avg_cost,
        color: C.brand,
        fill: C.brandSoft,
        tickFmt: (v) => window.fmtCompactUSD(v),
        tipFmt: (v) => window.fmtUSD(v),
        markerVal: Number.isFinite(latestCost) ? latestCost : null,
      },
      projects: {
        label: "Completed Projects",
        values: data.yearly.projects,
        color: C.champagne,
        fill: C.champagneSoft,
        tickFmt: (v) => window.fmtNum(v),
        tipFmt: (v) => window.fmtNum(v) + " projects",
        markerVal: null,
      },
    };
    const cfg = configs[mode] || configs.median_cpw;

    destroyChart("yearly");
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 210);
    grad.addColorStop(0, cfg.fill);
    grad.addColorStop(1, C.fadeZero);

    const datasets = [
      {
        label: cfg.label,
        data: cfg.values,
        borderColor: cfg.color,
        backgroundColor: grad,
        borderWidth: 2.3,
        fill: true,
        tension: 0.34,
        pointRadius: 2.5,
        pointHoverRadius: 6,
        pointBackgroundColor: C.surface,
        pointBorderColor: cfg.color,
        pointBorderWidth: 2,
      },
    ];

    // Overlay highlighted marker dot for the latest estimate when year matches chart range
    if (cfg.markerVal !== null && Number.isFinite(latestYear)) {
      const yrIdx = data.yearly.years.indexOf(latestYear);
      if (yrIdx !== -1) {
        const markerSeries = data.yearly.years.map((_, i) => (i === yrIdx ? cfg.markerVal : null));
        datasets.push({
          label: `Latest Estimate (${latestYear})`,
          data: markerSeries,
          borderColor: C.champagne,
          backgroundColor: C.champagne,
          pointRadius: 7,
          pointHoverRadius: 9,
          pointBorderWidth: 2.5,
          pointBorderColor: C.surface,
          showLine: false,
          fill: false,
        });
      }
    }

    charts.yearly = new Chart(canvas, {
      type: "line",
      data: {
        labels: data.yearly.years,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            display: datasets.length > 1,
            position: "top",
            align: "end",
            labels: {
              color: C.text,
              filter: (item) => item.datasetIndex === 1,
            },
          },
          tooltip: {
            callbacks: {
              title: (items) => (items.length ? `Year ${items[0].label}` : ""),
              label: (c) => {
                if (c.datasetIndex === 1) {
                  return ` Latest Estimate: ${cfg.tipFmt(c.parsed.y)}`;
                }
                const i = c.dataIndex;
                const val = c.parsed.y;
                let yoy = "";
                if (i > 0) {
                  const prev = cfg.values[i - 1];
                  if (prev > 0) {
                    const pct = ((val - prev) / prev) * 100;
                    const sign = pct >= 0 ? "+" : "";
                    yoy = ` (${sign}${pct.toFixed(1)}% YoY)`;
                  }
                }
                return ` ${cfg.tipFmt(val)}${yoy}`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 10, color: C.text } },
          y: {
            beginAtZero: mode === "projects",
            grid: { color: C.grid },
            ticks: { callback: cfg.tickFmt, maxTicksLimit: 6, color: C.text },
          },
        },
      },
      plugins: [crosshairPlugin],
    });
  }

  function renderCostDist(data) {
    const canvas = document.getElementById("costDistChart");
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
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (c) => ` ${window.fmtNum(c.parsed.y)} projects` },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          y: {
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: {
              color: C.text,
              callback: (v) => (v >= 1000 ? v / 1000 + "k" : v),
            },
          },
        },
      },
    });
  }

  function renderScatter(data) {
    const canvas = document.getElementById("scatterChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    const resPts = [];
    const nonResPts = [];
    data.scatter_sample.forEach((p) => {
      const pt = { x: p.kw, y: p.cost, cpw: p.cpw, year: p.year };
      if (p.sector === "RESIDENTIAL") resPts.push(pt);
      else nonResPts.push(pt);
    });

    destroyChart("scatter");
    charts.scatter = new Chart(canvas, {
      type: "scatter",
      data: {
        datasets: [
          {
            label: "Residential",
            data: resPts,
            backgroundColor: C.champagneSoft,
            borderColor: C.champagne,
            borderWidth: 1.1,
            pointRadius: 3.6,
          },
          {
            label: "Non-Residential",
            data: nonResPts,
            backgroundColor: C.brandSoft,
            borderColor: C.brand,
            borderWidth: 1.1,
            pointRadius: 3.6,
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
              label: (c) => {
                const r = c.raw;
                return ` ${c.dataset.label}: ${r.x} kW → ${window.fmtUSD(r.y)} ($${r.cpw.toFixed(2)}/W, ${r.year})`;
              },
            },
          },
        },
        scales: {
          x: {
            type: "logarithmic",
            title: { display: true, text: "System Capacity (kW DC, log scale)", color: C.text },
            grid: { color: C.grid },
            ticks: {
              color: C.text,
              callback: (v) => ([1, 5, 10, 50, 100, 500, 1000, 5000].includes(Number(v)) ? window.fmtNum(v) : ""),
            },
          },
          y: {
            type: "logarithmic",
            title: { display: true, text: "Project Cost (USD, log scale)", color: C.text },
            grid: { color: C.grid },
            ticks: {
              color: C.text,
              callback: (v) => ([5000, 10000, 50000, 100000, 500000, 1000000, 5000000, 10000000].includes(Number(v)) ? window.fmtCompactUSD(v) : ""),
            },
          },
        },
      },
    });
  }

  function renderSectorChart(data) {
    const canvas = document.getElementById("sectorChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    destroyChart("sector");
    charts.sector = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.sectors.map((s) => s.sector),
        datasets: [
          {
            label: "Median Cost (USD)",
            data: data.sectors.map((s) => s.median_cost),
            backgroundColor: C.brand,
            borderRadius: 7,
            yAxisID: "yCost",
            maxBarThickness: 56,
          },
          {
            label: "Median $/W",
            data: data.sectors.map((s) => s.median_cpw),
            backgroundColor: C.champagne,
            borderRadius: 7,
            yAxisID: "yCpw",
            maxBarThickness: 56,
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
              label: (c) =>
                c.dataset.yAxisID === "yCost"
                  ? ` Median Cost: ${window.fmtUSD(c.parsed.y)}`
                  : ` Median $/W: $${c.parsed.y.toFixed(2)}/W`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: C.text } },
          yCost: {
            type: "linear",
            position: "left",
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => window.fmtCompactUSD(v) },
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

  function renderImportance(data) {
    const canvas = document.getElementById("importanceChart");
    if (!canvas) return;
    const C = window.getSolarPalette();
    const top = data.feature_importance.slice(0, 7);
    destroyChart("importance");
    charts.importance = new Chart(canvas, {
      type: "bar",
      data: {
        labels: top.map((f) => f.label),
        datasets: [
          {
            label: "Importance (%)",
            data: top.map((f) => f.importance_pct),
            backgroundColor: top.map((_, i) => (i === 0 ? C.brand : C.champagne)),
            borderRadius: 6,
            maxBarThickness: 24,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (c) => ` ${c.parsed.x.toFixed(2)}% of total split importance` },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: C.grid },
            ticks: { color: C.text, callback: (v) => v + "%" },
          },
          y: { grid: { display: false }, ticks: { color: C.text } },
        },
      },
    });
  }

  // Subtle count-up animation for the 4 KPI values on initial load
  function animateKpiValues() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll(".kpi-card .kpi-value").forEach((el) => {
      const raw = el.textContent.trim();
      const match = raw.match(/^(\$?)([\d,]+(?:\.\d+)?)(.*)$/);
      if (!match) return;
      const prefix = match[1];
      const numStr = match[2];
      const suffix = match[3];
      const target = parseFloat(numStr.replace(/,/g, ""));
      if (!Number.isFinite(target)) return;
      const dec = (numStr.split(".")[1] || "").length;
      const start = performance.now();
      const dur = 800;
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = target * eased;
        el.textContent = prefix + window.fmtNum(cur, dec) + suffix;
        if (t < 1) requestAnimationFrame(step);
        else el.textContent = raw;
      };
      requestAnimationFrame(step);
    });
  }

  function updateKpiDisplay(summary, noteScope) {
    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setEl("kpiProjects", window.fmtNum(summary.total_projects, 0));
    setEl("kpiProjectsNote", noteScope || `${summary.counties_count || 62} NY counties`);
    setEl("kpiAvgCost", window.fmtUSD(summary.avg_cost, 0));
    setEl("kpiAvgCostNote", `Median ${window.fmtUSD(summary.median_cost, 0)}`);
    setEl("kpiAvgKw", `${window.fmtNum(summary.avg_capacity_kw, 2)} kW`);
    setEl("kpiAvgKwNote", `Median ${window.fmtNum(summary.median_capacity_kw, 1)} kW DC`);
    setEl("kpiAvgCpw", `$${Number(summary.avg_cost_per_watt).toFixed(2)}/W`);
    setEl("kpiAvgCpwNote", `Median $${Number(summary.median_cost_per_watt).toFixed(2)}/W DC`);
    animateKpiValues();
  }

  function initQuickSlider() {
    const slider = document.getElementById("quickSizeSlider");
    const readout = document.getElementById("quickSliderReadout");
    const status = document.getElementById("quickSliderStatus");
    const canvas = document.getElementById("costGaugeChart");
    const trendCanvas = document.getElementById("yearlyTrendChart");
    const minTick = document.getElementById("sliderMinTick");
    const midTick = document.getElementById("sliderMidTick");
    const maxTick = document.getElementById("sliderMaxTick");
    if (!slider || !canvas) return;

    let sliderSector = "RESIDENTIAL";

    document.querySelectorAll("[data-slider-sector]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-slider-sector]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        sliderSector = btn.dataset.sliderSector;
        if (sliderSector === "RESIDENTIAL") {
          slider.min = "1";
          slider.max = "25";
          slider.step = "0.5";
          slider.value = "8";
          if (minTick) minTick.textContent = "1 kW";
          if (midTick) midTick.textContent = "13 kW";
          if (maxTick) maxTick.textContent = "25 kW";
        } else {
          slider.min = "25";
          slider.max = "1000";
          slider.step = "5";
          slider.value = "150";
          if (minTick) minTick.textContent = "25 kW";
          if (midTick) midTick.textContent = "500 kW";
          if (maxTick) maxTick.textContent = "1,000 kW";
        }
        if (readout) readout.textContent = `${window.fmtNum(slider.value, sliderSector === "RESIDENTIAL" ? 1 : 0)} kW`;
        slider.dispatchEvent(new Event("change"));
      });
    });

    slider.addEventListener("input", () => {
      const dec = sliderSector === "RESIDENTIAL" ? 1 : 0;
      if (readout) readout.textContent = `${window.fmtNum(slider.value, dec)} kW`;
    });

    slider.addEventListener("change", async () => {
      const kw = parseFloat(slider.value);
      if (!Number.isFinite(kw) || kw <= 0) return;

      const county = activeCounty ? activeCounty.county.toUpperCase() : (canvas.dataset.county || "SUFFOLK");
      const utility = activeCounty ? activeCounty.default_utility : (canvas.dataset.utility || "LONG ISLAND POWER AUTHORITY");
      const year = parseInt(canvas.dataset.year || "2025", 10);
      const programType = sliderSector === "NON-RESIDENTIAL"
        ? "COMMERCIAL/INDUSTRIAL (MW BLOCK)"
        : "RESIDENTIAL/SMALL COMMERCIAL";

      if (status) status.textContent = "Updating...";
      slider.disabled = true;
      try {
        const resp = await fetch("/api/predict", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kw_dc: kw,
            application_year: year,
            county,
            electric_utility: utility,
            sector: sliderSector,
            purchase_type: "PURCHASE",
            program_type: programType,
            community_distributed_generation: "NO",
          }),
        });
        const out = await resp.json();
        if (!resp.ok) throw new Error(out.error || "Prediction error");

        // Shift old estimate to translucent ghost needle
        const oldVal = parseFloat(canvas.dataset.value || "");
        if (Number.isFinite(oldVal)) {
          canvas.dataset.prevValue = oldVal.toFixed(2);
          const ghostLegend = document.getElementById("ghostLegend");
          const ghostLegendVal = document.getElementById("ghostLegendVal");
          if (ghostLegend) ghostLegend.classList.remove("hidden");
          if (ghostLegendVal) ghostLegendVal.textContent = `$${oldVal.toFixed(2)}/W`;
          if (charts.gauge) charts.gauge.config.options._needlePrev = oldVal;
        }

        const newCpw = Number(out.cost_per_watt);
        canvas.dataset.value = newCpw.toFixed(2);
        canvas.dataset.sector = sliderSector;

        const benchCard = document.getElementById("benchmarkCard");
        if (benchCard) benchCard.setAttribute("data-tier", getTier(newCpw));

        const badge = document.getElementById("gaugeBadge");
        if (badge) {
          badge.textContent = "Latest Estimate";
          badge.className = "badge badge-teal";
        }
        const gNum = document.getElementById("gaugeNumber");
        if (gNum) gNum.textContent = `$${newCpw.toFixed(2)}/W`;
        const gCap = document.getElementById("gaugeCaption");
        if (gCap) gCap.textContent = `${out.inputs.sector} · ${out.inputs.kw_dc} kW (${out.inputs.county})`;
        const gCostLbl = document.getElementById("gaugeCostLabel");
        if (gCostLbl) gCostLbl.textContent = "Estimated Cost";
        const gCostVal = document.getElementById("gaugeCostValue");
        if (gCostVal) gCostVal.textContent = window.fmtUSD(out.predicted_cost, 0);
        const gKwLbl = document.getElementById("gaugeKwLabel");
        if (gKwLbl) gKwLbl.textContent = "Estimated System Size";
        const gKwVal = document.getElementById("gaugeKwValue");
        if (gKwVal) gKwVal.textContent = `${window.fmtNum(out.inputs.kw_dc, 2)} kW`;

        const navCount = document.getElementById("navHistoryCount");
        if (navCount) navCount.textContent = String((parseInt(navCount.textContent || "0", 10) || 0) + 1);

        animateNeedleTo(newCpw, Number.isFinite(currentNeedleVal) ? currentNeedleVal : 0.5);

        // Update trend chart marker dot
        if (trendCanvas) {
          trendCanvas.dataset.latestYear = String(out.inputs.application_year);
          trendCanvas.dataset.latestCpw = newCpw.toFixed(2);
          trendCanvas.dataset.latestCost = String(Math.round(out.predicted_cost));
          if (activeTrendSource) renderYearly(activeTrendSource, activeYearlyMode);
        }

        if (status) status.textContent = `Saved · ${out.inputs.county}`;
      } catch (err) {
        if (status) status.textContent = "Error updating";
        console.error(err);
      } finally {
        slider.disabled = false;
      }
    });
  }

  function initCountyFilters() {
    const buttons = document.querySelectorAll(".county-filter-btn");
    const resetBtn = document.getElementById("resetCountyBtn");
    const subtitle = document.getElementById("yearlyTrendSubtitle");
    if (!buttons.length) return;

    function resetToAllNY() {
      activeCounty = null;
      buttons.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-pressed", "false");
      });
      if (resetBtn) resetBtn.classList.add("hidden");
      if (cachedData) {
        activeTrendSource = cachedData;
        updateKpiDisplay(cachedData.summary, `${cachedData.summary.counties_count} NY counties`);
        if (subtitle) {
          subtitle.textContent = `Annual installed cost trajectory across New York (${cachedData.summary.year_min}–${cachedData.summary.year_max})`;
        }
        renderYearly(cachedData, activeYearlyMode);
      }
    }

    buttons.forEach((btn) => {
      btn.addEventListener("click", async () => {
        const countyKey = btn.dataset.county;
        if (activeCounty && activeCounty.county.toUpperCase() === countyKey) {
          resetToAllNY();
          return;
        }
        try {
          const resp = await fetch(`/api/county/${encodeURIComponent(countyKey)}`);
          if (!resp.ok) throw new Error("County data unavailable");
          const cData = await resp.json();
          activeCounty = cData;
          buttons.forEach((b) => {
            const on = b === btn;
            b.classList.toggle("active", on);
            b.setAttribute("aria-pressed", String(on));
          });
          if (resetBtn) resetBtn.classList.remove("hidden");
          activeTrendSource = { yearly: cData.yearly };
          updateKpiDisplay(cData.summary, `${cData.county} County · ${window.fmtNum(cData.summary.total_capacity_mw, 1)} MW`);
          if (subtitle) {
            const yrs = cData.yearly.years;
            subtitle.textContent = `${cData.county} County annual installed cost trajectory (${yrs[0]}–${yrs[yrs.length - 1]})`;
          }
          renderYearly(activeTrendSource, activeYearlyMode);
        } catch (err) {
          console.error("County filter error:", err);
        }
      });
    });

    if (resetBtn) resetBtn.addEventListener("click", resetToAllNY);
  }

  function renderAll(animateGauge) {
    renderGauge(animateGauge);
    if (!cachedData) return;
    renderYearly(activeTrendSource || cachedData, activeYearlyMode);
    renderCostDist(cachedData);
    renderScatter(cachedData);
    renderSectorChart(cachedData);
    renderImportance(cachedData);
  }

  async function init() {
    animateKpiValues();
    renderGauge(true);
    initQuickSlider();
    initCountyFilters();
    try {
      cachedData = await window.fetchAnalytics();
      activeTrendSource = cachedData;
      renderAll(false);

      document.querySelectorAll("[data-yearly-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll("[data-yearly-mode]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          renderYearly(activeTrendSource || cachedData, btn.dataset.yearlyMode);
        });
      });
    } catch (err) {
      console.error("Dashboard chart error:", err);
    }

    window.addEventListener("solarcost:themechange", () => {
      renderAll(false);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
