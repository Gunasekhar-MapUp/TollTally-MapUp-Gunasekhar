// TollTally (mini): the pages and the router. Every number comes from my API (the Lambda functions in api/), through /api.
//
//   #/                  dashboard            #/units             every truck
//   #/trips             trips                #/units/<id>        one truck (tabs: overview, trips, transactions)
//   #/trips/<id>        one trip, on a map   #/roads             cost by road and state
//   #/transactions      every toll           #/savings           what a missing tag costs
//   #/compare           two date ranges,     #/checks            prices and trips worth checking
//                       side by side
//
// A page is a function that returns { title, sub, html, ready }. `ready` runs once the HTML is on the screen.

const $ = (selector) => document.querySelector(selector);
const view = $("#view");
const ALL_DATA = { from: "2026-09-03", to: "2026-12-03" };
const state = {
  ranges: [[ALL_DATA.from, ALL_DATA.to]],  // the chosen dates: one or more [first day, last day], in order
  express: false,  // the switch at the top: count express-lane tolls too
};
const express = () => state.express ? { express: "true" } : {};
/** The chosen dates as the API takes them (`from` and `to` for one range, `dates` for several), and the express switch. */
const range = () => ({ ...(state.ranges.length === 1 ? { from: state.ranges[0][0], to: state.ranges[0][1] }
  : { dates: state.ranges.map((r) => r.join("..")).join(",") }), ...express() });
const oneDay = () => state.ranges.length === 1 && state.ranges[0][0] === state.ranges[0][1];
const fileDates = () => state.ranges.map((r) => r.join("_")).join("+") + (state.express ? "_with-express" : "");  // for the names of exported files
const PAGE_SIZE = 50;

// The truck names TollTally uses. 4 of the 71 trucks have no name there, so they show their ID.
let names = {};
const unitName = (id) => names[id] || id;
const unitCell = (id) => `<a href="#/units/${id}">${esc(unitName(id))}</a>`;
const link = (path, params) => `#/${path}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null))}`;

// What a truck of 7'6" or more pays, against the low price used when its height is unknown. Measured by sending
// trips to the toll API with and without a height (scripts/height_test.py). New York has one price for 5 axles.
const HEIGHT_RATIO = {
  "Pennsylvania Tpke": { "3AxlesTruck": 1.333, "5AxlesTruck": 1.6 },
  "New York State Thruway": { "3AxlesTruck": 2.204 },
  "Ohio Tpke": { "3AxlesTruck": 1.189, "5AxlesTruck": 1.156 },
};
const heightRows = (insights) => insights.by_height
  .filter((r) => HEIGHT_RATIO[r.road]?.[r.vehicle_type])
  .map((r) => ({ ...r, tall: r.cost * HEIGHT_RATIO[r.road][r.vehicle_type] }));
const sum = (rows, value) => rows.reduce((total, r) => total + value(r), 0);

