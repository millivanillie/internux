// /api/jobs
//   GET    /api/jobs            list jobs
//          ?q= &country=CA|US &province= &city= &term=summer,fall &workModel=remote,hybrid
//          &remote=true &tag= &source= &near=POSTAL_OR_ZIP
//   GET    /api/jobs/locations  countries > provinces/states > cities (with job counts)
//   GET    /api/jobs/:id        one job
//   POST   /api/jobs            add a job       (admin)
//   PUT    /api/jobs/:id        edit a job      (admin)
//   DELETE /api/jobs/:id        delete a job    (admin)
import { Router } from "express";
import mongoose from "mongoose";
import Job from "../models/Job.js";
import User from "../models/User.js";
import { requireAdmin } from "../lib/auth.js";
import { normalizePostal, geocodePostal, distanceKm } from "../lib/geo.js";
import { canonicalRegion, COUNTRIES } from "../lib/provinces.js";
import { TERMS, fillMissingTerms } from "../lib/terms.js";
import { WORK_MODELS } from "../lib/workModel.js";
import { attachLogos } from "../lib/logos.js";
import { ALLOWED_TITLE_FILTER } from "../lib/jobFilters.js";

const router = Router();
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

// ----- READ -----
router.get("/", async (req, res) => {
  const { q, country, province, city, term, workModel, remote, tag, source, near } = req.query;
  const filter = { active: true };
  const and = [];

  if (q) {
    const rx = new RegExp(escapeRegex(String(q).slice(0, 100)), "i");
    and.push({ $or: [{ title: rx }, { company: rx }, { description: rx }] });
  }
  if (country) {
    if (!COUNTRIES[country]) throw badRequest("Country must be CA or US");
    // older jobs saved before the country field existed are Canadian
    and.push(country === "CA" ? { $or: [{ country: "CA" }, { country: { $exists: false } }] } : { country });
  }
  if (province) filter.province = canonicalRegion(province, country || "CA") ?? canonicalRegion(province, "US") ?? String(province);
  if (city) filter.city = new RegExp(`^${escapeRegex(city)}$`, "i");
  const list = (v) => String(v || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const terms = list(term);
  if (terms.length) {
    if (!terms.every((t) => TERMS.includes(t))) throw badRequest("Term must be winter, spring, summer or fall");
    // Jobs for those terms, plus jobs that don't list a term (the page shows these separately)
    and.push({ $or: [{ terms: { $in: terms } }, { terms: { $size: 0 } }, { terms: { $exists: false } }] });
  }
  const models = list(workModel);
  if (models.length) {
    if (!models.every((m) => WORK_MODELS.includes(m))) throw badRequest("Work model must be in-office, hybrid or remote");
    // older jobs saved before workModel existed only have the `remote` flag
    and.push({ $or: [{ workModel: { $in: models } }, ...(models.includes("remote") ? [{ remote: true, workModel: { $in: [null, "unknown"] } }] : [])] });
  }
  and.push(ALLOWED_TITLE_FILTER); // only UX, UI, graphic and product design roles
  if (and.length) filter.$and = and;
  if (remote === "true") filter.remote = true;
  if (tag) filter.tags = String(tag).toLowerCase();
  if (source) filter.source = String(source);

  let jobs = await Job.find(filter).sort({ postedAt: -1, createdAt: -1 }).limit(300).select("-__v").lean();
  await healTerms(jobs);
  let origin = null;

  if (near) {
    const code = normalizePostal(near);
    if (!code) throw badRequest("Enter a postal code like L2S 3A1 or a ZIP code like 90210");
    origin = await geocodePostal(code);
    if (!origin) {
      return res.status(422).json({ error: "We couldn't find that postal or ZIP code. Try a nearby one." });
    }
    jobs = jobs
      .map((job) => {
        const c = job.location?.coordinates;
        const d = c?.length === 2 ? distanceKm(origin, { lat: c[1], lng: c[0] }) : null;
        return { ...job, distanceKm: d == null ? null : Math.round(d) };
      })
      // nearest first; jobs with no known location go last
      .sort((a, b) => {
        if (a.distanceKm == null) return b.distanceKm == null ? 0 : 1;
        if (b.distanceKm == null) return -1;
        return a.distanceKm - b.distanceKm;
      });
  }

  for (const job of jobs) if (!job.workModel || job.workModel === "unknown") job.workModel = job.remote ? "remote" : "unknown";
  await attachLogos(jobs);
  res.json({ count: jobs.length, origin: origin && { fsa: origin.fsa }, jobs });
});

// { countries: { CA: { count, regions: { "Ontario": { count, cities: [{ name, count }] } } }, US: {...} } }
router.get("/locations", async (req, res) => {
  const rows = await Job.aggregate([
    { $match: { active: true, ...ALLOWED_TITLE_FILTER } },
    {
      $group: {
        _id: { country: { $ifNull: ["$country", "CA"] }, province: "$province", city: "$city" },
        count: { $sum: 1 },
      },
    },
  ]);
  const countries = { CA: { count: 0, regions: {} }, US: { count: 0, regions: {} } };
  for (const { _id, count } of rows) {
    const c = countries[_id.country];
    if (!c) continue;
    c.count += count;
    if (!_id.province) continue;
    const r = (c.regions[_id.province] ??= { count: 0, cities: [] });
    r.count += count;
    if (_id.city) r.cities.push({ name: _id.city, count });
  }
  for (const c of Object.values(countries))
    for (const r of Object.values(c.regions)) r.cities.sort((a, b) => a.name.localeCompare(b.name));
  res.json({ countries });
});

// Jobs saved before we could spot a term (like Spring) or work out its year get
// fixed the first time anyone views them, and the fix is saved to the database
// so the Work Term filter finds them from then on.
async function healTerms(jobs) {
  const ops = [];
  for (const job of jobs) {
    if (fillMissingTerms(job)) {
      ops.push({ updateOne: { filter: { _id: job._id }, update: { $set: { terms: job.terms, termYear: job.termYear } } } });
    }
  }
  if (ops.length) await Job.bulkWrite(ops).catch((err) => console.error("Couldn't save term fixes:", err.message));
}

router.get("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Job not found" });
  const job = await Job.findById(req.params.id).select("-__v").lean();
  if (!job) return res.status(404).json({ error: "Job not found" });
  await healTerms([job]);
  if (!job.workModel || job.workModel === "unknown") job.workModel = job.remote ? "remote" : "unknown";
  await attachLogos([job]);
  res.json({ job });
});

