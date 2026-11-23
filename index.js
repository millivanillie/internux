// Entry point. Vercel detects this Express app automatically (export default app).
// Locally, `npm run dev` starts it at http://localhost:3000
import "dotenv/config";
import path from "node:path";
import express from "express";
import { connectDB } from "./lib/db.js";
import { loadUser } from "./lib/auth.js";
import jobsRouter from "./routes/jobs.js";
import authRouter from "./routes/auth.js";
import meRouter from "./routes/me.js";
import companiesRouter from "./routes/companies.js";
import resumesRouter from "./routes/resumes.js";

const app = express();

// Locally, serve the website files from /public.
// (On Vercel this line is ignored: Vercel serves /public from its CDN automatically.)
app.use(express.static("public"));

app.use(express.json({ limit: "100kb" }));

// Every /api request: make sure the database is connected, then read the login cookie.
app.use("/api", async (req, res, next) => {
  await connectDB();
  next();
});
app.use("/api", loadUser);

app.use("/api/jobs", jobsRouter);
app.use("/api/auth", authRouter);
app.use("/api/me", meRouter);
app.use("/api/companies", companiesRouter);
app.use("/api/resumes", resumesRouter);

app.get("/", (req, res) => res.redirect("/index.html"));

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// Any other page that doesn't exist gets the branded 404 page.
// If the file isn't bundled with the server (possible on Vercel), send people to it instead.
app.use((req, res) => {
  res.status(404).sendFile(path.join(process.cwd(), "public", "404.html"), (err) => {
    if (err && !res.headersSent) res.redirect(302, "/404.html");
  });
});

// Turn errors into friendly JSON messages for the frontend.
app.use((err, req, res, next) => {
  if (err.name === "ValidationError") {
    return res.status(400).json({ error: Object.values(err.errors).map((e) => e.message).join(" ") });
  }
  if (err.name === "CastError") return res.status(400).json({ error: "Invalid value" });
  if (err.code === 11000) return res.status(409).json({ error: "That already exists" });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

export default app;

if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  // Express 5 passes an error to this callback if the server can't start
  app.listen(port, (err) => {
    if (err) {
      if (err.code === "EADDRINUSE") {
        console.error(`❌ Port ${port} is already in use. Another copy of the site is probably still running.`);
        console.error(`   Stop it with Ctrl+C in that terminal, or run:  lsof -ti :${port} | xargs kill`);
      } else {
        console.error("❌ Server could not start:", err.message);
      }
      process.exit(1);
    }
    console.log(`InternUX running at http://localhost:${port}`);
  });
}
