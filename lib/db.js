// Connects to MongoDB Atlas once and reuses the connection.
// On Vercel, each API request may start a fresh serverless function, so we
// cache the connection on `globalThis` to avoid opening a new one every time.
import mongoose from "mongoose";

const uri = process.env.MONGODB_URI;

let cached = globalThis._mongoose;
if (!cached) cached = globalThis._mongoose = { conn: null, promise: null };

export async function connectDB() {
  if (!uri) throw new Error("Missing MONGODB_URI. Add it to .env (locally) or Vercel's Environment Variables.");
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  cached.conn = null;
  cached.promise = null;
}
