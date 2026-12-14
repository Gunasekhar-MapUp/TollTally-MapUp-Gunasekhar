// TollTally (mini) dashboard. Every number on it comes from my API (the Lambda functions in api/), through /api.
// Pages: #/ overview, #/trips, #/trips/<id> (trip details with a map), #/vehicles.

const API = "/api";
const view = document.getElementById("view");
const dates = document.getElementById("dates");
const state = { from: "2026-09-03", to: "2026-12-03" };  // the whole data set by default

// ---------- helpers ----------
async function api(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null));
  const res = await fetch(`${API}${path}${query.size ? "?" + query : ""}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}
const money = (v) => v == null ? "–" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (v) => (v ?? 0).toLocaleString("en-US");
const km = (v) => v == null ? "–" : Math.round(v).toLocaleString("en-US") + " km";
const time = (iso) => iso ? iso.replace("T", " ").replace(/:\d\dZ$/, "") : "–";  // UTC, to the minute
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const range = () => ({ from: state.from, to: state.to });
const hours = (a, b) => { const h = (new Date(b) - new Date(a)) / 36e5; return `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min`; };

function bars(rows, label, value, fmt, link) {
  const top = Math.max(...rows.map(value), 1);
  return `<div class="bars">${rows.map((r) => `
    <div class="bar"><span class="name">${link ? `<a href="${link(r)}">${esc(label(r))}</a>` : esc(label(r))}</span>
      <span class="track"><span class="fill" style="display:block;width:${(value(r) / top * 100).toFixed(1)}%"></span></span>
      <span class="val">${fmt(value(r))}</span></div>`).join("")}</div>`;
}

// Google encoded polyline (precision 5), as the API returns the road driven.
function decodePolyline(s) {
  const points = []; let i = 0, lat = 0, lng = 0;
  while (i < s.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b;
      do { b = s.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lng += delta;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

// ---------- pages ----------
async function overview() {
  const [s, ins] = await Promise.all([api("/summary", range()), api("/insights", range())]);
  const maxHour = Math.max(...ins.by_hour.map((h) => h.tolls), 1);
  const maxDay = Math.max(...ins.by_day.map((d) => d.cost), 1);
  const hourly = Array.from({ length: 24 }, (_, h) => ins.by_hour.find((x) => x.hour === h) || { hour: h, tolls: 0, cost: 0 });
  view.innerHTML = `
    <h1>Overview</h1>
    <p class="muted">${s.from} to ${s.to} · costs at the tag (cheapest) rate${s.currencies.length ? " · " + s.currencies.join(", ") : ""}</p>
    <div class="tiles">
      <div class="tile main"><b>${money(s.total_cost)}</b><span>total toll cost</span></div>
      <div class="tile"><b>${count(s.toll_count)}</b><span>tolls</span></div>
      <div class="tile"><b>${count(s.trips)}</b><span>trips${s.trips_not_priced ? ` (${s.trips_not_priced} not priced)` : ""}</span></div>
      <div class="tile"><b>${count(s.vehicles)}</b><span>vehicles driving</span></div>
      <div class="tile"><b>${money(s.total_cost_max)}</b><span>if paid by cash or plate</span></div>
      <div class="tile"><b>${km(s.distance_km)}</b><span>driven</span></div>
    </div>
    <div class="grid">
      <div class="card"><h2>Top vehicles by cost</h2>
        ${bars(s.by_vehicle.slice(0, 10), (v) => v.vehicle_id, (v) => v.cost, money, (v) => `#/trips?vehicle=${v.vehicle_id}`)}
        <p><a href="#/vehicles">All vehicles →</a></p></div>
      <div class="card"><h2>Most expensive roads</h2>
        ${bars(ins.by_road, (r) => r.road, (r) => r.cost, money)}</div>
      <div class="card"><h2>Cost per day</h2>
        <div class="cols">${ins.by_day.map((d) => `<div title="${d.date}: ${money(d.cost)}, ${d.tolls} tolls, ${d.trips} trips" style="height:${(d.cost / maxDay * 100).toFixed(1)}%"></div>`).join("")}</div>
        <div class="axis"><span>${ins.by_day[0]?.date ?? ""}</span><span>${ins.by_day.at(-1)?.date ?? ""}</span></div></div>
      <div class="card"><h2>Tolls by hour of day <span class="muted">(truck's local time)</span></h2>
        <div class="cols">${hourly.map((h) => `<div title="${h.hour}:00: ${h.tolls} tolls, ${money(h.cost)}" style="height:${(h.tolls / maxHour * 100).toFixed(1)}%"></div>`).join("")}</div>
        <div class="axis"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div></div>
    </div>`;
}

const TRIP_COLUMNS = [  // [label, sort key or null, cell, numeric?]
  ["Start (UTC)", "start_time", (t) => time(t.start_time)],
  ["Vehicle", "vehicle_id", (t) => t.vehicle_id],
  ["Duration", null, (t) => hours(t.start_time, t.end_time)],
  ["Distance", "distance_km", (t) => km(t.distance_km ?? t.gps_km), true],
  ["Tolls", "toll_count", (t) => t.toll_count ?? "–", true],
  ["Cost (tag)", "toll_cost", (t) => t.status === "ok" ? money(t.toll_cost) : `<span class="badge err">${esc(t.status)}</span>`, true],
  ["Cash / plate", "toll_cost_max", (t) => money(t.toll_cost_max), true],
];

async function trips(params) {
  const q = { sort: "start_time", order: "desc", page: 1, tolled: "true", vehicle: "", ...params };
  const [list, vs] = await Promise.all([
    api("/trips", { ...range(), ...q, page_size: 50 }),
    api("/vehicles"),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / 50));
  const go = (change) => `#/trips?${new URLSearchParams({ ...q, ...change })}`;
  view.innerHTML = `
    <h1>Trips</h1>
    <div class="filters">
      <label>Vehicle <select id="vehicle"><option value="">All vehicles</option>
        ${vs.vehicles.map((v) => `<option ${v.vehicle_id === q.vehicle ? "selected" : ""}>${v.vehicle_id}</option>`).join("")}</select></label>
      <label><input type="checkbox" id="tolled" ${q.tolled === "true" ? "checked" : ""}> Only trips with tolls</label>
      <span class="muted">${count(list.total)} trips · click a column to sort, a row for the map</span>
    </div>
    <div class="table-wrap"><table>
      <thead><tr>${TRIP_COLUMNS.map(([label, key, , num]) => key
        ? `<th class="sort ${num ? "num" : ""} ${q.sort === key ? "on" : ""}" data-sort="${key}">${label}${q.sort === key ? (q.order === "asc" ? " ↑" : " ↓") : ""}</th>`
        : `<th>${label}</th>`).join("")}</tr></thead>
      <tbody>${list.trips.map((t) => `<tr class="link" data-id="${esc(t.trip_id)}">${TRIP_COLUMNS.map(([, , cell, num]) => `<td class="${num ? "num" : ""}">${cell(t)}</td>`).join("")}</tr>`).join("")
        || `<tr><td colspan="7" class="muted">No trips for these filters.</td></tr>`}</tbody>
    </table></div>
    <div class="pager">
      <button ${q.page <= 1 ? "disabled" : ""} data-go="${go({ page: +q.page - 1 })}">← Previous</button>
      <span class="muted">Page ${q.page} of ${pages}</span>
      <button ${q.page >= pages ? "disabled" : ""} data-go="${go({ page: +q.page + 1 })}">Next →</button>
    </div>`;
  view.querySelector("#vehicle").onchange = (e) => location.hash = go({ vehicle: e.target.value, page: 1 });
  view.querySelector("#tolled").onchange = (e) => location.hash = go({ tolled: e.target.checked ? "true" : "", page: 1 });
  view.querySelectorAll("th[data-sort]").forEach((th) => th.onclick = () => {
    const order = q.sort === th.dataset.sort && q.order === "desc" ? "asc" : "desc";
    location.hash = go({ sort: th.dataset.sort, order, page: 1 });
  });
  view.querySelectorAll("tr[data-id]").forEach((tr) => tr.onclick = () => location.hash = `#/trips/${tr.dataset.id}`);
  view.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => location.hash = b.dataset.go);
}

