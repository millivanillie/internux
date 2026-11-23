// Run with: npm run test-db
// Confirms your MONGODB_URI works and creates the collections + indexes.
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../lib/db.js";
import Job from "../models/Job.js";
import User from "../models/User.js";
import Resume from "../models/Resume.js";
import Company from "../models/Company.js";
import PostalCode from "../models/PostalCode.js";

try {
  await connectDB();
  console.log(`✅ Connected to database "${mongoose.connection.name}"`);
  // Creates each collection (if it doesn't exist yet) and its indexes
  for (const Model of [Job, User, Resume, Company, PostalCode]) {
    await Model.createCollection().catch(() => {}); // already exists: fine
    await Model.syncIndexes();
  }
  console.log("✅ Collections and indexes are ready: jobs, users, resumes, companies, postalcodes");
  console.log(`   jobs: ${await Job.countDocuments()} · users: ${await User.countDocuments()} · resumes: ${await Resume.countDocuments()}`);
} catch (err) {
  console.error("❌ Could not connect:", err.message);
  console.error("   Check: password in the URI, Network Access allows 0.0.0.0/0, cluster is running.");
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
