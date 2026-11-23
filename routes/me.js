// /api/me  (must be logged in)
//   PATCH  /api/me                  update displayName / postalCode
//   GET    /api/me/saved            my saved jobs (with status + notes)
//   POST   /api/me/saved            save a job            { jobId }          -> CREATE
//   PATCH  /api/me/saved/:jobId     change status/notes/resume { status, notes, resume } -> UPDATE
//   DELETE /api/me/saved/:jobId     unsave a job                             -> DELETE
import { Router } from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Job from "../models/Job.js";
import Resume from "../models/Resume.js";
import { requireUser, publicUser } from "../lib/auth.js";
import { normalizePostal } from "../lib/geo.js";
import { attachLogos } from "../lib/logos.js";

const router = Router();
router.use(requireUser);

async function currentUser(req, res) {
  const user = await User.findById(req.userId);
  if (!user) res.status(401).json({ error: "Please log in again" });
  return user;
}

router.patch("/", async (req, res) => {
  const user = await currentUser(req, res);
  if (!user) return;
  const { displayName, postalCode } = req.body ?? {};
  if (displayName !== undefined) user.displayName = displayName;
  if (postalCode !== undefined) {
    // invalid codes fall through to the schema's validator, which returns a friendly error
    user.postalCode = postalCode ? normalizePostal(postalCode) ?? postalCode : undefined;
  }
  await user.save();
  res.json({ user: publicUser(user) });
});

router.get("/saved", async (req, res) => {
  const user = await User.findById(req.userId)
    .populate("savedJobs.job", "-__v")
    .populate("savedJobs.resume", "-__v -owner")
    .lean();
  if (!user) return res.status(401).json({ error: "Please log in again" });
  const saved = user.savedJobs
    .filter((s) => s.job) // skip jobs that were deleted
    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
  await attachLogos(saved.map((s) => s.job));
  res.json({ saved });
});

router.post("/saved", async (req, res) => {
  const { jobId, savedAt } = req.body ?? {};
  if (!mongoose.isValidObjectId(jobId)) return res.status(400).json({ error: "Invalid job" });
  if (!(await Job.exists({ _id: jobId }))) return res.status(404).json({ error: "Job not found" });

  const user = await currentUser(req, res);
  if (!user) return;
  if (!user.savedJobs.some((s) => String(s.job) === jobId)) {
    // savedAt is only sent by "Undo" after removing a job, to put it back as it was
    const when = savedAt && new Date(savedAt);
    const validWhen = when && !Number.isNaN(when.getTime()) && when <= new Date();
    user.savedJobs.push({ job: jobId, ...(validWhen ? { savedAt: when } : {}) });
    await user.save();
  }
  res.status(201).json({ savedJobIds: publicUser(user).savedJobIds });
});

router.patch("/saved/:jobId", async (req, res) => {
  const user = await currentUser(req, res);
  if (!user) return;
  const entry = user.savedJobs.find((s) => String(s.job) === req.params.jobId);
  if (!entry) return res.status(404).json({ error: "That job isn't in your saved list" });

  const { status, notes, resume } = req.body ?? {};
  if (status !== undefined && status !== entry.status) {
    entry.status = status; // validated against the enum on save
    entry.statusChangedAt = new Date();
  }
  if (notes !== undefined) entry.notes = String(notes);
  if (resume !== undefined) {
    if (!resume) entry.resume = undefined; // detach
    else {
      // only allow attaching one of your own resumes
      if (!mongoose.isValidObjectId(resume) || !(await Resume.exists({ _id: resume, owner: req.userId }))) {
        return res.status(400).json({ error: "Resume not found" });
      }
      entry.resume = resume;
    }
  }
  await user.save();
  res.json({ status: entry.status, notes: entry.notes, statusChangedAt: entry.statusChangedAt, resume: entry.resume ?? null });
});

router.delete("/saved/:jobId", async (req, res) => {
  const user = await currentUser(req, res);
  if (!user) return;
  user.savedJobs = user.savedJobs.filter((s) => String(s.job) !== req.params.jobId);
  await user.save();
  res.status(204).end();
});

export default router;