// ---------- dashboard ----------
async function dashboard() {
  const before = earlierRange();
  const [s, ins, tolled, notPriced, gpsLost, previous] = await Promise.all([
    api("/summary", range()), api("/insights", range()),
    api("/trips", { ...range(), tolled: "true", page_size: 1 }),
    api("/trips", { ...range(), check: "not_priced", page_size: 1 }),
    api("/trips", { ...range(), check: "gps_lost", page_size: 1 }),
    before ? api("/summary", { ...before, ...express() }) : null,
  ]);
  const paying = s.by_vehicle.filter((v) => v.toll_count > 0);
  const tall = heightRows(ins);
  const change = previous?.total_cost
    ? `${s.total_cost >= previous.total_cost ? "▲" : "▼"} ${percent(Math.abs(s.total_cost - previous.total_cost), previous.total_cost)} vs ${before.from === before.to ? day(before.from) : `${day(before.from)} – ${day(before.to)}`}`
    : "at the tag price";
  const alerts = [
    tall.length && ["roads-height", "Prices assume low trucks", "Set truck heights to fix", "about +" + dollars(sum(tall, (r) => r.tall - r.cost))],
    ins.eastbound_eastgate?.tolls && ["eastgate", "Eastgate charged eastbound", `${ins.eastbound_eastgate.tolls} tolls that don't exist`, "−" + dollars(ins.eastbound_eastgate.cost)],
    gpsLost.total && ["gps", "GPS lost while driving", "Tolls in between aren't counted", `${count(gpsLost.total)} trips`],
    notPriced.total && ["unpriced", "Trips without a price", "The toll API refused them", `${count(notPriced.total)} trips`],
  ].filter(Boolean);

  return {
    title: "Dashboard",
    sub: "What your fleet paid in tolls, estimated from its GPS",
    html: `
      <div class="kpis">
        ${kpi("Toll cost", whole(s.total_cost), change, true, sparkline([...ins.by_day].sort((x, y) => x.date.localeCompare(y.date)).map((d) => d.cost)))}
        ${kpi("Tolls", count(s.toll_count), s.toll_count ? `${dollars(s.total_cost / s.toll_count)} on average` : "")}
        ${kpi("Trips with tolls", count(tolled.total), `of ${count(s.trips)} trips`, false, gauge(tolled.total, s.trips))}
        ${kpi("Units with tolls", count(paying.length), `of ${count(s.vehicles)} that drove`, false, gauge(paying.length, s.vehicles))}
        ${kpi("Cost per 100 km", s.distance_km ? money(s.total_cost / s.distance_km * 100) : "–", `${km(s.distance_km)} driven`)}
        ${kpi("Extra without a tag", whole(s.total_cost_max - s.total_cost), `<a href="#/savings">See by road</a>`)}
      </div>
      ${s.express_lanes.tolls ? `<p class="note">${expressNote(s.express_lanes)}</p>` : ""}
      <div class="grid lead">
        ${card("Toll cost per day", dailyChart(ins.by_day), { note: oneDay() ? "" : "Select a day to see only that day" })}
        ${card("Needs attention", alerts.length ? `<ul class="alerts">${alerts.map(([anchor, title, text, amount]) => `
          <li><a href="#/checks?show=${anchor}"><svg viewBox="0 0 24 24"><path d="M12 3 2 20h20zM12 10v4M12 17h.01"/></svg>
            <span><b>${title}</b><small>${text}</small></span><span class="amount">${amount}</span></a></li>`).join("")}</ul>`
          : empty("Nothing to check in these dates."))}
      </div>
      ${card("Toll plazas", ins.by_plaza.length ? plazaCard(ins.by_plaza) : empty("No tolls in these dates."), ins.by_plaza.length ? {
        note: `${count(ins.by_plaza.length)} plazas in ${ins.by_state.length} states · top state ${ins.by_state[0].state} ${whole(ins.by_state[0].cost)}`,
        link: `<button type="button" class="ghost" id="plaza-view">Show table</button>` } : {})}
      <div class="grid">
        ${card("Top units by cost", barChart(paying.slice(0, 8).map((v) => ({
          label: unitName(v.vehicle_id), value: v.cost, href: `#/units/${v.vehicle_id}`,
          tip: `${unitName(v.vehicle_id)}\n${money(v.cost)} · ${count(v.toll_count)} tolls · ${count(v.trips)} trips` })), dollars),
          { link: `<a href="#/units">All units →</a>` })}
        ${card("Top roads by cost", barChart(ins.by_road.slice(0, 8).map(roadBar), dollars), { link: `<a href="#/roads">All roads →</a>` })}
        ${card("Tolls by hour", hourChart(ins.by_hour), { note: "Local time at the toll plaza" })}
        ${card("Cost by state", donut(ins.by_state.map(stateBar), dollars, `${ins.by_state.length} states`), { link: `<a href="#/roads?tab=states">All states →</a>` })}
      </div>`,
    ready() { if (ins.by_plaza.length) tollMap(ins.by_plaza); },
  };
}

/** What the express switch does to the dashboard's totals, in words. */
function expressNote({ tolls, cost, without_price }) {
  const some = `<b>${count(tolls)} express-lane ${tolls === 1 ? "toll" : "tolls"}, ${whole(cost)},</b> ${tolls === 1 ? "is" : "are"}`;
  return `${some} ${state.express ? "included" : "not included"} in these numbers. Express lanes are optional, and the GPS can't show which lane the truck used.${
    without_price ? ` ${count(without_price)} of them ${without_price === 1 ? "has" : "have"} no price${state.express ? ", so " + (without_price === 1 ? "it counts" : "they count") + " as $0" : ""}.` : ""}`;
}

/** Toll spend bands for the plaza map: [up to, class, legend]. */
const SPEND = [[250, "low", "under $250"], [1000, "mid", "$250 – $1k"], [5000, "high", "$1k – $5k"], [Infinity, "top", "over $5k"]];
const spend = (cost) => SPEND.find(([top]) => cost < top)[1];
const short = (v) => v < 1000 ? `$${Math.round(v)}` : v < 9950 ? `$${(v / 1000).toFixed(1).replace(".0", "")}k` : `$${Math.round(v / 1000)}k`;

/** The plaza map, its legend, and the same plazas as a table (the "Show table" button swaps them). */
const plazaCard = (plazas) => `<div id="toll-map"></div>
  <div id="plaza-table" hidden>${table([
    { label: "Plaza", cell: (p) => esc(p.name) }, { label: "Road", cell: (p) => esc(p.road) }, { label: "State", cell: (p) => esc(p.state) },
    { label: "Tolls", num: true, cell: (p) => count(p.tolls) }, { label: "Cost", num: true, cell: (p) => whole(p.cost) },
  ], [...plazas].sort((a, b) => b.cost - a.cost))}</div>
  <p class="legend"><b>Toll spend in the area</b>${SPEND.map(([, cls, label]) => `<span><i class="dot ${cls}"></i>${label}</span>`).join("")}</p>
  <p class="hint">Bubbles group nearby plazas · click one to zoom in · ticket roads are shown at the exit</p>`;

/** Every toll plaza passed. Plazas close together share one bubble with their toll cost until you zoom in; the colour is the spend band. */
function tollMap(plazas) {
  const map = openMap("toll-map");
  // This map is in the middle of a long page, so the wheel scrolls past it until the mouse is moved over the map.
  map.scrollWheelZoom.disable();
  map.on("mousemove", ({ originalEvent: e }) => (e.movementX || e.movementY) && map.scrollWheelZoom.enable());
  map.on("mouseout", () => map.scrollWheelZoom.disable());
  const bubble = (cost) => {
    const size = { low: 34, mid: 38, high: 44, top: 54 }[spend(cost)];
    return L.divIcon({ className: `plaza group ${spend(cost)}`, iconSize: [size, size], html: short(cost) });
  };
  const dot = (cost) => L.divIcon({ className: `plaza ${spend(cost)}`, iconSize: [16, 16] });  // one plaza on its own: a dot, its cost in the popup
  const groups = L.markerClusterGroup({ maxClusterRadius: 60, showCoverageOnHover: false,
    iconCreateFunction: (group) => bubble(sum(group.getAllChildMarkers(), (m) => m.options.cost)) });
  groups.addLayers(plazas.map((p) => L.marker([p.lat, p.lng], { icon: dot(p.cost), cost: p.cost, title: p.name })
    .bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.road)}, ${esc(p.state)}<br>${count(p.tolls)} ${p.tolls === 1 ? "toll" : "tolls"} · ${whole(p.cost)}`)));
  const showAll = () => map.fitBounds(groups.getBounds(), { padding: [24, 24] });
  map.addLayer(groups);
  showAll();
  // Show all and Expand, top right. Expand lays the map over the page; Close or Esc puts it back. The card's blur would trap a
  // fixed map inside the card, so the map moves to <body> while it's expanded, and back to its place after.
  const box = map.getContainer();
  const place = document.createComment("toll map");
  const onKey = (e) => e.key === "Escape" && expand(false);
  const expand = (on) => {
    if (on) { box.replaceWith(place); document.body.append(box); addEventListener("hashchange", () => expand(false), { once: true }); }  // another page: put it back
    else place.replaceWith(box);
    document[on ? "addEventListener" : "removeEventListener"]("keydown", onKey);
    box.classList.toggle("expanded", on);
    box.querySelector('[data-do="expand"]').textContent = on ? "Close" : "Expand";
    map.invalidateSize();
  };
  const tools = L.control({ position: "topright" });
  tools.onAdd = () => {
    const bar = L.DomUtil.create("div", "map-tools");
    bar.innerHTML = `<button type="button" data-do="all">Show all</button><button type="button" data-do="expand">Expand</button>`;
    L.DomEvent.disableClickPropagation(bar);
    bar.onclick = ({ target }) => {
      if (target.dataset.do === "all") showAll();
      if (target.dataset.do === "expand") expand(!box.classList.contains("expanded"));
    };
    return bar;
  };
  tools.addTo(map);
  $("#plaza-view").onclick = ({ target }) => {
    const toTable = $("#plaza-table").hidden;
    $("#plaza-table").hidden = !toTable;
    map.getContainer().hidden = toTable;
    target.textContent = toTable ? "Show map" : "Show table";
    if (!toTable) map.invalidateSize();
  };
}

function openMap(id) {
  const map = L.map(id);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  return map;
}

const roadBar = (r) => ({ label: r.road, value: r.cost, href: link("transactions", { road: r.road }), tip: `${r.road}\n${money(r.cost)} · ${count(r.tolls)} tolls` });
const stateBar = (r) => ({ label: stateName(r.state), value: r.cost, href: link("transactions", { state: r.state }), tip: `${stateName(r.state)}\n${money(r.cost)} · ${count(r.tolls)} tolls` });
const stateName = (code) => STATES[code] || code;
const STATES = { AL: "Alabama", CO: "Colorado", DE: "Delaware", FL: "Florida", IL: "Illinois", IN: "Indiana", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", MA: "Massachusetts", MD: "Maryland", ME: "Maine", MI: "Michigan", NC: "North Carolina", NH: "New Hampshire", NJ: "New Jersey",
  NY: "New York", OH: "Ohio", OK: "Oklahoma", PA: "Pennsylvania", SC: "South Carolina", TX: "Texas", VA: "Virginia", WV: "West Virginia" };

/** The parts of the ranges before the first day or after the last day of the data. */
const outsideData = (ranges) => ranges.flatMap(([from, to]) => [
  from < ALL_DATA.from && [from, to < ALL_DATA.from ? to : addDays(ALL_DATA.from, -1)],
  to > ALL_DATA.to && [from > ALL_DATA.to ? from : addDays(ALL_DATA.to, 1), to],
].filter(Boolean));

/** The same number of days just before the chosen dates. Null when the data doesn't go back that far, or for several ranges. */
function earlierRange() {
  if (state.ranges.length > 1) return null;
  const [from, to] = state.ranges[0];
  const start = addDays(from, -daysIn(state.ranges));
  return start >= ALL_DATA.from && to <= ALL_DATA.to ? { from: start, to: addDays(from, -1) } : null;
}

/** `highest` gives two charts the same scale; `pick` makes each day a button that filters by that day. */
function dailyChart(byDay, { ranges = state.ranges, highest, pick = true } = {}) {
  const found = new Map(byDay.map((d) => [d.date, d]));
  // Only the chosen days, and only those in the data: a day without data isn't a day with $0. A null is a break between ranges.
  const days = [];
  for (const [from, to] of ranges) {
    const last = to < ALL_DATA.to ? to : ALL_DATA.to;
    let date = from > ALL_DATA.from ? from : ALL_DATA.from;
    if (date <= last && days.length) days.push(null);
    for (; date <= last; date = addDays(date, 1)) days.push(date);
  }
  const rows = days.map((date) => {
    if (!date) return { value: 0, gap: true };
    const d = found.get(date) || { cost: 0, tolls: 0, trips: 0 };
    return { value: d.cost, pick: pick && date, tip: `${day(date, { weekday: "short", day: "numeric", month: "short" })}\n${money(d.cost)} · ${count(d.tolls)} tolls · ${count(d.trips)} trips` };
  });
  const ticks = days.length < 3 ? days : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (days.length - 1))).map((i) => days[i] || days[i + 1]);
  return columnChart(rows, dollars, [...new Set(ticks)].map((d) => day(d)), highest);
}

