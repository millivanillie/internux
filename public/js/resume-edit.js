// Resume builder: draggable section modules on the left, live preview + job match on the right.
// /resume-edit.html            -> new resume (POST)
// /resume-edit.html?id=...     -> edit an existing one (PUT)
// /resume-edit.html?job=...    -> new resume tailored for that saved job
import { api, renderNav, escapeHtml, toast, loginUrl } from "./common.js";
import { renderResume, resumeThumb, matchToJob, formatPhone, MONTHS, ACCENTS, sectionOrder, SECTIONS, LAYOUTS, FONTS, designOf, DEFAULT_DESIGN, ensureFonts } from "./resume-render.js";

const form = document.querySelector("#resume-form");
const f = form.elements;
const modulesEl = document.querySelector("#modules");
const preview = document.querySelector("#preview");
const matchBox = document.querySelector("#match");
const live = document.querySelector("#live");
const params = new URLSearchParams(location.search);
let resumeId = params.get("id");
let savedJobs = [];
let dirty = false;
const e = escapeHtml;
const MAX_BULLETS = 8;

// ---------- What each module contains ----------
// Entry sections (several entries, each with fields + optional bullet points)
const ENTRY_SECTIONS = {
  experience: {
    title: "Experience", item: "role",
    fields: [["role", "Role", "e.g. UX Design Intern"], ["company", "Company", "e.g. Shopify"],
             ["start", "Start"], ["end", "End"]],
    bullets: "What did you do, and what changed because of it?",
    example: "Redesigned the onboarding flow in Figma, cutting drop-off by 20%",
  },
  projects: {
    title: "Projects", item: "project", optional: true,
    fields: [["name", "Project name", "e.g. Hiking App Redesign"], ["link", "Link (optional)", "e.g. yourname.design/hiking"],
             ["start", "Start"], ["end", "End"]],
    bullets: "What was the problem, what did you make, and what did you learn?",
    example: "Designed accessible navigation for low-vision hikers, tested with 5 users",
  },
  volunteer: {
    title: "Volunteer", item: "volunteer role", optional: true,
    fields: [["role", "Role", "e.g. Event Volunteer"], ["organization", "Organization", "e.g. Niagara Food Bank"],
             ["start", "Start"], ["end", "End"]],
    bullets: "What did you help with?",
    example: "Coordinated 15 volunteers for monthly community food drives",
  },
  education: {
    title: "Education", item: "education",
    fields: [["credential", "Degree / program", "e.g. Honours Bachelor of Interaction Design"], ["school", "School", "e.g. Sheridan College"],
             ["start", "Start"], ["end", "End (or expected)"]],
  },
};
const TITLES = { profile: "Profile", skills: "Technical Skills", ...Object.fromEntries(Object.entries(ENTRY_SECTIONS).map(([k, v]) => [k, v.title])) };

// ---------- Building the modules ----------
function moduleShell(key, body) {
  const cfg = ENTRY_SECTIONS[key];
  return `
  <section class="panel module" data-section="${key}" aria-label="${TITLES[key]} section">
    <header class="module-head">
      <button type="button" class="drag-handle" aria-label="Drag to reorder ${TITLES[key]}" title="Drag to reorder">⠿</button>
      <h2>${TITLES[key]}${cfg?.optional ? ` <span class="optional">Optional</span>` : ""}</h2>
      <div class="module-move">
        <button type="button" class="icon-btn move" data-move="-1" aria-label="Move ${TITLES[key]} up">↑</button>
        <button type="button" class="icon-btn move" data-move="1" aria-label="Move ${TITLES[key]} down">↓</button>
      </div>
    </header>
    <div class="module-body">${body}</div>
  </section>`;
}

// Unique ids so every label is tied to its input (screen readers announce it)
let uidCount = 0;
const uid = () => `fld-${++uidCount}`;

function textField(k, label, ph, value = "") {
  const id = uid();
  return `<div class="field"><label for="${id}">${label}</label><input id="${id}" data-k="${k}" maxlength="${k === "link" ? 160 : 120}" value="${e(value)}" placeholder="${e(ph)}" /></div>`;
}

function bulletRow(value = "", placeholder = "") {
  return `
    <li class="bullet-row">
      <span class="bullet-dot" aria-hidden="true">•</span>
      <input data-bullet maxlength="300" value="${e(value)}" placeholder="${e(placeholder)}" aria-label="Bullet point" />
      <button type="button" class="bullet-remove" aria-label="Remove this bullet point" title="Remove">×</button>
    </li>`;
}

