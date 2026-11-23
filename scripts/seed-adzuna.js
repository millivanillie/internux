// Run with: npm run seed
// Pulls design/UX internship and co-op postings from Canada and the US (Adzuna)
// and saves them to MongoDB, with country, province/state, city, term
// (winter/summer/fall) and work model.
// Safe to re-run: existing postings are updated, new ones are added (no duplicates).
//
// Adzuna free tier is limited (about 25 calls/min, 250/day). This script makes
// roughly 40–50 calls and pauses between them, so it takes 2–3 minutes.
// Only want one country this time?  npm run seed -- --only=ca   (or --only=us)
// Adzuna's terms require showing "Jobs by Adzuna" next to their listings on your site.
import "dotenv/config";
import { connectDB, disconnectDB } from "../lib/db.js";
import Job from "../models/Job.js";
import { canonicalRegion } from "../lib/provinces.js";
import { detectWorkModel } from "../lib/workModel.js";
import { isAllowedTitle } from "../lib/jobFilters.js";
import { detectTerms } from "../lib/terms.js";
import { autoFindLogos } from "../lib/brandSearch.js";

const { ADZUNA_APP_ID, ADZUNA_APP_KEY } = process.env;
if (!ADZUNA_APP_ID || !ADZUNA_APP_KEY) {
  console.error("❌ Add ADZUNA_APP_ID and ADZUNA_APP_KEY to your .env file.");
  process.exit(1);
}

// Each search phrase = one API call per page. Edit freely.
const SEARCHES = [
  "ux intern",
  "ux design intern",
  "ux co-op",
  "product design intern",
  "product designer intern",
  "ui designer intern",
  "ui ux intern",
  "ui ux co-op",
  "ux research intern",
  "user experience co-op",
  "graphic design intern",
  "graphic designer intern",
  "graphic design co-op",
];
const PAGES_PER_SEARCH = 2;      // up to 50 results per page

// Adzuna country codes -> how we store them
const ALL_COUNTRIES = [
  { adzuna: "ca", code: "CA", name: "Canada" },
  { adzuna: "us", code: "US", name: "United States" },
];
const only = process.argv.find((a) => a.startsWith("--only="))?.split("=")[1]?.toLowerCase();
const COUNTRIES = only ? ALL_COUNTRIES.filter((c) => c.adzuna === only) : ALL_COUNTRIES;
const MAX_DAYS_OLD = 90;
const RETIRE_AFTER_DAYS = 14; // hide Adzuna jobs not seen in this many days

// Keep only postings that look like internships AND UX / UI / graphic / product
// design roles (the role rule lives in lib/jobFilters.js).
const INTERN_WORDS = /\b(intern|internship|co-?op|student|placement|summer|stage|stagiaire)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stripHtml = (s = "") => s.replace(/<[^>]+>/g, "").trim();

async function searchAdzuna(country, what, page) {
  const params = new URLSearchParams({
    app_id: ADZUNA_APP_ID,
    app_key: ADZUNA_APP_KEY,
    what,
    results_per_page: "50",
    max_days_old: String(MAX_DAYS_OLD),
    sort_by: "date",
    "content-type": "application/json",
  });
  // No "where" filter, so this covers the whole country.
  const url = `https://api.adzuna.com/v1/api/jobs/${country.adzuna}/search/${page}?${params}`;

  // Adzuna sometimes returns temporary server errors (500/502/503).
  // Retry those a few times, waiting longer each time.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      return data.results ?? [];
    }
    if (res.status === 401) {
      throw new Error("Adzuna 401: check ADZUNA_APP_ID and ADZUNA_APP_KEY in .env");
    }
    if (res.status >= 500 && attempt < 3) {
      console.log(`   Adzuna ${res.status} on "${what}", retrying in ${attempt * 5}s...`);
      await sleep(attempt * 5000);
      continue;
    }
    const body = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 150);
    throw new Error(`Adzuna ${res.status} for "${what}": ${body}`);
  }
}