// ----- CREATE / UPDATE / DELETE (admin only) -----
async function jobFromBody(body = {}) {
  const url = String(body.url || "").trim();
  if (url && !/^https?:\/\//i.test(url)) throw badRequest("The link must start with http:// or https://");
  const country = body.country === "US" ? "US" : "CA";
  if (body.province && !canonicalRegion(body.province, country)) {
    throw badRequest(country === "US" ? "Please choose a state" : "Please choose a province or territory");
  }

  const data = {
    title: body.title,
    company: body.company,
    description: body.description || "",
    url,
    city: body.city || undefined,
    country,
    province: body.province ? canonicalRegion(body.province, country) : undefined,
    terms: (Array.isArray(body.terms) ? body.terms : String(body.terms || "").split(","))
      .map((t) => String(t).trim().toLowerCase())
      .filter((t) => TERMS.includes(t)),
    termYear: body.termYear ? Number(body.termYear) : undefined,
    workModel: WORK_MODELS.includes(body.workModel) ? body.workModel : "unknown",
    remote: body.workModel === "remote" || body.remote === true || body.remote === "true",
    tags: (Array.isArray(body.tags) ? body.tags : String(body.tags || "").split(","))
      .map((t) => String(t).trim().toLowerCase())
      .filter(Boolean),
    postedAt: body.postedAt ? new Date(body.postedAt) : new Date(),
    active: body.active !== false && body.active !== "false",
  };

  if (body.postalCode) {
    const code = normalizePostal(body.postalCode);
    if (!code) throw badRequest("Enter a postal code like L2S 3A1 or a ZIP code like 90210");
    const point = await geocodePostal(code);
    if (point) data.location = { type: "Point", coordinates: [point.lng, point.lat] };
  }
  return data;
}

router.post("/", requireAdmin, async (req, res) => {
  const job = await Job.create({ ...(await jobFromBody(req.body)), source: "manual" });
  res.status(201).json({ job });
});

router.put("/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Job not found" });
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found" });
  job.set(await jobFromBody(req.body));
  await job.save();
  res.json({ job });
});

router.delete("/:id", requireAdmin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Job not found" });
  await Job.deleteOne({ _id: req.params.id });
  // Also remove it from everyone's saved list
  await User.updateMany({}, { $pull: { savedJobs: { job: req.params.id } } });
  res.status(204).end();
});

export default router;
