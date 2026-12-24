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
