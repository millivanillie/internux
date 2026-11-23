// /api/companies  (admin only), for checking and fixing company logos
//   GET  /api/companies        every company that has jobs, with its current logo
//   PUT  /api/companies        { name, domain, hideLogo }   fix a company's logo
//   POST /api/companies/auto   look up missing websites with logo.dev
import { Router } from "express";
import Job from "../models/Job.js";
import Company from "../models/Company.js";
import { requireAdmin } from "../lib/auth.js";
import { companyKey, cleanDomain, logoFor } from "../lib/logos.js";
import { autoFindLogos } from "../lib/brandSearch.js";

const router = Router();
router.use(requireAdmin);

router.get("/", async (req, res) => {
  const counts = await Job.aggregate([
    { $match: { active: true } },
    { $group: { _id: "$company", count: { $sum: 1 } } },
  ]);
  const saved = new Map((await Company.find().lean()).map((c) => [c.key, c]));

  // Merge names that only differ by "Inc." etc.
  const merged = new Map();
  for (const { _id: name, count } of counts) {
    const key = companyKey(name);
    if (!key) continue;
    const entry = merged.get(key) ?? { name, count: 0 };
    entry.count += count;
    merged.set(key, entry);
  }

  const companies = [...merged.entries()]
    .map(([key, c]) => {
      const s = saved.get(key);
      return {
        ...c,
        domain: s?.domain || "",
        hideLogo: !!s?.hideLogo,
        logoUrl: logoFor(c.name, s),
        // how the logo was found, shown to the admin
        source: s?.hideLogo ? "hidden" : s?.domain ? "website" : "name",
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  res.json({ companies });
});

router.put("/", async (req, res) => {
  const { name, domain, hideLogo } = req.body ?? {};
  const key = companyKey(name);
  if (!key) return res.status(400).json({ error: "Company name is required" });

  const company = (await Company.findOne({ key })) ?? new Company({ key, name });
  if (domain !== undefined) company.domain = cleanDomain(domain) || undefined;
  if (hideLogo !== undefined) company.hideLogo = !!hideLogo;
  await company.save();
  res.json({ company: { name: company.name, domain: company.domain || "", hideLogo: company.hideLogo } });
});

router.post("/auto", async (req, res) => {
  const result = await autoFindLogos({ limit: 40, retry: req.body?.retry === true });
  res.json(result);
});

export default router;
