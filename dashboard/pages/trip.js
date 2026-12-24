// ---------- one trip, on a map ----------
async function trip(id) {
  const t = await api(`/trips/${encodeURIComponent(id)}`, express());
  const notes = [];
  if (t.parts > 1) notes.push(`This trip is ${t.parts} drives joined, so a ticket road isn't cut in the middle.`);
  if (t.open_tickets?.length) notes.push(`A ticket road is still cut: ${t.open_tickets.map(esc).join(", ")}.`);
  if (t.status !== "ok") notes.push("The toll API refused this trip, so it has no tolls and no price.");
  if (t.starts_after_gap) notes.push("The GPS went silent before this trip while the truck was driving. Tolls in that stretch aren't counted.");
  const lanes = t.express_lane_count;
  if (lanes) notes.push(`${lanes} express-lane toll${lanes > 1 ? "s are" : " is"} ${state.express ? "counted" : "listed but not counted"}: the GPS can't show which lane the truck used.`);
  const expressPrice = (x) => !state.express ? "Express lane, not counted" : x.cost == null ? "Express lane, no price" : money(x.cost);
  const kind = (x) => x.express_lane ? "express" : x.toll_type;
  const kindName = { barrier: "Barrier", ticket: "Ticket", express: "Express lane" };
  return {
    title: `${unitName(t.vehicle_id)}, ${day(t.date, { day: "numeric", month: "long", year: "numeric" })}`,
    sub: `${time(t.start_time)} → ${time(t.end_time)} UTC`,
    html: `
      <p class="crumbs"><a href="#/trips">Trips</a> / <a href="#/units/${t.vehicle_id}?tab=trips">${esc(unitName(t.vehicle_id))}</a> / ${esc(t.trip_id)}</p>
      <div class="kpis">
        ${kpi("Toll cost", whole(t.toll_cost), "at the tag price", true)}
        ${kpi("Without a tag", whole(t.toll_cost_max), "cash or plate price")}
        ${kpi("Tolls", t.toll_count ?? "–")}
        ${kpi("Distance", miles(t.distance_km ?? t.gps_km))}
        ${kpi("Duration", hours(t.start_time, t.end_time))}
      </div>
      ${notes.map((n) => `<p class="note">${n}</p>`).join("")}
      ${card("Route", `<div id="map"></div><p class="legend">
        <span><i class="dot start"></i>Start</span><span><i class="dot end"></i>End</span><span><i class="dot"></i>Barrier toll</span><span><i class="dot ticket"></i>Ticket toll (entry to exit)</span><span><i class="dot express"></i>Express lane${state.express ? "" : ", not counted"}</span></p>`, { link: `<button type="button" class="ghost" id="play" hidden>Replay</button>` })}
      ${card("Tolls", table([
        { label: "#", cell: (x) => x.seq },
        { label: "Local time", title: "The clock at the toll plaza. Hover a time for UTC", cell: plazaTime },
        { label: "Toll", cell: (x) => `${esc(x.toll_name)}<small>${esc(x.road)}, ${esc(x.state)}</small>` },
        { label: "Type", cell: (x) => `<i class="dot ${kind(x)}"></i>${kindName[kind(x)] || esc(kind(x))}` },
        { label: "Tag", num: true, cell: (x) => money(x.cost_tag) },
        { label: "Cash", num: true, cell: (x) => money(x.cost_cash) },
        { label: "Plate", num: true, cell: (x) => money(x.cost_plate) },
      ], t.tolls, { none: "No tolls on this trip." }), { flush: true })}`,
    ready() {
      const map = openMap("map");
      const points = t.route?.polyline ? decodePolyline(t.route.polyline) : [];
      if (points.length) L.polyline(points, { color: "#2563eb", weight: 5, opacity: 0.22, interactive: false }).addTo(map);  // the whole road, faint
      const road = points.length ? L.polyline(points, { color: "#2563eb", weight: 5 }).addTo(map) : null;  // the part driven so far
      // Where the trip starts and ends: the first and last points of the road driven. The names are always shown, so the
      // dots don't depend on telling green from red. Each name is on the outer side, so it doesn't cover the road or a toll.
      const westward = road && points[0][1] > points.at(-1)[1];
      if (road) for (const [name, at, when, color, side] of [
        ["Start", points[0], t.start_time, "#16a34a", westward ? "right" : "left"],
        ["End", points.at(-1), t.end_time, "#dc2626", westward ? "left" : "right"],
      ]) {
        L.circleMarker(at, { radius: 8, weight: 2, color: "#fff", fillOpacity: 1, fillColor: color })
          .bindTooltip(name, { permanent: true, direction: side, offset: [side === "left" ? -8 : 8, 0] })
          .bindPopup(`<b>${name}</b><br>${time(when)} UTC`).addTo(map);
      }
      const located = t.tolls.filter((x) => x.lat != null);
      const markers = located.map((x) => L.circleMarker([x.lat, x.lng], {
        radius: 8, weight: 2, color: "#fff", fillOpacity: 1,
        fillColor: { barrier: "#2563eb", ticket: "#d97706", express: "#9aa3b2" }[kind(x)],
      }).bindPopup(`<b>${esc(x.toll_name)}</b><br>${esc(x.road)} · ${plazaTime(x)}<br>
         Tag ${money(x.cost_tag)} · Cash ${money(x.cost_cash)} · Plate ${money(x.cost_plate)}`)
        .bindTooltip(`<b>${esc(x.toll_name)}</b><br>${x.express_lane ? expressPrice(x) : money(x.cost)}`, { direction: innerWidth < 900 ? "auto" : "top", offset: innerWidth < 900 ? [0, 0] : [0, -10], className: "toll-label" }).addTo(map));
      const group = L.featureGroup([...(road ? [road] : []), ...markers]);
      if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [24, 24] });
      else map.setView([39.5, -84], 5);
      if (points.length > 1) playTrip(map, road, points, located.map((x, i) => ({ ...x, marker: markers[i] })), t);
    },
  };
}

