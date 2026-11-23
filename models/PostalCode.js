// Cache of postal-code areas (first 3 characters) -> coordinates.
import mongoose from "mongoose";

const postalCodeSchema = new mongoose.Schema(
  {
    fsa: { type: String, required: true, unique: true, uppercase: true }, // e.g. "L2S"
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    label: String,
  },
  { timestamps: true }
);

export default mongoose.models.PostalCode || mongoose.model("PostalCode", postalCodeSchema);
