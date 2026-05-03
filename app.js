/* ============================================================
   AgriIot · app.js  (Redesigned)
   ============================================================ */

let db;
let localPlants = {};
let appReady = false;

// ── Firebase Init ──────────────────────────────────────────
try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
  console.log("db" , db)
  setLoadingText("Connecting to AgriIot cloud…");
} catch (err) {
  showLoading(false);
  showAlert("error", "Firebase Error", "Could not initialize Firebase. Check firebase-config.js.");
  console.error(err);
}

// ── Listeners ─────────────────────────────────────────────
function startListeners() {
  console.log("Starting Firebase listeners...");
  if (!db) {
    console.log("db",db)
    return;
  };

  db.ref(".info/connected").on("value", (snap) => {
    const connected = !!snap.val();
    const dot = document.querySelector(".conn-dot");
    const label = document.querySelector(".conn-label");
    if (dot) dot.className = `conn-dot${connected ? " ok" : ""}`;
    if (label) label.textContent = connected ? "Firebase connected" : "Reconnecting…";
  });

  db.ref("currentPlant").on("value", (snap) => {
    const plantName = snap.val() || "Unknown";
    setText("current-plant-label", plantName);
    const select = document.getElementById("plant-select");
    if (select && [...select.options].some((o) => o.value === plantName)) {
      select.value = plantName;
    }
  });

  db.ref("sensors").on("value", (snap) => {
    const s = snap.val();
    if (!s) return;
    updateSensors(s);
  });

  db.ref("actuators").on("value", (snap) => {
    const a = snap.val();
    if (!a) return;
    updateActuators(a);
  });

  db.ref("system").on("value", (snap) => {
    const st = snap.val();
    if (!st) return;
    updateSystemHealth(st);
    updateDiagnostics(st);
    checkForSystemErrors(st);
  });

  db.ref("plants").on("value", (snap) => {
    localPlants = snap.val() || {};
    populatePlantDropdown(localPlants);
  });

  if (!appReady) {
    appReady = true;
    setTimeout(() => showLoading(false), 700);
  }
}

// ── Sensors ───────────────────────────────────────────────
function updateSensors(s) {
  console.log(s)
  const fmt = (v, d = 1) =>
    v !== null && v !== undefined && !isNaN(v) ? Number(v).toFixed(d) : "N/A";

  const temp = Number(s.temperature);
  const soil = Number(s.soilMoisture);
  const light = Number(s.lightPercent);

  setText("val-temp", fmt(s.temperature));
  setText("val-soil", fmt(s.soilMoisture, 0));
  setText("val-light", fmt(s.lightPercent, 0));
  setText("val-natural-light", `${fmt(s.dailyNaturalLightHours, 2)}h`);
  setText("val-supp-light", `${fmt(s.dailySupplementalLightHours, 2)}h`);
  setText("val-total-light", `${fmt(s.dailyTotalLightHours, 2)}h`);

  // Progress bars
  setBarWidth("bar-temp", clamp((temp - 0) / 60 * 100, 0, 100));
  setBarWidth("bar-soil", clamp(soil, 0, 100));
  setBarWidth("bar-light", clamp(light, 0, 100));
}

function setBarWidth(id, percent) {
  const el = document.getElementById(id);
  if (el) el.style.width = `${percent}%`;
}

function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

// ── Actuators ─────────────────────────────────────────────
function updateActuators(a) {
  setActuator("act-pump", a.pump);
  setActuator("act-fan", a.fan);
  setActuator("act-led", a.led);
}

function setActuator(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  const isOn = value === true || value === 1 || value === "ON";
  el.textContent = isOn ? "ON" : "OFF";
  el.className = `act-badge ${isOn ? "on" : "off"}`;
}

