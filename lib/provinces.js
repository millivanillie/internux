// Provinces/territories (Canada) and states (US), plus helpers to clean up the
// names that come from Adzuna (e.g. "Québec" -> "Quebec").
// Jobs store this in the `province` field for both countries.
export const PROVINCES = [
  "Alberta", "British Columbia", "Manitoba", "New Brunswick", "Newfoundland and Labrador",
  "Northwest Territories", "Nova Scotia", "Nunavut", "Ontario", "Prince Edward Island",
  "Quebec", "Saskatchewan", "Yukon",
];

export const STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
  "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa",
  "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota",
  "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
  "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon",
  "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah",
  "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
];

export const REGIONS = { CA: PROVINCES, US: STATES };
export const COUNTRIES = { CA: "Canada", US: "United States" };

const simplify = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove accents
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const ALIASES = {
  CA: {
    newfoundland: "Newfoundland and Labrador",
    "newfoundland labrador": "Newfoundland and Labrador",
    pei: "Prince Edward Island",
    "yukon territory": "Yukon",
    nwt: "Northwest Territories",
  },
  US: {
    "washington dc": "District of Columbia",
    "washington d c": "District of Columbia",
    dc: "District of Columbia",
    "d c": "District of Columbia",
  },
};

// Returns the official name for that country, or undefined.
export function canonicalRegion(name, country = "CA") {
  const s = simplify(name);
  if (!s || !REGIONS[country]) return undefined;
  return REGIONS[country].find((p) => simplify(p) === s) ?? ALIASES[country][s];
}

// Kept for older code: Canadian provinces only.
export const canonicalProvince = (name) => canonicalRegion(name, "CA");
