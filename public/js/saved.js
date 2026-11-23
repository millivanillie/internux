// Saved jobs tracker: search, filter by status, sort, change status, write notes, remove.
import { api, renderNav, escapeHtml, formatDate, toast, loginUrl, shareJob, placeLabel, termBadge, companyLogo } from "./common.js";
import { resumeThumb } from "./resume-render.js";

const list = document.querySelector("#saved");
const summary = document.querySelector("#summary");
const controls = document.querySelector("#tracker-controls");
const searchBox = document.querySelector("#t-q");
const showSelect = document.querySelector("#t-show");
const sortSelect = document.querySelector("#t-sort");

// Order here = order when sorting by status
const STATUSES = [
  ["saved", "Saved"],
  ["applied", "Applied"],
  ["interviewing", "Interviewing"],
  ["offer", "Offer"],
  ["rejected", "Not this time"],
];
const STATUS_ORDER = Object.fromEntries(STATUSES.map(([v], i) => [v, i]));
let items = [];
let resumes = []; // the user's resumes, for the Resume column

// "1 saved • 1 applied • 1 interviewing • 1 offer" (+ "not this time" if any)
function renderSummary() {
  if (!items.length) {
    summary.textContent = "";
    return;
  }
  summary.innerHTML = STATUSES.filter(([v]) => v !== "rejected" || items.some((i) => i.status === v))
    .map(([v, label]) => `<span>${items.filter((i) => i.status === v).length} ${label.toLowerCase()}</span>`)
    .join(`<span class="dot" aria-hidden="true">•</span>`);
}

const dateOf = (item) => item.statusChangedAt || item.savedAt;

function visibleItems() {
  const q = searchBox.value.trim().toLowerCase();
  const show = showSelect.value;
  return items
    .filter((i) => (show === "all" ? true : show === "active" ? i.status !== "rejected" : i.status === show))
    .filter((i) => !q || `${i.job.company} ${i.job.title} ${placeLabel(i.job)}`.toLowerCase().includes(q))
    .sort((a, b) => {
      if (sortSelect.value === "company") return a.job.company.localeCompare(b.job.company);
      if (sortSelect.value === "date") return new Date(dateOf(b)) - new Date(dateOf(a));
      // status: furthest along first (offer, interviewing, applied, saved), then newest
      return STATUS_ORDER[b.status] - STATUS_ORDER[a.status] || new Date(dateOf(b)) - new Date(dateOf(a));
    });
}

function row(item) {
  const job = item.job;
  const options = STATUSES.map(
    ([v, label]) => `<option value="${v}" ${v === item.status ? "selected" : ""}>${label}</option>`
  ).join("");
  return `
  <article class="tracker-row status-${item.status}" data-id="${job._id}">
    <div class="t-listing">
      ${companyLogo(job)}
      <div class="t-listing-text">
        ${termBadge(job)}
        <h3><a href="/job.html?id=${job._id}">${escapeHtml(job.title)}</a></h3>
        <p class="t-company">${escapeHtml(job.company)}</p>
        <p class="t-location">${escapeHtml(placeLabel(job))}</p>
      </div>
    </div>
    <div class="t-status">
      <label class="visually-hidden" for="status-${job._id}">Status for ${escapeHtml(job.title)}</label>
      <select id="status-${job._id}" class="status-pill" data-field="status">${options}</select>
    </div>
    <p class="t-date">${formatDate(dateOf(item))}</p>
    ${resumeCell(item)}
    <div class="t-notes">
      <label class="visually-hidden" for="notes-${job._id}">Notes for ${escapeHtml(job.title)}</label>
      <textarea id="notes-${job._id}" data-field="notes" maxlength="2000" placeholder="eg. Applied Nov 6, follow up in 2 weeks.">${escapeHtml(item.notes)}</textarea>
    </div>
    <div class="t-actions">
      <button type="button" class="btn secondary small" data-action="save-notes">Save notes</button>
      <a class="btn btn-apply small" href="${escapeHtml(job.url)}" target="_blank" rel="noopener">Apply <span class="icon icon-arrow"></span><span class="visually-hidden"> (opens in new tab)</span></a>
      <button type="button" class="btn secondary small" data-action="share">Share</button>
      <button type="button" class="btn secondary small btn-remove" data-action="remove">Remove</button>
    </div>
  </article>`;
}

// Resume column: thumbnail of the attached resume (click to edit), plus a chooser.
function resumeCell(item) {
  const job = item.job;
  const attached = item.resume;
  const options = resumes
    .map((r) => `<option value="${r._id}" ${attached?._id === r._id ? "selected" : ""}>${escapeHtml(r.title)}</option>`)
    .join("");
  return `
    <div class="t-resume">
      ${attached
        ? `<a class="t-resume-thumb" href="/resume-edit.html?id=${attached._id}" title="Edit ${escapeHtml(attached.title)}">${resumeThumb(attached, "mini")}</a>`
        : `<a class="t-resume-empty" href="/resume-edit.html?job=${job._id}">+ Build<br />one</a>`}
      <label class="visually-hidden" for="resume-${job._id}">Resume for ${escapeHtml(job.title)}</label>
      <select id="resume-${job._id}" class="t-resume-select" data-field="resume">
        <option value="">${attached ? "Remove resume" : "Attach…"}</option>
        ${options}
      </select>
    </div>`;
}

