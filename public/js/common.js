// Shared helpers used by every page.

// Province/territory name -> short code (used for "Toronto, ON")
export const PROVINCES = {
  "Alberta": "AB",
  "British Columbia": "BC",
  "Manitoba": "MB",
  "New Brunswick": "NB",
  "Newfoundland and Labrador": "NL",
  "Northwest Territories": "NT",
  "Nova Scotia": "NS",
  "Nunavut": "NU",
  "Ontario": "ON",
  "Prince Edward Island": "PE",
  "Quebec": "QC",
  "Saskatchewan": "SK",
  "Yukon": "YT",
};

export const TERMS = [
  ["winter", "Winter (Jan–Apr)"],
  ["spring", "Spring"],
  ["summer", "Summer (May–Aug)"],
  ["fall", "Fall (Sep–Dec)"],
];

// "Summer 2027", "Winter + Summer", or "" when the posting doesn't say
export function termLabel(job) {
  const terms = job.terms || [];
  if (!terms.length) return "";
  const names = terms.map((t) => t[0].toUpperCase() + t.slice(1)).join(" + ");
  return job.termYear ? `${names} ${job.termYear}` : names;
}

// US state name -> short code (used for "Seattle, WA")
export const STATES = {
  "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA",
  "Colorado": "CO", "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC",
  "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL",
  "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA",
  "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA", "Michigan": "MI", "Minnesota": "MN",
  "Mississippi": "MS", "Missouri": "MO", "Montana": "MT", "Nebraska": "NE", "Nevada": "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
  "North Carolina": "NC", "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR",
  "Pennsylvania": "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA",
  "Washington": "WA", "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY",
};

export const COUNTRIES = { CA: "Canada", US: "United States" };
export const REGIONS = { CA: PROVINCES, US: STATES };
export const regionWord = (country) => (country === "US" ? "State" : country === "CA" ? "Province / territory" : "Province / state");

// "Toronto, ON" / "Seattle, WA, USA" / "Ontario" / "Canada"
export function placeLabel(job) {
  const country = job.country || "CA";
  const abbr = REGIONS[country]?.[job.province] || job.province;
  const usa = country === "US" ? ", USA" : "";
  if (job.city && job.province) return `${job.city}, ${abbr}${usa}`;
  if (job.city || job.province) return `${job.city || job.province}${usa}`;
  return job.locationLabel || COUNTRIES[country];
}


// Company logo: grey tile with the company's initials, with the real logo laid on top when we have one.
// If the logo image fails to load, it removes itself and the initials show instead.
function initials(name = "") {
  const words = String(name)
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(inc|ltd|llc|corp|the|of|and|group)$/i.test(w));
  if (!words.length) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
// Companies without a logo get their initials on a soft brand colour. The colour
// comes from the company name, so the same company always gets the same one.
const LOGO_TINTS = ["#e3efc0", "#d9ebf6", "#fbeeb8", "#f9dcc6", "#dfe9e6", "#e6e1f3"];
function tintFor(name = "") {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LOGO_TINTS[h % LOGO_TINTS.length];
}

