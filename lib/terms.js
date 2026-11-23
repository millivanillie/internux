// Work out which term (winter / spring / summer / fall) an internship or co-op is for,
// by reading its title and description.
//
// Canadian co-op terms usually run:
//   Winter = January–April, Summer = May–August, Fall = September–December
// Some schools and US companies also call a term "Spring", so we tag that when
// the posting says it in words ("Spring 2027"). Months alone never mean Spring.
//
// We only tag a term when the posting clearly says so (e.g. "Summer 2027",
// "Fall co-op", "May 2027 start", "Jan–Apr"). If it doesn't, terms = [] and the
// site shows "Term not listed". We never guess.

export const TERMS = ["winter", "spring", "summer", "fall"];

const MONTH_TERM = {
  jan: "winter", feb: "winter", mar: "winter", apr: "winter",
  may: "summer", jun: "summer", jul: "summer", aug: "summer",
  sep: "fall", oct: "fall", nov: "fall", dec: "fall",
};
const MONTH =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const YEAR = "(20\\d\\d)";
const AFTER_SEASON = "(?:\\s*(?:term|semester|session|co-?op|intern(?:ship)?|placement|work term|20\\d\\d))";

const monthToTerm = (m) => MONTH_TERM[m.toLowerCase().slice(0, 3)];

// When a posting names the term but not the year ("Summer internship"), we work
// the year out from when it was posted: it's the next time that term starts.
// Posted Nov 2026 -> Summer 2027. Posted Feb 2027 -> Summer 2027, Fall 2027.
const TERM_START_MONTH = { winter: 1, spring: 3, summer: 5, fall: 9 };

export function guessTermYear(terms = [], postedAt) {
  const posted = postedAt ? new Date(postedAt) : null;
  if (!terms.length || !posted || Number.isNaN(posted.getTime())) return undefined;
  const month = posted.getUTCMonth() + 1;
  const year = posted.getUTCFullYear();
  return Math.min(...terms.map((t) => (TERM_START_MONTH[t] > month ? year : year + 1)));
}

export function detectTerms(text = "", { postedAt } = {}) {
  const t = String(text);
  const terms = new Set();
  const years = [];

  // 1. Season words: "Summer 2027", "Winter term", "Fall co-op", "Spring 2027".
  //    "fall" and "spring" are also everyday words, so lowercase ones only count if a
  //    term-ish word or a year follows it.
  const seasonRx = new RegExp(`\\b(winter|spring|summer|fall|autumn)\\b(${AFTER_SEASON})?(?:\\s*${YEAR})?`, "gi");
  for (const m of t.matchAll(seasonRx)) {
    const word = m[1];
    const isFall = /^(fall|autumn)$/i.test(word);
    const isEverydayWord = isFall || /^spring$/i.test(word);
    if (isEverydayWord && word[0] === word[0].toLowerCase() && !m[2]) continue;
    terms.add(isFall ? "fall" : word.toLowerCase());
    const y = m[0].match(/20\d\d/);
    if (y) years.push(Number(y[0]));
  }

  // 1b. French (Quebec postings): "hiver 2027", "stage d'été", "automne".
  //     "été" also means "been" ("a été"), so it only counts with a year or after "d'".
  const frRx = /(?<!\p{L})(d['’]\s*)?(hiver|printemps|été|automne)(?!\p{L})(?:\s*(20\d\d))?/giu;
  for (const m of t.matchAll(frRx)) {
    const word = m[2].toLowerCase();
    if (word === "été" && !m[1] && !m[3]) continue;
    terms.add({ hiver: "winter", printemps: "spring", "été": "summer", automne: "fall" }[word]);
    if (m[3]) years.push(Number(m[3]));
  }

  // 2. Month + year: "May 2027", "January 2027 start"
  for (const m of t.matchAll(new RegExp(`\\b${MONTH}\\.?,?\\s+${YEAR}\\b`, "gi"))) {
    terms.add(monthToTerm(m[1]));
    years.push(Number(m[2]));
  }

  // 3. Month ranges: "May–August", "Jan - Apr", "September to December"
  for (const m of t.matchAll(new RegExp(`\\b${MONTH}\\.?\\s*(?:-|–|—|to|through)\\s*${MONTH}\\b`, "gi"))) {
    terms.add(monthToTerm(m[1]));
    terms.add(monthToTerm(m[2]));
  }

  const ordered = TERMS.filter((x) => terms.has(x));
  const termYear = years.length ? Math.min(...years) : guessTermYear(ordered, postedAt);
  return { terms: ordered, termYear };
}

// Fill in a job's term and year if they're missing, without overwriting ones
// that are already set (e.g. by an admin). Returns true if anything changed.
export function fillMissingTerms(job) {
  const found = detectTerms(`${job.title || ""}. ${job.description || ""}`, { postedAt: job.postedAt || job.createdAt });
  let changed = false;
  if (!job.terms?.length && found.terms.length) { job.terms = found.terms; changed = true; }
  if (job.terms?.length && !job.termYear) {
    const year = found.terms.length && found.termYear ? found.termYear : guessTermYear(job.terms, job.postedAt || job.createdAt);
    if (year) { job.termYear = year; changed = true; }
  }
  return changed;
}

// "Summer 2027", "Winter + Summer", or "" if unknown.
export function termLabel(terms = [], termYear) {
  if (!terms.length) return "";
  const names = terms.map((x) => x[0].toUpperCase() + x.slice(1)).join(" + ");
  return termYear ? `${names} ${termYear}` : names;
}
