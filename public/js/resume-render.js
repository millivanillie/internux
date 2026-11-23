// Draws a resume as HTML. The same markup is used everywhere:
//  - full size in the builder preview and the download/print page
//  - scaled down (CSS transform) for thumbnails on the Resumes and Saved jobs pages
// Sections follow resume.sectionOrder; the look follows resume.design
// (layout, heading font, body font, text size).
import { escapeHtml } from "./common.js";

export const SECTIONS = ["profile", "experience", "projects", "volunteer", "education", "skills"];

export const LAYOUTS = [
  ["classic", "Classic", "One column with divider lines"],
  ["modern", "Modern", "Colour header with a sidebar"],
  ["minimal", "Minimal", "Centred and airy, no lines"],
  ["labels", "Side labels", "Section titles in a left column"],
];

// Google Fonts that read well on resumes (kept in sync with models/Resume.js)
export const FONTS = {
  "Manrope": "sans-serif", "Inter": "sans-serif", "DM Sans": "sans-serif", "Work Sans": "sans-serif",
  "Lato": "sans-serif", "Open Sans": "sans-serif", "Roboto": "sans-serif", "Source Sans 3": "sans-serif",
  "IBM Plex Sans": "sans-serif", "Poppins": "sans-serif", "Montserrat": "sans-serif", "Space Grotesk": "sans-serif",
  "Merriweather": "serif", "Lora": "serif", "Libre Baskerville": "serif", "EB Garamond": "serif",
  "Playfair Display": "serif", "Source Serif 4": "serif",
};

export const DEFAULT_DESIGN = { layout: "classic", headingFont: "Manrope", bodyFont: "Manrope", fontSize: 14, accent: "#002e32" };

// Preset accent colours (anyone can also pick a custom one)
export const ACCENTS = [
  ["#002e32", "Deep green"], ["#136b52", "Forest"], ["#1f3a68", "Navy"], ["#1f2630", "Charcoal"],
  ["#7a1f3d", "Burgundy"], ["#5b2a6e", "Plum"], ["#a3471b", "Rust"], ["#44556b", "Slate"],
];

