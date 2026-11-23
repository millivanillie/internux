// Admin page: create, edit and delete manually added jobs.
import { api, renderNav, escapeHtml, formatDate, toast, loginUrl, REGIONS, regionWord, placeLabel, termLabel, companyLogo } from "./common.js";

const form = document.querySelector("#job-form");
// form.elements avoids clashes with built-in form properties like form.id and form.title
const f = form.elements;
const list = document.querySelector("#manual-list");
const formError = document.querySelector("#form-error");
let jobs = [];
let companies = [];
const companyList = document.querySelector("#company-list");
const termBoxes = () => [...form.querySelectorAll('input[name="terms"]')];

// Province/state list follows the chosen country
function fillRegions(selected = "") {
  f.province.length = 1;
  for (const name of Object.keys(REGIONS[f.country.value])) f.province.add(new Option(name, name));
  f.province.value = selected;
  document.querySelector("#province-label").textContent = regionWord(f.country.value);
}
f.country.addEventListener("change", () => fillRegions());
fillRegions();

function resetForm() {
  form.reset();
  fillRegions();
  f.id.value = "";
  document.querySelector("#form-title").textContent = "Add an internship";
  document.querySelector("#form-submit").textContent = "Add internship";
  document.querySelector("#cancel-edit").hidden = true;
  formError.textContent = "";
}

async function loadManualJobs() {
  ({ jobs } = await api("/jobs?source=manual"));
  list.innerHTML = jobs.length
    ? jobs
        .map(
          (j) => `
      <div class="admin-row" data-id="${j._id}">
        <div>
          <strong>${escapeHtml(j.title)}</strong> · ${escapeHtml(j.company)}
          <span class="muted">${escapeHtml(placeLabel(j))} · ${escapeHtml(termLabel(j) || "Term not listed")}${j.postedAt ? " · " + formatDate(j.postedAt) : ""}</span>
        </div>
        <div class="row-actions">
          <button type="button" class="btn secondary small" data-action="edit">Edit</button>
          <button type="button" class="btn danger small" data-action="delete">Delete</button>
        </div>
      </div>`
        )
        .join("")
    : `<p class="muted">No manual jobs yet.</p>`;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  formError.textContent = "";
  if (!form.reportValidity()) return;

  const body = {
    title: f.title.value.trim(),
    company: f.company.value.trim(),
    url: f.url.value.trim(),
    city: f.city.value.trim(),
    country: f.country.value,
    province: f.province.value,
    terms: termBoxes().filter((b) => b.checked).map((b) => b.value),
    termYear: f.termYear.value || undefined,
    postalCode: f.postalCode.value.trim(),
    postedAt: f.postedAt.value || undefined,
    tags: f.tags.value,
    description: f.description.value.trim(),
    workModel: f.workModel.value,
  };
  const id = f.id.value;
  try {
    await api(id ? `/jobs/${id}` : "/jobs", { method: id ? "PUT" : "POST", body });
    if (f.companyDomain.value.trim()) {
      await api("/companies", { method: "PUT", body: { name: body.company, domain: f.companyDomain.value } });
      loadCompanies();
    }
    toast(id ? "Job updated" : "Job added");
    resetForm();
    loadManualJobs();
  } catch (err) {
    formError.textContent = err.message;
  }
});

document.querySelector("#cancel-edit").addEventListener("click", resetForm);

list.addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const job = jobs.find((j) => j._id === button.closest("[data-id]").dataset.id);

  if (button.dataset.action === "edit") {
    f.id.value = job._id;
    f.title.value = job.title;
    f.company.value = job.company;
    f.url.value = job.url;
    f.city.value = job.city || "";
    f.companyDomain.value = companies.find((c) => c.name === job.company)?.domain || "";
    f.country.value = job.country || "CA";
    fillRegions(job.province || "");
    for (const b of termBoxes()) b.checked = (job.terms || []).includes(b.value);
    f.termYear.value = job.termYear || "";
    f.postalCode.value = "";
    f.postedAt.value = job.postedAt ? job.postedAt.slice(0, 10) : "";
    f.tags.value = (job.tags || []).join(", ");
    f.description.value = job.description || "";
    f.workModel.value = job.workModel && job.workModel !== "unknown" ? job.workModel : job.remote ? "remote" : "unknown";
    document.querySelector("#form-title").textContent = "Edit internship";
    document.querySelector("#form-submit").textContent = "Save changes";
    document.querySelector("#cancel-edit").hidden = false;
    form.scrollIntoView({ behavior: "smooth" });
  }

  if (button.dataset.action === "delete") {
    if (!confirm(`Delete "${job.title}"? This also removes it from everyone's saved jobs.`)) return;
    try {
      await api(`/jobs/${job._id}`, { method: "DELETE" });
      toast("Job deleted");
      loadManualJobs();
    } catch (err) {
      toast(err.message);
    }
  }
});

// ---------- Company logos ----------
async function loadCompanies() {
  ({ companies } = await api("/companies"));
  companyList.innerHTML = companies.length
    ? companies
        .map(
          (c, i) => `
      <form class="admin-row company-row" data-index="${i}">
        <div class="company-name">
          ${companyLogo({ company: c.name, logoUrl: c.logoUrl })}
          <div><strong>${escapeHtml(c.name)}</strong><br><span class="muted">${c.count} job${c.count === 1 ? "" : "s"} · ${
            { website: `logo from ${escapeHtml(c.domain)}`, name: "logo matched by name", hidden: "logo hidden" }[c.source]
          }</span></div>
        </div>
        <div class="row-actions">
          <label class="visually-hidden" for="domain-${i}">Website for ${escapeHtml(c.name)}</label>
          <input id="domain-${i}" name="domain" value="${escapeHtml(c.domain)}" placeholder="company.com" />
          <label class="hide-logo"><input type="checkbox" name="hideLogo" ${c.hideLogo ? "checked" : ""} /> Hide logo</label>
          <button class="btn secondary small" type="submit">Save</button>
        </div>
      </form>`
        )
        .join("")
    : `<p class="muted">No companies yet. Run the seed script first.</p>`;
}

// "Match more company websites": asks the server to look up missing websites on logo.dev
document.querySelector("#auto-logos").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  const out = document.querySelector("#auto-result");
  button.disabled = true;
  button.textContent = "Matching…";
  out.textContent = "Looking up company websites. This can take up to a minute.";
  try {
    const { found, notFound, remaining } = await api("/companies/auto", { method: "POST", body: {} });
    out.textContent =
      found.length || notFound.length
        ? `Matched ${found.length} website${found.length === 1 ? "" : "s"}.` +
          (notFound.length ? ` ${notFound.length} keep their logo from name lookup.` : "") +
          (remaining ? ` ${remaining} more to go: click again.` : "")
        : "All companies have already been checked.";
    loadCompanies();
  } catch (err) {
    out.textContent = err.message;
  } finally {
    button.disabled = false;
    button.textContent = "Match more company websites";
  }
});

companyList.addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = e.target;
  const company = companies[Number(row.dataset.index)];
  try {
    await api("/companies", {
      method: "PUT",
      body: { name: company.name, domain: row.domain.value, hideLogo: row.hideLogo.checked },
    });
    toast(`Saved ${company.name}`);
    loadCompanies();
  } catch (err) {
    toast(err.message);
  }
});

// Start
const me = await renderNav();
const gate = document.querySelector("#gate");
if (!me) {
  location.href = loginUrl();
} else if (!me.isAdmin) {
  gate.textContent = "This page is only for the site admin.";
} else {
  gate.hidden = true;
  document.querySelector("#admin-content").hidden = false;
  loadManualJobs();
  loadCompanies();
}
