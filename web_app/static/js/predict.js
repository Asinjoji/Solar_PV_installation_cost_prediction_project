/* Interactive Cost Prediction form controller */

(function () {
  "use strict";

  const form = document.getElementById("predictForm");
  if (!form) return;

  const submitBtn = document.getElementById("submitBtn");
  const submitBtnText = document.getElementById("submitBtnText");
  const resetBtn = document.getElementById("resetBtn");
  const newPredBtn = document.getElementById("newPredBtn");
  const formError = document.getElementById("formError");

  const resultEmpty = document.getElementById("resultEmpty");
  const resultContent = document.getElementById("resultContent");
  const resultBadge = document.getElementById("resultBadge");
  const resCost = document.getElementById("resCost");
  const resRange = document.getElementById("resRange");
  const resCpw = document.getElementById("resCpw");
  const resKw = document.getElementById("resKw");
  const resWarnings = document.getElementById("resWarnings");
  const navCount = document.getElementById("navHistoryCount");

  function showError(msg) {
    formError.textContent = msg;
    formError.classList.remove("hidden");
  }
  function clearError() {
    formError.textContent = "";
    formError.classList.add("hidden");
  }

  function setLoading(loading) {
    submitBtn.disabled = loading;
    submitBtnText.textContent = loading ? "Calculating..." : "Predict Installation Cost";
    const existing = submitBtn.querySelector(".spinner");
    const svg = submitBtn.querySelector("svg");
    if (loading && !existing) {
      const sp = document.createElement("span");
      sp.className = "spinner";
      submitBtn.insertBefore(sp, submitBtnText);
      if (svg) svg.style.display = "none";
    } else if (!loading) {
      if (existing) existing.remove();
      if (svg) svg.style.display = "";
    }
  }

  function renderResult(data) {
    resultEmpty.classList.add("hidden");
    resultContent.classList.remove("hidden");
    resultBadge.classList.remove("hidden");

    resCost.textContent = window.fmtUSD(data.predicted_cost, 0);
    resRange.textContent = `Typical ±${data.median_pct_error}% historical error band: ${window.fmtUSD(data.typical_range_low)} – ${window.fmtUSD(data.typical_range_high)}`;
    resCpw.textContent = "$" + Number(data.cost_per_watt).toFixed(2) + "/W";
    resKw.textContent = window.fmtNum(data.inputs.kw_dc, 2) + " kW";

    resWarnings.innerHTML = "";
    if (Array.isArray(data.warnings) && data.warnings.length > 0) {
      const box = document.createElement("div");
      box.className = "alert alert-info";
      box.innerHTML = data.warnings.map((w) => escapeHtml(w)).join("<br>");
      resWarnings.appendChild(box);
    }

    if (navCount) {
      const current = parseInt(navCount.textContent || "0", 10);
      navCount.textContent = String(current + 1);
    }

    if (window.innerWidth <= 1180) {
      document.getElementById("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // Smart sector -> program_type hint when user switches sector
  const sectorEl = document.getElementById("sector");
  const programEl = document.getElementById("program_type");
  if (sectorEl && programEl) {
    sectorEl.addEventListener("change", () => {
      if (sectorEl.value === "RESIDENTIAL") {
        programEl.value = "RESIDENTIAL/SMALL COMMERCIAL";
      }
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();

    const kwVal = parseFloat(document.getElementById("kw_dc").value);
    if (!Number.isFinite(kwVal) || kwVal <= 0) {
      showError("Please enter a valid system capacity greater than 0 kW DC.");
      document.getElementById("kw_dc").focus();
      return;
    }

    const payload = {
      kw_dc: document.getElementById("kw_dc").value,
      application_year: document.getElementById("application_year").value,
      total_pv_module_quantity: document.getElementById("total_pv_module_quantity").value,
      total_inverter_quantity: document.getElementById("total_inverter_quantity").value,
      county: document.getElementById("county").value,
      electric_utility: document.getElementById("electric_utility").value,
      sector: document.getElementById("sector").value,
      purchase_type: document.getElementById("purchase_type").value,
      program_type: document.getElementById("program_type").value,
      community_distributed_generation: document.getElementById("community_distributed_generation").value,
      contractor: document.getElementById("contractor").value,
      primary_inverter_manufacturer: document.getElementById("primary_inverter_manufacturer").value,
      primary_pv_module_manufacturer: document.getElementById("primary_pv_module_manufacturer").value,
    };

    setLoading(true);
    try {
      const resp = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showError(data.error || "Prediction request failed. Please check your inputs.");
        return;
      }
      renderResult(data);
    } catch (_err) {
      showError("Unable to reach the prediction server. Make sure Flask is running and try again.");
    } finally {
      setLoading(false);
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      form.reset();
      clearError();
      resultBadge.classList.add("hidden");
    });
  }

  if (newPredBtn) {
    newPredBtn.addEventListener("click", () => {
      resultContent.classList.add("hidden");
      resultBadge.classList.add("hidden");
      resultEmpty.classList.remove("hidden");
      clearError();
      document.getElementById("kw_dc").focus();
      document.getElementById("kw_dc").select();
    });
  }
})();
