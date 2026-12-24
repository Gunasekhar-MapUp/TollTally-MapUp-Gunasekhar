// How numbers, distances, dates and times are shown. Nothing here touches the page, so the tests can check it.

// ---------- formats ----------
const money = (v) => v == null ? "–" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dollars = (v) => v > 0 && v < 0.5 ? "&lt;$1" : "$" + Math.round(v).toLocaleString("en-US");  // no cents: easier to read
/** For totals: whole dollars, with the exact amount on hover. Single tolls and small rates use `money`: $1.80 isn't $2. */
const whole = (v) => v == null ? "–" : `<span title="${money(v)}">${dollars(v)}</span>`;
const count = (v) => (v ?? 0).toLocaleString("en-US");
// Distances are kept in km, as the toll API gives them, and shown in miles.
const toMiles = (km) => km / 1.609344;
const miles = (km) => km == null ? "–" : Math.round(toMiles(km)).toLocaleString("en-US") + " mi";
const per100Miles = (cost, km) => km ? cost / toMiles(km) * 100 : 0;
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

const sum = (rows, value) => rows.reduce((total, r) => total + value(r), 0);