async function trip(id) {
  const t = await api(`/trips/${encodeURIComponent(id)}`);
  const notes = [];
  if (t.parts > 1) notes.push(`This trip is ${t.parts} of my trips joined, so a ticket road isn't cut in the middle.`);
  if (t.open_tickets?.length) notes.push(`A ticket road is still cut: ${t.open_tickets.map(esc).join(", ")}.`);
  if (t.status !== "ok") notes.push(`The API didn't price this trip (${esc(t.status)}).`);
  if (t.express_lane_count) notes.push(`${t.express_lane_count} express-lane toll(s) in grey: optional lanes, not counted in the cost.`);
  view.innerHTML = `
    <p><a href="javascript:history.back()">← Back</a></p>
    <h1>Trip ${esc(t.trip_id)}</h1>
    <p class="muted">Vehicle <a href="#/trips?vehicle=${t.vehicle_id}">${t.vehicle_id}</a> (${esc(t.vehicle_type)}) ·
      ${time(t.start_time)} → ${time(t.end_time)} UTC · ${hours(t.start_time, t.end_time)}</p>
    <div class="tiles">
      <div class="tile main"><b>${money(t.toll_cost)}</b><span>toll cost (tag)</span></div>
      <div class="tile"><b>${money(t.toll_cost_max)}</b><span>if paid by cash or plate</span></div>
      <div class="tile"><b>${t.toll_count ?? "–"}</b><span>tolls</span></div>
      <div class="tile"><b>${km(t.distance_km ?? t.gps_km)}</b><span>driven</span></div>
    </div>
    ${notes.map((n) => `<p class="note">${n}</p>`).join("")}
    <div id="map"></div>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Time (UTC)</th><th>Toll</th><th>Road</th><th>Type</th>
        <th class="num">Tag</th><th class="num">Cash</th><th class="num">Plate</th></tr></thead>
      <tbody>${t.tolls.map((x) => `<tr class="${x.express_lane ? "grey" : ""}">
        <td>${x.seq}</td><td>${time(x.time)}</td><td>${esc(x.toll_name)}${x.express_lane ? " (express lane, not counted)" : ""}</td>
        <td>${esc(x.road)}</td><td><span class="badge ${x.toll_type}">${x.toll_type}</span></td>
        <td class="num">${money(x.cost_tag)}</td><td class="num">${money(x.cost_cash)}</td><td class="num">${money(x.cost_plate)}</td></tr>`).join("")
        || `<tr><td colspan="8" class="muted">No tolls on this trip.</td></tr>`}</tbody>
    </table></div>`;

  const map = L.map("map");
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const road = t.route?.polyline ? L.polyline(decodePolyline(t.route.polyline), { color: "#2563eb", weight: 4 }).addTo(map) : null;
  const markers = t.tolls.filter((x) => x.lat != null).map((x) => L.circleMarker([x.lat, x.lng], {
    radius: 8, weight: 2, color: "#fff", fillOpacity: 1,
    fillColor: x.express_lane ? "#9aa3b2" : x.toll_type === "ticket" ? "#d97706" : "#2563eb",
  }).bindPopup(`<b>${esc(x.toll_name)}</b><br>${esc(x.road)} · ${x.toll_type}<br>${time(x.time)} UTC<br>
     Tag ${money(x.cost_tag)} · Cash ${money(x.cost_cash)} · Plate ${money(x.cost_plate)}`).addTo(map));
  const group = L.featureGroup([...(road ? [road] : []), ...markers]);
  if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [24, 24] });
  else map.setView([39.5, -84], 5);
}

