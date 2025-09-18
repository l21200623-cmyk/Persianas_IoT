// ===== Monitor "bulletproof" (solo 1 GET global, agrupación en cliente) =====

const API_URL = "https://68bb0de784055bce63f1052a.mockapi.io/api/v1/Persianas_IoT"; // sin espacios

const DEVICES = [
  "Persiana Sala",
  "Persiana Recamara1",
  "Persiana Recamara2",
  "Persiana Recamara3",
  "Persiana Cocina",
];

// Lote de historia global a traer (ajústalo si necesitas más profundidad)
const GLOBAL_LIMIT = 500;

const STATUS_IMG = {
  "0%": "images/0.png",
  "20%": "images/20.png",
  "40%": "images/40.png",
  "60%": "images/60.png",
  "80%": "images/80.png",
  "100%": "images/100.png",
};

let pollingId = null;
let inFlight = false;

document.addEventListener("DOMContentLoaded", () => {
  renderLayout();
  refreshAll();
  startPolling();

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPolling(); else startPolling();
  });
  window.addEventListener("beforeunload", stopPolling);
});

// ---------- utils ----------
const slug = s => s.toLowerCase().replace(/\s+/g, "-").replace(/[^\w-]/g, "");

function normalizeStatus(val) {
  if (val == null) return "0%";
  const m = String(val).match(/\d+/);
  if (!m) return "0%";
  const n = Math.max(0, Math.min(100, parseInt(m[0], 10)));
  const steps = [0, 20, 40, 60, 80, 100];
  const nearest = steps.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a, 0);
  return `${nearest}%`;
}

function fmtWhen(v) {
  const t = Date.parse(v || "");
  if (!Number.isFinite(t)) return "—";
  try {
    return new Date(t).toLocaleString("es-MX", { timeZone: "America/Mexico_City" });
  } catch { return "—"; }
}

function rowTs(r) {
  const raw = r?.date || r?.updatedAt || r?.createdAt || "";
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
}

function sortDesc(rows) {
  return rows.sort((a, b) => {
    const dt = rowTs(b) - rowTs(a);
    if (dt) return dt;
    const nb = Number(b.id), na = Number(a.id);
    if (Number.isFinite(nb) && Number.isFinite(na) && nb !== na) return nb - na;
    return String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
  });
}