function hourChart(byHour) {
  const rows = Array.from({ length: 24 }, (_, h) => byHour.find((x) => x.hour === h) || { hour: h, tolls: 0, cost: 0 });
  return columnChart(rows.map((h) => ({ value: h.tolls, tip: `${h.hour}:00 – ${h.hour}:59\n${count(h.tolls)} tolls · ${money(h.cost)}` })),
    (v) => count(Math.round(v)), ["0:00", "6:00", "12:00", "18:00", "23:00"]);
}

// ---------- trips ----------
const TRIP_COLUMNS = [
  { label: "Start (UTC)", sort: "start_time", cell: (t) => `<a href="#/trips/${esc(t.trip_id)}">${time(t.start_time)}</a>` },
  { label: "Unit", sort: "vehicle_id", cell: (t) => unitCell(t.vehicle_id) },
  { label: "Duration", cell: (t) => hours(t.start_time, t.end_time) },
  { label: "Distance", sort: "distance_km", num: true, cell: (t) => km(t.distance_km ?? t.gps_km) },
  { label: "Tolls", sort: "toll_count", num: true, cell: (t) => t.toll_count ?? "–" },
  { label: "Toll cost", sort: "toll_cost", num: true, title: "At the tag price", cell: (t) => t.status === "ok" ? whole(t.toll_cost) : `<span class="badge warn">Not priced</span>` },
  { label: "Without a tag", sort: "toll_cost_max", num: true, title: "The higher of the cash and plate prices", cell: (t) => whole(t.toll_cost_max) },
];
const TRIP_CSV = ["trip_id", "vehicle_id", "date", "start_time", "end_time", "distance_km", "toll_count", "toll_cost", "toll_cost_max", "currency", "status"];

async function trips(params, unit = "") {
  const q = { sort: "start_time", order: "desc", page: 1, tolled: "true", vehicle: "", ...params };
  if (unit) q.vehicle = unit;
  const { tab, ...filters } = q;
  const [list, units] = await Promise.all([api("/trips", { ...range(), ...filters, page_size: PAGE_SIZE }), unit ? null : api("/vehicles")]);
  return {
    title: "Trips",
    sub: "Each drive between stops, with its tolls",
    html: `<section class="card flush">
      <div class="toolbar">
        ${units ? unitSelect(units.vehicles, q.vehicle) : ""}
        <label class="check"><input type="checkbox" id="tolled" ${q.tolled === "true" ? "checked" : ""}> Only trips with tolls</label>
        <div class="right"><span class="muted">${count(list.total)} trips</span><button type="button" class="ghost" id="export">Export CSV</button></div>
      </div>
      ${table(unit ? TRIP_COLUMNS.filter((c) => c.label !== "Unit") : TRIP_COLUMNS, list.trips, { ...q, href: (t) => `#/trips/${t.trip_id}` })}
      ${pager(+q.page, PAGE_SIZE, list.total)}</section>`,
    ready() {
      const go = listEvents(unit ? `units/${unit}` : "trips", q);
      $("#tolled").onchange = (e) => go({ tolled: e.target.checked ? "true" : "no", page: 1 });
      onExport(() => exportCsv(`trips_${fileDates()}.csv`, "/trips", { ...range(), ...filters }, "trips", TRIP_CSV));
    },
  };
}

async function trip(id) {
  const t = await api(`/trips/${encodeURIComponent(id)}`, express());
  const notes = [];
  if (t.parts > 1) notes.push(`This trip is ${t.parts} drives joined, so a ticket road isn't cut in the middle.`);
  if (t.open_tickets?.length) notes.push(`A ticket road is still cut: ${t.open_tickets.map(esc).join(", ")}.`);
  if (t.status !== "ok") notes.push("The toll API refused this trip, so it has no tolls and no price.");
  if (t.starts_after_gap) notes.push("The GPS went silent before this trip while the truck was driving. Tolls in that stretch aren't counted.");
  const lanes = t.express_lane_count;
  if (lanes) notes.push(`${lanes} express-lane toll${lanes > 1 ? "s are" : " is"} ${state.express ? "counted" : "listed but not counted"}: the GPS can't show which lane the truck used.`);
  const expressPrice = (x) => !state.express ? "Express lane, not counted" : x.cost == null ? "Express lane, no price" : money(x.cost);
  const kind = (x) => x.express_lane ? "express" : x.toll_type;
  const kindName = { barrier: "Barrier", ticket: "Ticket", express: "Express lane" };
  return {
    title: `${unitName(t.vehicle_id)}, ${day(t.date, { day: "numeric", month: "long", year: "numeric" })}`,
    sub: `${time(t.start_time)} → ${time(t.end_time)} UTC`,
    html: `
      <p class="crumbs"><a href="#/trips">Trips</a> / <a href="#/units/${t.vehicle_id}?tab=trips">${esc(unitName(t.vehicle_id))}</a> / ${esc(t.trip_id)}</p>
      <div class="kpis">
        ${kpi("Toll cost", whole(t.toll_cost), "at the tag price", true)}
        ${kpi("Without a tag", whole(t.toll_cost_max), "cash or plate price")}
        ${kpi("Tolls", t.toll_count ?? "–")}
        ${kpi("Distance", km(t.distance_km ?? t.gps_km))}
        ${kpi("Duration", hours(t.start_time, t.end_time))}
      </div>
      ${notes.map((n) => `<p class="note">${n}</p>`).join("")}
      ${card("Route", `<div id="map"></div><p class="legend">
        <span><i class="dot start"></i>Start</span><span><i class="dot end"></i>End</span><span><i class="dot"></i>Barrier toll</span><span><i class="dot ticket"></i>Ticket toll (entry to exit)</span><span><i class="dot express"></i>Express lane${state.express ? "" : ", not counted"}</span></p>`, { link: `<button type="button" class="ghost" id="play" hidden>Replay</button>` })}
      ${card("Tolls", table([
        { label: "#", cell: (x) => x.seq },
        { label: "Local time", title: "The clock at the toll plaza. Hover a time for UTC", cell: plazaTime },
        { label: "Toll", cell: (x) => `${esc(x.toll_name)}<small>${esc(x.road)}, ${esc(x.state)}</small>` },
        { label: "Type", cell: (x) => `<i class="dot ${kind(x)}"></i>${kindName[kind(x)] || esc(kind(x))}` },
        { label: "Tag", num: true, cell: (x) => money(x.cost_tag) },
        { label: "Cash", num: true, cell: (x) => money(x.cost_cash) },
        { label: "Plate", num: true, cell: (x) => money(x.cost_plate) },
      ], t.tolls, { none: "No tolls on this trip." }), { flush: true })}`,
    ready() {
      const map = openMap("map");
      const points = t.route?.polyline ? decodePolyline(t.route.polyline) : [];
      if (points.length) L.polyline(points, { color: "#2563eb", weight: 5, opacity: 0.22, interactive: false }).addTo(map);  // the whole road, faint
      const road = points.length ? L.polyline(points, { color: "#2563eb", weight: 5 }).addTo(map) : null;  // the part driven so far
      // Where the trip starts and ends: the first and last points of the road driven. The names are always shown, so the
      // dots don't depend on telling green from red. Each name is on the outer side, so it doesn't cover the road or a toll.
      const westward = road && points[0][1] > points.at(-1)[1];
      if (road) for (const [name, at, when, color, side] of [
        ["Start", points[0], t.start_time, "#16a34a", westward ? "right" : "left"],
        ["End", points.at(-1), t.end_time, "#dc2626", westward ? "left" : "right"],
      ]) {
        L.circleMarker(at, { radius: 8, weight: 2, color: "#fff", fillOpacity: 1, fillColor: color })
          .bindTooltip(name, { permanent: true, direction: side, offset: [side === "left" ? -8 : 8, 0] })
          .bindPopup(`<b>${name}</b><br>${time(when)} UTC`).addTo(map);
      }
      const located = t.tolls.filter((x) => x.lat != null);
      const markers = located.map((x) => L.circleMarker([x.lat, x.lng], {
        radius: 8, weight: 2, color: "#fff", fillOpacity: 1,
        fillColor: { barrier: "#2563eb", ticket: "#d97706", express: "#9aa3b2" }[kind(x)],
      }).bindPopup(`<b>${esc(x.toll_name)}</b><br>${esc(x.road)} · ${plazaTime(x)}<br>
         Tag ${money(x.cost_tag)} · Cash ${money(x.cost_cash)} · Plate ${money(x.cost_plate)}`)
        .bindTooltip(`<b>${esc(x.toll_name)}</b><br>${x.express_lane ? expressPrice(x) : money(x.cost)}`, { direction: innerWidth < 900 ? "auto" : "top", offset: innerWidth < 900 ? [0, 0] : [0, -10], className: "toll-label" }).addTo(map));
      const group = L.featureGroup([...(road ? [road] : []), ...markers]);
      if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [24, 24] });
      else map.setView([39.5, -84], 5);
      if (points.length > 1) playTrip(map, road, points, located.map((x, i) => ({ ...x, marker: markers[i] })), t);
    },
  };
}

