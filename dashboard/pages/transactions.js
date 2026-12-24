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
