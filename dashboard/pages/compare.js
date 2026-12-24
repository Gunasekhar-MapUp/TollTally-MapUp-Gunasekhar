// ---------- compare two date ranges ----------
const PAIRS = [  // [name, range A, range B]
  ["September and October", ["2026-09-03", "2026-09-30"], ["2026-10-01", "2026-10-31"]],
  ["October and November", ["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"]],
  ["Last 7 days and the 7 before", ["2026-11-19", "2026-11-25"], ["2026-11-26", "2026-12-02"]],
];
const compareLink = (a, b) => link("compare", { a: a.join(".."), b: b.join("..") });

/** "2026-10-01..2026-10-31" from the address, kept inside the data. Anything else gives `other`. */
function readRange(text, other) {
  const [from, to] = (/^\d{4}-\d\d-\d\d\.\.\d{4}-\d\d-\d\d$/.test(text) ? text.split("..") : [...other]).sort();
  const inside = [from > ALL_DATA.from ? from : ALL_DATA.from, to < ALL_DATA.to ? to : ALL_DATA.to];
  return inside[0] <= inside[1] ? inside : other;
}

/** The change from A to B, as the page shows it. */
function changeText(a, b, format) {
  const shown = format === money ? (v) => v : Math.round;  // so the change is what you get from the two numbers on the screen
  const diff = shown(b) - shown(a);
  if (Math.abs(diff) < 0.005) return `<span class="muted">No change</span>`;
  return `${diff > 0 ? "▲ +" : "▼ −"}${format(Math.abs(diff))}${a ? ` <small>${diff > 0 ? "+" : "−"}${percent(Math.abs(diff), a)}</small>` : ""}`;
}

/**
 * The ten roads or units whose cost changed most: [{ key, a, b }]. `rowsOf` picks the rows of a range and `key` names them.
 * Ranges of different lengths are compared per day, or the longer one always "costs more".
 */
function biggestChanges(a, b, rowsOf, key) {
  const found = new Map();
  for (const [side, p] of [["a", a], ["b", b]]) for (const r of rowsOf(p)) {
    if (!found.has(r[key])) found.set(r[key], { key: r[key], a: 0, b: 0 });
    found.get(r[key])[side] = r.cost / (a.days === b.days ? 1 : p.days);
  }
  return [...found.values()].sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a)).slice(0, 10);
}

async function compare(params) {
  const ranges = [readRange(params.a, PAIRS[1][1]), readRange(params.b, PAIRS[1][2])];
  const [a, b] = await Promise.all(ranges.map(async (r) => {
    const query = { from: r[0], to: r[1], ...express() };
    const [s, ins] = await Promise.all([api("/summary", query), api("/insights", query)]);
    return { range: r, days: daysIn([r]), s, ins };
  }));
  const sameLength = a.days === b.days;

  // One row of a table: the value in A, in B, and the change from A to B.
  const columns = (first, format) => [  // only the first table (no `format`) has the dates in its heading, so names fit in the others
    first,
    { label: format ? "A" : `A: ${rangeText(a.range)}`, num: true, cell: (r) => (r.format || format)(r.a) },
    { label: format ? "B" : `B: ${rangeText(b.range)}`, num: true, cell: (r) => (r.format || format)(r.b) },
    { label: "Change", num: true, title: "From A to B", cell: (r) => `<span class="change">${changeText(r.a, r.b, r.format || format)}</span>` },
  ];
  const totals = [
    ["Toll cost", (p) => p.s.total_cost, dollars],
    ["Toll cost per day", (p) => p.s.total_cost / p.days, dollars],
    ["Tolls", (p) => p.s.toll_count, count],
    ["Trips", (p) => p.s.trips, count],
    ["Units with tolls", (p) => p.s.by_vehicle.filter((v) => v.toll_count > 0).length, count],
    ["Distance", (p) => toMiles(p.s.distance_km || 0), (v) => `${count(Math.round(v))} mi`],
    ["Cost per 100 miles", (p) => per100Miles(p.s.total_cost, p.s.distance_km), money],
    ["Extra without a tag", (p) => p.s.total_cost_max - p.s.total_cost, dollars],
  ].map(([name, value, format]) => ({ name, a: value(a), b: value(b), format }));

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
      ${card("Totals", table(columns({ label: "Measure", cell: (r) => `<b>${r.name}</b>` }), totals), { flush: true })}
      <div class="grid">${[a, b].map((p, i) => card(`${"AB"[i]}: ${rangeText(p.range)}`, dailyChart(p.ins.by_day, { ranges: [p.range], highest, pick: false }), { note: "Toll cost per day" })).join("")}</div>
      <div class="grid">
        ${card("Roads", table(columns({ label: "Road", cell: (r) => esc(r.key) }, amount), biggestChanges(a, b, (p) => p.ins.by_road, "road"), { none: "No tolls in these dates." }), { note, flush: true })}
        ${card("Units", table(columns({ label: "Unit", cell: (r) => unitCell(r.key) }, amount), biggestChanges(a, b, (p) => p.s.by_vehicle.filter((v) => v.cost), "vehicle_id"), { none: "No tolls in these dates." }), { note, flush: true })}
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
