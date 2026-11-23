// A single internship listing (Canada or the US). Listings come from Adzuna (seed script)
// or are added by hand through an admin form (source: "manual").
import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    company: { type: String, default: "Unknown company", trim: true },
    description: { type: String, default: "" },          // Adzuna only gives a short snippet
    url: { type: String, required: true },               // link to apply / full posting

    // Location
    city: { type: String, trim: true },                  // e.g. "Toronto"
    country: { type: String, enum: ["CA", "US"], default: "CA" },
    province: { type: String, trim: true },              // province (CA) or state (US), e.g. "Ontario", "California"
    locationLabel: { type: String },                     // Adzuna's display text, e.g. "Toronto, Ontario"
    // GeoJSON point used for "near my postal code" searches.
    // IMPORTANT: GeoJSON order is [longitude, latitude].
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number], default: undefined },
    },
    remote: { type: Boolean, default: false },
    // In-office / hybrid / remote, read from the posting ("unknown" if it doesn't say)
    workModel: { type: String, enum: ["in-office", "hybrid", "remote", "unknown"], default: "unknown" },

    // Details
    contractTime: { type: String, enum: ["full_time", "part_time", null], default: null },
    salaryMin: Number,
    salaryMax: Number,
    category: String,
    tags: [String],                                      // e.g. ["ux", "research", "co-op"]
    // Which term the internship/co-op is for. Empty array = posting doesn't say.
    terms: [{ type: String, enum: ["winter", "spring", "summer", "fall"] }],
    termYear: { type: Number, min: 2020, max: 2100 },
    postedAt: Date,

    // Where it came from
    source: { type: String, enum: ["adzuna", "manual"], required: true },
    adzunaId: { type: String, unique: true, sparse: true }, // prevents duplicates when re-seeding
    active: { type: Boolean, default: true },            // set false when a posting expires
    lastSeenAt: Date,                                    // last time the daily import found it on Adzuna
  },
  { timestamps: true }                                   // adds createdAt / updatedAt
);

// Enables $near / $geoNear queries. Jobs without coordinates are simply skipped.
jobSchema.index({ location: "2dsphere" });
jobSchema.index({ country: 1, province: 1, city: 1, postedAt: -1 });
jobSchema.index({ terms: 1 });
// Keyword search box
jobSchema.index({ title: "text", company: "text", description: "text" });

export default mongoose.models.Job || mongoose.model("Job", jobSchema);
