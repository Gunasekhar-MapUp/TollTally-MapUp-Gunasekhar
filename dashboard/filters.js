// What's chosen on the page: the dates, the express-lane switch, and how a list is sorted. Nothing here touches the page.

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

const link = (path, params) => `#/${path}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null))}`;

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

// The first click sorts names from A to Z, and dates and amounts from the highest. A second click turns it around.
const TEXT_KEYS = ["vehicle_id", "toll_name", "road", "state", "name", "type", "label"];
const nextOrder = (q, key) => {
  const first = TEXT_KEYS.includes(key) ? "asc" : "desc";
  return { sort: key, order: q.sort === key && q.order === first ? (first === "asc" ? "desc" : "asc") : first, page: 1 };
};
