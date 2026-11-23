// Postal/ZIP code -> approximate coordinates, and distance between two points.
//
// Canada: we look up only the first 3 characters (the "FSA", e.g. "L2S"),
// which covers a neighbourhood or small town.
// US: we look up the 5-digit ZIP code.
// That's precise enough for "jobs near me" and means we never store anyone's exact address.
//
// Lookups use OpenStreetMap's free Nominatim service. Results are cached in the
// `postalcodes` collection, so each area is only ever looked up once.
import PostalCode from "../models/PostalCode.js";

const POSTAL = /^([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]) ?(\d[ABCEGHJ-NPRSTV-Z]\d)$/i;
const FSA_ONLY = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]$/i;
const ZIP = /^(\d{5})(-\d{4})?$/;

// "l2s3a1" -> "L2S 3A1", "L2S" -> "L2S", "90210-1234" -> "90210". Returns null if invalid.
export function normalizePostal(input) {
  const s = String(input || "").trim().toUpperCase();
  const full = s.match(POSTAL);
  if (full) return `${full[1]} ${full[2]}`;
  if (FSA_ONLY.test(s)) return s;
  const zip = s.match(ZIP);
  if (zip) return zip[1];
  return null;
}

const isZip = (code) => /^\d{5}$/.test(code);

async function nominatim(postalcode, country) {
  const params = new URLSearchParams({ postalcode, countrycodes: country, format: "json", limit: "1" });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { "User-Agent": "ix-job-board/1.0 (student class project)" },
  });
  if (!res.ok) return null;
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon), label: hit.display_name } : null;
}

// Returns { fsa, lat, lng, label } or null if the code can't be found.
// (`fsa` is the cached area code: "L2S" for Canada, "90210" for the US.)
export async function geocodePostal(code) {
  const normalized = normalizePostal(code);
  if (!normalized) return null;
  const zip = isZip(normalized);
  const fsa = zip ? normalized : normalized.slice(0, 3);

  const cached = await PostalCode.findOne({ fsa }).lean();
  if (cached) return { fsa, lat: cached.lat, lng: cached.lng, label: cached.label };

  let hit = null;
  try {
    hit = zip
      ? await nominatim(fsa, "us")
      : (await nominatim(fsa, "ca")) || (normalized.length > 3 ? await nominatim(normalized, "ca") : null);
  } catch {
    return null;
  }
  if (!hit) return null;

  await PostalCode.updateOne({ fsa }, { $set: { fsa, ...hit } }, { upsert: true });
  return { fsa, ...hit };
}

// Great-circle distance in km between two { lat, lng } points.
export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