const TRUCK = `<svg viewBox="0 0 24 24"><path d="M2 6h12v10H2zM14 9h4l4 4v3h-8M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/></svg>`;

/**
 * How far along the road each toll is, in metres. It's the closest point, but a truck can pass the same plaza twice
 * (there and back). So of the points about as close, this picks the ones that fit the tolls' times best while keeping
 * the tolls in order: for each toll in turn, it keeps the best choice so far for every place the toll could be.
 */
function tollsAlong(path, along, tolls, t) {
  const begin = Date.parse(t.start_time), lasted = Date.parse(t.end_time) - begin;
  const better = (a, b) => b.cost < a.cost ? b : a;
  let options = [{ at: 0, cost: 0, picks: [] }];
  for (const toll of tolls) {
    const away = path.map((p) => L.latLng(p).distanceTo([toll.lat, toll.lng]));
    const near = Math.min(...away) + 500, expected = (Date.parse(toll.time) - begin) / lasted * along.at(-1);
    options = along.filter((_, i) => away[i] <= near).map((at) => {
      const before = options.map((o) => ({ ...o, cost: o.cost + (o.at > at ? 1e9 : 0) })).reduce(better);  // 1e9: out of order
      return { at, cost: before.cost + Math.abs(at - expected), picks: [...before.picks, at] };
    });
  }
  return options.reduce(better).picks;
}

/** Plays the trip on the map: a truck drives from Start to End, and each toll lights up as it passes. */
function playTrip(map, road, points, tolls, t) {
  // A long trip has tens of thousands of points: 2,000 are enough to draw while it moves. The full road comes back at the end.
  const every = Math.ceil(points.length / 2000);
  const path = points.filter((_, i) => i % every === 0 || i === points.length - 1);
  const along = [0];  // metres from the start to each point
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + map.distance(path[i - 1], path[i]));
  const length = along.at(-1);
  if (!length) return;

  const at = tollsAlong(path, along, tolls, t);
  const stops = tolls.map(({ marker }, i) => ({ marker, at: at[i] }));

  const button = $("#play");
  const truck = L.marker(path[0], { icon: L.divIcon({ className: "truck", html: TRUCK, iconSize: [30, 30] }), interactive: false, zIndexOffset: 1000 });
  const duration = Math.min(12, 4 + stops.length * 0.7) * 1000;
  let frame = 0, label = null, closing = 0;

  function showToll({ marker }) {
    label?.closeTooltip();
    label = marker.setStyle({ opacity: 1, fillOpacity: 1 }).openTooltip();
    const ring = L.marker(marker.getLatLng(), { icon: L.divIcon({ className: "ring", iconSize: [18, 18] }), interactive: false }).addTo(map);
    setTimeout(() => ring.remove(), 1500);
  }
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    truck.remove();
    road.setLatLngs(points);
    stops.forEach(({ marker }) => marker.setStyle({ opacity: 1, fillOpacity: 1 }));
    closing = setTimeout(() => label?.closeTooltip(), 2500);
    button.textContent = "Replay";
  }
  function reset() {
    clearTimeout(closing);
    label?.closeTooltip();
    road.setLatLngs([path[0]]);
    stops.forEach(({ marker }) => marker.setStyle({ opacity: 0.5, fillOpacity: 0.3 }));
    truck.setLatLng(path[0]).addTo(map);
    button.textContent = "Skip";
  }
  function play() {
    reset();
    let started = 0, i = 0, next = 0;
    const step = (now) => {
      if (!button.isConnected) return;  // another page was opened
      started ||= now;
      const done = Math.min(1, (now - started) / duration) * length;
      while (i < path.length - 2 && along[i + 1] <= done) i++;
      const part = (done - along[i]) / (along[i + 1] - along[i] || 1);
      const here = [0, 1].map((k) => path[i][k] + (path[i + 1][k] - path[i][k]) * part);
      road.setLatLngs([...path.slice(0, i + 1), here]);
      truck.setLatLng(here);
      while (next < stops.length && stops[next].at <= done) showToll(stops[next++]);
      if (done < length) frame = requestAnimationFrame(step);
      else finish();
    };
    frame = requestAnimationFrame(step);
  }

  button.hidden = false;
  button.onclick = () => frame ? finish() : play();
  // It starts by itself once the map is on the screen (on a phone it's further down), unless the system asks for less motion.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  reset();
  new IntersectionObserver((seen, observer) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    observer.disconnect();
    if (!frame) play();
  }, { threshold: 0.4 }).observe(map.getContainer());
}

// ---------- transactions ----------
const TOLL_COLUMNS = [
  { label: "Local time", sort: "time", title: "The clock at the toll plaza. Hover a time for UTC", cell: (t) => `<a href="#/trips/${esc(t.trip_id)}">${plazaTime(t)}</a>` },
  { label: "Unit", sort: "vehicle_id", cell: (t) => unitCell(t.vehicle_id) },
  { label: "Toll", sort: "toll_name", cell: (t) => `${esc(t.toll_name)}<small>${t.express_lane ? "Express lane" : t.toll_type === "ticket" ? "Ticket, entry to exit" : "Barrier"}</small>` },
  { label: "Road", sort: "road", cell: (t) => esc(t.road) },
  { label: "State", sort: "state", cell: (t) => esc(t.state) },
  { label: "Tag", num: true, sort: "cost", cell: (t) => money(t.cost) },
  { label: "Cash", num: true, cell: (t) => money(t.cost_cash) },
  { label: "Plate", num: true, cell: (t) => money(t.cost_plate) },
];
const TOLL_CSV = ["time", "time_local", "vehicle_id", "trip_id", "toll_name", "road", "state", "agency", "toll_type", "express_lane", "entry_time", "entry_time_local", "cost_tag", "cost_cash", "cost_plate", "currency"];

