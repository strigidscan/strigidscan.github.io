(function () {
  const RESULTS_URL = "./results.json";

  const metaEl = document.getElementById("scan-meta");
  const scannedEl = document.getElementById("stat-scanned");
  const flaggedEl = document.getElementById("stat-flagged");
  const updatedEl = document.getElementById("stat-updated");
  const containerEl = document.getElementById("results-container");

  function formatTimestamp(isoString) {
    if (!isoString) return "–";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short"
    });
  }

  function createCell(text, className) {
    const td = document.createElement("td");
    if (className) td.className = className;
    td.textContent = text ?? "–";
    return td;
  }

  function renderResults(data) {
    const results = Array.isArray(data.results) ? data.results : [];
    const flaggedCount = results.filter(
      (item) => Array.isArray(item.flags) && item.flags.length > 0
    ).length;

    scannedEl.textContent = String(results.length);
    flaggedEl.textContent = String(flaggedCount);
    updatedEl.textContent = formatTimestamp(data.scanned_at);

    if (data.chain) {
      metaEl.textContent = `Latest scan on ${data.chain} (${formatTimestamp(data.scanned_at)}).`;
    }

    if (results.length === 0) {
      containerEl.className = "empty";
      containerEl.textContent = "No scans published yet.";
      return;
    }

    containerEl.className = "table-wrap";
    containerEl.replaceChildren();

    const table = document.createElement("table");
    table.className = "results-table";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    ["Name", "Symbol", "Contract", "Owner", "Flags"].forEach((label) => {
      const th = document.createElement("th");
      th.textContent = label;
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    results.forEach((item) => {
      const row = document.createElement("tr");
      const flags = Array.isArray(item.flags) ? item.flags : [];

      row.appendChild(createCell(item.name));
      row.appendChild(createCell(item.symbol, "mono"));
      row.appendChild(createCell(item.contract, "mono"));
      row.appendChild(createCell(item.owner, "mono"));

      const flagCell = document.createElement("td");
      const badge = document.createElement("span");
      if (flags.length === 0) {
        badge.className = "badge-clean";
        badge.textContent = "No flags";
      } else {
        badge.className = "badge-flag";
        badge.textContent = flags.join(", ");
      }
      flagCell.appendChild(badge);
      row.appendChild(flagCell);

      tbody.appendChild(row);
    });

    table.appendChild(tbody);
    containerEl.appendChild(table);
  }

  async function loadResults() {
    try {
      const response = await fetch(`${RESULTS_URL}?t=${Date.now()}`, {
        cache: "no-store"
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      renderResults(data);
    } catch (err) {
      console.error("Failed to load results.json:", err);
      containerEl.className = "empty";
      containerEl.textContent = "No scans published yet.";
    }
  }

  loadResults();
})();
