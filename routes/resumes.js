// /api/resumes  (must be logged in; you only ever see your own resumes)
//   GET    /api/resumes            list my resumes                         -> READ
//   GET    /api/resumes/:id        one resume                              -> READ
//   POST   /api/resumes            create a resume                         -> CREATE
//   PUT    /api/resumes/:id        replace a resume's contents (builder)   -> UPDATE
//   POST   /api/resumes/:id/copy   duplicate a resume                      -> CREATE
//   DELETE /api/resumes/:id        delete (also unlinks it from saved jobs)-> DELETE
import { Router } from "express";
import mongoose from "mongoose";
import Resume, { SECTIONS, LAYOUTS, FONTS } from "../models/Resume.js";
import User from "../models/User.js";
import { requireUser } from "../lib/auth.js";

const router = Router();
router.use(requireUser);

// Only copy the fields a user is allowed to set (never `owner`).
const cleanList = (v) => (Array.isArray(v) ? v : []);
const cleanBullets = (v) => cleanList(v).map(String).map((x) => x.trim()).filter(Boolean);
// Known sections in the order sent, then any missing ones at the end
const cleanOrder = (v) => {
  const order = [...new Set(cleanList(v).filter((s) => SECTIONS.includes(s)))];
  return [...order, ...SECTIONS.filter((s) => !order.includes(s))];
};
// Unknown values fall back to the defaults instead of failing the save
function cleanDesign(d = {}) {
  const size = Number(d?.fontSize);
  return {
    layout: LAYOUTS.includes(d?.layout) ? d.layout : "classic",
    headingFont: FONTS.includes(d?.headingFont) ? d.headingFont : "Manrope",
    bodyFont: FONTS.includes(d?.bodyFont) ? d.bodyFont : "Manrope",
    fontSize: Number.isFinite(size) ? Math.min(16, Math.max(12, size)) : 14,
    accent: /^#[0-9a-f]{6}$/i.test(d?.accent) ? d.accent.toLowerCase() : "#002e32",
  };
}

function resumeFromBody(b = {}) {
  return {
    title: b.title,
    job: mongoose.isValidObjectId(b.job) ? b.job : undefined,
    name: b.name ?? "",
    headline: b.headline ?? "",
    email: b.email ?? "",
    phone: b.phone ?? "",
    location: b.location ?? "",
    website: b.website ?? "",
    profile: b.profile ?? "",
    experience: cleanList(b.experience).map((e) => ({
      role: e?.role ?? "",
      company: e?.company ?? "",
      start: e?.start ?? "",
      end: e?.end ?? "",
      bullets: cleanBullets(e?.bullets),
    })),
    projects: cleanList(b.projects).map((p) => ({
      name: p?.name ?? "",
      link: p?.link ?? "",
      start: p?.start ?? "",
      end: p?.end ?? "",
      bullets: cleanBullets(p?.bullets),
    })),
    volunteer: cleanList(b.volunteer).map((v) => ({
      role: v?.role ?? "",
      organization: v?.organization ?? "",
      start: v?.start ?? "",
      end: v?.end ?? "",
      bullets: cleanBullets(v?.bullets),
    })),
    sectionOrder: cleanOrder(b.sectionOrder),
    design: cleanDesign(b.design),
    education: cleanList(b.education).map((e) => ({
      credential: e?.credential ?? "",
      school: e?.school ?? "",
      start: e?.start ?? "",
      end: e?.end ?? "",
    })),
    skills: cleanList(b.skills).map(String).map((s) => s.trim()).filter(Boolean),
  };
}

async function findMine(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ error: "Resume not found" });
    return null;
  }
  const resume = await Resume.findOne({ _id: req.params.id, owner: req.userId });
  if (!resume) res.status(404).json({ error: "Resume not found" });
  return resume;
}

router.get("/", async (req, res) => {
  const resumes = await Resume.find({ owner: req.userId })
    .sort({ updatedAt: -1 })
    .populate("job", "title company")
    .select("-__v")
    .lean();
  res.json({ resumes });
});

router.get("/:id", async (req, res) => {
  const resume = await findMine(req, res);
  if (!resume) return;
  await resume.populate("job", "title company description tags url");
  res.json({ resume });
});

router.post("/", async (req, res) => {
  const resume = await Resume.create({ ...resumeFromBody(req.body), owner: req.userId });
  res.status(201).json({ resume });
});

router.put("/:id", async (req, res) => {
  const resume = await findMine(req, res);
  if (!resume) return;
  const data = resumeFromBody(req.body);
  if (!data.job) resume.job = undefined;
  resume.set(data);
  await resume.save();
  res.json({ resume });
});

router.post("/:id/copy", async (req, res) => {
  const original = await findMine(req, res);
  if (!original) return;
  const { _id, createdAt, updatedAt, __v, ...rest } = original.toObject();
  const copy = await Resume.create({ ...rest, title: `Copy of ${original.title}`.slice(0, 80) });
  res.status(201).json({ resume: copy });
});

router.delete("/:id", async (req, res) => {
  const resume = await findMine(req, res);
  if (!resume) return;
  await resume.deleteOne();
  // Unlink it from any saved jobs it was attached to
  await User.updateOne(
    { _id: req.userId },
    { $unset: { "savedJobs.$[s].resume": "" } },
    { arrayFilters: [{ "s.resume": resume._id }] }
  );
  res.status(204).end();
});

export default router;