async function transactions(params, unit = "") {
  const q = { sort: "time", order: "desc", page: 1, q: "", vehicle: "", road: "", state: "", ...params };
  if (unit) q.vehicle = unit;
  const { tab, ...filters } = q;
  const [list, units, ins] = await Promise.all([
    api("/tolls", { ...range(), ...filters, page_size: PAGE_SIZE }), unit ? null : api("/vehicles"), api("/insights", { ...range(), vehicle: unit })]);
  const select = (id, label, options, current) => `<select id="${id}" aria-label="${label}"><option value="">${label}</option>${
    [...new Map([...options, ...(current ? [[current, current]] : [])].reverse())].reverse().map(([value, text]) =>
      `<option value="${esc(value)}" ${value === current ? "selected" : ""}>${esc(text)}</option>`).join("")}</select>`;
  return {
    title: "Transactions",
    sub: "Every toll, to check against the agencies' bills",
    html: `<section class="card flush">
      <div class="toolbar">
        <input type="search" id="q" placeholder="Search a toll plaza" aria-label="Search a toll plaza" value="${esc(q.q)}">
        ${units ? unitSelect(units.vehicles, q.vehicle) : ""}
        ${select("road", "All roads", ins.by_road.map((r) => [r.road, r.road]).sort((a, b) => a[0].localeCompare(b[0])), q.road)}
        ${select("state", "All states", ins.by_state.map((r) => [r.state, stateName(r.state)]).sort((a, b) => a[1].localeCompare(b[1])), q.state)}
        ${q.q || q.road || q.state || (!unit && q.vehicle) ? `<button type="button" class="ghost" id="clear">Clear filters</button>` : ""}
        <div class="right"><span class="muted">${count(list.total)} tolls · <b>${whole(list.total_cost)}</b></span><button type="button" class="ghost" id="export">Export CSV</button></div>
      </div>
      ${table(unit ? TOLL_COLUMNS.filter((c) => c.label !== "Unit") : TOLL_COLUMNS, list.tolls, { ...q, href: (t) => `#/trips/${t.trip_id}` })}
      ${pager(+q.page, PAGE_SIZE, list.total)}</section>`,
    ready() {
      const go = listEvents(unit ? `units/${unit}` : "transactions", q);
      for (const id of ["q", "road", "state"]) $(`#${id}`).onchange = (e) => go({ [id]: e.target.value.trim(), page: 1 });
      if ($("#clear")) $("#clear").onclick = () => go({ q: "", road: "", state: "", vehicle: unit, page: 1 });
      onExport(() => exportCsv(`tolls_${fileDates()}.csv`, "/tolls", { ...range(), ...filters }, "tolls", TOLL_CSV));
    },
  };
}

