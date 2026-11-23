// /api/auth
//   POST /api/auth/register   { email, password, displayName }
//   POST /api/auth/login      { email, password }
//   POST /api/auth/logout
//   GET  /api/auth/me         -> { user } or { user: null }
import { Router } from "express";
import User from "../models/User.js";
import {
  hashPassword,
  verifyPassword,
  setSessionCookie,
  clearSessionCookie,
  publicUser,
} from "../lib/auth.js";

const router = Router();

router.post("/register", async (req, res) => {
  const { email, password, displayName } = req.body ?? {};
  if (!email || !password) return res.status(400).json({ error: "Email and password are required" });
  if (String(password).length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  if (await User.exists({ email: cleanEmail })) {
    return res.status(409).json({ error: "An account with that email already exists. Try logging in." });
  }
  const user = await User.create({
    email: cleanEmail,
    displayName,
    passwordHash: hashPassword(String(password)),
  });
  setSessionCookie(res, user.id);
  res.status(201).json({ user: publicUser(user) });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = await User.findOne({ email: String(email || "").trim().toLowerCase() });
  if (!user || !verifyPassword(String(password || ""), user.passwordHash)) {
    return res.status(401).json({ error: "Email or password is incorrect" });
  }
  setSessionCookie(res, user.id);
  res.json({ user: publicUser(user) });
});

router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

router.get("/me", async (req, res) => {
  if (!req.userId) return res.json({ user: null });
  const user = await User.findById(req.userId);
  res.json({ user: user ? publicUser(user) : null });
});

export default router;
