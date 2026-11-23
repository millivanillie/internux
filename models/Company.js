// One record per company, used for logos.
// Logos appear automatically by company name. This record stores anything more
// precise: the company's website (found automatically or entered by the admin),
// or a "hide logo" flag if the automatic match was wrong.
import mongoose from "mongoose";

const companySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },    // lowercased name, used for matching
    name: { type: String, required: true, trim: true },     // display name
    domain: {
      type: String,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter just the website domain, like shopify.com"],
    },
    autoSearchedAt: Date, // when the automatic website search last looked this company up
    hideLogo: { type: Boolean, default: false }, // admin ticked "Hide logo" (wrong match)
  },
  { timestamps: true }
);

export default mongoose.models.Company || mongoose.model("Company", companySchema);
