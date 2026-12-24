// ---------- tag savings ----------
async function savings() {
  const [s, ins] = await Promise.all([api("/summary", range()), api("/insights", range())]);
  const extra = (r) => r.cost_max - r.cost;
  const byExtra = (rows) => [...rows].filter((r) => extra(r) > 0.004).sort((a, b) => extra(b) - extra(a)).slice(0, 10);
  const total = s.total_cost_max - s.total_cost;
  const first = byExtra(ins.by_road)[0];
  return {
    title: "Tag savings",
    sub: "What the same trips cost without a working toll tag",
    html: `
      <div class="kpis">
        ${kpi("With a tag", whole(s.total_cost), "what the fleet should pay", true)}
        ${kpi("Without a tag", whole(s.total_cost_max), "the cash or plate price, whichever is higher")}
        ${kpi("The tag saves", whole(total), `${percent(total, s.total_cost)} on top of the tag price`)}
        ${first ? kpi("Biggest saving", whole(extra(first)), esc(first.road)) : ""}
      </div>
      <p class="note">These totals assume every truck has a working tag on every road. If a bill shows the plate price, look for a tag that's missing or not read, starting with the roads below.</p>
      <div class="grid">
        ${card("Where a missing tag costs most", barChart(byExtra(ins.by_road).map((r) => ({ ...roadBar(r), value: extra(r),
          tip: `${r.road}\nTag ${money(r.cost)} · without ${money(r.cost_max)}` })), dollars), { note: "Extra cost by road" })}
        ${card("Units with the most to lose", barChart(byExtra(s.by_vehicle).map((v) => ({ label: unitName(v.vehicle_id), value: extra(v), href: `#/units/${v.vehicle_id}`,
          tip: `${unitName(v.vehicle_id)}\nTag ${money(v.cost)} · without ${money(v.cost_max)}` })), dollars), { note: "Extra cost by unit" })}
      </div>`,
  };
}
