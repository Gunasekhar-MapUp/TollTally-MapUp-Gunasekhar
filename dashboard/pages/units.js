// ---------- units ----------
const per100 = (v) => per100Miles(v.cost, v.distance_km);
const UNIT_SIZES = [5, 10];  // rows per page

/** The trucks that fit the search box, in the chosen order. Trucks that tie are in the order of their ID. */
function findUnits(all, { q, sort, order }) {
  const value = { name: (v) => unitName(v.vehicle_id), type: (v) => v.vehicle_type, per100 }[sort] || ((v) => v[sort]);
  return all
    .filter((v) => `${unitName(v.vehicle_id)} ${v.vehicle_id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => { const [x, y] = [value(a), value(b)]; return (order === "asc" ? 1 : -1) * (typeof x === "string" ? x.localeCompare(y) : x - y) || a.vehicle_id.localeCompare(b.vehicle_id); });
}

async function units(params) {
  const q = { sort: "cost", order: "desc", q: "", page: 1, size: UNIT_SIZES[0], ...params };
  const size = UNIT_SIZES.includes(+q.size) ? +q.size : UNIT_SIZES[0];
  const all = (await api("/vehicles", range())).vehicles;
  const total = sum(all, (v) => v.cost);
  const rows = findUnits(all, q);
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
        { label: "Distance", sort: "distance_km", num: true, cell: (v) => miles(v.distance_km) },
        { label: "Cost / 100 miles", sort: "per100", num: true, cell: (v) => v.distance_km ? money(per100(v)) : "–" },
      ], rows.slice((page - 1) * size, page * size), { ...q, href: (v) => `#/units/${v.vehicle_id}` })}
      ${pager(page, size, rows.length, UNIT_SIZES)}</section>`,
    ready() {
      const go = listEvents("units", q);
      $("#q").onchange = (e) => go({ q: e.target.value.trim(), page: 1 });
      onExport(() => saveCsv(`units_${fileDates()}.csv`, rows.map((v) => ({ unit: unitName(v.vehicle_id), ...v })),
        ["unit", "vehicle_id", "vehicle_type", "trips", "toll_count", "cost", "cost_max", DISTANCE]));
    },
  };
}

async function unit(id, params) {
  const tab = params.tab || "overview";
  const fleet = (await api("/vehicles", range())).vehicles;  // sorted by cost, so the position is the rank
  const v = fleet.find((x) => x.vehicle_id === id);
  if (!v) throw new Error(`there's no unit ${id}`);
  const average = per100Miles(sum(fleet, (x) => x.cost), sum(fleet, (x) => x.distance_km));
  const body = tab === "trips" ? await trips(params, id) : tab === "transactions" ? await transactions(params, id) : await unitOverview(id);
  return {
    title: unitName(id),
    sub: `${axles(v.vehicle_type)} · ${id}`,
    html: `
      <p class="crumbs"><a href="#/units">Units</a> / ${esc(unitName(id))}</p>
      <div class="kpis">
        ${kpi("Toll cost", whole(v.cost), v.cost ? `number ${fleet.indexOf(v) + 1} of ${fleet.length} in the fleet` : "", true)}
        ${kpi("Tolls", count(v.toll_count), `on ${count(v.trips)} trips`)}
        ${kpi("Distance", miles(v.distance_km))}
        ${kpi("Cost per 100 miles", v.distance_km ? money(per100(v)) : "–", `fleet average ${money(average)}`)}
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
