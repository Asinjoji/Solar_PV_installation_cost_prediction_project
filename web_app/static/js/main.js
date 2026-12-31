/* Shared utilities, theme toggle, KPI spotlight tracking, and Chart.js theming */

(function () {
  "use strict";

  const THEME_KEY = "solarcost-theme";

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function buildPalette(theme) {
    if (theme === "light") {
      return {
        theme: "light",
        brand: "#c2410c",
        brandHover: "#9a3412",
        brandSoft: "rgba(194, 65, 12, 0.14)",
        champagne: "#b08952",
        champagneSoft: "rgba(176, 137, 82, 0.16)",
        rust: "#7c2d12",
        slate: "#78716c",
        grid: "#e7e5e4",
        text: "#57534e",
        tooltipBg: "#1c1917",
        tooltipTitle: "#fafaf9",
        tooltipBody: "#d6d3d1",
        tooltipBorder: "rgba(226, 199, 153, 0.25)",
        surface: "#ffffff",
        needle: "#c2410c",
        needleCenter: "#e2c799",
        ghostNeedle: "#78716c",
        fadeZero: "rgba(255, 255, 255, 0)",
        glowPrimary: "rgba(194, 65, 12, 0.34)",
        glowSecondary: "rgba(176, 137, 82, 0.38)",
        crosshair: "rgba(194, 65, 12, 0.42)",
      };
    }
    return {
      theme: "dark",
      brand: "#c86432",
      brandHover: "#ae5226",
      brandSoft: "rgba(200, 100, 50, 0.16)",
      champagne: "#e2c799",
      champagneSoft: "rgba(226, 199, 153, 0.15)",
      rust: "#7c3a1e",
      slate: "#a8a29e",
      grid: "rgba(255, 255, 255, 0.06)",
      text: "#a8a29e",
      tooltipBg: "#0c0a09",
      tooltipTitle: "#fafaf9",
      tooltipBody: "#d6d3d1",
      tooltipBorder: "rgba(226, 199, 153, 0.24)",
      surface: "#1c1917",
      needle: "#c86432",
      needleCenter: "#e2c799",
      ghostNeedle: "#e2c799",
      fadeZero: "rgba(28, 25, 23, 0)",
      glowPrimary: "rgba(200, 100, 50, 0.36)",
      glowSecondary: "rgba(226, 199, 153, 0.4)",
      crosshair: "rgba(226, 199, 153, 0.36)",
    };
  }

  function applyChartDefaults(palette) {
    if (typeof Chart === "undefined") return;
    Chart.defaults.font.family = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = palette.text;
    Chart.defaults.borderColor = palette.grid;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.legend.labels.boxHeight = 8;
    Chart.defaults.plugins.tooltip.backgroundColor = palette.tooltipBg;
    Chart.defaults.plugins.tooltip.titleColor = palette.tooltipTitle;
    Chart.defaults.plugins.tooltip.bodyColor = palette.tooltipBody;
    Chart.defaults.plugins.tooltip.borderColor = palette.tooltipBorder;
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.displayColors = true;
  }

  window.getSolarPalette = function () {
    return buildPalette(getTheme());
  };
  window.SOLAR_COLORS = buildPalette(getTheme());
  applyChartDefaults(window.SOLAR_COLORS);

  // Formatting helpers
  window.fmtUSD = function (val, decimals = 0) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(Number(val) || 0);
  };

  window.fmtNum = function (val, decimals = 0) {
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(Number(val) || 0);
  };

  window.fmtCompactUSD = function (val) {
    const n = Number(val) || 0;
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
    if (n >= 1e3) return "$" + Math.round(n / 1e3) + "k";
    return "$" + n;
  };

  window.fetchAnalytics = async function () {
    const resp = await fetch("/api/analytics");
    if (!resp.ok) throw new Error("Failed to load analytics data.");
    return resp.json();
  };

  // Theme Toggle (Dark default, persisted in localStorage)
  const themeBtn = document.getElementById("themeToggle");
  const themeLabel = document.getElementById("themeToggleLabel");

  function syncThemeUI(theme) {
    if (themeLabel) themeLabel.textContent = theme === "dark" ? "Dark Mode" : "Light Mode";
    if (themeBtn) themeBtn.setAttribute("aria-pressed", String(theme === "dark"));
  }

  function setTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (_e) {
      // ignore storage errors
    }
    window.SOLAR_COLORS = buildPalette(next);
    applyChartDefaults(window.SOLAR_COLORS);
    syncThemeUI(next);
    window.dispatchEvent(new CustomEvent("solarcost:themechange", { detail: { theme: next } }));
  }

  syncThemeUI(getTheme());
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      setTheme(getTheme() === "dark" ? "light" : "dark");
    });
  }

  // Cursor-tracking spotlight border glow on all .kpi-card elements
  document.querySelectorAll(".kpi-card").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`);
      card.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`);
    });
  });

  // Mobile sidebar drawer
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");
  const menuBtn = document.getElementById("menuBtn");

  function setDrawer(open) {
    if (!sidebar || !overlay || !menuBtn) return;
    sidebar.classList.toggle("open", open);
    overlay.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  }

  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      setDrawer(!sidebar.classList.contains("open"));
    });
  }
  if (overlay) {
    overlay.addEventListener("click", () => setDrawer(false));
  }
  // Model Status Beacon Popover
  const modelBtn = document.getElementById("modelStatusBtn");
  const modelPopover = document.getElementById("modelPopover");

  function setModelPopover(open) {
    if (!modelBtn || !modelPopover) return;
    modelPopover.classList.toggle("hidden", !open);
    modelBtn.setAttribute("aria-expanded", String(open));
  }

  if (modelBtn && modelPopover) {
    modelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setModelPopover(modelPopover.classList.contains("hidden"));
    });
    document.addEventListener("click", (e) => {
      if (!modelPopover.classList.contains("hidden") && !modelPopover.contains(e.target) && !modelBtn.contains(e.target)) {
        setModelPopover(false);
      }
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setDrawer(false);
      setModelPopover(false);
    }
  });
})();
