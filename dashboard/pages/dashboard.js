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
        ${kpi("Toll cost", whole(s.total_cost) + expressTotal(s.express_lanes), change, true, sparkline([...ins.by_day].sort((x, y) => x.date.localeCompare(y.date)).map((d) => d.cost)))}
        ${kpi("Tolls", count(s.toll_count), s.toll_count ? `${dollars(s.total_cost / s.toll_count)} on average` : "")}
        ${kpi("Trips with tolls", count(tolled.total), `of ${count(s.trips)} trips`, false, gauge(tolled.total, s.trips))}
        ${kpi("Units with tolls", count(paying.length), `of ${count(s.vehicles)} that drove`, false, gauge(paying.length, s.vehicles))}
        ${kpi("Cost per 100 miles", s.distance_km ? money(per100Miles(s.total_cost, s.distance_km)) : "–", `${miles(s.distance_km)} driven`)}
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

/** Right under the headline total: how much express lanes add, and whether they're in it. */
const expressTotal = ({ tolls, cost }) => tolls ? `<small>Express lanes ${state.express ? "" : "not "}included: ${money(cost)}</small>` : "";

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

function hourChart(byHour) {
  const rows = Array.from({ length: 24 }, (_, h) => byHour.find((x) => x.hour === h) || { hour: h, tolls: 0, cost: 0 });
  return columnChart(rows.map((h) => ({ value: h.tolls, tip: `${h.hour}:00 – ${h.hour}:59\n${count(h.tolls)} tolls · ${money(h.cost)}` })),
    (v) => count(Math.round(v)), ["0:00", "6:00", "12:00", "18:00", "23:00"]);
}
