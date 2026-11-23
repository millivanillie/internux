// A resume a user builds on the site. Each user can keep several
// (e.g. one tailored to each job) and attach one to a saved job.
import mongoose from "mongoose";

const str = (max) => ({ type: String, trim: true, maxlength: max, default: "" });

const experienceSchema = new mongoose.Schema(
  {
    role: str(100),
    company: str(100),
    start: str(30),        // free text so "2023", "May 2024" or "Present" all work
    end: str(30),
    bullets: { type: [str(300)], validate: [(a) => a.length <= 8, "Up to 8 bullet points per role"] },
  },
  { _id: false }
);

const educationSchema = new mongoose.Schema(
  {
    credential: str(120),  // e.g. "Honours Bachelor of Interaction Design"
    school: str(120),
    start: str(30),
    end: str(30),
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    name: str(100),        // e.g. "Hiking App Redesign"
    link: str(160),        // optional: case study or prototype link
    start: str(30),
    end: str(30),
    bullets: { type: [str(300)], validate: [(a) => a.length <= 8, "Up to 8 bullet points per project"] },
  },
  { _id: false }
);

const volunteerSchema = new mongoose.Schema(
  {
    role: str(100),
    organization: str(100),
    start: str(30),
    end: str(30),
    bullets: { type: [str(300)], validate: [(a) => a.length <= 8, "Up to 8 bullet points per role"] },
  },
  { _id: false }
);

// Look & feel options (kept in sync with public/js/resume-render.js)
export const LAYOUTS = ["classic", "modern", "minimal", "labels"];
export const FONTS = [
  "Manrope", "Inter", "DM Sans", "Work Sans", "Lato", "Open Sans", "Roboto", "Source Sans 3",
  "IBM Plex Sans", "Poppins", "Montserrat", "Space Grotesk",
  "Merriweather", "Lora", "Libre Baskerville", "EB Garamond", "Playfair Display", "Source Serif 4",
];

const designSchema = new mongoose.Schema(
  {
    layout: { type: String, enum: LAYOUTS, default: "classic" },
    headingFont: { type: String, enum: FONTS, default: "Manrope" },
    bodyFont: { type: String, enum: FONTS, default: "Manrope" },
    fontSize: { type: Number, min: 12, max: 16, default: 14 }, // px on an 8.5in-wide page (14px = 10.5pt)
    accent: { type: String, match: [/^#[0-9a-f]{6}$/i, "Accent must be a colour like #002e32"], default: "#002e32" },
  },
  { _id: false }
);

// The sections a user can drag into any order
export const SECTIONS = ["profile", "experience", "projects", "volunteer", "education", "skills"];

const resumeSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: [true, "Give your resume a name"], trim: true, maxlength: 80 },
    // Optional: the saved job this version is tailored for
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },

    name: str(80),
    headline: str(80),     // e.g. "Interaction Designer"
    email: {
      type: String, trim: true, lowercase: true, maxlength: 120, default: "",
      match: [/^$|^\S+@\S+\.\S+$/, "Please enter a valid email"],
    },
    phone: str(30),
    location: str(80),
    website: str(120),
    profile: str(600),

    experience: { type: [experienceSchema], validate: [(a) => a.length <= 10, "Up to 10 roles"] },
    education: { type: [educationSchema], validate: [(a) => a.length <= 6, "Up to 6 education entries"] },
    skills: { type: [str(40)], validate: [(a) => a.length <= 30, "Up to 30 skills"] },
    projects: { type: [projectSchema], validate: [(a) => a.length <= 8, "Up to 8 projects"] },
    volunteer: { type: [volunteerSchema], validate: [(a) => a.length <= 8, "Up to 8 volunteer roles"] },
    // Order the sections appear in (drag-and-drop in the builder)
    sectionOrder: { type: [{ type: String, enum: SECTIONS }], default: () => [...SECTIONS] },
    design: { type: designSchema, default: () => ({}) },
  },
  { timestamps: true } // createdAt = "Date Created" on the Resumes page
);

export default mongoose.models.Resume || mongoose.model("Resume", resumeSchema);
