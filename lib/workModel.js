// Work model: where the intern works. Read from the posting's title + description.
//   "in-office" -> on-site / in office / in person
//   "hybrid"    -> hybrid, or mentions both remote and on-site
//   "remote"    -> remote / work from home
//   "unknown"   -> the posting doesn't say
export const WORK_MODELS = ["in-office", "hybrid", "remote"];

export function detectWorkModel(text = "") {
  const t = String(text);
  if (/\bhybrid\b/i.test(t)) return "hybrid";
  const remote = /\b(remote(ly)?|work(ing)? from home|wfh|telecommut\w*|distributed team)\b/i.test(t) &&
    !/\b(not|no)\s+(a\s+)?remote\b/i.test(t);
  const office = /\b(on-?site|in[- ]office|in[- ]person|office-based)\b/i.test(t);
  if (remote && office) return "hybrid";
  if (remote) return "remote";
  if (office) return "in-office";
  return "unknown";
}