export function companyLogo(job, size = "") {
  return `<span class="co-logo ${size}" aria-hidden="true" style="--logo-bg:${tintFor(job.company)}">
    <span>${escapeHtml(initials(job.company))}</span>
    ${job.logoUrl ? `<img src="${escapeHtml(job.logoUrl)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
  </span>`;
}

export function termBadge(job) {
  const label = termLabel(job);
  return label
    ? `<span class="pill pill-term term-${job.terms[0]}">${escapeHtml(label)}</span>`
    : `<span class="pill pill-term unknown">Term not listed</span>`;
}

// Call our API. Throws an Error with the server's message if something goes wrong.
export async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// The logged-in user (or null). Fetched once per page.
let mePromise;
export function getMe() {
  mePromise ??= api("/auth/me").then((d) => d.user).catch(() => null);
  return mePromise;
}

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

export function formatDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Little message at the bottom of the screen. Optionally with one action
// button (e.g. "Undo") or link (e.g. "View"). Stays longer when there's an action
// so there's time to use it; pauses while hovered or focused.
export function toast(message, { action, href } = {}) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
    const hold = () => clearTimeout(el._timer);
    const release = () => { clearTimeout(el._timer); el._timer = setTimeout(() => el.classList.remove("show", "has-action"), 2000); };
    el.addEventListener("mouseenter", hold);
    el.addEventListener("focusin", hold);
    el.addEventListener("mouseleave", release);
    el.addEventListener("focusout", release);
  }
  el.innerHTML = `<span>${escapeHtml(message)}</span>`;
  if (href) el.insertAdjacentHTML("beforeend", `<a class="toast-action" href="${escapeHtml(href.url)}">${escapeHtml(href.label)}</a>`);
  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      el.classList.remove("show", "has-action");
      action.onClick();
    });
    el.append(btn);
  }
  el.classList.toggle("has-action", Boolean(action || href));
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show", "has-action"), action || href ? 6000 : 2600);
}

export function loginUrl() {
  return `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
}

// Keep the footer's copyright year current
for (const el of document.querySelectorAll("[data-year]")) el.textContent = new Date().getFullYear();

// Top navigation. Returns the logged-in user (or null).
export async function renderNav() {
  const nav = document.querySelector("#nav");
  const me = await getMe();
  nav.innerHTML = `
    <a href="/">Search</a>
    <a href="/saved.html">Saved Jobs</a>
    <a href="/resumes.html">Resumes</a>
    ${me?.isAdmin ? `<a href="/admin.html">Admin</a>` : ""}
    ${me ? `<button type="button" class="link" id="logout">Log out</button>` : `<a href="/login.html">Log in</a>`}`;

  for (const a of nav.querySelectorAll("a")) {
    if (a.getAttribute("href") === location.pathname || (a.getAttribute("href") === "/" && location.pathname === "/index.html")) {
      a.setAttribute("aria-current", "page");
    }
  }
  nav.querySelector("#logout")?.addEventListener("click", async () => {
    await api("/auth/logout", { method: "POST" });
    location.href = "/";
  });
  return me;
}

