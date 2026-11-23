// A user account plus their saved jobs.
// Saving a job = Create, removing it = Delete, editing status/notes = Update.
import mongoose from "mongoose";

// Canadian postal code (e.g. "L2S 3A1", or just "L2S") or US ZIP code (e.g. "90210")
const POSTAL_CODE = /^([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]( ?\d[ABCEGHJ-NPRSTV-Z]\d)?|\d{5})$/i;

const savedJobSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    status: {
      type: String,
      enum: ["saved", "applied", "interviewing", "offer", "rejected"],
      default: "saved",
    },
    notes: { type: String, maxlength: 2000, default: "" },
    savedAt: { type: Date, default: Date.now },
    statusChangedAt: { type: Date, default: Date.now }, // shown in the tracker's Date column
    resume: { type: mongoose.Schema.Types.ObjectId, ref: "Resume" }, // resume used for this application
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email"],
    },
    passwordHash: { type: String, required: true },     // store a bcrypt hash, never the real password
    displayName: { type: String, trim: true, maxlength: 60 },
    postalCode: {
      type: String,
      uppercase: true,
      trim: true,
      match: [POSTAL_CODE, "Enter a postal code like L2S 3A1 or a ZIP code like 90210"],
    },
    savedJobs: [savedJobSchema],
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model("User", userSchema);
