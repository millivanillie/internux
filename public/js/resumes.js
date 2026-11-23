// Resumes page: thumbnails of every resume, with copy / download / delete.
import { api, renderNav, escapeHtml, formatDate, toast, loginUrl } from "./common.js";
import { resumeThumb } from "./resume-render.js";

const grid = document.querySelector("#resume-grid");
let resumes = [];

function card(r) {
  const tailored = r.job ? `<p class="resume-for">For ${escapeHtml(r.job.company)}</p>` : "";
  return `
  <article class="resume-card" data-id="${r._id}">
    <div class="resume-card-preview">
      <a href="/resume-edit.html?id=${r._id}" class="resume-open" aria-label="Edit ${escapeHtml(r.title)}">
        ${resumeThumb(r)}
      </a>
      <div class="resume-card-tools">
        <button type="button" class="icon-btn dark" data-action="copy" aria-label="Duplicate ${escapeHtml(r.title)}"><span class="icon icon-copy"></span></button>
        <a class="icon-btn dark" href="/resume.html?id=${r._id}&print=1" target="_blank" rel="noopener" aria-label="Download ${escapeHtml(r.title)} as PDF (opens in new tab)"><span class="icon icon-download"></span></a>
      </div>
    </div>
    <div class="resume-card-info">
      <div>
        <h2><a href="/resume-edit.html?id=${r._id}">${escapeHtml(r.title)}</a></h2>
        <p class="resume-date">${formatDate(r.createdAt)}</p>
        ${tailored}
      </div>
      <button type="button" class="icon-btn dark" data-action="delete" aria-label="Delete ${escapeHtml(r.title)}"><span class="icon icon-delete"></span></button>
    </div>
  </article>`;
}

function render() {
  grid.innerHTML = resumes.length
    ? resumes.map(card).join("")
    : `<div class="empty-state">
        <img src="/images/empty-resume.svg" alt="" width="160" height="120" />
        <h2>No resumes yet</h2>
        <p>Build your first one, then make a copy for each job and tailor it to the posting.</p>
        <div class="empty-actions"><a class="btn" href="/resume-edit.html">Build a resume</a></div>
      </div>`;
}

grid.addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const id = button.closest("[data-id]").dataset.id;
  const resume = resumes.find((r) => r._id === id);

  if (button.dataset.action === "copy") {
    try {
      const { resume: copy } = await api(`/resumes/${id}/copy`, { method: "POST" });
      resumes.unshift(copy);
      render();
      toast(`Made a copy of "${resume.title}"`);
    } catch (err) {
      toast(err.message);
    }
  }

  if (button.dataset.action === "delete") {
    if (!confirm(`Delete "${resume.title}"? This can't be undone.`)) return;
    try {
      await api(`/resumes/${id}`, { method: "DELETE" });
      resumes = resumes.filter((r) => r._id !== id);
      render();
      toast("Resume deleted");
    } catch (err) {
      toast(err.message);
    }
  }
});

// Start: grey placeholder cards while resumes load
grid.innerHTML = `<div role="status" class="visually-hidden">Loading your resumes</div>${'<div class="resume-card skeleton" aria-hidden="true"><span class="sk sk-paper"></span><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div>'.repeat(3)}`;
const me = await renderNav();
// Message from the builder after saving
try {
  const flash = sessionStorage.getItem("flash");
  if (flash) {
    sessionStorage.removeItem("flash");
    toast(flash);
  }
} catch {
  /* storage unavailable */
}
if (!me) {
  location.href = loginUrl();
} else {
  try {
    ({ resumes } = await api("/resumes"));
    render();
  } catch (err) {
    grid.innerHTML = `<div class="empty error"><p>${escapeHtml(err.message)}</p></div>`;
  }
}