// ---------- layout ----------
function renderLayout() {
  const grid = document.getElementById("statusGrid");
  grid.innerHTML = "";
  DEVICES.forEach(name => {
    const id = slug(name);
    const col = document.createElement("div");
    col.className = "col-12 col-sm-6 col-lg-4";
    col.innerHTML = `
      <div class="card card-cream h-100 shadow-sm border-0">
        <div class="card-body text-center">
          <h5 class="card-title mb-3 text-ink">${name}</h5>
          <img id="img-${id}" src="images/0.png" alt="${name}" class="img-fluid rounded mb-3 border-cream" style="max-height:200px;">
          <p class="mb-1 text-ink"><strong>% de Apertura:</strong> <span id="st-${id}">—</span></p>
          <p class="text-muted mb-0" style="font-size:.9rem"><strong>Última actualización:</strong> <span id="ts-${id}">—</span></p>
        </div>
      </div>
    `;
    grid.appendChild(col);
  });

  const acc = document.getElementById("historyAccordion");
  acc.innerHTML = "";
  DEVICES.forEach((name, i) => {
    const id = slug(name);
    const item = document.createElement("div");
    item.className = "accordion-item card-cream border-0 shadow-sm mb-2";
    item.innerHTML = `
      <h2 class="accordion-header" id="head-${id}">
        <button class="accordion-button ${i === 0 ? "" : "collapsed"} text-ink" type="button"
          data-bs-toggle="collapse" data-bs-target="#col-${id}" aria-expanded="${i === 0 ? "true" : "false"}"
          aria-controls="col-${id}">
          ${name}
        </button>
      </h2>
      <div id="col-${id}" class="accordion-collapse collapse ${i === 0 ? "show" : ""}" aria-labelledby="head-${id}" data-bs-parent="#historyAccordion">
        <div class="accordion-body">
          <div class="table-responsive">
            <table class="table table-striped align-middle table-sm mb-0" id="tbl-${id}">
              <thead class="table-cream-head">
                <tr>
                  <th>ID</th>
                  <th>Dispositivo</th>
                  <th>% de Apertura</th>
                  <th>IP</th>
                  <th>Fecha</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    acc.appendChild(item);
  });
}

// ---------- polling ----------
function startPolling() {
  if (pollingId) return;
  pollingId = setInterval(() => { if (!inFlight) refreshAll(); }, 2000);
}
function stopPolling() {
  if (pollingId) clearInterval(pollingId);
  pollingId = null;
}

// ---------- fetch global con fallbacks (sin filtros) ----------
async function fetchGlobal() {
  try {
    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch (e1) {
    try {
      const url2 = `${API_URL}?page=1&limit=${GLOBAL_LIMIT}&t=${Date.now()}`;
      const res2 = await fetch(url2, { cache: "no-store" });
      if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
      const data2 = await res2.json();
      return Array.isArray(data2) ? data2 : [];
    } catch (e2) {
      const url3 = `${API_URL.replace(/\/?$/, "/")}?page=1&limit=${GLOBAL_LIMIT}&t=${Date.now()}`;
      const res3 = await fetch(url3, { cache: "no-store" });
      if (!res3.ok) throw new Error(`HTTP ${res3.status}`);
      const data3 = await res3.json();
      return Array.isArray(data3) ? data3 : [];
    }
  }
}

function indexByDevice(rows) {
  const map = new Map();
  rows.forEach(r => {
    const name = (r?.name || "").trim();
    if (!name) return;
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(r);
  });
  for (const [k, arr] of map.entries()) {
    sortDesc(arr);
    map.set(k, arr);
  }
  return map;
}

function renderDevice(deviceName, idx) {
  const id = slug(deviceName);
  const img = document.getElementById(`img-${id}`);
  const stEl = document.getElementById(`st-${id}`);
  const tsEl = document.getElementById(`ts-${id}`);
  const tbody = document.querySelector(`#tbl-${id} tbody`);

  const rows = idx.get(deviceName) || [];

  // Card
  const last = rows[0] || null;
  if (last) {
    const status = normalizeStatus(last.status);
    if (img) { img.src = STATUS_IMG[status] || STATUS_IMG["0%"]; img.alt = `${deviceName} ${status}`; }
    if (stEl) stEl.textContent = status;
    if (tsEl) tsEl.textContent = fmtWhen(last.date || last.updatedAt || last.createdAt);
  } else {
    if (img) img.src = STATUS_IMG["0%"];
    if (stEl) stEl.textContent = "—";
    if (tsEl) tsEl.textContent = "—";
  }

  // Tabla (10 últimos)
  if (tbody) {
    tbody.innerHTML = "";
    rows.slice(0, 10).forEach(r => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${Number(r.id) || r.id}</td>
        <td>${r.name ?? deviceName}</td>
        <td>${normalizeStatus(r.status)}</td>
        <td>${r.IP ?? r.ip ?? "—"}</td>
        <td>${fmtWhen(r.date || r.updatedAt || r.createdAt)}</td>
      `;
      tbody.appendChild(tr);
    });
  }
}

// ---------- ciclo principal ----------
async function refreshAll() {
  inFlight = true;
  try {
    const globalRows = await fetchGlobal();        // 1 GET, sin filtros
    const idx = indexByDevice(globalRows);         // agrupa en cliente

    // --- NUEVO: si aparece un nombre de dispositivo que no está en DEVICES, lo agregamos y re-renderizamos layout ---
    const incomingNames = Array.from(idx.keys()).filter(Boolean);
    let changed = false;
    incomingNames.forEach(n => {
      if (!DEVICES.includes(n)) { DEVICES.push(n); changed = true; }
    });
    if (changed) {
      renderLayout();
    }
    // ---------------------------------------------------------------------------------------------------------------

    DEVICES.forEach(name => renderDevice(name, idx));
  } catch (err) {
    console.error("Error en refreshAll:", err);
    const empty = new Map();
    DEVICES.forEach(name => renderDevice(name, empty));
  } finally {
    inFlight = false;
  }
}
