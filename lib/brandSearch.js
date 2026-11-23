// Find company websites automatically with logo.dev's Search API
// (company name -> domain). Uses the SECRET key (sk_...), which must only
// ever be used on the server: never put it in /public files.
import Job from "../models/Job.js";
import Company from "../models/Company.js";
import { companyKey, cleanDomain } from "./logos.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GENERIC = new Set([
  "the", "group", "canada", "canadian", "international", "global", "holdings", "company",
  "technologies", "technology", "tech", "solutions", "ulc", "lp", "llp", "plc", "sa", "ag", "gmbh",
]);
const coreName = (name) =>
  companyKey(name)
    .split(" ")
    .filter((w) => w && !GENERIC.has(w))
    .join(" ");

// Returns a domain like "dometic.com", or null if there's no confident match.
export async function findDomain(companyName) {
  const secret = process.env.LOGO_DEV_SECRET_KEY;
  if (!secret) {
    const err = new Error("Add LOGO_DEV_SECRET_KEY (your sk_ key) to .env / Vercel to find logos automatically");
    err.status = 400;
    throw err;
  }
  const params = new URLSearchParams({ q: companyName, strategy: "match" });
  const res = await fetch(`https://api.logo.dev/search?${params}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error("logo.dev didn't accept LOGO_DEV_SECRET_KEY. Check it's the sk_ key.");
    err.status = 400;
    throw err;
  }
  if (!res.ok) return null;

  const body = await res.json();
  const results = Array.isArray(body) ? body : body.data || body.results || [];

  // Only accept a result whose name really matches. Generic words like
  // "Group" or "Canada" may differ ("Dometic Group" = "Dometic"), but
  // "Apple Design Co" must NOT get Apple's logo.
  const target = coreName(companyName);
  const hit = results.find((r) => target && coreName(r.name) === target);
  return hit?.domain ? cleanDomain(hit.domain) : null;
}

// Looks up every company that has jobs but no website yet.
// Companies already searched once are skipped unless retry = true,
// so pressing the button again doesn't waste your free API credits.
export async function autoFindLogos({ limit = 40, retry = false } = {}) {
  const names = await Job.distinct("company", { active: true });
  const existing = new Map((await Company.find().lean()).map((c) => [c.key, c]));

  const todo = [];
  const seen = new Set();
  for (const name of names) {
    const key = companyKey(name);
    if (!key || seen.has(key) || /^unknown company$/i.test(name)) continue;
    seen.add(key);
    const c = existing.get(key);
    if (c?.domain) continue;
    if (c?.autoSearchedAt && !retry) continue;
    todo.push({ key, name });
  }

  const found = [];
  const notFound = [];
  for (const { key, name } of todo.slice(0, limit)) {
    const domain = await findDomain(name);
    await Company.updateOne(
      { key },
      { $set: { name, autoSearchedAt: new Date(), ...(domain && { domain }) } },
      { upsert: true }
    );
    (domain ? found : notFound).push(domain ? { name, domain } : name);
    await sleep(150); // be gentle with the API
  }
  return { found, notFound, remaining: Math.max(0, todo.length - limit) };
}
