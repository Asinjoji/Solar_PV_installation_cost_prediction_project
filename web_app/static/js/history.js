/* Prediction History search, single delete, and clear-all controls */

(function () {
  "use strict";

  const searchInput = document.getElementById("historySearch");
  const tbody = document.getElementById("historyBody");
  const visibleCount = document.getElementById("visibleCount");
  const historyTotal = document.getElementById("historyTotal");
  const clearBtn = document.getElementById("clearHistoryBtn");
  const navCount = document.getElementById("navHistoryCount");

  function updateCounts() {
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll("tr"));
    const shown = rows.filter((r) => !r.classList.contains("hidden")).length;
    if (visibleCount) visibleCount.textContent = `${shown} shown`;
    if (historyTotal) historyTotal.textContent = String(rows.length);
    if (navCount) navCount.textContent = String(rows.length);
    if (rows.length === 0) {
      window.location.reload();
    }
  }

  if (searchInput && tbody) {
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      tbody.querySelectorAll("tr").forEach((row) => {
        const hay = row.dataset.search || "";
        row.classList.toggle("hidden", q !== "" && !hay.includes(q));
      });
      updateCounts();
    });
  }

  if (tbody) {
    tbody.addEventListener("click", async (e) => {
      const btn = e.target.closest(".delete-row-btn");
      if (!btn) return;
      const id = btn.dataset.id;
      btn.disabled = true;
      try {
        const resp = await fetch(`/api/history/${id}`, { method: "DELETE" });
        if (!resp.ok) throw new Error("Delete failed");
        const row = tbody.querySelector(`tr[data-id="${id}"]`);
        if (row) row.remove();
        updateCounts();
      } catch (_err) {
        btn.disabled = false;
        alert("Could not delete this prediction. Please try again.");
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (!window.confirm("Remove all saved prediction history records?")) return;
      clearBtn.disabled = true;
      try {
        const resp = await fetch("/api/history/clear", { method: "POST" });
        if (!resp.ok) throw new Error("Clear failed");
        window.location.reload();
      } catch (_err) {
        clearBtn.disabled = false;
        alert("Could not clear prediction history.");
      }
    });
  }
})();
