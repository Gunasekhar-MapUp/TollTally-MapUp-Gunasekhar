// Shared pieces for the pages: the API call, number formats, charts, tables and CSV export. Nothing here knows about a page.

const API = "/api";

async function api(path, params = {}, retry = true) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null));
  const res = await fetch(`${API}${path}${query.size ? "?" + query : ""}`);
  if (res.status >= 500 && retry) return api(path, params, false);  // the Lambda emulator fails once in a while: ask once more
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}

// ---------- formats ----------
const money = (v) => v == null ? "–" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dollars = (v) => v > 0 && v < 0.5 ? "&lt;$1" : "$" + Math.round(v).toLocaleString("en-US");  // no cents: easier to read
/** For totals: whole dollars, with the exact amount on hover. Single tolls and small rates use `money`: $1.80 isn't $2. */
const whole = (v) => v == null ? "–" : `<span title="${money(v)}">${dollars(v)}</span>`;
const count = (v) => (v ?? 0).toLocaleString("en-US");
const km = (v) => v == null ? "–" : Math.round(v).toLocaleString("en-US") + " km";
const percent = (part, all) => !all ? "–" : part > 0 && part / all < 0.005 ? "&lt;1%" : Math.round(part / all * 100) + "%";
const time = (iso) => iso ? iso.replace("T", " ").replace(/:\d\dZ$/, "") : "–";  // UTC, to the minute
/** The clock at a toll's plaza, as on a toll bill: "2026-10-16T02:16:23-04:00" is "2026-10-16 02:16 EDT". UTC is on hover. */
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"].map((timeZone) =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", hourCycle: "h23", timeZoneName: "short" }));
function plazaTime({ time: utc, time_local: local }) {
  if (!local) return `${time(utc)} UTC`;
  const part = (zone, type) => zone.formatToParts(new Date(utc)).find((p) => p.type === type).value;
  const zone = ZONES.find((z) => part(z, "hour") === local.slice(11, 13));  // the zone where it was that hour
  return `<span class="when" title="${time(utc)} UTC">${local.slice(0, 16).replace("T", " ")} <small>${zone ? part(zone, "timeZoneName") : `UTC${local.slice(-6)}`}</small></span>`;
}
const day = (iso, opts = { day: "numeric", month: "short" }) => new Date(iso + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...opts }).replace("Sept ", "Sep ").replace(/Sept$/, "Sep");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hours = (a, b) => { const m = Math.round((new Date(b) - new Date(a)) / 6e4); return `${Math.floor(m / 60)} h ${m % 60} min`; };
const axles = (type) => ({ "3AxlesTruck": "3 axles", "5AxlesTruck": "5 axles" })[type] || type;

// ---------- dates: "2026-11-01", and ranges of them: [first day, last day] ----------
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const daysIn = (ranges) => ranges.reduce((total, [from, to]) => total + (Date.parse(to) - Date.parse(from)) / 864e5 + 1, 0);
const rangeText = ([from, to]) => {
  const year = { day: "numeric", month: "short", year: "numeric" };
  return from === to ? day(from, year) : `${day(from, from.slice(0, 4) === to.slice(0, 4) ? undefined : year)} – ${day(to, year)}`;
};

/** Puts ranges in order, and joins the ones that overlap or touch, so no day is in two of them. */
function mergeRanges(ranges) {
  const merged = [];
  for (const [from, to] of ranges.map((r) => [...r].sort()).sort()) {
    const last = merged.at(-1);
    if (last && from <= addDays(last[1], 1)) last[1] = to > last[1] ? to : last[1];
    else merged.push([from, to]);
  }
  return merged;
}

// ---------- small pieces ----------
const ICON = {  // an icon for each kind of tile, by its label
  money: "M12 3v18M16.5 7.5C16 6 14.3 5 12 5c-2.8 0-4.5 1.3-4.5 3.3 0 4.7 9 2.5 9 7.2 0 2-1.8 3.5-4.5 3.5-2.4 0-4.2-1.1-4.7-2.8",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  route: "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  truck: "M2 6h12v10H2zM14 9h4l4 4v3h-8M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  gauge: "M4 17a8 8 0 1 1 16 0M12 17l4-5",
  tag: "M3 12 12 3h8v8l-9 9zM16 8h.01",
  road: "M8 3 4 21M16 3l4 18M12 4v3M12 11v3M12 18v3",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
};
const KPI_ICON = { "Toll cost": "money", "Tolls": "receipt", "Trips with tolls": "route", "Units with tolls": "truck", "Cost per 100 km": "gauge",
  "Extra without a tag": "tag", "Without a tag": "tag", "With a tag": "tag", "The tag saves": "tag", "Biggest saving": "tag", "Distance": "road", "Duration": "clock" };

/** `visual`: a sparkline or a gauge, in place of the icon. */
const kpi = (label, value, note = "", accent = false, visual = "") => {
  const icon = !visual && KPI_ICON[label] ? `<span class="kpi-icon"><svg viewBox="0 0 24 24"><path d="${ICON[KPI_ICON[label]]}"/></svg></span>` : "";
  const spark = visual.includes("spark");  // a sparkline goes under the number, a gauge in the corner
  return `<div class="kpi${accent ? " accent" : ""}">${icon}${spark ? "" : visual}<span class="kpi-label">${label}</span><b>${value}</b>${spark ? visual : ""}<span class="kpi-note">${note}</span></div>`;
};