// ── System Health ─────────────────────────────────────────
function updateSystemHealth(st) {
  const wifiText = st.wifi?.statusText || (st.wifi?.connected ? "connected" : "unknown");
  const firebaseText = st.firebase?.ready
    ? "ready"
    : hasRealError(st.firebase?.lastError) ? "error" : "unknown";
  const timeText = st.time?.valid ? "synced" : "not ready";
  const dhtText = st.dht?.valid
    ? "ok"
    : hasRealError(st.dht?.lastError) ? "error" : "unknown";

  setBadge("sts-wifi", statusToClass(wifiText), wifiText);
  setBadge("sts-firebase", statusToClass(firebaseText), firebaseText);
  setBadge("sts-time", statusToClass(timeText), timeText);
  setBadge("sts-dht", statusToClass(dhtText), dhtText);

  setText("wifi-detail", hasRealError(st.wifi?.lastError) ? st.wifi.lastError : (st.wifi?.statusText || "No Wi-Fi issues"));
  setText("firebase-detail", hasRealError(st.firebase?.lastError) ? st.firebase.lastError : (st.firebase?.ready ? "Firebase ready" : "Waiting for Firebase"));
  setText("time-detail", hasRealError(st.time?.lastError) ? st.time.lastError : (st.time?.formatted || "Time unavailable"));
  setText("dht-detail", hasRealError(st.dht?.lastError) ? st.dht.lastError : (st.dht?.valid ? "Sensor healthy" : "No DHT data"));

  setText("hero-wifi", `Wi-Fi: ${wifiText}`);
  setText("hero-firebase", `Firebase: ${firebaseText}`);
  setText("hero-time", `Time: ${timeText}`);
}

function updateDiagnostics(st) {
  setText("err-wifi", normalizeError(st.wifi?.lastError, "No errors"));
  setText("err-firebase", normalizeError(st.firebase?.lastError, "No errors"));
  setText("err-time", normalizeError(st.time?.lastError, "No errors"));
  setText("err-dht", normalizeError(st.dht?.lastError, "No errors"));

  const alertText = st.alert?.visible
    ? `${normalizeLabel(st.alert?.severity, "info")} · ${normalizeLabel(st.alert?.title, "")} ${normalizeLabel(st.alert?.message, "")}`.trim()
    : "No active alert";

  setText("err-alert", alertText);
}

function checkForSystemErrors(st) {
  const problems = [];
  if (hasRealError(st.wifi?.lastError)) problems.push(`Wi-Fi: ${st.wifi.lastError}`);
  if (hasRealError(st.firebase?.lastError)) problems.push(`Firebase: ${st.firebase.lastError}`);
  if (hasRealError(st.time?.lastError)) problems.push(`Time: ${st.time.lastError}`);
  if (hasRealError(st.dht?.lastError)) problems.push(`DHT: ${st.dht.lastError}`);

  if (problems.length) {
    showAlert("warn", "System notices", problems.join(" · "), "system-notices", 4500);
  }
}

// ── Badge helpers ─────────────────────────────────────────
function statusToClass(status) {
  if (!status) return "unknown";
  const s = String(status).trim().toLowerCase();
  if (["ok", "connected", "ready", "synced", "dns ready"].includes(s)) return "ok";
  if (["warning", "warn", "reconnecting", "connecting", "not ready"].includes(s)) return "warn";
  if (["error", "failed", "fail", "disconnected", "dns failed"].includes(s)) return "error";
  return "unknown";
}

function setBadge(id, cssClass, label) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `badge ${cssClass}`;
  el.textContent = label || "unknown";
}

// ── Plant Dropdown ────────────────────────────────────────
function populatePlantDropdown(plants) {
  const select = document.getElementById("plant-select");
  if (!select) return;

  const currentVal = select.value;
  select.innerHTML = "";

  const names = Object.keys(plants).sort();

  if (!names.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "— No plants found —";
    select.appendChild(option);
    return;
  }

  names.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });

  if (currentVal && plants[currentVal]) select.value = currentVal;
}

// ── Button Actions ────────────────────────────────────────
document.getElementById("btn-set-plant").addEventListener("click", () => {
  const selected = document.getElementById("plant-select").value;
  if (!selected) { showAlert("warn", "No Plant Selected", "Choose a plant first."); return; }

  db.ref("currentPlant")
    .set(selected)
    .then(() => showAlert("ok", "Plant Updated", `Active plant set to "${selected}".`))
    .catch((err) => showAlert("error", "Update Failed", err.message));
});

document.getElementById("btn-add-plant").addEventListener("click", () => {
  const name = document.getElementById("new-name").value.trim();
  const tempMin = parseFloat(document.getElementById("new-temp-min").value);
  const tempMax = parseFloat(document.getElementById("new-temp-max").value);
  const moiMin = parseFloat(document.getElementById("new-moi-min").value);
  const moiMax = parseFloat(document.getElementById("new-moi-max").value);
  const lightHoursMin = parseFloat(document.getElementById("new-light-hours-min").value);
  const lightHoursMax = parseFloat(document.getElementById("new-light-hours-max").value);

  if (!name) { showAlert("warn", "Missing Plant Name", "Please enter a plant name."); return; }

  if ([tempMin, tempMax, moiMin, moiMax, lightHoursMin, lightHoursMax].some(Number.isNaN)) {
    showAlert("warn", "Incomplete Form", "Please fill all numeric fields.");
    return;
  }

  const newPlant = {
    temperature: { min: tempMin, max: tempMax },
    moisture: { min: moiMin, max: moiMax },
    lightHours: { min: lightHoursMin, max: lightHoursMax }
  };

  db.ref("plants/" + name)
    .set(newPlant)
    .then(() => { showAlert("ok", "Plant Added", `"${name}" was saved successfully.`); clearNewPlantForm(); })
    .catch((err) => showAlert("error", "Save Failed", err.message));
});