// Share using the phone/computer's share sheet, or copy the link as a fallback.
export async function shareJob(job) {
  const url = `${location.origin}/job.html?id=${job._id}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: job.title, text: `${job.title} at ${job.company}`, url });
    } catch {
      /* user closed the share sheet */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied to clipboard");
  } catch {
    prompt("Copy this link:", url);
  }
}

// Save / unsave a job. `button` is the Save button that was clicked.
export async function toggleSave(jobId, button) {
  const me = await getMe();
  if (!me) {
    location.href = loginUrl();
    return;
  }
  const isSaved = button.getAttribute("aria-pressed") === "true";
  button.disabled = true;
  try {
    if (isSaved) {
      await api(`/me/saved/${jobId}`, { method: "DELETE" });
      me.savedJobIds = me.savedJobIds.filter((id) => id !== jobId);
    } else {
      await api("/me/saved", { method: "POST", body: { jobId } });
      me.savedJobIds.push(jobId);
    }
    button.setAttribute("aria-pressed", String(!isSaved));
    if (button.classList.contains("icon-btn")) {
      button.setAttribute("aria-label", isSaved ? "Save job" : "Remove from saved jobs");
    } else {
      button.textContent = isSaved ? "Save" : "Saved ✓";
    }
    if (!isSaved) {
      // A quick "pop" on the heart (skipped if the person prefers reduced motion; see CSS)
      button.classList.remove("pop");
      void button.offsetWidth;
      button.classList.add("pop");
    }
    toast(isSaved ? "Removed from your saved jobs" : "Saved to your tracker", isSaved || location.pathname === "/saved.html" ? {} : { href: { url: "/saved.html", label: "View" } });
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
}

// "ux" -> "UX", "research" -> "Research", "co-op" -> "Co-op"
export const tagLabel = (t = "") => (/^(ux|ui)$/i.test(t) ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1));

export const WORK_MODEL_LABEL = { "in-office": "In-office", hybrid: "Hybrid", remote: "Remote" };

// One job as a card (matches the Figma card: term pill, heart + share, logo,
// company, "Position • Work model • Location", posted date, tag pills, Apply).
export function jobCard(job, { saved = false } = {}) {
  // Each "• part" stays together so a dot never dangles at the end of a line
  const line = [job.title, WORK_MODEL_LABEL[job.workModel], placeLabel(job)]
    .filter(Boolean)
    .map((part, i) =>
      i === 0
        ? `<span>${escapeHtml(part)}</span>`
        : `<span class="seg"><span class="dot" aria-hidden="true">•</span>${escapeHtml(part)}</span>`
    )
    .join(" ");
  const isNew = job.postedAt && Date.now() - new Date(job.postedAt).getTime() < 3 * 864e5;
  const posted = [
    job.postedAt ? `Posted ${formatDate(job.postedAt)}` : "",
    job.distanceKm != null ? `${job.distanceKm} km away` : "",
  ].filter(Boolean).join(" · ");
  const pills = [
    ...(job.tags || []).slice(0, 3).map((t) => `<span class="pill pill-tag">${escapeHtml(tagLabel(t))}</span>`),
  ].join("");

  return `
  <article class="job-card" data-id="${job._id}">
    <div class="card-top">
      ${termBadge(job)}
      <div class="card-icons">
        <button type="button" class="icon-btn" data-action="save" aria-pressed="${saved}" aria-label="${saved ? "Remove from saved jobs" : "Save job"}">
          <span class="icon icon-heart"></span>
        </button>
        <button type="button" class="icon-btn" data-action="share" aria-label="Share job">
          <span class="icon icon-share"></span>
        </button>
      </div>
    </div>
    ${companyLogo(job)}
    <h3 class="card-company"><a href="/job.html?id=${job._id}">${escapeHtml(job.company)}</a></h3>
    <p class="card-line">${line}</p>
    ${posted ? `<p class="card-posted">${escapeHtml(posted)}${isNew ? ` <span class="badge-new">New</span>` : ""}</p>` : ""}
    ${pills ? `<div class="pill-row">${pills}</div>` : ""}
    <div class="card-bottom">
      <a class="btn btn-apply" href="${escapeHtml(job.url)}" target="_blank" rel="noopener">Apply <span class="icon icon-arrow"></span><span class="visually-hidden"> (opens in new tab)</span></a>
      ${job.source === "adzuna" ? `<span class="attribution">Jobs by <a href="https://www.adzuna.ca" target="_blank" rel="noopener">Adzuna<span class="visually-hidden"> (opens in new tab)</span></a></span>` : ""}
    </div>
  </article>`;
}

// Grey placeholder cards that shimmer while jobs load
export function skeletonCards(n = 6) {
  const card = `
    <div class="job-card skeleton" aria-hidden="true">
      <span class="sk sk-pill"></span><span class="sk sk-logo"></span>
      <span class="sk sk-line w60"></span><span class="sk sk-line w90"></span><span class="sk sk-line w40"></span>
      <span class="sk sk-pill short"></span><span class="sk sk-btn"></span>
    </div>`;
  return `<div class="job-grid" role="status"><span class="visually-hidden">Loading internships</span>${card.repeat(n)}</div>`;
}

// Wire up Save/Share buttons inside a container of job cards.
export function handleCardActions(container, getJob) {
  container.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-action]");
    if (!button) return;
    const id = button.closest("[data-id]").dataset.id;
    if (button.dataset.action === "save") toggleSave(id, button);
    if (button.dataset.action === "share") shareJob(getJob(id));
  });
}