// What the Trips and Transactions lists share: the unit filter, sorting, paging and the export button.
const unitSelect = (units, current) => `<select id="vehicle" aria-label="All units"><option value="">All units</option>${
  units.map((v) => [v.vehicle_id, unitName(v.vehicle_id)]).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) =>
    `<option value="${id}" ${id === current ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`;

function listEvents(path, q) {
  const go = (change) => location.hash = link(path, { ...q, ...change });
  if ($("#vehicle")) $("#vehicle").onchange = (e) => go({ vehicle: e.target.value, page: 1 });
  view.querySelectorAll("[data-sort]").forEach((b) => b.onclick = () => go(nextOrder(q, b.dataset.sort)));
  if ($("#size")) $("#size").onchange = (e) => go({ size: e.target.value, page: 1 });
  view.querySelectorAll("[data-page]").forEach((b) => b.onclick = () => go({ page: b.dataset.page }));
  return go;
}

function onExport(save) {
  $("#export").onclick = async (e) => {
    const button = e.target;
    button.disabled = true; button.textContent = "Exporting…";
    try { await save(); button.textContent = "Export CSV"; } catch (err) { button.textContent = "Export failed, try again"; }
    button.disabled = false;
  };
}

// ---------- units ----------
const per100 = (v) => v.distance_km ? v.cost / v.distance_km * 100 : 0;
const UNIT_SIZES = [5, 10];  // rows per page

async function units(params) {
  const q = { sort: "cost", order: "desc", q: "", page: 1, size: UNIT_SIZES[0], ...params };
  const size = UNIT_SIZES.includes(+q.size) ? +q.size : UNIT_SIZES[0];
  const all = (await api("/vehicles", range())).vehicles;
  const total = sum(all, (v) => v.cost);
  const value = { name: (v) => unitName(v.vehicle_id), type: (v) => v.vehicle_type, per100 }[q.sort] || ((v) => v[q.sort]);
  const rows = all
    .filter((v) => `${unitName(v.vehicle_id)} ${v.vehicle_id}`.toLowerCase().includes(q.q.toLowerCase()))
    .sort((a, b) => { const [x, y] = [value(a), value(b)]; return (q.order === "asc" ? 1 : -1) * (typeof x === "string" ? x.localeCompare(y) : x - y) || a.vehicle_id.localeCompare(b.vehicle_id); });
  const page = Math.min(Math.max(1, +q.page || 1), Math.ceil(rows.length / size) || 1);
  return {
    title: "Units",
    sub: "Toll cost for each truck",
    html: `<section class="card flush">
      <div class="toolbar">
        <input type="search" id="q" placeholder="Search a unit name or ID" aria-label="Search a unit name or ID" value="${esc(q.q)}">
        <div class="right"><span class="muted">${count(rows.length)} units · <b>${whole(sum(rows, (v) => v.cost))}</b></span><button type="button" class="ghost" id="export">Export CSV</button></div>
      </div>
      ${table([
        { label: "Unit", sort: "name", cell: (v) => `${unitCell(v.vehicle_id)}${names[v.vehicle_id] ? `<small>${v.vehicle_id}</small>` : ""}` },
        { label: "Type", sort: "type", cell: (v) => esc(axles(v.vehicle_type)) },
        { label: "Trips", sort: "trips", num: true, cell: (v) => count(v.trips) },
        { label: "Tolls", sort: "toll_count", num: true, cell: (v) => count(v.toll_count) },
        { label: "Toll cost", sort: "cost", num: true, title: "At the tag price", cell: (v) => whole(v.cost) },
        { label: "Share", num: true, title: "Share of the fleet's toll cost", cell: (v) => percent(v.cost, total) },
        { label: "Without a tag", sort: "cost_max", num: true, title: "The higher of the cash and plate prices", cell: (v) => whole(v.cost_max) },
        { label: "Distance", sort: "distance_km", num: true, cell: (v) => km(v.distance_km) },
        { label: "Cost / 100 km", sort: "per100", num: true, cell: (v) => v.distance_km ? money(per100(v)) : "–" },
      ], rows.slice((page - 1) * size, page * size), { ...q, href: (v) => `#/units/${v.vehicle_id}` })}
      ${pager(page, size, rows.length, UNIT_SIZES)}</section>`,
    ready() {
      const go = listEvents("units", q);
      $("#q").onchange = (e) => go({ q: e.target.value.trim(), page: 1 });
      onExport(() => saveCsv(`units_${fileDates()}.csv`, rows.map((v) => ({ unit: unitName(v.vehicle_id), ...v })),
        ["unit", "vehicle_id", "vehicle_type", "trips", "toll_count", "cost", "cost_max", "distance_km"]));
    },
  };
}

async function unit(id, params) {
  const tab = params.tab || "overview";
  const fleet = (await api("/vehicles", range())).vehicles;  // sorted by cost, so the position is the rank
  const v = fleet.find((x) => x.vehicle_id === id);
  if (!v) throw new Error(`there's no unit ${id}`);
  const average = sum(fleet, (x) => x.cost) / (sum(fleet, (x) => x.distance_km) || 1) * 100;
  const body = tab === "trips" ? await trips(params, id) : tab === "transactions" ? await transactions(params, id) : await unitOverview(id);
  return {
    title: unitName(id),
    sub: `${axles(v.vehicle_type)} · ${id}`,
    html: `
      <p class="crumbs"><a href="#/units">Units</a> / ${esc(unitName(id))}</p>
      <div class="kpis">
        ${kpi("Toll cost", whole(v.cost), v.cost ? `number ${fleet.indexOf(v) + 1} of ${fleet.length} in the fleet` : "", true)}
        ${kpi("Tolls", count(v.toll_count), `on ${count(v.trips)} trips`)}
        ${kpi("Distance", km(v.distance_km))}
        ${kpi("Cost per 100 km", v.distance_km ? money(per100(v)) : "–", `fleet average ${money(average)}`)}
        ${kpi("Extra without a tag", whole(v.cost_max - v.cost), "cash or plate price")}
      </div>
      ${tabs([["overview", "Overview", `#/units/${id}`], ["trips", "Trips", `#/units/${id}?tab=trips`], ["transactions", "Transactions", `#/units/${id}?tab=transactions`]], tab)}
      ${body.html}`,
    ready: body.ready,
  };
}

async function unitOverview(id) {
  const ins = await api("/insights", { ...range(), vehicle: id });
  const mine = (bar, filter) => (r) => ({ ...bar(r), href: link(`units/${id}`, { tab: "transactions", ...filter(r) }) });
  return { html: `
    ${card("Toll cost per day", dailyChart(ins.by_day), { note: oneDay() ? "" : "Select a day to see only that day" })}
    <div class="grid">
      ${card("Roads", barChart(ins.by_road.slice(0, 8).map(mine(roadBar, (r) => ({ road: r.road }))), dollars))}
      ${card("States", barChart(ins.by_state.slice(0, 8).map(mine(stateBar, (r) => ({ state: r.state }))), dollars))}
    </div>` };
}

// ---------- roads and states ----------
async function roads(params) {
  const tab = params.tab === "states" ? "states" : "roads";
  const q = { sort: "cost", order: "desc", ...params };
  const ins = await api("/insights", range());
  const total = sum(ins.by_state, (r) => r.cost);
  const label = tab === "states" ? (r) => stateName(r.state) : (r) => r.road;
  const value = { label, extra: (r) => r.cost_max - r.cost, average: (r) => r.cost / r.tolls }[q.sort] || ((r) => r[q.sort]);
  const rows = [...(tab === "states" ? ins.by_state : ins.by_road)]
    .sort((a, b) => { const [x, y] = [value(a), value(b)]; return (q.order === "asc" ? 1 : -1) * (typeof x === "string" ? x.localeCompare(y) : x - y); });
  const filter = (r) => tab === "states" ? { state: r.state } : { road: r.road };
  return {
    title: "Roads & states",
    sub: "Where the money goes",
    html: `
      ${tabs([["roads", `Roads (${ins.by_road.length})`, "#/roads"], ["states", `States (${ins.by_state.length})`, "#/roads?tab=states"]], tab)}
      ${rows.length ? `<div class="grid">
        ${card("Share of the toll cost", donut((tab === "states" ? ins.by_state.map(stateBar) : ins.by_road.map(roadBar)), dollars, tab === "states" ? `${ins.by_state.length} states` : `${ins.by_road.length} roads`))}
        ${card(tab === "states" ? "Top states" : "Top roads", barChart((tab === "states" ? ins.by_state.map(stateBar) : ins.by_road.map(roadBar)).slice(0, 8), dollars))}
      </div>` : ""}
      <section class="card flush">
        <div class="toolbar"><span class="muted">Select a row to see its tolls</span>
          <div class="right"><span class="muted"><b>${whole(total)}</b></span><button type="button" class="ghost" id="export">Export CSV</button></div></div>
        ${table([
          { label: tab === "states" ? "State" : "Road", sort: "label", cell: (r) => `<a href="${esc(link("transactions", filter(r)))}">${esc(label(r))}</a>` },
          ...(tab === "roads" ? [{ label: "States", cell: (r) => r.states.sort().map(esc).join(", ") }] : []),
          { label: "Tolls", sort: "tolls", num: true, cell: (r) => count(r.tolls) },
          { label: "Average toll", sort: "average", num: true, cell: (r) => money(r.cost / r.tolls) },
          { label: "Toll cost", sort: "cost", num: true, title: "At the tag price", cell: (r) => whole(r.cost) },
          { label: "Share", num: true, cell: (r) => percent(r.cost, total) },
          { label: "Extra without a tag", sort: "extra", num: true, cell: (r) => whole(r.cost_max - r.cost) },
        ], rows, { ...q, href: (r) => link("transactions", filter(r)), none: "No tolls in these dates." })}</section>`,
    ready() {
      listEvents("roads", { ...q, tab });
      onExport(() => saveCsv(`${tab}_${fileDates()}.csv`, rows.map((r) => ({ ...r, states: r.states?.join(" ") })),
        tab === "states" ? ["state", "tolls", "cost", "cost_max"] : ["road", "states", "tolls", "cost", "cost_max"]));
    },
  };
}

// ---------- tag savings ----------
async function savings() {
  const [s, ins] = await Promise.all([api("/summary", range()), api("/insights", range())]);
  const extra = (r) => r.cost_max - r.cost;
  const byExtra = (rows) => [...rows].filter((r) => extra(r) > 0.004).sort((a, b) => extra(b) - extra(a)).slice(0, 10);
  const total = s.total_cost_max - s.total_cost;
  const first = byExtra(ins.by_road)[0];
  return {
    title: "Tag savings",
    sub: "What the same trips cost without a working toll tag",
    html: `
      <div class="kpis">
        ${kpi("With a tag", whole(s.total_cost), "what the fleet should pay", true)}
        ${kpi("Without a tag", whole(s.total_cost_max), "the cash or plate price, whichever is higher")}
        ${kpi("The tag saves", whole(total), `${percent(total, s.total_cost)} on top of the tag price`)}
        ${first ? kpi("Biggest saving", whole(extra(first)), esc(first.road)) : ""}
      </div>
      <p class="note">These totals assume every truck has a working tag on every road. If a bill shows the plate price, look for a tag that's missing or not read, starting with the roads below.</p>
      <div class="grid">
        ${card("Where a missing tag costs most", barChart(byExtra(ins.by_road).map((r) => ({ ...roadBar(r), value: extra(r),
          tip: `${r.road}\nTag ${money(r.cost)} · without ${money(r.cost_max)}` })), dollars), { note: "Extra cost by road" })}
        ${card("Units with the most to lose", barChart(byExtra(s.by_vehicle).map((v) => ({ label: unitName(v.vehicle_id), value: extra(v), href: `#/units/${v.vehicle_id}`,
          tip: `${unitName(v.vehicle_id)}\nTag ${money(v.cost)} · without ${money(v.cost_max)}` })), dollars), { note: "Extra cost by unit" })}
      </div>`,
  };
}

// ---------- compare two date ranges ----------
const PAIRS = [  // [name, range A, range B]
  ["September and October", ["2026-09-03", "2026-09-30"], ["2026-10-01", "2026-10-31"]],
  ["October and November", ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]],
  ["Last 7 days and the 7 before", ["2026-11-19", "2026-11-25"], ["2026-11-26", "2026-12-02"]],
];
const compareLink = (a, b) => link("compare", { a: a.join(".."), b: b.join("..") });

async function compare(params) {
  // "2026-10-01..2026-10-31" from the address, kept inside the data. Anything else falls back to October and November.
  const read = (text, other) => {
    const [from, to] = (/^\d{4}-\d\d-\d\d\.\.\d{4}-\d\d-\d\d$/.test(text) ? text.split("..") : other).sort();
    const inside = [from > ALL_DATA.from ? from : ALL_DATA.from, to < ALL_DATA.to ? to : ALL_DATA.to];
    return inside[0] <= inside[1] ? inside : other;
  };
  const ranges = [read(params.a, PAIRS[1][1]), read(params.b, PAIRS[1][2])];
  const [a, b] = await Promise.all(ranges.map(async (r) => {
    const query = { from: r[0], to: r[1], ...express() };
    const [s, ins] = await Promise.all([api("/summary", query), api("/insights", query)]);
    return { range: r, days: daysIn([r]), s, ins };
  }));
  const sameLength = a.days === b.days;

  // One row of a table: the value in A, in B, and the change from A to B.
  const change = (x, y, format) => {
    const shown = format === money ? (v) => v : Math.round;  // so the change is what you get from the two numbers on the screen
    const diff = shown(y) - shown(x);
    if (Math.abs(diff) < 0.005) return `<span class="muted">No change</span>`;
    return `${diff > 0 ? "▲ +" : "▼ −"}${format(Math.abs(diff))}${x ? ` <small>${diff > 0 ? "+" : "−"}${percent(Math.abs(diff), x)}</small>` : ""}`;
  };
  const columns = (first, format) => [  // only the first table (no `format`) has the dates in its heading, so names fit in the others
    first,
    { label: format ? "A" : `A: ${rangeText(a.range)}`, num: true, cell: (r) => (r.format || format)(r.a) },
    { label: format ? "B" : `B: ${rangeText(b.range)}`, num: true, cell: (r) => (r.format || format)(r.b) },
    { label: "Change", num: true, title: "From A to B", cell: (r) => `<span class="change">${change(r.a, r.b, r.format || format)}</span>` },
  ];
  const totals = [
    ["Toll cost", (p) => p.s.total_cost, dollars],
    ["Toll cost per day", (p) => p.s.total_cost / p.days, dollars],
    ["Tolls", (p) => p.s.toll_count, count],
    ["Trips", (p) => p.s.trips, count],
    ["Units with tolls", (p) => p.s.by_vehicle.filter((v) => v.toll_count > 0).length, count],
    ["Distance", (p) => p.s.distance_km || 0, km],
    ["Cost per 100 km", (p) => p.s.distance_km ? p.s.total_cost / p.s.distance_km * 100 : 0, money],
    ["Extra without a tag", (p) => p.s.total_cost_max - p.s.total_cost, dollars],
  ].map(([name, value, format]) => ({ name, a: value(a), b: value(b), format }));

  // Roads and units that changed most. Ranges of different lengths are compared per day, or the longer one always "costs more".
  const changed = (rowsOf, key) => {
    const found = new Map();
    for (const [side, p] of [["a", a], ["b", b]]) for (const r of rowsOf(p)) {
      if (!found.has(r[key])) found.set(r[key], { key: r[key], a: 0, b: 0 });
      found.get(r[key])[side] = r.cost / (sameLength ? 1 : p.days);
    }
    return [...found.values()].sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a)).slice(0, 10);
  };
  const note = sameLength ? "Biggest changes in toll cost" : "Biggest changes in toll cost per day";
  const amount = sameLength ? dollars : money;
  const highest = Math.max(...[a, b].flatMap((p) => p.ins.by_day.map((d) => d.cost)), 0);
  const inputs = (name, [from, to]) => `<fieldset><legend>Range ${name.toUpperCase()}</legend><div class="date-row">${[["From", "from", from], ["To", "to", to]].map(([label, end, value]) =>
    `<label>${label} <input type="date" name="${name}-${end}" value="${value}" min="${ALL_DATA.from}" max="${ALL_DATA.to}" required></label>`).join("")}</div></fieldset>`;
  return {
    title: "Compare",
    sub: "Two date ranges, side by side",
    html: `
      <form class="card compare" id="compare">
        <div class="presets">${PAIRS.map(([name, x, y]) => `<a class="${String([x, y]) === String(ranges) ? "on" : ""}" href="${compareLink(x, y)}">${name}</a>`).join("")}</div>
        ${inputs("a", a.range)}${inputs("b", b.range)}
        <button type="submit" class="primary">Compare</button>
      </form>
      ${sameLength ? "" : `<p class="note">A has ${count(a.days)} ${a.days === 1 ? "day" : "days"} and B has ${count(b.days)}, so look at the cost per day, not only the total. The roads and units below are per day.</p>`}
      ${card("Totals", table(columns({ label: "", cell: (r) => `<b>${r.name}</b>` }), totals), { flush: true })}
      <div class="grid">${[a, b].map((p, i) => card(`${"AB"[i]}: ${rangeText(p.range)}`, dailyChart(p.ins.by_day, { ranges: [p.range], highest, pick: false }), { note: "Toll cost per day" })).join("")}</div>
      <div class="grid">
        ${card("Roads", table(columns({ label: "Road", cell: (r) => esc(r.key) }, amount), changed((p) => p.ins.by_road, "road"), { none: "No tolls in these dates." }), { note, flush: true })}
        ${card("Units", table(columns({ label: "Unit", cell: (r) => unitCell(r.key) }, amount), changed((p) => p.s.by_vehicle.filter((v) => v.cost), "vehicle_id"), { none: "No tolls in these dates." }), { note, flush: true })}
      </div>`,
    ready() {
      $("#compare").onsubmit = (e) => {
        e.preventDefault();
        const value = (name) => e.target.elements[name].value;
        location.hash = compareLink(...["a", "b"].map((n) => [value(`${n}-from`), value(`${n}-to`)].sort()));
      };
    },
  };
}

// ---------- data checks ----------
async function checks(params) {
  const list = (check) => api("/trips", { ...range(), check, sort: "start_time", order: "asc", page_size: 100 });
  const [ins, notPriced, gpsLost] = await Promise.all([api("/insights", range()), list("not_priced"), list("gps_lost")]);
  const tall = heightRows(ins), eastgate = ins.eastbound_eastgate;
  const tripTable = (rows, none) => table([
    { label: "Trip start (UTC)", cell: (t) => `<a href="#/trips/${esc(t.trip_id)}">${time(t.start_time)}</a>` },
    { label: "Unit", cell: (t) => unitCell(t.vehicle_id) },
    { label: "Distance", num: true, cell: (t) => km(t.distance_km ?? t.gps_km) },
    { label: "Tolls counted", num: true, cell: (t) => t.toll_count ?? "–" },
    { label: "Toll cost", num: true, cell: (t) => t.status === "ok" ? whole(t.toll_cost) : `<span class="badge warn">Not priced</span>` },
  ], rows, { href: (t) => `#/trips/${t.trip_id}`, none });
  const section = (id, title, text, body, note = "") => `<div id="${id}">${card(title, `<p class="check-text">${text}</p>${body}`, { note })}</div>`;
  return {
    title: "Data checks",
    sub: "What to look at before you trust a total or dispute a bill",
    html: `
      ${section("roads-height", "Prices assume low trucks",
        `These roads charge more for a vehicle of 7'6" or higher. The trucks' height isn't set, so they're priced as low. If they're all tall, the bill is about <b>${dollars(sum(tall, (r) => r.tall - r.cost))}</b> higher. <b>To fix:</b> set each truck's height.`,
        table([
          { label: "Road", cell: (r) => esc(r.road) }, { label: "Trucks", cell: (r) => esc(axles(r.vehicle_type)) },
          { label: "Tolls", num: true, cell: (r) => count(r.tolls) },
          { label: "Price now", num: true, cell: (r) => whole(r.cost) },
          { label: "If tall (estimate)", num: true, cell: (r) => dollars(r.tall) },
          { label: "Difference", num: true, cell: (r) => `<b>+${dollars(r.tall - r.cost)}</b>` },
        ], tall, { none: "No tolls on these roads in these dates." }))}
      ${section("eastgate", "Eastgate charged eastbound",
        `The Ohio Turnpike's Eastgate plaza has only charged westbound trucks since April 2024, but the toll engine still charges both ways. <b>To fix:</b> leave these out when you compare with a bill.`,
        eastgate ? `<p><b>${count(eastgate.tolls)} tolls, ${whole(eastgate.cost)}</b> shouldn't be there. <a href="${link("transactions", { q: "Eastgate" })}">See all Eastgate tolls →</a></p>` : empty("None in these dates."))}
      ${section("gps", "GPS lost while driving",
        "The GPS went silent before each of these trips and came back somewhere else. Tolls in between aren't counted, so the real cost may be higher. On 7 and 14 October 2026, many trucks lost GPS at the same time.",
        tripTable(gpsLost.trips, "None in these dates."), `${count(gpsLost.total)} trips`)}
      ${section("unpriced", "Trips without a price", "The toll API refused these trips each time they were sent. Their tolls aren't in any total.",
        tripTable(notPriced.trips, "None in these dates."), `${count(notPriced.total)} trips`)}`,
    ready() { if (params.show) document.getElementById(params.show)?.scrollIntoView({ block: "start" }); },
  };
}

// ---------- router ----------
const PAGES = { "": dashboard, trips, transactions, units, roads, savings, compare, checks };
let turn = 0;

async function render() {
  const mine = ++turn;  // if another page is opened while this one loads, this one is dropped
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const params = Object.fromEntries(new URLSearchParams(query));
  let [name, id] = path.split("/").map(decodeURIComponent);
  if (name === "vehicles") name = "units";  // the page's old address
  document.body.classList.remove("menu-open");
  document.querySelectorAll("nav a").forEach((a) => {
    const on = a.dataset.page === (name || "dashboard");
    a.classList.toggle("on", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  $("#dates").hidden = (name === "trips" && Boolean(id)) || name === "compare";  // these have their own dates
  showDates();
  view.classList.add("loading");
  let page;
  try {
    if (id && name === "trips") page = await trip(id);
    else if (id && name === "units") page = await unit(id, params);
    else if (PAGES[name]) page = await PAGES[name](params);
    else page = { title: "Page not found", sub: "", html: `<p class="error">There's no page here. <a href="#/">Go to the dashboard</a></p>` };
  } catch (e) {
    page = { title: "Couldn't load this page", sub: "", html: `<p class="error">${esc(e.message)}. Check that the API is running, then reload.</p>` };
  }
  if (mine !== turn) return;
  $("#title").textContent = page.title;
  $("#subtitle").textContent = page.sub;
  document.title = `${page.title} · TollTally (mini)`;
  view.classList.toggle("enter", path !== render.path);  // a new page slides in; sorting or paging the same page doesn't
  view.innerHTML = page.html;
  view.classList.remove("loading");
  if (path !== render.path) scrollTo(0, 0);  // a new page starts at the top; sorting or filtering stays put
  render.path = path;
  page.ready?.();
}