document.getElementById("btn-delete-plant").addEventListener("click", () => {
  const selected = document.getElementById("plant-select").value;
  if (!selected) { showAlert("warn", "Nothing Selected", "Choose a plant to delete."); return; }
  if (!confirm(`Delete plant "${selected}"?`)) return;

  db.ref("plants/" + selected)
    .remove()
    .then(() => showAlert("ok", "Deleted", `"${selected}" has been removed.`))
    .catch((err) => showAlert("error", "Delete Failed", err.message));
});

// ── Toast Alerts ──────────────────────────────────────────
function showAlert(type, title, message, id = null, autoDismiss = 5000) {
  const container = document.getElementById("alert-container");
  if (!container) return;

  if (id) {
    const existing = document.getElementById(`toast-${id}`);
    if (existing) existing.remove();
  }

  const icons = { ok: "✅", warn: "⚠️", error: "🚨" };
  const toast = document.createElement("div");
  toast.className = `alert-toast ${type}`;
  if (id) toast.id = `toast-${id}`;

  toast.innerHTML = `
    <span class="alert-icon">${icons[type] || "ℹ️"}</span>
    <div class="alert-body">
      <div class="alert-title">${title}</div>
      <div class="alert-msg">${message}</div>
    </div>
    <button class="alert-close" aria-label="Dismiss">✕</button>
  `;

  toast.querySelector(".alert-close").addEventListener("click", () => toast.remove());
  container.appendChild(toast);

  if (autoDismiss > 0) {
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, autoDismiss);
  }
}

// ── Utility ───────────────────────────────────────────────
function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value ?? "N/A";
}

function hasRealError(value) {
  if (value === null || value === undefined) return false;
  const v = String(value).trim().toLowerCase();
  return v !== "" && v !== "none" && v !== "no errors" && v !== "n/a" && v !== "null";
}

function normalizeError(value, fallback = "No errors") {
  return hasRealError(value) ? String(value) : fallback;
}

function normalizeLabel(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  const str = String(value).trim();
  if (!str) return fallback;
  const lower = str.toLowerCase();
  if (["none", "no errors", "n/a", "null"].includes(lower)) return fallback;
  return str;
}

function showLoading(visible) {
  const loading = document.getElementById("loading-screen");
  const app = document.getElementById("app");
  if (loading) loading.style.display = visible ? "flex" : "none";
  if (app) app.classList.toggle("hidden", visible);
}

function setLoadingText(text) {
  const el = document.getElementById("loading-text");
  if (el) el.textContent = text;
}

function clearNewPlantForm() {
  ["new-name", "new-temp-min", "new-temp-max", "new-moi-min", "new-moi-max", "new-light-hours-min", "new-light-hours-max"]
    .forEach((id) => { const el = document.getElementById(id); if (el) el.value = ""; });
}

// ── Clock ─────────────────────────────────────────────────
function startClock() {
  const el = document.getElementById("live-clock");
  if (!el) return;
  const tick = () => { el.textContent = new Date().toLocaleTimeString(); };
  tick();
  setInterval(tick, 1000);
}

// ── Sidebar Toggle ────────────────────────────────────────
const menuBtn = document.getElementById("menu-toggle");
const sidebar = document.querySelector(".sidebar");
if (menuBtn && sidebar) {
  menuBtn.addEventListener("click", () => {
    sidebar.classList.toggle("open");
  });
  document.addEventListener("click", (e) => {
    if (!sidebar.contains(e.target) && !menuBtn.contains(e.target)) {
      sidebar.classList.remove("open");
    }
  });
}

// ── Nav active links ──────────────────────────────────────
document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".nav-link").forEach((l) => l.classList.remove("active"));
    link.classList.add("active");
    if (window.innerWidth <= 860) sidebar.classList.remove("open");
  });
});

// ── Init ──────────────────────────────────────────────────

window.addEventListener("DOMContentLoaded", () => {
  showLoading(true);
  setLoadingText("Connecting to Firebase…");
  startClock();
  setTimeout(() => startListeners(), 700);
});