// Turn an Adzuna result into our Job shape.
function toJob(r, country) {
  // e.g. ["Canada", "Ontario", "Niagara Region", "St. Catharines"]
  //      ["US", "California", "Los Angeles County", "Los Angeles"]
  const area = r.location?.area ?? [];
  const hasCoords = typeof r.latitude === "number" && typeof r.longitude === "number";
  const title = stripHtml(r.title);
  const description = stripHtml(r.description);
  const text = `${title} ${description}`.toLowerCase();

  const tags = [];
  if (/research/.test(text)) tags.push("research");
  if (/\bui\b|visual/.test(text)) tags.push("ui");
  if (/\bux\b|user experience/.test(text)) tags.push("ux");
  if (/product design/.test(text)) tags.push("product");
  if (/graphics? design/.test(text)) tags.push("graphic");
  if (/co-?op/.test(text)) tags.push("co-op");

  const { terms, termYear } = detectTerms(`${title}. ${description}`, { postedAt: r.created });

  return {
    title,
    company: r.company?.display_name || "Unknown company",
    description,
    url: r.redirect_url,
    country: country.code,
    province: canonicalRegion(area[1], country.code),
    city: area.length > 2 ? area[area.length - 1] : undefined,
    locationLabel: r.location?.display_name,
    ...(hasCoords && { location: { type: "Point", coordinates: [r.longitude, r.latitude] } }),
    remote: /\bremote\b/i.test(text),
    workModel: detectWorkModel(`${title}. ${description}`),
    contractTime: r.contract_time ?? null,
    salaryMin: r.salary_min,
    salaryMax: r.salary_max,
    category: r.category?.label,
    tags,
    terms,
    ...(termYear && { termYear }),
    postedAt: r.created ? new Date(r.created) : undefined,
    source: "adzuna",
    adzunaId: String(r.id),
    active: true,
    lastSeenAt: new Date(),
  };
}

async function main() {
  await connectDB();
  const found = new Map(); // adzunaId -> job (dedupes across searches)
  let calls = 0;

  for (const country of COUNTRIES) {
  console.log(`\n── ${country.name} ──`);
  for (const what of SEARCHES) {
    if (calls >= 220) {
      console.log("⚠️  Stopping early to stay under Adzuna's 250 calls/day limit.");
      break;
    }
    for (let page = 1; page <= PAGES_PER_SEARCH; page++) {
      let results;
      try {
        results = await searchAdzuna(country, what, page);
      } catch (err) {
        if (err.message.includes("401")) throw err; // bad keys: stop everything
        console.log(`⚠️  Skipping "${what}": ${err.message}`);
        break; // move on to the next search
      }
      calls++;
      let kept = 0;
      for (const r of results) {
        const title = r.title || "";
        if (!INTERN_WORDS.test(title) || !isAllowedTitle(title)) continue;
        if (!r.redirect_url) continue;
        found.set(String(r.id), toJob(r, country));
        kept++;
      }
      console.log(`"${what}" p${page}: ${results.length} results, ${kept} kept`);
      if (results.length < 50) break; // no more pages
      await sleep(3000);
    }
    await sleep(3000); // stay well under the rate limit
  }
  }

  const jobs = [...found.values()];
  if (jobs.length === 0) {
    console.log("No matching internships found. Try broadening SEARCHES or the filters.");
    return;
  }

  const ops = jobs.map((job) => ({
    updateOne: {
      filter: { adzunaId: job.adzunaId },
      update: { $set: job, $unset: { region: "" } }, // `region` was the old field name
      upsert: true,
    },
  }));
  const result = await Job.bulkWrite(ops);

  // Summary
  const byCountry = {};
  for (const j of jobs) byCountry[j.country] = (byCountry[j.country] || 0) + 1;
  const withTerm = jobs.filter((j) => j.terms.length).length;

  console.log(`\n✅ ${calls} API calls, ${jobs.length} unique internships`);
  console.log(`   added: ${result.upsertedCount}, updated: ${result.modifiedCount}`);
  console.log(`   with a term listed: ${withTerm} of ${jobs.length}`);
  console.log("   by country:", byCountry);
  console.log(`   total jobs in database: ${await Job.countDocuments()}`);

  // Retire listings that have closed: Adzuna jobs we haven't seen in any search for
  // RETIRE_AFTER_DAYS. (Waiting a couple of weeks means one bad day at Adzuna
  // doesn't hide everything.) Retired jobs disappear from search but stay on
  // anyone's saved list, so people don't lose their notes.
  const cutoff = new Date(Date.now() - RETIRE_AFTER_DAYS * 864e5);
  const retired = await Job.updateMany(
    {
      source: "adzuna",
      active: true,
      $or: [
        { lastSeenAt: { $lt: cutoff } },
        { lastSeenAt: { $exists: false }, postedAt: { $lt: new Date(Date.now() - MAX_DAYS_OLD * 864e5) } },
      ],
    },
    { $set: { active: false } }
  );
  console.log(`   retired ${retired.modifiedCount} listing${retired.modifiedCount === 1 ? "" : "s"} no longer on Adzuna`);
  console.log(`   showing on the site: ${await Job.countDocuments({ active: true })}`);

  // Logos: look up websites for any new companies (most accurate logos).
  // Companies without a match still get a logo automatically by name.
  if (process.env.LOGO_DEV_SECRET_KEY) {
    try {
      const { found, notFound } = await autoFindLogos({ limit: 300 });
      console.log(`\n🖼  Logos: matched ${found.length} new company website${found.length === 1 ? "" : "s"}` +
        (notFound.length ? `; ${notFound.length} will use name lookup` : ""));
    } catch (err) {
      console.log(`\n⚠️  Logo lookup skipped: ${err.message}`);
    }
  }
}

main()
  .catch((err) => {
    console.error("❌", err.message);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
