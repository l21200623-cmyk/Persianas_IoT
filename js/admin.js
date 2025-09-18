// ==========================================================
// Administración: Registrar (Nombre + IP) + Buscar/Editar/Eliminar
// - "Registrar dispositivo": crea un registro (name, IP, status "0%", date)
// - "Editar": abre el MISMO modal y actualiza (name, IP) en TODOS los
//   registros que tengan el nombre original (modo edición por agrupación).
//   *No cambia el diseño*
// ==========================================================
const ADMIN_API_URL = "https://68bb0de784055bce63f1052a.mockapi.io/api/v1/Persianas_IoT";

// ---------- util ----------
const $ = (s, r = document) => r.querySelector(s);
const norm = s => String(s || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- fetch all robusto ----------
async function fetchAllRows() {
  try {
    const r = await fetch(`${ADMIN_API_URL}?page=1&limit=1000&sortBy=id&order=asc`, { cache: "no-store" });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j)) return j;
    }
  } catch {}
  try {
    const rows = [], LIMIT = 100;
    for (let p = 1; p <= 50; p++) {
      const r = await fetch(`${ADMIN_API_URL}?page=${p}&limit=${LIMIT}`, { cache: "no-store" });
      if (!r.ok) break;
      const a = await r.json();
      if (!Array.isArray(a) || a.length === 0) break;
      rows.push(...a);
      if (a.length < LIMIT) break;
    }
    if (rows.length) return rows;
  } catch {}
  try {
    const r = await fetch(ADMIN_API_URL, { cache: "no-store" });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j)) return j;
    }
  } catch {}
  return [];
}

// ---------- helpers ----------
function localDatetimeToISO(val) {
  try {
    if (!val) return new Date().toISOString();
    const d = new Date(val);
    if (isNaN(d)) return new Date().toISOString();
    return d.toISOString();
  } catch { return new Date().toISOString(); }
}
async function getPublicIP() {
  try {
    const r = await fetch("https://api.ipify.org?format=json", { cache: "no-store" });
    const j = await r.json();
    return j.ip || "0.0.0.0";
  } catch { return "0.0.0.0"; }
}