// A click anywhere on a table row opens it, unless it's on a link or the user is selecting text.
view.addEventListener("click", (e) => {
  const column = e.target.closest("[data-day]");
  if (column) return setRange(column.dataset.day, column.dataset.day);
  const row = e.target.closest("tr[data-href]");
  if (row && !e.target.closest("a, button") && !String(getSelection())) location.hash = row.dataset.href;
});

// ---------- date picker and menu ----------
const panel = $("#date-panel");
const isAllData = () => String(state.ranges) === String([ALL_DATA.from, ALL_DATA.to]);

function showDates() {
  const several = state.ranges.length > 1;
  $("#date-label").textContent = several ? `${state.ranges.length} date ranges` : rangeText(state.ranges[0]);
  $("#reset").hidden = isAllData();
  panel.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("on", b.dataset.range === String(state.ranges)));
  // Under the top bar: a chip for each range when there are several, and a warning for days that aren't in the data.
  const missing = outsideData(state.ranges);
  $("#chosen").innerHTML = (several ? state.ranges.map((r, i) =>
      `<span class="chip">${rangeText(r)}<button type="button" data-remove="${i}" aria-label="Remove ${rangeText(r)}">×</button></span>`).join("")
      + `<span class="muted">${count(daysIn(state.ranges))} days in total</span>`
      + (state.ranges.length === 2 ? `<a href="${compareLink(...state.ranges)}">Compare these two →</a>` : "") : "")
    + (missing.length ? `<p class="note">There's no GPS data for ${missing.map(rangeText).join(" or ")}, so nothing is counted there. The data runs from ${rangeText([ALL_DATA.from, ALL_DATA.to])}.</p>` : "");
  $("#chosen").hidden = $("#dates").hidden || (!several && !missing.length);
}