const TRUCK = `<svg viewBox="0 0 24 24"><path d="M2 6h12v10H2zM14 9h4l4 4v3h-8M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/></svg>`;

/**
 * How far along the road each toll is, in metres. It's the closest point, but a truck can pass the same plaza twice
 * (there and back). So of the points about as close, this picks the ones that fit the tolls' times best while keeping
 * the tolls in order: for each toll in turn, it keeps the best choice so far for every place the toll could be.
 */
function tollsAlong(path, along, tolls, t) {
  const begin = Date.parse(t.start_time), lasted = Date.parse(t.end_time) - begin;
  const better = (a, b) => b.cost < a.cost ? b : a;
  let options = [{ at: 0, cost: 0, picks: [] }];
  for (const toll of tolls) {
    const away = path.map((p) => L.latLng(p).distanceTo([toll.lat, toll.lng]));
    const near = Math.min(...away) + 500, expected = (Date.parse(toll.time) - begin) / lasted * along.at(-1);
    options = along.filter((_, i) => away[i] <= near).map((at) => {
      const before = options.map((o) => ({ ...o, cost: o.cost + (o.at > at ? 1e9 : 0) })).reduce(better);  // 1e9: out of order
      return { at, cost: before.cost + Math.abs(at - expected), picks: [...before.picks, at] };
    });
  }
  return options.reduce(better).picks;
}

/** Plays the trip on the map: a truck drives from Start to End, and each toll lights up as it passes. */
function playTrip(map, road, points, tolls, t) {
  // A long trip has tens of thousands of points: 2,000 are enough to draw while it moves. The full road comes back at the end.
  const every = Math.ceil(points.length / 2000);
  const path = points.filter((_, i) => i % every === 0 || i === points.length - 1);
  const along = [0];  // metres from the start to each point
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + map.distance(path[i - 1], path[i]));
  const length = along.at(-1);
  if (!length) return;

  const at = tollsAlong(path, along, tolls, t);
  const stops = tolls.map(({ marker }, i) => ({ marker, at: at[i] }));

  const button = $("#play");
  const truck = L.marker(path[0], { icon: L.divIcon({ className: "truck", html: TRUCK, iconSize: [30, 30] }), interactive: false, keyboard: false, zIndexOffset: 1000 });
  const duration = Math.min(12, 4 + stops.length * 0.7) * 1000;
  let frame = 0, label = null, closing = 0;

  function showToll({ marker }) {
    label?.closeTooltip();
    label = marker.setStyle({ opacity: 1, fillOpacity: 1 }).openTooltip();
    const ring = L.marker(marker.getLatLng(), { icon: L.divIcon({ className: "ring", iconSize: [18, 18] }), interactive: false, keyboard: false }).addTo(map);
    setTimeout(() => ring.remove(), 1500);
  }
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    truck.remove();
    road.setLatLngs(points);
    stops.forEach(({ marker }) => marker.setStyle({ opacity: 1, fillOpacity: 1 }));
    closing = setTimeout(() => label?.closeTooltip(), 2500);
    button.textContent = "Replay";
  }
  function reset() {
    clearTimeout(closing);
    label?.closeTooltip();
    road.setLatLngs([path[0]]);
    stops.forEach(({ marker }) => marker.setStyle({ opacity: 0.5, fillOpacity: 0.3 }));
    truck.setLatLng(path[0]).addTo(map);
    button.textContent = "Skip";
  }
  function play() {
    reset();
    let started = 0, i = 0, next = 0;
    const step = (now) => {
      if (!button.isConnected) return;  // another page was opened
      started ||= now;
      const done = Math.min(1, (now - started) / duration) * length;
      while (i < path.length - 2 && along[i + 1] <= done) i++;
      const part = (done - along[i]) / (along[i + 1] - along[i] || 1);
      const here = [0, 1].map((k) => path[i][k] + (path[i + 1][k] - path[i][k]) * part);
      road.setLatLngs([...path.slice(0, i + 1), here]);
      truck.setLatLng(here);
      while (next < stops.length && stops[next].at <= done) showToll(stops[next++]);
      if (done < length) frame = requestAnimationFrame(step);
      else finish();
    };
    frame = requestAnimationFrame(step);
  }

  button.hidden = false;
  button.onclick = () => frame ? finish() : play();
  // It starts by itself once the map is on the screen (on a phone it's further down), unless the system asks for less motion.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  reset();
  new IntersectionObserver((seen, observer) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    observer.disconnect();
    if (!frame) play();
  }, { threshold: 0.4 }).observe(map.getContainer());
}