// ---------- búsqueda (agrupada por nombre) ----------
async function searchByName(q) {
  const query = norm(q);
  if (!query) return [];
  const all = await fetchAllRows();

  const byName = new Map();
  for (const r of all) {
    const name = (r?.name ?? r?.Name ?? "").trim();
    if (!name) continue;
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(r);
  }

  const out = [];
  for (const [name, list] of byName.entries()) {
    if (norm(name).includes(query)) {
      list.sort((a, b) => {
        const ta = Date.parse(a?.date || a?.updatedAt || a?.createdAt || 0) || 0;
        const tb = Date.parse(b?.date || b?.updatedAt || b?.createdAt || 0) || 0;
        if (tb !== ta) return tb - ta;
        const ib = Number(b.id), ia = Number(a.id);
        if (Number.isFinite(ib) && Number.isFinite(ia) && ib !== ia) return ib - ia;
        return String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
      });
      const last = list[0] || null;
      out.push({
        name,
        list, // guardamos la lista para conocer IP/último
        last: last,
        count: list.length,
        lastStatus: last ? (last.status ?? last.Status ?? "—") : "—",
        lastDate: last ? (last.date || last.updatedAt || last.createdAt || null) : null,
      });
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

function renderResults(items) {
  const box = $("#searchResults");
  if (!box) return;
  if (!items.length) {
    box.innerHTML = `<div class="list-group-item text-muted">Sin resultados…</div>`;
    return;
  }
  box.innerHTML = items.map(it => {
    const fecha = it.lastDate ? new Date(it.lastDate).toLocaleString("es-MX", { timeZone: "America/Mexico_City" }) : "—";
    return `
      <div class="list-group-item d-flex justify-content-between align-items-center">
        <div>
          <div class="fw-semibold">${it.name}</div>
          <small class="text-muted">Último: ${it.lastStatus} · ${fecha} · ${it.count} registro(s)</small>
        </div>
        <div class="btn-group">
          <button class="btn btn-outline-warning btn-sm btn-edit" data-name="${it.name}">Editar</button>
          <button class="btn btn-outline-danger btn-sm btn-delete" data-name="${it.name}">Eliminar</button>
        </div>
      </div>`;
  }).join("");
}

// ---------- CRUD por nombre ----------
async function getRecordsByName(name) {
  const all = await fetchAllRows();
  return all.filter(r => (r?.name ?? r?.Name ?? "").trim() === name.trim());
}
async function deleteByName(name) {
  const items = await getRecordsByName(name);
  for (const r of items) {
    await fetch(`${ADMIN_API_URL}/${r.id}`, { method: "DELETE" });
    await sleep(120);
  }
  return items.length;
}
async function updateAllByName(oldName, { newName, newIP }) {
  // Actualiza (name, IP) en TODOS los registros con oldName
  const items = await getRecordsByName(oldName);
  for (const r of items) {
    const body = {};
    if (newName) body.name = newName;
    if (newIP) body.IP = newIP;
    if (Object.keys(body).length) {
      await fetch(`${ADMIN_API_URL}/${r.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await sleep(120);
    }
  }
  return items.length;
}

// ==========================================================
// Modal único (crear/editar) – MISMO DISEÑO
// - Modo "create": limpia campos; IP se autocompleta; POST
// - Modo "edit": precarga valores; PUT sobre todos los registros de ese nombre
// ==========================================================
function initCreateEditModal() {
  const btnNew   = $("#btnNew");
  const modalEl  = $("#recordModal");
  const form     = $("#recordForm");
  const title    = $("#modalTitle");
  const nameInp  = $("#recName");
  const ipInp    = $("#recIP");
  const dateInp  = $("#recDate");

  if (!btnNew || !modalEl || !form || !nameInp || !ipInp) return;

  // estado del modal
  // dataset.mode: "create" | "edit"
  // dataset.origName: nombre original en modo edición
  modalEl.dataset.mode = "create";
  modalEl.dataset.origName = "";

  // Abrir en modo CREAR (botón "Registrar dispositivo" ya tiene data-bs-toggle)
  modalEl.addEventListener("show.bs.modal", async () => {
    if (modalEl.dataset.mode === "edit") {
      // En edición, los valores ya fueron preparados antes de abrir
      title.textContent = "Editar dispositivo";
      form.classList.remove("was-validated");
      return;
    }
    // Crear
    title.textContent = "Registrar dispositivo";
    form.classList.remove("was-validated");
    nameInp.value = "";
    ipInp.value = await getPublicIP().catch(() => "");
    dateInp.value = "";
    setTimeout(() => nameInp.focus(), 100);
  });

  // Al cerrar, volver a modo create
  modalEl.addEventListener("hidden.bs.modal", () => {
    modalEl.dataset.mode = "create";
    modalEl.dataset.origName = "";
    form.classList.remove("was-validated");
  });

  // SUBMIT (Create o Edit)
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    form.classList.add("was-validated");

    const name = nameInp.value.trim();
    const ip   = ipInp.value.trim();
    if (!name || !ip) return;

    const mode = modalEl.dataset.mode;
    try {
      if (mode === "edit") {
        // EDITAR: actualiza todos los registros con el nombre original
        const orig = modalEl.dataset.origName;
        await updateAllByName(orig, { newName: name, newIP: ip });
      } else {
        // CREAR: crea un nuevo registro
        const payload = {
          name,
          status: "0%",
          IP: ip,
          date: dateInp.value ? localDatetimeToISO(dateInp.value) : new Date().toISOString(),
        };
        const res = await fetch(ADMIN_API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }

      // Cerrar modal
      const m = bootstrap.Modal.getOrCreateInstance(modalEl);
      m.hide();

      // Si hay búsqueda activa, refrescar
      if ($("#searchInput")?.value?.trim()) $("#btnSearch")?.click();
    } catch (e) {
      console.error(e);
      alert("No se pudo guardar el dispositivo.");
    }
  });

  // Delegación: botón EDITAR → abrir modal en modo edición
  const results = $("#searchResults");
  results.addEventListener("click", async (e) => {
    const editBtn = e.target.closest(".btn-edit");
    if (!editBtn) return;

    const name = editBtn.dataset.name;
    if (!name) return;

    // Buscar registros de ese nombre y tomar el último para precargar IP
    const items = await getRecordsByName(name);
    // ordenar por fecha/ID desc para obtener el más reciente
    items.sort((a, b) => {
      const ta = Date.parse(a?.date || a?.updatedAt || a?.createdAt || 0) || 0;
      const tb = Date.parse(b?.date || b?.updatedAt || b?.createdAt || 0) || 0;
      if (tb !== ta) return tb - ta;
      const ib = Number(b.id), ia = Number(a.id);
      if (Number.isFinite(ib) && Number.isFinite(ia) && ib !== ia) return ib - ia;
      return String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
    });
    const last = items[0] || null;

    // Preparar modal en modo edición
    modalEl.dataset.mode = "edit";
    modalEl.dataset.origName = name;
    $("#modalTitle").textContent = "Editar dispositivo";
    $("#recName").value = name;
    $("#recIP").value   = last?.IP || "";
    $("#recDate").value = ""; // opcional, no lo tocamos en edición

    // Mostrar modal
    const m = bootstrap.Modal.getOrCreateInstance(modalEl);
    m.show();
    setTimeout(() => $("#recName").focus(), 120);
  });
}

// ---------- UI búsqueda / eliminar ----------
function initSearchUI() {
  const input = $("#searchInput");
  const btnSearch = $("#btnSearch");
  const btnReload = $("#btnReload");
  const results = $("#searchResults");

  if (!input || !btnSearch || !results) return;

  async function run() {
    const items = await searchByName(input.value);
    renderResults(items);
  }

  btnSearch.addEventListener("click", run);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); run(); }});
  btnReload?.addEventListener("click", run);

  // eliminar ya se maneja en updateAllByName (arriba) pero aquí delegamos evento:
  results.addEventListener("click", async (e) => {
    const delBtn = e.target.closest(".btn-delete");
    if (!delBtn) return;
    const name = delBtn.dataset.name;
    if (!name) return;
    if (!confirm(`¿Eliminar TODOS los registros de "${name}"?`)) return;
    delBtn.disabled = true; delBtn.textContent = "Eliminando…";
    try {
      const n = await deleteByName(name);
      alert(`Se eliminaron ${n} registro(s) de "${name}".`);
      await run();
    } catch (err) {
      console.error(err); alert("Error al eliminar.");
    } finally {
      delBtn.disabled = false; delBtn.textContent = "Eliminar";
    }
  });
}

// ---------- bootstrap ----------
document.addEventListener("DOMContentLoaded", () => {
  initCreateEditModal();
  initSearchUI();
});
