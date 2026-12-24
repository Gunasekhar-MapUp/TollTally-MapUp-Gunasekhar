// Tests for the dashboard's own logic: the date filter, search and sorting, comparing two ranges, and miles.
// No browser and no API. Run them with:  node --test tests/dashboard.test.js   (Node 20 or newer)
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// The dashboard's files are plain scripts that share one scope, so they're loaded the same way here.
for (const file of ["format.js", "filters.js", "pages/shared.js", "pages/dashboard.js", "pages/units.js", "pages/compare.js"]) {
  const name = path.join(__dirname, "../dashboard", file);
  vm.runInThisContext(fs.readFileSync(name, "utf8"), { filename: name });
}

const choose = (...ranges) => { state.ranges = ranges; };
beforeEach(() => { choose([ALL_DATA.from, ALL_DATA.to]); state.express = false; names = {}; });

// ---------- the date filter ----------
test("ranges that overlap or touch become one, so no day counts twice", () => {
  assert.deepEqual(mergeRanges([["2026-11-05", "2026-11-10"], ["2026-11-01", "2026-11-06"]]), [["2026-11-01", "2026-11-10"]]);
  assert.deepEqual(mergeRanges([["2026-11-01", "2026-11-03"], ["2026-11-04", "2026-11-06"]]), [["2026-11-01", "2026-11-06"]]);
  assert.deepEqual(mergeRanges([["2026-11-01", "2026-11-30"], ["2026-11-10", "2026-11-12"]]), [["2026-11-01", "2026-11-30"]]);
});

test("ranges with a day between them stay apart, in order", () => {
  assert.deepEqual(mergeRanges([["2026-12-01", "2026-12-03"], ["2026-11-01", "2026-11-10"]]), [["2026-11-01", "2026-11-10"], ["2026-12-01", "2026-12-03"]]);
});

test("a range typed backwards is turned around", () => {
  assert.deepEqual(mergeRanges([["2026-11-10", "2026-11-01"]]), [["2026-11-01", "2026-11-10"]]);
});

test("days are counted with both ends", () => {
  assert.equal(daysIn([["2026-11-01", "2026-11-01"]]), 1);
  assert.equal(daysIn([["2026-11-01", "2026-11-10"], ["2026-12-01", "2026-12-03"]]), 13);
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
});

test("the API gets from and to for one range, and dates for several", () => {
  choose(["2026-11-01", "2026-11-10"]);
  assert.deepEqual(range(), { from: "2026-11-01", to: "2026-11-10" });
  choose(["2026-11-01", "2026-11-10"], ["2026-12-01", "2026-12-03"]);
  assert.deepEqual(range(), { dates: "2026-11-01..2026-11-10,2026-12-01..2026-12-03" });
});

test("the express switch is sent only when it's on", () => {
  assert.equal(range().express, undefined);
  state.express = true;
  assert.equal(range().express, "true");
  assert.equal(fileDates(), "2026-09-03_2026-12-03_with-express");
});

test("days outside the data are named, so an empty day isn't read as $0", () => {
  assert.deepEqual(outsideData([["2026-09-10", "2026-09-20"]]), []);
  assert.deepEqual(outsideData([[ALL_DATA.from, ALL_DATA.to]]), []);  // the first and the last day are in it
  assert.deepEqual(outsideData([["2026-08-30", "2026-12-05"]]), [["2026-08-30", "2026-09-02"], ["2026-12-04", "2026-12-05"]]);
  assert.deepEqual(outsideData([["2027-01-01", "2027-01-02"]]), [["2027-01-01", "2027-01-02"]]);
});

test("the change on the headline compares with the same number of days just before", () => {
  choose(["2026-11-01", "2026-11-30"]);
  assert.deepEqual(earlierRange(), { from: "2026-10-02", to: "2026-10-31" });
  choose([ALL_DATA.from, ALL_DATA.to]);
  assert.equal(earlierRange(), null);  // nothing before the data
  choose(["2026-11-01", "2026-11-02"], ["2026-11-05", "2026-11-06"]);
  assert.equal(earlierRange(), null);  // several ranges have no "just before"
});

// ---------- the express lanes under the headline ----------
test("the headline says how much express lanes add, and whether they're in it", () => {
  assert.match(expressTotal({ tolls: 181, cost: 1139.67 }), /Express lanes not included: \$1,139\.67/);
  state.express = true;
  assert.match(expressTotal({ tolls: 181, cost: 1139.67 }), /Express lanes included: \$1,139\.67/);
  assert.equal(expressTotal({ tolls: 0, cost: 0 }), "");
});