function render() {
  renderSummary();
  if (!items.length) {
    list.innerHTML = `
      <div class="empty-state">
        <img src="/images/empty-saved.svg" alt="" width="160" height="120" />
        <h2>You haven't saved any jobs yet</h2>
        <p>Tap the heart on any internship to keep it here, then track where you've applied.</p>
        <div class="empty-actions"><a class="btn" href="/">Browse internships</a></div>
      </div>`;
    return;
  }
  const shown = visibleItems();
  list.innerHTML = shown.length
    ? shown.map(row).join("")
    : `<div class="empty-state compact">
        <h2>No saved jobs match</h2>
        <p>Nothing here for that search and status.</p>
        <div class="empty-actions"><button type="button" class="btn secondary" data-action="reset-view">Show all saved jobs</button></div>
      </div>`;
}

const findItem = (id) => items.find((i) => i.job._id === id);

controls.addEventListener("submit", (e) => e.preventDefault());
searchBox.addEventListener("input", render);
showSelect.addEventListener("change", render);
sortSelect.addEventListener("change", render);

// Status changes save immediately.
list.addEventListener("change", async (e) => {
  if (e.target.dataset.field === "resume") return attachResume(e.target);
  if (e.target.dataset.field !== "status") return;
  const card = e.target.closest("[data-id]");
  const item = findItem(card.dataset.id);
  try {
    const res = await api(`/me/saved/${item.job._id}`, { method: "PATCH", body: { status: e.target.value } });
    item.status = res.status;
    item.statusChangedAt = res.statusChangedAt;
    card.className = `tracker-row status-${item.status}`;
    card.querySelector(".t-date").textContent = formatDate(dateOf(item));
    renderSummary();
    toast("Status updated");
  } catch (err) {
    e.target.value = item.status;
    toast(err.message);
  }
});

async function attachResume(select) {
  const card = select.closest("[data-id]");
  const item = findItem(card.dataset.id);
  try {
    await api(`/me/saved/${item.job._id}`, { method: "PATCH", body: { resume: select.value || null } });
    item.resume = resumes.find((r) => r._id === select.value) || null;
    card.querySelector(".t-resume").outerHTML = resumeCell(item);
    toast(item.resume ? `Attached "${item.resume.title}"` : "Resume removed from this job");
  } catch (err) {
    toast(err.message);
  }
}

list.addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  if (button.dataset.action === "reset-view") {
    searchBox.value = "";
    showSelect.value = "all";
    render();
    searchBox.focus();
    return;
  }
  const card = button.closest("[data-id]");
  const item = findItem(card.dataset.id);

  if (button.dataset.action === "share") return shareJob(item.job);

  if (button.dataset.action === "save-notes") {
    const notes = card.querySelector("[data-field=notes]").value;
    try {
      await api(`/me/saved/${item.job._id}`, { method: "PATCH", body: { notes } });
      item.notes = notes;
      toast("Notes saved");
    } catch (err) {
      toast(err.message);
    }
  }

  if (button.dataset.action === "remove") {
    try {
      await api(`/me/saved/${item.job._id}`, { method: "DELETE" });
      const index = items.indexOf(item);
      items = items.filter((i) => i !== item);
      render();
      toast(`Removed ${item.job.title}`, { action: { label: "Undo", onClick: () => restore(item, index) } });
    } catch (err) {
      toast(err.message);
    }
  }
});

// Undo a Remove: save the job again with its status, notes and resume
async function restore(item, index) {
  try {
    await api("/me/saved", { method: "POST", body: { jobId: item.job._id, savedAt: item.savedAt } });
    await api(`/me/saved/${item.job._id}`, {
      method: "PATCH",
      body: { status: item.status, notes: item.notes, resume: item.resume?._id ?? null },
    });
    items.splice(Math.min(index, items.length), 0, item);
    render();
    toast(`${item.job.title} is back on your list`);
    document.querySelector(`[data-id="${item.job._id}"] .status-pill`)?.focus();
  } catch (err) {
    toast(err.message);
  }
}

// Start: grey placeholder rows while the list loads
list.innerHTML = `<div role="status"><span class="visually-hidden">Loading your saved jobs</span>${'<div class="tracker-row skeleton" aria-hidden="true"><span class="sk sk-logo"></span><span class="sk sk-line w40"></span><span class="sk sk-line w60"></span><span class="sk sk-line w90"></span></div>'.repeat(3)}</div>`;
const me = await renderNav();
if (!me) {
  location.href = loginUrl();
} else {
  try {
    [{ saved: items }, { resumes }] = await Promise.all([api("/me/saved"), api("/resumes")]);
    render();
  } catch (err) {
    summary.textContent = err.message;
  }
}
