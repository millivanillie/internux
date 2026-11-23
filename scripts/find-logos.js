// Run with: npm run find-logos            (companies not searched before)
//       or: npm run find-logos -- --retry (also retry ones that weren't found last time)
// Same as the "Find logos automatically" button on the Admin page, but with no 40-company limit.
import "dotenv/config";
import { connectDB, disconnectDB } from "../lib/db.js";
import { autoFindLogos } from "../lib/brandSearch.js";

try {
  await connectDB();
  const { found, notFound } = await autoFindLogos({ limit: 1000, retry: process.argv.includes("--retry") });
  for (const f of found) console.log(`✅ ${f.name} → ${f.domain}`);
  for (const n of notFound) console.log(`·  ${n}: no confident match (add it by hand in Admin)`);
  console.log(`\nFound ${found.length}, not found ${notFound.length}.`);
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
