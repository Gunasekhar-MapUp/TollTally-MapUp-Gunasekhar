// What a truck of 7'6" or more pays, against the low price used when its height is unknown. Measured by sending
// trips to the toll API with and without a height (scripts/height_test.py). New York has one price for 5 axles.
const HEIGHT_RATIO = {
  "Pennsylvania Tpke": { "3AxlesTruck": 1.333, "5AxlesTruck": 1.6 },
  "New York State Thruway": { "3AxlesTruck": 2.204 },
  "Ohio Tpke": { "3AxlesTruck": 1.189, "5AxlesTruck": 1.156 },
};
const heightRows = (insights) => insights.by_height
  .filter((r) => HEIGHT_RATIO[r.road]?.[r.vehicle_type])
  .map((r) => ({ ...r, tall: r.cost * HEIGHT_RATIO[r.road][r.vehicle_type] }));

// ---------- data checks ----------
async function checks(params) {
  const list = (check) => api("/trips", { ...range(), check, sort: "start_time", order: "asc", page_size: 100 });
  const [ins, notPriced, gpsLost] = await Promise.all([api("/insights", range()), list("not_priced"), list("gps_lost")]);
  const tall = heightRows(ins), eastgate = ins.eastbound_eastgate;
  const tripTable = (rows, none) => table([
    { label: "Trip start (UTC)", cell: (t) => `<a href="#/trips/${esc(t.trip_id)}">${time(t.start_time)}</a>` },
    { label: "Unit", cell: (t) => unitCell(t.vehicle_id) },
    { label: "Distance", num: true, cell: (t) => miles(t.distance_km ?? t.gps_km) },
    { label: "Tolls counted", num: true, cell: (t) => t.toll_count ?? "–" },
    { label: "Toll cost", num: true, cell: (t) => t.status === "ok" ? whole(t.toll_cost) : `<span class="badge warn">Not priced</span>` },
  ], rows, { href: (t) => `#/trips/${t.trip_id}`, none });
  const section = (id, title, text, body, note = "") => `<div id="${id}">${card(title, `<p class="check-text">${text}</p>${body}`, { note })}</div>`;
  return {
    title: "Data checks",
    sub: "What to look at before you trust a total or dispute a bill",
    html: `
      ${section("roads-height", "Prices assume low trucks",
        `These roads charge more for a vehicle of 7'6" or higher. The trucks' height isn't set, so they're priced as low. If they're all tall, the bill is about <b>${dollars(sum(tall, (r) => r.tall - r.cost))}</b> higher. <b>To fix:</b> set each truck's height.`,
        table([
          { label: "Road", cell: (r) => esc(r.road) }, { label: "Trucks", cell: (r) => esc(axles(r.vehicle_type)) },
          { label: "Tolls", num: true, cell: (r) => count(r.tolls) },
          { label: "Price now", num: true, cell: (r) => whole(r.cost) },
          { label: "If tall (estimate)", num: true, cell: (r) => dollars(r.tall) },
          { label: "Difference", num: true, cell: (r) => `<b>+${dollars(r.tall - r.cost)}</b>` },
        ], tall, { none: "No tolls on these roads in these dates." }))}
      ${section("eastgate", "Eastgate charged eastbound",
        `The Ohio Turnpike's Eastgate plaza has only charged westbound trucks since April 2024, but the toll engine still charges both ways. <b>To fix:</b> leave these out when you compare with a bill.`,
        eastgate ? `<p><b>${count(eastgate.tolls)} tolls, ${whole(eastgate.cost)}</b> shouldn't be there. <a href="${link("transactions", { q: "Eastgate" })}">See all Eastgate tolls →</a></p>` : empty("None in these dates."))}
      ${section("gps", "GPS lost while driving",
        "The GPS went silent before each of these trips and came back somewhere else. Tolls in between aren't counted, so the real cost may be higher. On 7 and 14 October 2026, many trucks lost GPS at the same time.",
        tripTable(gpsLost.trips, "None in these dates."), `${count(gpsLost.total)} trips`)}
      ${section("unpriced", "Trips without a price", "The toll API refused these trips each time they were sent. Their tolls aren't in any total.",
        tripTable(notPriced.trips, "None in these dates."), `${count(notPriced.total)} trips`)}`,
    ready() { if (params.show) document.getElementById(params.show)?.scrollIntoView({ block: "start" }); },
  };
}