async function vehicles() {
  const vs = await api("/vehicles", range());
  const total = vs.vehicles.reduce((a, v) => a + v.cost, 0);
  const top = Math.max(...vs.vehicles.map((v) => v.cost), 1);
  view.innerHTML = `
    <h1>Vehicles</h1>
    <p class="muted">${vs.count} vehicles · ${money(total)} in tolls · click a vehicle for its trips</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Vehicle</th><th>Type</th><th class="num">Trips</th><th class="num">Tolls</th>
        <th class="num">Cost (tag)</th><th style="width:28%"></th><th class="num">Cash / plate</th><th class="num">Distance</th></tr></thead>
      <tbody>${vs.vehicles.map((v) => `<tr class="link" data-id="${v.vehicle_id}">
        <td>${v.vehicle_id}</td><td>${esc(v.vehicle_type)}</td><td class="num">${count(v.trips)}</td><td class="num">${count(v.toll_count)}</td>
        <td class="num">${money(v.cost)}</td>
        <td><div class="track" style="height:10px;background:var(--bg);border-radius:5px"><div class="fill" style="height:10px;border-radius:5px;background:var(--blue);width:${(v.cost / top * 100).toFixed(1)}%"></div></div></td>
        <td class="num">${money(v.cost_max)}</td><td class="num">${km(v.distance_km)}</td></tr>`).join("")}</tbody>
    </table></div>`;
  view.querySelectorAll("tr[data-id]").forEach((tr) => tr.onclick = () => location.hash = `#/trips?vehicle=${tr.dataset.id}`);
}

// ---------- router and date filter ----------
async function render() {
  const [path, query] = location.hash.slice(1).split("?");
  const params = Object.fromEntries(new URLSearchParams(query));
  const parts = (path || "/").split("/").filter(Boolean);  // "", ["trips"], ["trips", id], ["vehicles"]
  const page = parts[0] === "trips" && parts[1] ? "trip" : parts[0] || "overview";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.dataset.page === (page === "trip" ? "trips" : page)));
  dates.classList.toggle("hidden", page === "trip");
  dates.from.value = state.from; dates.to.value = state.to;
  dates.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("on", b.dataset.range === `${state.from},${state.to}`));
  view.innerHTML = `<p class="muted">Loading…</p>`;
  try {
    if (page === "overview") await overview();
    else if (page === "trips") await trips(params);
    else if (page === "trip") await trip(decodeURIComponent(parts.slice(1).join("/")));
    else if (page === "vehicles") await vehicles();
    else view.innerHTML = `<p class="error">No page here. <a href="#/">Go to the overview</a></p>`;
  } catch (e) {
    view.innerHTML = `<p class="error">Couldn't load this page: ${esc(e.message)}. Is the API running?</p>`;
  }
}

function setRange(from, to) {
  if (from > to) [from, to] = [to, from];
  Object.assign(state, { from, to });
  localStorage.setItem("range", JSON.stringify(state));
  // a new date range starts the trips list again from page 1
  location.hash.startsWith("#/trips?") ? (location.hash = location.hash.replace(/([?&])page=\d+/, "$1page=1")) : render();
}

dates.addEventListener("change", () => dates.from.value && dates.to.value && setRange(dates.from.value, dates.to.value));
dates.querySelectorAll("[data-range]").forEach((b) => b.onclick = () => setRange(...b.dataset.range.split(",")));
Object.assign(state, JSON.parse(localStorage.getItem("range") || "{}"));
window.addEventListener("hashchange", render);
render();