// ---------- search and sorting ----------
const TRUCKS = [
  { vehicle_id: "911", vehicle_type: "5AxlesTruck", cost: 100, distance_km: 1609.344 },
  { vehicle_id: "922", vehicle_type: "3AxlesTruck", cost: 300, distance_km: 16093.44 },
  { vehicle_id: "933", vehicle_type: "5AxlesTruck", cost: 100, distance_km: 0 },
];
const ids = (q) => findUnits(TRUCKS, { q: "", sort: "cost", order: "desc", ...q }).map((v) => v.vehicle_id);

test("trucks are found by name or by ID, in any case", () => {
  names = { 922: "Truck 073" };
  assert.deepEqual(ids({ q: "truck 07" }), ["922"]);
  assert.deepEqual(ids({ q: "93" }), ["933"]);
  assert.deepEqual(ids({ q: "nothing" }), []);
});

test("trucks are sorted both ways, and equal ones by ID", () => {
  assert.deepEqual(ids(), ["922", "911", "933"]);
  assert.deepEqual(ids({ order: "asc" }), ["911", "933", "922"]);
  assert.deepEqual(ids({ sort: "per100" }), ["911", "922", "933"]);  // $10, $3, and no distance
});

test("sorting starts with A to Z for names and the highest for amounts, and a second click turns it around", () => {
  assert.deepEqual(nextOrder({ sort: "cost", order: "desc" }, "road"), { sort: "road", order: "asc", page: 1 });
  assert.deepEqual(nextOrder({ sort: "road", order: "asc" }, "cost"), { sort: "cost", order: "desc", page: 1 });
  assert.deepEqual(nextOrder({ sort: "cost", order: "desc" }, "cost"), { sort: "cost", order: "asc", page: 1 });
});

test("a link keeps the filters that are set and drops the empty ones", () => {
  assert.equal(link("transactions", { road: "Ohio Tpke", state: "", vehicle: null, page: 2 }), "#/transactions?road=Ohio+Tpke&page=2");
});

// ---------- compare ----------
const OTHER = ["2026-10-01", "2026-10-31"];
const side = (days, costs) => ({ days, roads: Object.entries(costs).map(([road, cost]) => ({ road, cost })) });
const changes = (a, b) => biggestChanges(a, b, (p) => p.roads, "road");

test("a range from the address is kept inside the data", () => {
  assert.deepEqual(readRange("2026-11-01..2026-11-30", OTHER), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(readRange("2026-11-30..2026-11-01", OTHER), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(readRange("2026-08-01..2026-09-10", OTHER), ["2026-09-03", "2026-09-10"]);
  assert.deepEqual(readRange("2025-01-01..2025-01-31", OTHER), OTHER);  // all of it is outside
  assert.deepEqual(readRange(undefined, OTHER), OTHER);
  assert.deepEqual(readRange("<b>", OTHER), OTHER);
});

test("ranges of the same length compare totals, biggest change first", () => {
  assert.deepEqual(changes(side(10, { Ohio: 100, Indiana: 50 }), side(10, { Ohio: 120, Indiana: 10 })),
    [{ key: "Indiana", a: 50, b: 10 }, { key: "Ohio", a: 100, b: 120 }]);
});

test("ranges of different lengths compare the cost per day", () => {
  assert.deepEqual(changes(side(28, { Ohio: 280 }), side(7, { Ohio: 70 })), [{ key: "Ohio", a: 10, b: 10 }]);
});

test("a road used in only one of the ranges counts as $0 in the other", () => {
  assert.deepEqual(changes(side(5, {}), side(5, { Texas: 30 })), [{ key: "Texas", a: 0, b: 30 }]);
});

test("only the ten biggest changes are listed", () => {
  const costs = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Road ${i}`, i]));
  assert.equal(changes(side(5, {}), side(5, costs)).length, 10);
});

test("the change is worked out from the numbers on the screen", () => {
  assert.equal(changeText(100, 150, dollars), "▲ +$50 <small>+50%</small>");
  assert.equal(changeText(200, 150, money), "▼ −$50.00 <small>−25%</small>");
  assert.match(changeText(100.4, 99.6, dollars), /No change/);  // both read $100
  assert.equal(changeText(0, 12, dollars), "▲ +$12");  // no percentage of nothing
});

// ---------- miles ----------
test("distances are shown in miles, and the cost per 100 miles uses them", () => {
  assert.equal(miles(1609.344), "1,000 mi");
  assert.equal(miles(null), "–");
  assert.equal(per100Miles(50, 160.9344).toFixed(2), "50.00");
  assert.equal(per100Miles(50, 0), 0);
});