/** A small line of the values, behind a tile's number. */
function sparkline(values) {
  if (values.length < 2) return "";
  const top = Math.max(...values, 0.01);
  const points = values.map((v, i) => `${(i / (values.length - 1) * 100).toFixed(2)},${(30 - v / top * 22).toFixed(2)}`);
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
    <path class="area" d="M0,30L${points.join("L")}L100,30Z"/><path class="line" d="M${points.join("L")}" vector-effect="non-scaling-stroke"/></svg>`;
}

/** A ring filled to part / all, with the percentage in the middle. */
function gauge(part, all) {
  const filled = all ? Math.min(1, part / all) * 100 : 0;
  return `<svg class="gauge" viewBox="0 0 36 36" role="img" aria-label="${percent(part, all)}">
    <circle class="track" cx="18" cy="18" r="15.915"/><circle class="fill" cx="18" cy="18" r="15.915" stroke-dasharray="${filled.toFixed(1)} 100"/>
    <text x="18" y="21">${percent(part, all)}</text></svg>`;
}

const card = (title, body, { note = "", link = "", wide = false, flush = false } = {}) => `
  <section class="card${wide ? " wide" : ""}${flush ? " flush" : ""}">
    <div class="card-head"><h2>${title}</h2>${note ? `<span class="muted">${note}</span>` : ""}${link}</div>${body}
  </section>`;

const tabs = (items, current) => `<div class="tabs" role="tablist">${items.map(([key, label, href]) =>
  `<a role="tab" aria-selected="${key === current}" class="${key === current ? "on" : ""}" href="${href}">${label}</a>`).join("")}</div>`;

const empty = (text) => `<p class="empty">${text}</p>`;

// ---------- charts (one series each, so the title names it and there's no legend) ----------
// rows: [{ label, value, href?, tip? }]
function barChart(rows, format) {
  if (!rows.length) return empty("Nothing in these dates.");
  const top = Math.max(...rows.map((r) => r.value), 0.01);
  return `<div class="bars">${rows.map((r) => `
    <${r.href ? `a href="${r.href}"` : "div"} class="bar" data-tip="${esc(r.tip || `${r.label}: ${format(r.value)}`)}">
      <span class="bar-name">${esc(r.label)}</span>
      <span class="bar-track"><i style="width:${(r.value / top * 100).toFixed(1)}%"></i></span>
      <span class="bar-value">${format(r.value)}</span>
    </${r.href ? "a" : "div"}>`).join("")}</div>`;
}

// rows: [{ label, value, href? }], biggest first. The first five get their own slice, strongest first; the rest is "Other".
// The colours are --shade-1 to --shade-5 in style.css, so each theme has its own.
function donut(rows, format, centre = "total") {
  const all = rows.reduce((total, r) => total + r.value, 0);
  if (!all) return empty("Nothing in these dates.");
  const rest = rows.slice(5).reduce((total, r) => total + r.value, 0);
  const slices = [...rows.slice(0, 5).map((r, i) => ({ ...r, color: `var(--shade-${i + 1})` })), ...(rest ? [{ label: "Other", value: rest, color: "var(--shade-other)" }] : [])];
  const share = (v) => percent(v, all);
  let start = 0;  // the ring is 100 long, so each slice is its share; 0.6 is the white gap between slices
  const arcs = slices.map((s) => {
    const length = s.value / all * 100, gap = slices.length > 1 && length > 1 ? 0.6 : 0;
    const arc = `<circle cx="50" cy="50" r="40" pathLength="100" style="stroke:${s.color}" stroke-dasharray="${(length - gap).toFixed(2)} ${(100 - length + gap).toFixed(2)}"
      stroke-dashoffset="${(25 - start).toFixed(2)}" data-tip="${esc(`${s.label}\n${format(s.value)} · ${share(s.value).replace("&lt;", "<")}`)}"/>`;
    start += length;
    return arc;
  });
  return `<div class="donut">
    <svg viewBox="0 0 100 100" role="img" aria-label="Share of the toll cost">${arcs.join("")}
      <text class="total" x="50" y="47">${format(all)}</text><text class="sub" x="50" y="63">${centre}</text></svg>
    <ul class="share">${slices.map((s) => `<li><${s.href ? `a href="${s.href}"` : `span class="row"`}><i style="background:${s.color}"></i>
      <span>${esc(s.label)}</span><b>${format(s.value)}</b><small>${share(s.value)}</small></${s.href ? "a" : "span"}></li>`).join("")}</ul></div>`;
}

function niceTop(max) {  // the first round number above the highest bar, so the axis has clean steps
  const unit = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 2, 4, 6, 8, 10].map((n) => n * unit).find((n) => n >= max);
}

// rows: [{ label, value, tip, pick? }] or { value: 0, gap: true } for a break, ticks: the labels under the axis
function columnChart(rows, format, ticks, highest = Math.max(...rows.map((r) => r.value))) {
  if (!rows.some((r) => r.value)) return empty("No tolls in these dates.");
  const top = niceTop(highest);
  return `<div class="columns">
    <div class="y-axis">${[1, 0.75, 0.5, 0.25, 0].map((f) => `<span>${format(top * f)}</span>`).join("")}</div>
    <div class="plot">${rows.map((r) => r.gap ? `<div class="break"></div>` : `<${r.pick ? `button type="button" data-day="${r.pick}"` : "div"} class="column" data-tip="${esc(r.tip)}" aria-label="${esc(r.tip)}">
      <i style="height:${(r.value / top * 100).toFixed(2)}%"></i></${r.pick ? "button" : "div"}>`).join("")}</div>
    <div class="x-axis">${ticks.map((t) => `<span>${t}</span>`).join("")}</div>
  </div>`;
}

// ---------- tables ----------
// columns: [{ label, cell(row), sort?, num?, title? }]; href(row) makes the whole row open a page.
function table(columns, rows, { sort, order, href, none = "Nothing matches these filters." } = {}) {
  return `<div class="table-wrap"><table>
    <thead><tr>${columns.map((c) => {
      const on = c.sort && c.sort === sort;
      const aria = on ? ` aria-sort="${order === "asc" ? "ascending" : "descending"}"` : "";
      const label = c.sort ? `<button type="button" data-sort="${c.sort}">${c.label}<span class="arrow">${on ? (order === "asc" ? "▲" : "▼") : "↕"}</span></button>` : c.label;
      return `<th class="${c.num ? "num" : ""}${on ? " on" : ""}"${aria}${c.title ? ` title="${esc(c.title)}"` : ""}>${label}</th>`;
    }).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr${href ? ` data-href="${esc(href(r))}"` : ""}>${columns.map((c) =>
      `<td class="${c.num ? "num" : ""}">${c.cell(r)}</td>`).join("")}</tr>`).join("")
      || `<tr><td colspan="${columns.length}">${empty(none)}</td></tr>`}</tbody>
  </table></div>`;
}

/** `sizes`: the page sizes to choose from, when the page offers a choice. */
function pager(page, size, total, sizes) {
  const pages = Math.max(1, Math.ceil(total / size));
  const first = total ? (page - 1) * size + 1 : 0;
  return `<div class="pager">${sizes ? `<label class="rows">Rows per page <select id="size">${sizes.map((n) =>
      `<option ${n === size ? "selected" : ""}>${n}</option>`).join("")}</select></label>` : ""}
    <span class="muted">${count(first)}–${count(Math.min(page * size, total))} of ${count(total)}</span>
    <button type="button" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""} aria-label="Previous page">‹</button>
    <span>Page ${page} of ${pages}</span>
    <button type="button" data-page="${page + 1}" ${page >= pages ? "disabled" : ""} aria-label="Next page">›</button></div>`;
}

// The first click sorts names from A to Z, and dates and amounts from the highest. A second click turns it around.
const TEXT_KEYS = ["vehicle_id", "toll_name", "road", "state", "name", "type", "label"];
const nextOrder = (q, key) => {
  const first = TEXT_KEYS.includes(key) ? "asc" : "desc";
  return { sort: key, order: q.sort === key && q.order === first ? (first === "asc" ? "desc" : "asc") : first, page: 1 };
};

// ---------- CSV export: every row that matches the filters, not only this page ----------
async function exportCsv(name, path, params, key, fields) {
  const rows = [];
  for (let page = 1, total = 1; rows.length < total; page++) {
    const body = await api(path, { ...params, page, page_size: 1000 });
    if (!body[key].length) break;
    total = body.total;
    rows.push(...body[key]);
  }
  saveCsv(name, rows, fields);
}

function saveCsv(name, rows, fields) {
  const cell = (v) => {
    let text = String(v ?? "");
    if (typeof v === "string" && /^[=+\-@]/.test(text)) text = "'" + text;  // stops a spreadsheet from running it as a formula
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [fields.join(","), ...rows.map((r) => fields.map((f) => cell(typeof r[f] === "function" ? r[f]() : r[f])).join(","))].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---------- the road driven: a Google encoded polyline (precision 5) ----------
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

// ---------- one tooltip for every [data-tip], on hover and on keyboard focus ----------
const tip = document.createElement("div");
tip.className = "tip";
document.body.append(tip);
function showTip(e) {
  const target = e.target.closest?.("[data-tip]");
  if (!target) { tip.style.opacity = 0; return; }
  tip.textContent = target.dataset.tip;
  const box = target.getBoundingClientRect(), size = tip.getBoundingClientRect();
  const x = e.type === "focusin" ? box.left + box.width / 2 : e.clientX;
  tip.style.left = Math.min(Math.max(8, x - size.width / 2), innerWidth - size.width - 8) + "px";
  tip.style.top = Math.max(8, (e.type === "focusin" ? box.top : e.clientY) - size.height - 14) + "px";
  tip.style.opacity = 1;
}
document.addEventListener("mousemove", showTip);
document.addEventListener("focusin", showTip);
