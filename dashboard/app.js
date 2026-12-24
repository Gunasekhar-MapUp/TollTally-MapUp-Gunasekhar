// TollTally (mini): the router and the top bar. Every number comes from my API (the Lambda functions in api/), through /api.
// Each page has its own file in pages/, and what they share is in format.js, filters.js, ui.js and pages/shared.js.
//
//   #/                  dashboard            #/units             every truck
//   #/trips             trips                #/units/<id>        one truck (tabs: overview, trips, transactions)
//   #/trips/<id>        one trip, on a map   #/roads             cost by road and state
//   #/transactions      every toll           #/savings           what a missing tag costs
//   #/compare           two date ranges,     #/checks            prices and trips worth checking
//                       side by side
//
// A page is a function that returns { title, sub, html, ready }. `ready` runs once the HTML is on the screen.

const view = $("#view");

// ---------- router ----------
const PAGES = { "": dashboard, trips, transactions, units, roads, savings, compare, checks };
let turn = 0;

async function render() {
  const mine = ++turn;  // if another page is opened while this one loads, this one is dropped
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const params = Object.fromEntries(new URLSearchParams(query));
  let [name, id] = path.split("/").map(decodeURIComponent);
  if (name === "vehicles") name = "units";  // the page's old address
  document.body.classList.remove("menu-open");
  document.querySelectorAll("nav a").forEach((a) => {
    const on = a.dataset.page === (name || "dashboard");
    a.classList.toggle("on", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  $("#dates").hidden = (name === "trips" && Boolean(id)) || name === "compare";  // these have their own dates
  showDates();
  view.classList.add("loading");
  let page;
  try {
    if (id && name === "trips") page = await trip(id);
    else if (id && name === "units") page = await unit(id, params);
    else if (PAGES[name]) page = await PAGES[name](params);
    else page = { title: "Page not found", sub: "", html: `<p class="error">There's no page here. <a href="#/">Go to the dashboard</a></p>` };
  } catch (e) {
    page = { title: "Couldn't load this page", sub: "", html: `<p class="error">${esc(e.message)}. Check that the API is running, then reload.</p>` };
  }
  if (mine !== turn) return;
  $("#title").textContent = page.title;
  $("#subtitle").textContent = page.sub;
  document.title = `${page.title} · TollTally (mini)`;
  view.classList.toggle("enter", path !== render.path);  // a new page slides in; sorting or paging the same page doesn't
  view.innerHTML = page.html;
  view.classList.remove("loading");
  if (path !== render.path) scrollTo(0, 0);  // a new page starts at the top; sorting or filtering stays put
  render.path = path;
  page.ready?.();
}

// A click anywhere on a table row opens it, unless it's on a link or the user is selecting text.
view.addEventListener("click", (e) => {
  const column = e.target.closest("[data-day]");
  if (column) return setRange(column.dataset.day, column.dataset.day);
  const row = e.target.closest("tr[data-href]");
  if (row && !e.target.closest("a, button") && !String(getSelection())) location.hash = row.dataset.href;
});

// ---------- date picker and menu ----------
const panel = $("#date-panel");
const isAllData = () => String(state.ranges) === String([ALL_DATA.from, ALL_DATA.to]);

function showDates() {
  const several = state.ranges.length > 1;
  $("#date-label").textContent = several ? `${state.ranges.length} date ranges` : rangeText(state.ranges[0]);
  $("#reset").hidden = isAllData();
  panel.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("on", b.dataset.range === String(state.ranges)));
  // Under the top bar: a chip for each range when there are several, and a warning for days that aren't in the data.
  const missing = outsideData(state.ranges);
  $("#chosen").innerHTML = (several ? state.ranges.map((r, i) =>
      `<span class="chip">${rangeText(r)}<button type="button" data-remove="${i}" aria-label="Remove ${rangeText(r)}">×</button></span>`).join("")
      + `<span class="muted">${count(daysIn(state.ranges))} days in total</span>`
      + (state.ranges.length === 2 ? `<a href="${compareLink(...state.ranges)}">Compare these two →</a>` : "") : "")
    + (missing.length ? `<p class="note">There's no GPS data for ${missing.map(rangeText).join(" or ")}, so nothing is counted there. The data runs from ${rangeText([ALL_DATA.from, ALL_DATA.to])}.</p>` : "");
  $("#chosen").hidden = $("#dates").hidden || (!several && !missing.length);
}

// The panel edits a copy of the ranges, one row each. They count when Apply is pressed.
const dateRow = ([from, to]) => `<div class="date-row">
  <label>From <input type="date" name="from" value="${from}" required></label>
  <label>To <input type="date" name="to" value="${to}" required></label>
  <button type="button" class="remove" aria-label="Remove this range">×</button></div>`;
const rowRanges = () => [...panel.querySelectorAll(".date-row")].map((row) => [...row.querySelectorAll("input")].map((i) => i.value));
function showPanelTotal() {
  const rows = rowRanges(), full = rows.filter(([from, to]) => from && to);
  panel.querySelectorAll(".remove").forEach((b) => b.hidden = rows.length === 1);
  $("#panel-total").textContent = full.length ? `${count(daysIn(mergeRanges(full)))} days in total. A day in two ranges counts once.` : "";
}
function addDateRow() {
  $("#date-rows").insertAdjacentHTML("beforeend", dateRow(["", ""]));
  showPanelTotal();
  $("#date-rows").lastElementChild.querySelector("input").focus();
}
function openDates(open) {
  if (open) {  // all the data starts as an empty row: adding a range to it would change nothing
    $("#date-rows").innerHTML = (isAllData() ? [["", ""]] : state.ranges).map(dateRow).join("");
    showPanelTotal();
  }
  panel.hidden = !open;
  $("#date-button").setAttribute("aria-expanded", open);
}
const setRange = (from, to) => setRanges([[from, to]]);
function setRanges(ranges) {
  state.ranges = mergeRanges(ranges);
  localStorage.setItem("dates", JSON.stringify(state.ranges));
  openDates(false);
  startAgain();
}
function startAgain() {  // other dates or other tolls start a list again from page 1
  const first = location.hash.replace(/([?&])page=\d+/, "$1page=1");
  if (first === location.hash) render();
  else location.hash = first;  // a new address renders by itself
}
$("#express").onchange = (e) => {
  state.express = e.target.checked;
  localStorage.setItem("express", state.express);
  startAgain();
};
$("#date-button").onclick = () => openDates(panel.hidden);
$("#add-range").onclick = addDateRow;
panel.oninput = showPanelTotal;
panel.onclick = (e) => { if (e.target.matches(".remove")) { e.target.parentElement.remove(); showPanelTotal(); } };
panel.onsubmit = (e) => { e.preventDefault(); setRanges(rowRanges()); };
$("#chosen").onclick = (e) => { if (e.target.dataset.remove) setRanges(state.ranges.filter((_, i) => i !== +e.target.dataset.remove)); };
document.querySelectorAll("#dates [data-range]").forEach((b) => b.onclick = () => setRange(...b.dataset.range.split(",")));
// composedPath: a removed row is no longer inside #dates by the time this runs
document.addEventListener("click", (e) => { if (!e.composedPath().includes($("#dates"))) openDates(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { openDates(false); document.body.classList.remove("menu-open"); } });
$("#menu").onclick = () => document.body.classList.toggle("menu-open");
// The theme button: light or dark, kept for the next visit. index.html sets the first one.
const showTheme = () => $("#theme").setAttribute("aria-pressed", document.documentElement.dataset.theme === "dark");
$("#theme").onclick = () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  showTheme();
};
showTheme();
$("#shade").onclick = () => document.body.classList.remove("menu-open");

// ---------- start ----------
state.ranges = JSON.parse(localStorage.getItem("dates")) || state.ranges;
state.express = $("#express").checked = localStorage.getItem("express") === "true";
window.addEventListener("hashchange", render);
fetch("unit-names.json").then((r) => r.json()).then((n) => { names = n; }).catch(() => {}).finally(render);
