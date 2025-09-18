const API_URL = "https://68bb0de784055bce63f1052a.mockapi.io/api/v1/Persianas_IoT";

/* ========= Auto-sync del slider de dispositivos (corregido, sin ?t=) ========= */
const DEVICE_SELECT_ID = "deviceName";
const DEVICE_SYNC_MS = 3000;   // refresco cada 3 s
let __deviceSyncTimer = null;

// Trae todos los nombres con combinaciones que MockAPI admite (sin ?t=)
async function fetchAllDeviceNames() {
  const candidates = [
    `${API_URL}?page=1&limit=1000&sortBy=id&order=asc`,
    `${API_URL}?page=1&limit=1000&sortBy=date&order=desc`,
    `${API_URL}?page=1&limit=1000`,
    `${API_URL}` // último recurso
  ];

  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      if (!Array.isArray(data)) continue;

      const names = [...new Set(
        data
          .map(r => (r?.name ?? r?.Name ?? "").trim())
          .filter(Boolean)
      )].sort((a, b) => a.localeCompare(b));

      return names;
    } catch {
      // probar siguiente url
    }
  }
  return [];
}

async function syncDeviceOptions() {
  const sel = document.getElementById(DEVICE_SELECT_ID);
  if (!sel) return;

  const currentValue = sel.value; // conserva lo elegido
  const placeholder = sel.querySelector('option[value=""]') || sel.querySelector('option:disabled');

  const names = await fetchAllDeviceNames();

  // Opciones actuales (excluyendo placeholder)
  const current = Array.from(sel.options).map(o => o.value).filter(v => v !== "");

  // Quitar las que ya no existan
  current.forEach(v => {
    if (!names.includes(v)) {
      const opt = Array.from(sel.options).find(o => o.value === v);
      if (opt) opt.remove();
    }
  });

  // Agregar nuevas
  names.forEach(n => {
    const exists = Array.from(sel.options).some(o => o.value === n);
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = n;
      opt.textContent = n;
      sel.appendChild(opt);
    }
  });

  // Restaurar selección si sigue existiendo; si no, placeholder
  if (currentValue && names.includes(currentValue)) {
    sel.value = currentValue;
  } else if (placeholder) {
    sel.value = "";
  }
}
/* ========= FIN Auto-sync ========= */

document.addEventListener("DOMContentLoaded", () => {
  loadLastRecords();

  const form = document.getElementById("persianaForm");
  const deviceSelect = document.getElementById("deviceName");
  const statusSelect = document.getElementById("status");

  // --- NUEVO: sincronizar slider al cargar, en foco y por intervalo ---
  syncDeviceOptions();
  __deviceSyncTimer = setInterval(syncDeviceOptions, DEVICE_SYNC_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncDeviceOptions();
  });
  window.addEventListener("beforeunload", () => clearInterval(__deviceSyncTimer));
  // -------------------------------------------------------------------

  // Cambiar imagen al seleccionar estado
  statusSelect.addEventListener("change", () => {
    updateStatusImage(statusSelect.value);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = deviceSelect.value;
    const status = statusSelect.value;

    if (!name || !status) {
      form.classList.add("was-validated");
      alert("⚠️ Debes seleccionar un dispositivo y un estado antes de actualizar.");
      return;
    }

    const ip = await getPublicIP();

    const newRecord = {
      name: name,
      status: status,
      IP: ip,
      date: new Date().toISOString()
    };

    try {
      await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newRecord),
      });

      // Mantener selección y actualizar imagen
      form.classList.remove("was-validated");
      updateStatusImage(status);

      // Refrescar tabla
      loadLastRecords();

      // Resincronizar nombres por si hubo cambios en paralelo
      syncDeviceOptions();
    } catch (error) {
      console.error("Error al enviar registro:", error);
    }
  });
});

// Imagen según estado
function updateStatusImage(status) {
  const imgContainer = document.getElementById("statusImage").querySelector("img");
  const statusMap = {
    "0%": "images/0.png",
    "20%": "images/20.png",
    "40%": "images/40.png",
    "60%": "images/60.png",
    "80%": "images/80.png",
    "100%": "images/100.png",
  };
  imgContainer.src = statusMap[status] || "images/0.png";
}

// Helper para setear valor si existe en el select
function setSelectValue(selectEl, value) {
  const exists = Array.from(selectEl.options).some(opt => opt.value === value);
  if (exists) selectEl.value = value;
}

// Últimos 5 registros (ordenados por fecha desc)
async function loadLastRecords() {
  try {
    const url = `${API_URL}?page=1&limit=5&sortBy=date&order=desc`;
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();

    const tbody = document.querySelector("#recordsTable tbody");
    tbody.innerHTML = "";

    const rows = Array.isArray(data) ? data.slice(0, 5) : [];

    rows.forEach(record => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${record.id}</td>
        <td>${record.name}</td>
        <td>${record.status}</td>
        <td>${record.IP}</td>
        <td>${new Date(record.date).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}</td>
      `;
      tbody.appendChild(tr);
    });

    if (rows.length > 0) {
      const last = rows[0];
      setSelectValue(document.getElementById("deviceName"), last.name);
      setSelectValue(document.getElementById("status"), last.status);
      updateStatusImage(last.status);
    }
  } catch (error) {
    console.error("Error al cargar registros:", error);
  }
}

// IP pública
async function getPublicIP() {
  try {
    const res = await fetch("https://api.ipify.org?format=json", { cache: "no-store" });
    const data = await res.json();
    return data.ip;
  } catch (error) {
    console.error("Error al obtener IP:", error);
    return "0.0.0.0";
  }
}
