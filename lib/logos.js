// Company logos, fully automatic:
//   1. If we know the company's website (found automatically or entered by the admin),
//      use the logo for that domain. This is the most accurate.
//   2. Otherwise ask logo.dev for the logo by company NAME (its best match).
//   3. If logo.dev has nothing, `fallback=404` makes the image fail, and the
//      frontend shows the coloured initials badge instead.
// The admin can override any company: set the right website, or hide its logo.
//
// Needs LOGO_DEV_TOKEN (publishable pk_ key). Without it, only companies with a
// saved website get a logo (their site icon, via Google's favicon service).
import Company from "../models/Company.js";

export const companyKey = (name = "") =>
  String(name)
    .toLowerCase()
    .replace(/\b(inc|ltd|llc|corp|corporation|limited|co)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Turn "https://www.Shopify.com/careers" into "shopify.com"
export function cleanDomain(input = "") {
  return String(input)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
}

const OPTIONS = "size=128&format=png&retina=true&fallback=404";

export function logoUrl(domain) {
  if (!domain) return null;
  const token = process.env.LOGO_DEV_TOKEN;
  return token
    ? `https://img.logo.dev/${domain}?token=${token}&${OPTIONS}`
    : `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;
}

export function nameLogoUrl(name) {
  const token = process.env.LOGO_DEV_TOKEN;
  if (!token || !name || /^unknown company$/i.test(name)) return null;
  return `https://img.logo.dev/name/${encodeURIComponent(name)}?token=${token}&${OPTIONS}`;
}

// The logo to show for a company, given its saved settings (if any).
export function logoFor(name, company) {
  if (company?.hideLogo) return null;
  if (company?.domain) return logoUrl(company.domain);
  return nameLogoUrl(name);
}

// Adds `logoUrl` to each job (one database query for the whole list).
export async function attachLogos(jobs) {
  const keys = [...new Set(jobs.map((j) => companyKey(j.company)).filter(Boolean))];
  const companies = keys.length ? await Company.find({ key: { $in: keys } }).lean() : [];
  const byKey = new Map(companies.map((c) => [c.key, c]));
  for (const job of jobs) job.logoUrl = logoFor(job.company, byKey.get(companyKey(job.company)));
  return jobs;
}