const chipHtml = (skill) => `
  <li class="chip"><span>${e(skill)}</span><button type="button" class="chip-remove" aria-label="Remove ${e(skill)}">×</button></li>`;

// ---- Month / Year dropdowns for start and end dates ----
// Stored as text ("May 2025", "2024" or "Present") so older resumes still work.
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 6 - 1970 + 1 }, (_, i) => THIS_YEAR + 6 - i); // newest first, up to 6 years ahead for expected grad dates

function parseDate(text = "") {
  const t = String(text).trim();
  if (/^(present|current|now|ongoing)$/i.test(t)) return { present: true, month: "", year: "" };
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i);
  const y = t.match(/\b(19|20)\d{2}\b/);
  return {
    present: false,
    month: m ? MONTHS.find((x) => x.toLowerCase() === m[1].toLowerCase()) : "",
    year: y ? y[0] : "",
  };
}

let dateUid = 0;
function dateField(k, label, value) {
  const d = parseDate(value);
  const id = `d${++dateUid}`;
  const isEnd = k === "end";
  return `
    <div class="field date-field" data-date="${k}">
      <span class="field-label" id="${id}">${label}</span>
      <div class="date-row" role="group" aria-labelledby="${id}">
        <select data-part="month" aria-label="${label} month" ${d.present ? "disabled" : ""}>
          <option value="">Month</option>
          ${MONTHS.map((m) => `<option ${m === d.month ? "selected" : ""}>${m}</option>`).join("")}
        </select>
        <select data-part="year" aria-label="${label} year" ${d.present ? "disabled" : ""}>
          <option value="">Year</option>
          ${YEARS.map((y) => `<option ${String(y) === d.year ? "selected" : ""}>${y}</option>`).join("")}
        </select>
      </div>
      ${isEnd ? `<label class="present-check"><input type="checkbox" data-part="present" ${d.present ? "checked" : ""} /> Present (I'm still here)</label>` : ""}
    </div>`;
}

function readDate(container) {
  if (container.querySelector('[data-part="present"]')?.checked) return "Present";
  const month = container.querySelector('[data-part="month"]').value;
  const year = container.querySelector('[data-part="year"]').value;
  return year ? [month, year].filter(Boolean).join(" ") : ""; // a month on its own isn't shown
}

function entryHtml(key, data = {}) {
  const cfg = ENTRY_SECTIONS[key];
  const fields = cfg.fields
    .map(([k, label, ph]) => (k === "start" || k === "end")
      ? dateField(k, label, data[k])
      : textField(k, label, ph, data[k]))
    .join("");
  const bullets = cfg.bullets
    ? `<div class="bullets">
        <p class="bullets-label">Bullet points</p>
        <p class="bullets-hint">${cfg.bullets} Start with an action verb, one point per line. Press <kbd>Enter</kbd> for a new point.</p>
        <ul class="bullet-list">
          ${(data.bullets?.length ? data.bullets : [""]).map((b, i) => bulletRow(b, i === 0 ? `e.g. ${cfg.example}` : "")).join("")}
        </ul>
        <button type="button" class="link add-bullet">+ Add bullet point</button>
      </div>`
    : "";
  return `
    <fieldset class="repeat-item" data-entry="${key}">
      <legend class="visually-hidden">${cfg.title} entry</legend>
      <div class="grid-2">${fields}</div>
      ${bullets}
      <button type="button" class="link remove-item">Remove ${cfg.item}</button>
    </fieldset>`;
}

function moduleHtml(key, r) {
  if (key === "profile") {
    return moduleShell(key, `<div class="field"><label for="profile">A short summary about you</label>
      <textarea id="profile" data-simple="profile" maxlength="600" rows="3" placeholder="e.g. Interaction design student with a nursing background, focused on accessible, human-centred products.">${e(r.profile || "")}</textarea></div>`);
  }
  if (key === "skills") {
    return moduleShell(key, `<div class="field">
      <label for="skill-entry">Add your technical skills</label>
      <div class="chip-input" id="skills-box">
        <ul class="chips" id="skill-chips">${(r.skills || []).map(chipHtml).join("")}</ul>
        <input id="skill-entry" maxlength="40" autocomplete="off" placeholder="Type a skill, then press Enter" />
      </div>
      <p class="bullets-hint">Press <kbd>Enter</kbd> after each skill. Click × to remove one. Pasting a list separated by commas works too.</p>
    </div>`);
  }
  const cfg = ENTRY_SECTIONS[key];
  let entries = r[key] || [];
  if (!entries.length && !cfg.optional) entries = [{}]; // start required sections with one empty entry
  return moduleShell(key, `
    <div class="repeat-list">${entries.map((x) => entryHtml(key, x)).join("")}</div>
    <button type="button" class="btn secondary small add-entry">+ Add ${cfg.item}</button>`);
}

function buildModules(r = {}) {
  modulesEl.innerHTML = sectionOrder(r).map((key) => moduleHtml(key, r)).join("");
}

// ---------- Reading the form ----------
function readEntries(key) {
  return [...modulesEl.querySelectorAll(`[data-entry="${key}"]`)].map((item) => {
    const out = {};
    for (const input of item.querySelectorAll("[data-k]")) out[input.dataset.k] = input.value.trim();
    for (const date of item.querySelectorAll("[data-date]")) out[date.dataset.date] = readDate(date);
    const bullets = [...item.querySelectorAll("[data-bullet]")].map((i) => i.value.trim()).filter(Boolean);
    if (ENTRY_SECTIONS[key].bullets) out.bullets = bullets;
    return out;
  });
}

function readSkills() {
  const chips = [...modulesEl.querySelectorAll("#skill-chips .chip span")].map((c) => c.textContent.trim());
  const pending = modulesEl.querySelector("#skill-entry")?.value.trim(); // typed but not added yet
  return pending ? [...chips, ...pending.split(",").map((x) => x.trim()).filter(Boolean)] : chips;
}

function readDesign() {
  return {
    layout: form.querySelector('input[name="layout"]:checked')?.value || "classic",
    headingFont: f.headingFont.value,
    bodyFont: f.bodyFont.value,
    fontSize: Number(f.fontSize.value),
    accent: form.querySelector('input[name="accent"]:checked')?.value || f.customAccent.value,
  };
}

function readForm() {
  const simple = (k) => modulesEl.querySelector(`[data-simple="${k}"]`)?.value ?? "";

  return {
    title: f.title.value.trim(),
    job: f.job.value || null,
    name: f.name.value.trim(),
    headline: f.headline.value.trim(),
    email: f.email.value.trim(),
    phone: formatPhone(f.phone.value),
    location: f.location.value.trim(),
    website: f.website.value.trim(),
    profile: simple("profile").trim(),
    skills: readSkills(),
    design: readDesign(),
    experience: readEntries("experience"),
    projects: readEntries("projects"),
    volunteer: readEntries("volunteer"),
    education: readEntries("education"),
    sectionOrder: [...modulesEl.querySelectorAll(".module")].map((m) => m.dataset.section),
  };
}

function fillForm(r) {
  for (const k of ["title", "name", "headline", "email", "location", "website"]) f[k].value = r[k] || "";
  f.phone.value = formatPhone(r.phone || "");
  f.job.value = r.job?._id || r.job || "";
  fillDesign(r);
  buildModules(r);
}

// ---------- Design: layout, fonts, size ----------
const layoutsEl = document.querySelector("#layouts");

function buildDesignControls() {
  const groups = { "sans-serif": "Sans serif", serif: "Serif" };
  const options = Object.entries(groups)
    .map(([kind, label]) => `<optgroup label="${label}">${Object.keys(FONTS).filter((n) => FONTS[n] === kind)
      .map((n) => `<option value="${e(n)}">${e(n)}</option>`).join("")}</optgroup>`)
    .join("");
  f.headingFont.innerHTML = options;
  f.bodyFont.innerHTML = options;
  // Accent: preset swatches + a custom colour picker
  document.querySelector("#swatches").innerHTML = `
    ${ACCENTS.map(([hex, name]) => `
      <label class="swatch" title="${name}">
        <input type="radio" name="accent" value="${hex}" ${hex === "#002e32" ? "checked" : ""} aria-label="${name}" />
        <span style="--c:${hex}"></span>
      </label>`).join("")}
    <label class="custom-colour">
      <input type="color" id="customAccent" name="customAccent" value="#002e32" aria-label="Custom accent colour" /> Custom
    </label>`;
  layoutsEl.innerHTML = LAYOUTS.map(([key, name, desc]) => `
    <label class="layout-option">
      <input type="radio" name="layout" value="${key}" ${key === "classic" ? "checked" : ""} />
      <span class="layout-thumb" data-layout-thumb="${key}"></span>
      <span class="layout-name">${name}</span>
      <span class="layout-desc">${desc}</span>
    </label>`).join("");
}

function fillDesign(r) {
  const d = designOf(r);
  const radio = form.querySelector(`input[name="layout"][value="${d.layout}"]`);
  if (radio) radio.checked = true;
  f.headingFont.value = d.headingFont;
  f.bodyFont.value = d.bodyFont;
  f.fontSize.value = d.fontSize;
  setAccent(d.accent);
}

// Select the matching swatch, or use the custom picker for any other colour
function setAccent(hex) {
  const swatch = form.querySelector(`input[name="accent"][value="${hex.toLowerCase()}"]`);
  for (const r of form.querySelectorAll('input[name="accent"]')) r.checked = r === swatch;
  if (!swatch) f.customAccent.value = hex;
  document.querySelector(".custom-colour").classList.toggle("is-active", !swatch);
}

// Each layout option shows a tiny live preview of *your* resume in that layout
let thumbsQueued = false;
function updateDesignUi(r) {
  const d = r.design;
  document.querySelector("#headingSample").style.fontFamily = `'${d.headingFont}'`;
  document.querySelector("#bodySample").style.fontFamily = `'${d.bodyFont}'`;
  document.querySelector("#sizeOut").textContent = `${d.fontSize}px · ${(d.fontSize * 0.75).toFixed(1)}pt when printed`;
  if (thumbsQueued) return;
  thumbsQueued = true;
  requestAnimationFrame(() => {
    thumbsQueued = false;
    const latest = readForm();
    for (const [key] of LAYOUTS) {
      const slot = layoutsEl.querySelector(`[data-layout-thumb="${key}"]`);
      slot.innerHTML = resumeThumb({ ...latest, design: { ...latest.design, layout: key } }, "layout");
      const thumb = slot.firstElementChild;
      thumb.style.setProperty("--ts", thumb.clientWidth / 600); // fit the 600px page into the card
    }
  });
}

// ---------- Preview + job match ----------
function fitPreview() {
  const frame = preview.parentElement;
  const s = Math.min(1, frame.clientWidth / 816);
  preview.style.setProperty("--s", s);
  frame.style.height = `${preview.scrollHeight * s}px`;
}

function renderMatch(r) {
  const job = savedJobs.find((j) => j._id === f.job.value);
  const m = matchToJob(r, job);
  if (!m) {
    matchBox.hidden = true;
    return;
  }
  matchBox.hidden = false;
  const total = m.found.length + m.missing.length;
  matchBox.innerHTML = total
    ? `<h2>Match to ${e(job.company)}</h2>
       <p><strong>${m.found.length} of ${total}</strong> keywords from this posting appear in your resume.</p>
       <div class="pill-row">
         ${m.found.map((k) => `<span class="pill pill-match yes">✓ ${e(k)}</span>`).join("")}
         ${m.missing.map((k) => `<span class="pill pill-match no">${e(k)}</span>`).join("")}
       </div>
       ${m.missing.length ? `<p class="muted small">Outlined keywords are in the posting but not your resume. Add the ones that are true for you.</p>` : ""}`
    : `<h2>Match to ${e(job.company)}</h2><p class="muted">This posting's preview doesn't mention specific tools or skills. Check the full posting for keywords.</p>`;
}

function update() {
  const r = readForm();
  preview.innerHTML = renderResume(r, { level: 2 });
  fitPreview();
  renderMatch(r);
  updateDesignUi(r);
}
const changed = () => {
  dirty = true;
  update();
};

form.addEventListener("input", changed);
// Picking a custom colour un-selects the preset swatches
form.addEventListener("input", (ev) => {
  if (ev.target.id === "customAccent") {
    setAccent(ev.target.value);
    update();
  }
});
form.addEventListener("change", (ev) => {
  if (ev.target.name === "accent") document.querySelector(".custom-colour").classList.remove("is-active");
  if (ev.target.dataset.part === "present") {
    for (const sel of ev.target.closest(".date-field").querySelectorAll("select")) sel.disabled = ev.target.checked;
  }
  dirty = true;
  update();
});
f.phone.addEventListener("blur", () => {
  f.phone.value = formatPhone(f.phone.value);
  update();
});
window.addEventListener("resize", () => {
  fitPreview();
  for (const t of layoutsEl.querySelectorAll(".resume-thumb")) t.style.setProperty("--ts", t.clientWidth / 600);
});
window.addEventListener("beforeunload", (ev) => {
  if (dirty) ev.preventDefault();
});

// ---------- Buttons inside modules: entries, bullets, move up/down ----------
modulesEl.addEventListener("click", (ev) => {
  const t = ev.target;
  const module = t.closest(".module");

  if (t.closest(".add-entry")) {
    const list = module.querySelector(".repeat-list");
    list.insertAdjacentHTML("beforeend", entryHtml(module.dataset.section));
    list.lastElementChild.querySelector("input").focus();
    changed();
  }
  if (t.closest(".remove-item")) {
    t.closest(".repeat-item").remove();
    changed();
  }
  if (t.closest(".add-bullet")) {
    const list = t.closest(".bullets").querySelector(".bullet-list");
    addBullet(list, null);
  }
  if (t.closest(".bullet-remove")) {
    removeBullet(t.closest(".bullet-row"));
  }
  if (t.closest(".chip-remove")) {
    t.closest(".chip").remove();
    modulesEl.querySelector("#skill-entry").focus();
    changed();
  }
  if (t.id === "skills-box" || t.id === "skill-chips") modulesEl.querySelector("#skill-entry").focus();
  const move = t.closest("[data-move]");
  if (move) {
    const dir = Number(move.dataset.move);
    const sibling = dir < 0 ? module.previousElementSibling : module.nextElementSibling;
    if (!sibling) return;
    if (dir < 0) modulesEl.insertBefore(module, sibling);
    else modulesEl.insertBefore(sibling, module);
    move.focus();
    announce(module);
    changed();
  }
});

function addBullet(list, afterRow) {
  if (list.children.length >= MAX_BULLETS) {
    toast(`Up to ${MAX_BULLETS} bullet points`);
    return;
  }
  const html = bulletRow("");
  if (afterRow) afterRow.insertAdjacentHTML("afterend", html);
  else list.insertAdjacentHTML("beforeend", html);
  (afterRow ? afterRow.nextElementSibling : list.lastElementChild).querySelector("input").focus();
  changed();
}

function removeBullet(row) {
  const list = row.parentElement;
  const prev = row.previousElementSibling;
  if (list.children.length === 1) row.querySelector("input").value = ""; // always keep one line
  else row.remove();
  (prev || list.firstElementChild).querySelector("input").focus();
  changed();
}

// Skills: Enter (or comma) turns what you typed into a chip
function addSkills(text) {
  const list = modulesEl.querySelector("#skill-chips");
  const existing = new Set(readSkills().map((x) => x.toLowerCase()));
  for (const skill of text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) {
    if (list.children.length >= 30) {
      toast("Up to 30 skills");
      break;
    }
    if (existing.has(skill.toLowerCase()) && !text.includes(",")) {
      // already added: briefly highlight the matching chip instead of duplicating it
      const dup = [...list.querySelectorAll(".chip")].find((c) => c.textContent.toLowerCase().includes(skill.toLowerCase()));
      dup?.classList.add("flash");
      setTimeout(() => dup?.classList.remove("flash"), 600);
      continue;
    }
    list.insertAdjacentHTML("beforeend", chipHtml(skill.slice(0, 40)));
    existing.add(skill.toLowerCase());
  }
  changed();
}

modulesEl.addEventListener("paste", (ev) => {
  if (ev.target.id !== "skill-entry") return;
  const text = ev.clipboardData.getData("text");
  if (!/[,\n]/.test(text)) return;
  ev.preventDefault();
  addSkills(ev.target.value + text);
  ev.target.value = "";
});

// Enter = new bullet below; Backspace in an empty bullet = remove it
modulesEl.addEventListener("keydown", (ev) => {
  if (ev.target.id === "skill-entry") {
    const entryInput = ev.target;
    if ((ev.key === "Enter" || ev.key === ",") && entryInput.value.trim()) {
      ev.preventDefault();
      const text = entryInput.value;
      entryInput.value = "";
      addSkills(text);
    } else if (ev.key === "Enter") {
      ev.preventDefault(); // don't submit the form on an empty Enter
    } else if (ev.key === "Backspace" && !entryInput.value) {
      const last = modulesEl.querySelector("#skill-chips .chip:last-child");
      if (last) {
        ev.preventDefault();
        last.remove();
        changed();
      }
    }
    return;
  }
  const input = ev.target.closest("[data-bullet]");
  if (!input) return;
  const row = input.closest(".bullet-row");
  if (ev.key === "Enter") {
    ev.preventDefault();
    addBullet(row.parentElement, row);
  }
  if (ev.key === "Backspace" && !input.value && row.parentElement.children.length > 1) {
    ev.preventDefault();
    removeBullet(row);
  }
});

// ---------- Drag and drop (by the ⠿ handle) ----------
let dragging = null;
const announce = (module) => {
  const order = [...modulesEl.children].map((m) => TITLES[m.dataset.section]);
  live.textContent = `${TITLES[module.dataset.section]} moved to position ${order.indexOf(TITLES[module.dataset.section]) + 1} of ${order.length}`;
};

// Only the handle starts a drag, so selecting text in the inputs still works
modulesEl.addEventListener("pointerdown", (ev) => {
  const handle = ev.target.closest(".drag-handle");
  if (handle) handle.closest(".module").draggable = true;
});
document.addEventListener("pointerup", () => {
  if (!dragging) for (const m of modulesEl.children) m.draggable = false;
});

modulesEl.addEventListener("dragstart", (ev) => {
  dragging = ev.target.closest(".module");
  if (!dragging) return;
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", dragging.dataset.section);
  // Collapse every module to just its header while dragging, so long sections are easy to move
  setTimeout(() => {
    modulesEl.classList.add("reordering");
    dragging?.classList.add("dragging");
  });
});

modulesEl.addEventListener("dragover", (ev) => {
  if (!dragging) return;
  ev.preventDefault();
  const after = [...modulesEl.querySelectorAll(".module:not(.dragging)")].find((el) => {
    const box = el.getBoundingClientRect();
    return ev.clientY < box.top + box.height / 2;
  });
  if (after) modulesEl.insertBefore(dragging, after);
  else modulesEl.append(dragging);
});

modulesEl.addEventListener("drop", (ev) => ev.preventDefault());

modulesEl.addEventListener("dragend", () => {
  if (!dragging) return;
  modulesEl.classList.remove("reordering");
  dragging.classList.remove("dragging");
  dragging.draggable = false;
  announce(dragging);
  dragging = null;
  changed();
});

// ---------- Save ----------
form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const error = document.querySelector("#form-error");
  error.textContent = "";
  const body = readForm();
  if (!body.title) {
    error.textContent = "Give your resume a name.";
    f.title.focus();
    return;
  }
  const button = document.querySelector("#save-btn");
  button.disabled = true;
  try {
    const { resume } = await api(resumeId ? `/resumes/${resumeId}` : "/resumes", {
      method: resumeId ? "PUT" : "POST",
      body,
    });
    dirty = false; // so the "unsaved changes" warning doesn't fire
    try {
      sessionStorage.setItem("flash", `"${resume.title}" saved`);
    } catch {
      /* storage unavailable: just skip the message */
    }
    location.href = "/resumes.html";
    return;
  } catch (err) {
    error.textContent = err.message;
  } finally {
    button.disabled = false;
  }
});

function showSaved() {
  document.querySelector("#builder-title").textContent = "Edit resume";
  document.title = "Edit resume · InternUX";
  const dl = document.querySelector("#download-btn");
  dl.href = `/resume.html?id=${resumeId}&print=1`;
  dl.hidden = false;
}

// ---------- Start ----------
buildDesignControls();
const me = await renderNav();
if (!me) {
  location.href = loginUrl();
} else {
  try {
    const { saved } = await api("/me/saved");
    savedJobs = saved.map((s) => s.job);
    for (const j of savedJobs) f.job.add(new Option(`${j.company} · ${j.title}`.slice(0, 80), j._id));
  } catch {
    /* no saved jobs: the dropdown just shows "None" */
  }

  if (resumeId) {
    try {
      const { resume } = await api(`/resumes/${resumeId}`);
      fillForm(resume);
      showSaved();
    } catch (err) {
      toast(err.message);
      buildModules();
    }
  } else {
    f.email.value = me.email || "";
    f.name.value = me.displayName || "";
    const job = savedJobs.find((j) => j._id === params.get("job"));
    if (job) {
      f.job.value = job._id;
      f.title.value = `${job.company} Resume`.slice(0, 80);
    }
    fillDesign({ design: DEFAULT_DESIGN });
    buildModules({ sectionOrder: SECTIONS });
  }
  update();
}