// The panel edits a copy of the ranges, one row each. They count when Apply is pressed.
const dateRow = ([from, to]) => `<div class="date-row">
  <label>From <input type="date" name="from" value="${from}" required></label>
  <label>To <input type="date" name="to" value="${to}" required></label>
  <button type="button" class="remove" aria-label="Remove this range">×</button></div>`;
const rowRanges = () => [...panel.querySelectorAll(".date-row")].map((row) => [...row.querySelectorAll("input")].map((i) => i.value));
function showPanelTotal() {
  const rows = rowRanges(), full = rows.filter(([from, to]) => from && to);
  panel.querySelectorAll(".remove").forEach((b) => b.hidden = rows.length === 1);
  $("#panel-total").textContent = full.length ? `${count(daysIn(mergeRanges(full)))} days in total. A day in two ranges counts once.` : "";
}
function addDateRow() {
  $("#date-rows").insertAdjacentHTML("beforeend", dateRow(["", ""]));
  showPanelTotal();
  $("#date-rows").lastElementChild.querySelector("input").focus();
}
function openDates(open) {
  if (open) {  // all the data starts as an empty row: adding a range to it would change nothing
    $("#date-rows").innerHTML = (isAllData() ? [["", ""]] : state.ranges).map(dateRow).join("");
    showPanelTotal();
  }
  panel.hidden = !open;
  $("#date-button").setAttribute("aria-expanded", open);
}
const setRange = (from, to) => setRanges([[from, to]]);
function setRanges(ranges) {
  state.ranges = mergeRanges(ranges);
  localStorage.setItem("dates", JSON.stringify(state.ranges));
  openDates(false);
  startAgain();
}
function startAgain() {  // other dates or other tolls start a list again from page 1
  const first = location.hash.replace(/([?&])page=\d+/, "$1page=1");
  if (first === location.hash) render();
  else location.hash = first;  // a new address renders by itself
}
$("#express").onchange = (e) => {
  state.express = e.target.checked;
  localStorage.setItem("express", state.express);
  startAgain();
};
$("#date-button").onclick = () => openDates(panel.hidden);
$("#add-range").onclick = addDateRow;
panel.oninput = showPanelTotal;
panel.onclick = (e) => { if (e.target.matches(".remove")) { e.target.parentElement.remove(); showPanelTotal(); } };
panel.onsubmit = (e) => { e.preventDefault(); setRanges(rowRanges()); };
$("#chosen").onclick = (e) => { if (e.target.dataset.remove) setRanges(state.ranges.filter((_, i) => i !== +e.target.dataset.remove)); };
document.querySelectorAll("#dates [data-range]").forEach((b) => b.onclick = () => setRange(...b.dataset.range.split(",")));
// composedPath: a removed row is no longer inside #dates by the time this runs
document.addEventListener("click", (e) => { if (!e.composedPath().includes($("#dates"))) openDates(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { openDates(false); document.body.classList.remove("menu-open"); } });
$("#menu").onclick = () => document.body.classList.toggle("menu-open");
// The theme button: light or dark, kept for the next visit. index.html sets the first one.
const showTheme = () => $("#theme").setAttribute("aria-pressed", document.documentElement.dataset.theme === "dark");
$("#theme").onclick = () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  showTheme();
};
showTheme();
$("#shade").onclick = () => document.body.classList.remove("menu-open");

// ---------- start ----------
state.ranges = JSON.parse(localStorage.getItem("dates")) || state.ranges;
state.express = $("#express").checked = localStorage.getItem("express") === "true";
window.addEventListener("hashchange", render);
fetch("unit-names.json").then((r) => r.json()).then((n) => { names = n; }).catch(() => {}).finally(render);
