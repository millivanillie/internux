// Browse page: search row (top) + "Filter by" sidebar + grid of job cards.
import { api, renderNav, jobCard, handleCardActions, escapeHtml, REGIONS, regionWord, formatDate, skeletonCards } from "./common.js";

const form = document.querySelector("#filters");
const panel = document.querySelector(".filter-panel");
const results = document.querySelector("#results");
const countEl = document.querySelector("#result-count");
const sortSelect = document.querySelector("#sort");
const remember = document.querySelector("#remember");
let jobsById = new Map();
let locations = {}; // { CA: { count, regions: { "Ontario": { count, cities: [{ name, count }] } } }, US: {...} }
let me = null;

const checked = (name) => [...panel.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
const setChecked = (name, values) => {
  for (const i of panel.querySelectorAll(`input[name="${name}"]`)) i.checked = values.includes(i.value);
};

// ---------- Location dropdowns ----------
async function loadLocations() {
  try {
    ({ countries: locations } = await api("/jobs/locations"));
  } catch {
    locations = {};
  }
  for (const option of form.country.options) {
    const count = locations[option.value]?.count;
    if (option.value && count) option.text = `${option.text} (${count})`;
  }
}

// Province/state list follows the chosen country.
// Canada lists all 13 provinces/territories; the US lists only states with postings.
function fillRegions(selected = "") {
  const country = form.country.value;
  const select = form.province;
  select.length = 1; // keep "All"
  document.querySelector("#province-label").textContent = country ? regionWord(country) : "Province/State";
  if (country) {
    const counts = locations[country]?.regions || {};
    const names = Object.keys(REGIONS[country]).filter((n) => country === "CA" || counts[n]);
    for (const name of names) {
      const count = counts[name]?.count;
      select.add(new Option(count ? `${name} (${count})` : name, name));
    }
  }
  select.disabled = !country;
  select.value = [...select.options].some((o) => o.value === selected) ? selected : "";
}

// City list follows the chosen province/state.
function fillCities(selected = "") {
  const select = form.city;
  select.length = 1; // keep "All"
  const cities = locations[form.country.value]?.regions?.[form.province.value]?.cities || [];
  for (const c of cities) select.add(new Option(`${c.name} (${c.count})`, c.name));
  select.disabled = !form.province.value || !cities.length;
  select.value = cities.some((c) => c.name === selected) ? selected : "";
}

form.country.addEventListener("change", () => {
  fillRegions();
  fillCities();
  loadJobs();
});
form.province.addEventListener("change", () => {
  fillCities();
  loadJobs();
});
form.city.addEventListener("change", loadJobs);

// Sidebar checkboxes apply immediately.
panel.addEventListener("change", loadJobs);

document.querySelector("#clear-filters").addEventListener("click", () => {
  for (const i of panel.querySelectorAll("input[type=checkbox]")) i.checked = false;
  loadJobs();
});

// ---------- URL <-> filters (so results can be bookmarked or shared) ----------
function filtersFromUrl() {
  const params = new URLSearchParams(location.search);
  const split = (k) => (params.get(k) || "").split(",").filter(Boolean);
  form.q.value = params.get("q") || "";
  form.country.value = params.get("country") || "";
  fillRegions(params.get("province") || "");
  fillCities(params.get("city") || "");
  form.near.value = params.get("near") || me?.postalCode || "";
  setChecked("term", split("term"));
  setChecked("workModel", split("workModel"));
  if (["newest", "closest", "company"].includes(params.get("sort"))) {
    sortSelect.value = params.get("sort");
    sortTouched = true;
  }
}

function currentParams() {
  const params = new URLSearchParams();
  if (form.q.value.trim()) params.set("q", form.q.value.trim());
  if (form.country.value) params.set("country", form.country.value);
  if (form.province.value) params.set("province", form.province.value);
  if (form.city.value) params.set("city", form.city.value);
  if (form.near.value.trim()) params.set("near", form.near.value.trim());
  for (const name of ["term", "workModel"]) {
    const values = checked(name);
    if (values.length) params.set(name, values.join(","));
  }
  if (sortTouched && sortSelect.value !== "newest") params.set("sort", sortSelect.value);
  return params;
}

// ---------- Results ----------
const PAGE = 24;            // cards shown per group before "Show more"
let allJobs = [];
let origin = null;
let shown = {};             // group name -> how many cards are showing
let sortTouched = false;    // once someone picks a sort, we stop changing it for them

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const termName = (t) => t[0].toUpperCase() + t.slice(1);
const postedTime = (j) => new Date(j.postedAt || j.createdAt || 0).getTime();

function sortJobs(list) {
  const by = sortSelect.value;
  const copy = [...list];
  if (by === "company") return copy.sort((a, b) => a.company.localeCompare(b.company) || postedTime(b) - postedTime(a));
  if (by === "closest") {
    return copy.sort((a, b) => {
      if (a.distanceKm == null) return b.distanceKm == null ? postedTime(b) - postedTime(a) : 1;
      if (b.distanceKm == null) return -1;
      return a.distanceKm - b.distanceKm;
    });
  }
  return copy.sort((a, b) => postedTime(b) - postedTime(a));
}

// "updated today", "updated yesterday", "updated Nov 3"
function updatedLabel(jobs) {
  const latest = Math.max(...jobs.map((j) => new Date(j.updatedAt || j.createdAt || j.postedAt || 0).getTime()));
  if (!latest) return "";
  const day = (t) => new Date(t).toDateString();
  if (day(latest) === day(Date.now())) return "updated today";
  if (day(latest) === day(Date.now() - 864e5)) return "updated yesterday";
  return `updated ${formatDate(latest)}`;
}

// One group of cards, with a "Show more" button when there are more than PAGE
function pagedGrid(key, list, savedIds) {
  const limit = shown[key] ?? PAGE;
  const left = list.length - limit;
  return `
    <div class="job-grid" data-group="${key}">${list.slice(0, limit).map((j) => jobCard(j, { saved: savedIds.has(j._id) })).join("")}</div>
    ${left > 0 ? `<div class="show-more"><button type="button" class="btn secondary" data-more="${key}">Show more internships <span class="muted-count">(${left} more)</span></button></div>` : ""}`;
}

// Empty results: say what's narrowing things down and offer one-click fixes
function emptyState() {
  const fixes = [];
  if (form.q.value.trim()) fixes.push(["q", `Clear “${form.q.value.trim()}”`]);
  if (form.city.value) fixes.push(["city", `Search all of ${form.province.value}`]);
  else if (form.province.value) fixes.push(["province", `Search all of ${form.country.options[form.country.selectedIndex].text.replace(/\s*\(\d+\)$/, "")}`]);
  if (checked("term").length) fixes.push(["term", "Show every term"]);
  if (checked("workModel").length) fixes.push(["workModel", "Show every work model"]);
  if (form.near.value.trim()) fixes.push(["near", "Remove postal code"]);
  return `
    <div class="empty-state">
      <img src="/images/empty-search.svg" alt="" width="160" height="120" />
      <h2>No internships match those filters</h2>
      <p>${fixes.length ? "Try widening your search:" : "New postings are added regularly. Check back soon."}</p>
      ${fixes.length ? `<div class="empty-actions">${fixes.map(([k, label]) => `<button type="button" class="btn secondary" data-fix="${k}">${escapeHtml(label)}</button>`).join("")}</div>` : ""}
    </div>`;
}

function render() {
  const savedIds = new Set(me?.savedJobIds || []);
  const terms = checked("term");
  const updated = updatedLabel(allJobs);
  const near = origin ? ` · near ${origin.fsa}` : "";

  if (!allJobs.length) {
    countEl.textContent = "0 internships";
    results.innerHTML = emptyState();
    return;
  }
  const jobs = sortJobs(allJobs);

  if (!terms.length) {
    countEl.textContent = `${plural(jobs.length, "internship")}${near}${updated ? ` · ${updated}` : ""}`;
    results.innerHTML = pagedGrid("all", jobs, savedIds);
    return;
  }

  // Terms ticked: confirmed matches first, then postings that don't say which term.
  const matches = jobs.filter((j) => j.terms?.some((t) => terms.includes(t)));
  const unknown = jobs.filter((j) => !j.terms?.length);
  const names = terms.map(termName).join(" / ");
  countEl.textContent = `${matches.length} ${names} · ${unknown.length} term not listed${near}${updated ? ` · ${updated}` : ""}`;
  results.innerHTML = `
    <h2 class="group-title">${escapeHtml(names)} term</h2>
    ${matches.length ? pagedGrid("match", matches, savedIds) : `<p class="empty small">No postings mention this term yet.</p>`}
    ${unknown.length ? `
      <h2 class="group-title">Term not listed</h2>
      <p class="group-note">These postings don't say which term. Check the original listing.</p>
      ${pagedGrid("unknown", unknown, savedIds)}` : ""}`;
}

async function loadJobs() {
  const params = currentParams();
  history.replaceState(null, "", params.toString() ? `?${params}` : location.pathname);
  countEl.textContent = "Loading internships…";
  results.setAttribute("aria-busy", "true");
  results.innerHTML = skeletonCards(6);
  shown = {};

  try {
    ({ jobs: allJobs, origin } = await api(`/jobs?${params}`));
    jobsById = new Map(allJobs.map((j) => [j._id, j]));
    syncSortOptions();
    render();
  } catch (err) {
    countEl.textContent = "";
    results.innerHTML = `<div class="empty error"><p>${escapeHtml(err.message)}</p></div>`;
  } finally {
    results.removeAttribute("aria-busy");
  }
}

// "Closest" only makes sense with a postal code. Pick it automatically when one is
// entered, unless the person has chosen a sort themselves.
function syncSortOptions() {
  const closest = sortSelect.querySelector('option[value="closest"]');
  closest.disabled = !origin;
  if (!origin && sortSelect.value === "closest") sortSelect.value = "newest";
  if (origin && !sortTouched) sortSelect.value = "closest";
}

sortSelect.addEventListener("change", () => {
  sortTouched = true;
  const params = currentParams();
  history.replaceState(null, "", params.toString() ? `?${params}` : location.pathname);
  shown = {};
  render();
});

results.addEventListener("click", (e) => {
  const more = e.target.closest("[data-more]");
  if (more) {
    const key = more.dataset.more;
    const before = shown[key] ?? PAGE;
    shown[key] = before + PAGE;
    render();
    // Move keyboard focus to the first new card so you don't lose your place
    results.querySelector(`[data-group="${key}"] .job-card:nth-child(${before + 1}) .card-company a`)?.focus();
    return;
  }
  const fix = e.target.closest("[data-fix]")?.dataset.fix;
  if (!fix) return;
  if (fix === "q") form.q.value = "";
  if (fix === "city") fillCities();
  if (fix === "province") { fillRegions(); fillCities(); }
  if (fix === "term" || fix === "workModel") setChecked(fix, []);
  if (fix === "near") form.near.value = "";
  loadJobs();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (me && remember.checked && form.near.value.trim()) {
    try {
      await api("/me", { method: "PATCH", body: { postalCode: form.near.value.trim() } });
      me.postalCode = form.near.value.trim().toUpperCase();
    } catch {
      /* an invalid code shows its error from the search below */
    }
  }
  loadJobs();
});

handleCardActions(results, (id) => jobsById.get(id));
results.innerHTML = skeletonCards(6);

// ---------- Start ----------
me = await renderNav();
if (me) document.querySelector(".remember").hidden = false;
await loadLocations();
filtersFromUrl();
loadJobs();
