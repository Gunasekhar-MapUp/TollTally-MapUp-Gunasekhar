// ---------- trips ----------
const TRIP_COLUMNS = [
  { label: "Start (UTC)", sort: "start_time", cell: (t) => `<a href="#/trips/${esc(t.trip_id)}">${time(t.start_time)}</a>` },
  { label: "Unit", sort: "vehicle_id", cell: (t) => unitCell(t.vehicle_id) },
  { label: "Duration", cell: (t) => hours(t.start_time, t.end_time) },
  { label: "Distance", sort: "distance_km", num: true, cell: (t) => miles(t.distance_km ?? t.gps_km) },
  { label: "Tolls", sort: "toll_count", num: true, cell: (t) => t.toll_count ?? "–" },
  { label: "Toll cost", sort: "toll_cost", num: true, title: "At the tag price", cell: (t) => t.status === "ok" ? whole(t.toll_cost) : `<span class="badge warn">Not priced</span>` },
  { label: "Without a tag", sort: "toll_cost_max", num: true, title: "The higher of the cash and plate prices", cell: (t) => whole(t.toll_cost_max) },
];
const TRIP_CSV = ["trip_id", "vehicle_id", "date", "start_time", "end_time", DISTANCE, "toll_count", "toll_cost", "toll_cost_max", "currency", "status"];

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
