// Job detail page: /job.html?id=...  (this is the link people get when a job is shared)
import { api, renderNav, escapeHtml, formatDate, handleCardActions, placeLabel, termBadge, companyLogo, tagLabel, WORK_MODEL_LABEL } from "./common.js";

const box = document.querySelector("#job");
const id = new URLSearchParams(location.search).get("id");

const me = await renderNav();

try {
  const { job } = await api(`/jobs/${id}`);
  document.title = `${job.title} at ${job.company} · InternUX`;
  const saved = me?.savedJobIds.includes(job._id);
  const tags = (job.tags || []).map((t) => `<span class="pill pill-tag">${escapeHtml(tagLabel(t))}</span>`).join("");

  box.innerHTML = `
    <article class="job-detail" data-id="${job._id}">
      <div class="job-head">
        ${companyLogo(job, "large")}
        <div>
          ${termBadge(job)}
          <h1>${escapeHtml(job.title)}</h1>
          <p class="company">${escapeHtml(job.company)}</p>
        </div>
      </div>
      <p class="meta">
        <span>${escapeHtml(placeLabel(job))}</span>
        ${WORK_MODEL_LABEL[job.workModel] ? `<span>•</span><span>${WORK_MODEL_LABEL[job.workModel]}</span>` : ""}
        ${job.postedAt ? `<span>•</span><span>Posted ${formatDate(job.postedAt)}</span>` : ""}
      </p>
      ${tags ? `<div class="pill-row">${tags}</div>` : ""}
      <div class="job-actions">
        <a class="btn btn-apply" href="${escapeHtml(job.url)}" target="_blank" rel="noopener">Apply <span class="icon icon-arrow"></span><span class="visually-hidden"> (opens in new tab)</span></a>
        <button type="button" class="btn secondary" data-action="save" aria-pressed="${!!saved}">${saved ? "Saved ✓" : "Save"}</button>
        <button type="button" class="btn secondary" data-action="share">Share</button>
      </div>
      <h2>About the role</h2>
      ${job.source === "adzuna" ? `
        <div class="preview-box">
          <p class="preview-label">Preview</p>
          <p class="description">${escapeHtml((job.description || "").replace(/[.…\s]+$/, ""))}…</p>
          <a class="btn btn-apply" href="${escapeHtml(job.url)}" target="_blank" rel="noopener">Read the full posting <span class="icon icon-arrow"></span><span class="visually-hidden"> (opens in new tab)</span></a>
          <p class="note">Full details, requirements and how to apply are on the original listing. Jobs by <a href="https://www.adzuna.ca" target="_blank" rel="noopener">Adzuna<span class="visually-hidden"> (opens in new tab)</span></a>.</p>
        </div>`
      : `<p class="description">${escapeHtml(job.description || "No description provided.")}</p>`}
    </article>`;

  handleCardActions(box, () => job);
} catch (err) {
  box.innerHTML = `<div class="empty error"><p>${escapeHtml(err.message)}</p></div>`;
}
