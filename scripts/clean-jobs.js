// Run with: npm run clean-jobs
// Removes jobs already in the database that aren't UX, UI, graphic or product
// design roles (and engineering roles), and takes them out of anyone's saved jobs.
// Jobs you added yourself on the admin page are kept. Doesn't use any Adzuna API calls.
import "dotenv/config";
import { connectDB, disconnectDB } from "../lib/db.js";
import Job from "../models/Job.js";
import User from "../models/User.js";
import { isAllowedTitle } from "../lib/jobFilters.js";
import { detectTerms } from "../lib/terms.js";

try {
  await connectDB();
  const all = await Job.find({ source: "adzuna" }).select("_id title company").lean();
  const doomed = all.filter((j) => !isAllowedTitle(j.title));
  if (!doomed.length) {
    console.log("✅ Every job is a UX, UI, graphic or product design role. Nothing to remove.");
  } else {
    for (const j of doomed) console.log(`🗑  ${j.title} · ${j.company}`);
    const ids = doomed.map((j) => j._id);
    await Job.deleteMany({ _id: { $in: ids } });
    await User.updateMany({}, { $pull: { savedJobs: { job: { $in: ids } } } });
    console.log(`\n✅ Removed ${ids.length} job${ids.length === 1 ? "" : "s"}. Total left: ${await Job.countDocuments()}`);
  }

  // Re-read the term for every Adzuna job, so new terms (like Spring) show up
  // on jobs that were saved before we could detect them.
  const adzuna = await Job.find({ source: "adzuna" }).select("title description terms termYear postedAt createdAt");
  let retagged = 0;
  for (const job of adzuna) {
    const { terms, termYear } = detectTerms(`${job.title}. ${job.description}`, { postedAt: job.postedAt || job.createdAt });
    if (terms.join() === job.terms.join() && termYear === job.termYear) continue;
    job.terms = terms;
    job.termYear = termYear;
    await job.save();
    retagged++;
  }
  console.log(`✅ Checked terms on ${adzuna.length} jobs, updated ${retagged}.`);
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
