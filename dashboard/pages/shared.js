// What more than one page uses: truck and state names, the bars, the cost per day, the maps, and the lists' filters.

const PAGE_SIZE = 50;

// The truck names TollTally uses. 4 of the 71 trucks have no name there, so they show their ID.
let names = {};
const unitName = (id) => names[id] || id;
const unitCell = (id) => `<a href="#/units/${id}">${esc(unitName(id))}</a>`;

const roadBar = (r) => ({ label: r.road, value: r.cost, href: link("transactions", { road: r.road }), tip: `${r.road}\n${money(r.cost)} · ${count(r.tolls)} tolls` });
const stateBar = (r) => ({ label: stateName(r.state), value: r.cost, href: link("transactions", { state: r.state }), tip: `${stateName(r.state)}\n${money(r.cost)} · ${count(r.tolls)} tolls` });
const stateName = (code) => STATES[code] || code;
const STATES = { AL: "Alabama", CO: "Colorado", DE: "Delaware", FL: "Florida", IL: "Illinois", IN: "Indiana", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", MA: "Massachusetts", MD: "Maryland", ME: "Maine", MI: "Michigan", NC: "North Carolina", NH: "New Hampshire", NJ: "New Jersey",
  NY: "New York", OH: "Ohio", OK: "Oklahoma", PA: "Pennsylvania", SC: "South Carolina", TX: "Texas", VA: "Virginia", WV: "West Virginia" };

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

function openMap(id) {
  const map = L.map(id);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  return map;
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