// Relative luminance (0 = black, 1 = white), used to keep text readable on any accent
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function designOf(r = {}) {
  const d = { ...DEFAULT_DESIGN, ...(r.design || {}) };
  if (!LAYOUTS.some(([k]) => k === d.layout)) d.layout = "classic";
  if (!FONTS[d.headingFont]) d.headingFont = "Manrope";
  if (!FONTS[d.bodyFont]) d.bodyFont = "Manrope";
  d.fontSize = Math.min(16, Math.max(12, Number(d.fontSize) || 14));
  if (!/^#[0-9a-f]{6}$/i.test(d.accent || "")) d.accent = "#002e32";
  return d;
}

// ---- Load Google Fonts on demand (each family once) ----
const loaded = new Map();
export function ensureFonts(families = []) {
  if (typeof document === "undefined") return Promise.resolve();
  const wanted = [...new Set(families)].filter((f) => FONTS[f]);
  return Promise.all(
    wanted.map((family) => {
      if (!loaded.has(family)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@400;700&display=swap`;
        loaded.set(family, new Promise((resolve) => {
          link.onload = link.onerror = () => resolve();
        }));
        document.head.append(link);
      }
      return loaded.get(family);
    })
  );
}
const stack = (family) => `'${family}', ${FONTS[family] === "serif" ? "Georgia, serif" : "system-ui, sans-serif"}`;

// ---- Helpers ----
const e = escapeHtml;
const join = (parts, sep = " · ") => parts.filter((p) => p && String(p).trim()).map(e).join(sep);
// "September 2025" / "sept 2025" -> "Sep 2025" (also fixes dates typed before the dropdowns existed)
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortMonth = (value = "") =>
  String(value).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?/gi, (m) =>
    MONTHS.find((x) => x.toLowerCase() === m.slice(0, 3).toLowerCase()));
const dates = (a, b) => [a, b].filter((x) => x && String(x).trim()).map(shortMonth).join(" – ");
const bulletsHtml = (list = []) => {
  const items = list.filter((b) => b && b.trim());
  return items.length ? `<ul>${items.map((b) => `<li>${e(b)}</li>`).join("")}</ul>` : "";
};
const has = (list, ...keys) => (list || []).filter((x) => keys.some((k) => x?.[k] && String(x[k]).trim()));

// 9055550123 -> (905) 555-0123 · 19055550123 -> +1 (905) 555-0123 · anything else stays as typed
export function formatPhone(value = "") {
  const raw = String(value).trim();
  const d = raw.replace(/\D/g, "");
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === "1") return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return raw;
}

// One entry: bold title line, grey meta line (dates · link), bullets
const entry = (title, meta, bullets) => `
  <div class="r-item">
    <h3>${title}</h3>
    ${meta ? `<p class="r-meta">${meta}</p>` : ""}
    ${bulletsHtml(bullets)}
  </div>`;

// Each section returns { title, body } (or null when empty)
const SECTION = {
  profile: (r) => (r.profile?.trim() ? { title: "Profile", body: `<p class="r-text">${e(r.profile)}</p>` } : null),

  experience: (r) => {
    const list = has(r.experience, "role", "company");
    return list.length && {
      title: "Experience",
      body: list.map((x) => entry(join([x.role, x.company]), e(dates(x.start, x.end)), x.bullets)).join(""),
    };
  },

  projects: (r) => {
    const list = has(r.projects, "name");
    return list.length && {
      title: "Projects",
      body: list.map((x) => entry(e(x.name), join([dates(x.start, x.end), x.link]), x.bullets)).join(""),
    };
  },

  volunteer: (r) => {
    const list = has(r.volunteer, "role", "organization");
    return list.length && {
      title: "Volunteer",
      body: list.map((x) => entry(join([x.role, x.organization]), e(dates(x.start, x.end)), x.bullets)).join(""),
    };
  },

  education: (r) => {
    const list = has(r.education, "credential", "school");
    return list.length && {
      title: "Education",
      body: list.map((x) => entry(e(x.credential || x.school), x.credential ? join([x.school, dates(x.start, x.end)]) : e(dates(x.start, x.end)), [])).join(""),
    };
  },

  skills: (r, layout) => {
    const list = (r.skills || []).filter(Boolean);
    if (!list.length) return null;
    // In the Modern sidebar skills read best as a list; elsewhere as one line
    return {
      title: "Technical Skills",
      body: layout === "modern"
        ? `<ul class="r-skill-list">${list.map((s) => `<li>${e(s)}</li>`).join("")}</ul>`
        : `<p class="r-text">${join(list, "  ·  ")}</p>`,
    };
  },
};

export function sectionOrder(r = {}) {
  const order = (r.sectionOrder || []).filter((s) => SECTIONS.includes(s));
  return [...new Set([...order, ...SECTIONS])];
}

// Heading levels: the PDF page uses h1 for the name. Inside the builder the page
// already has its own h1, so the preview passes level 2 to keep one h1 per page.
let H = 2;
const sectionHtml = (key, s) =>
  `<section class="r-section r-${key}"><h${H} class="r-h">${s.title}</h${H}><div class="r-body">${s.body}</div></section>`;

export function renderResume(r = {}, { level = 1 } = {}) {
  H = Math.min(level + 1, 6);
  const d = designOf(r);
  ensureFonts([d.headingFont, d.bodyFont]);
  // Light accents (e.g. yellow) get dark text on top, and a darker shade for headings on white
  const light = luminance(d.accent) > 0.4;
  const style = [
    `--r-size:${d.fontSize}px`, `--r-head:${stack(d.headingFont)}`, `--r-body:${stack(d.bodyFont)}`,
    `--r-accent:${d.accent}`,
    `--r-accent-text:${light ? `color-mix(in srgb, ${d.accent} 45%, #1f2630)` : d.accent}`,
    `--r-on-accent:${light ? "#1f2630" : "#ffffff"}`,
  ].join("; ").replace(/"/g, "&quot;");

  const sections = sectionOrder(r)
    .map((key) => [key, SECTION[key](r, d.layout)])
    .filter(([, s]) => s);

  const name = `<h${level} class="r-name">${e(r.name || "Your Name")}</h${level}>`;
  const headline = r.headline ? `<p class="r-headline">${e(r.headline)}</p>` : "";
  const contactItems = [r.email, formatPhone(r.phone), r.location, r.website].filter((x) => x && String(x).trim());

  if (d.layout === "modern") {
    // Sidebar: contact, then Education and Skills (in your chosen order); main column: everything else
    const side = sections.filter(([k]) => k === "education" || k === "skills");
    const main = sections.filter(([k]) => k !== "education" && k !== "skills");
    return `
    <article class="resume-page layout-modern" style="${style}">
      <header class="r-band">${name}${headline}</header>
      <div class="r-cols">
        <aside class="r-aside">
          ${contactItems.length ? `<section class="r-section r-contact"><h${H} class="r-h">Contact</h${H}><div class="r-body"><ul class="r-contact-list">${contactItems.map((c) => `<li>${e(c)}</li>`).join("")}</ul></div></section>` : ""}
          ${side.map(([k, s]) => sectionHtml(k, s)).join("")}
        </aside>
        <div class="r-main">${main.map(([k, s]) => sectionHtml(k, s)).join("")}</div>
      </div>
    </article>`;
  }

  return `
  <article class="resume-page layout-${d.layout}" style="${style}">
    <header class="r-header">
      ${name}${headline}
      ${contactItems.length ? `<p class="r-contact">${join(contactItems, "  ·  ")}</p>` : ""}
    </header>
    ${sections.map(([k, s]) => sectionHtml(k, s)).join("")}
  </article>`;
}

// A scaled-down, non-interactive copy for thumbnails.
export function resumeThumb(r, size = "card") {
  return `<div class="resume-thumb ${size}" aria-hidden="true"><div class="resume-thumb-inner">${renderResume(r)}</div></div>`;
}

// ---- "Match to the job" helper ----
// Common design/UX skills and tools. We check which ones a job posting
// mentions, and whether your resume mentions them too.
const KEYWORDS = [
  "figma", "sketch", "adobe xd", "protopie", "framer", "illustrator", "photoshop", "after effects",
  "prototyping", "wireframing", "user research", "usability testing", "interviews", "surveys",
  "personas", "journey mapping", "information architecture", "interaction design", "visual design",
  "ui design", "ux design", "product design", "design systems", "accessibility", "wcag",
  "html", "css", "javascript", "react", "a/b testing", "analytics", "data", "storytelling",
  "collaboration", "communication", "agile", "jira", "mobile", "responsive", "motion",
];

const textOfResume = (r) =>
  [
    r.headline, r.profile, ...(r.skills || []),
    ...(r.experience || []).flatMap((x) => [x.role, x.company, ...(x.bullets || [])]),
    ...(r.projects || []).flatMap((x) => [x.name, ...(x.bullets || [])]),
    ...(r.volunteer || []).flatMap((x) => [x.role, x.organization, ...(x.bullets || [])]),
    ...(r.education || []).flatMap((x) => [x.credential, x.school]),
  ].join(" ").toLowerCase();

// Returns { found: [...], missing: [...] } for keywords the job mentions.
export function matchToJob(resume, job) {
  if (!job) return null;
  const jobText = [job.title, job.description, ...(job.tags || [])].join(" ").toLowerCase();
  const resumeText = textOfResume(resume);
  const wanted = KEYWORDS.filter((k) => jobText.includes(k));
  return {
    found: wanted.filter((k) => resumeText.includes(k)),
    missing: wanted.filter((k) => !resumeText.includes(k)),
  };
}
