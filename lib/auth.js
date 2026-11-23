// Accounts and login sessions, using only Node's built-in crypto module.
// - Passwords are hashed with scrypt + a random salt (the real password is never stored).
// - After login, the browser gets an httpOnly cookie holding a signed token with the user's id.
import crypto from "node:crypto";
import User from "../models/User.js";

const COOKIE = "session";
const MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.VERCEL) throw new Error("Missing SESSION_SECRET environment variable");
  return s || "dev-only-secret-change-me";
}

// ---------- Passwords ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored = "") {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const real = Buffer.from(hash, "hex");
  return real.length === test.length && crypto.timingSafeEqual(test, real);
}

// ---------- Signed tokens ----------
const sign = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

export function createToken(userId) {
  const payload = Buffer.from(
    JSON.stringify({ id: String(userId), exp: Date.now() + MAX_AGE_SEC * 1000 })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readToken(token) {
  try {
    const [payload, sig] = String(token || "").split(".");
    if (!payload || !sig) return null;
    const expected = sign(payload);
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.exp > Date.now() ? data.id : null;
  } catch {
    return null;
  }
}

// ---------- Cookies ----------
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const secureFlag = () => (process.env.VERCEL ? "; Secure" : "");

export function setSessionCookie(res, userId) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${createToken(userId)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${MAX_AGE_SEC}${secureFlag()}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag()}`);
}

// ---------- Middleware ----------
export function loadUser(req, res, next) {
  req.userId = readToken(parseCookies(req)[COOKIE]);
  next();
}

export function requireUser(req, res, next) {
  if (!req.userId) return res.status(401).json({ error: "Please log in first" });
  next();
}

export const isAdminEmail = (email = "") =>
  !!process.env.ADMIN_EMAIL && email.toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase();

export async function requireAdmin(req, res, next) {
  if (!req.userId) return res.status(401).json({ error: "Please log in first" });
  const user = await User.findById(req.userId).select("email");
  if (!user || !isAdminEmail(user.email)) return res.status(403).json({ error: "Admins only" });
  next();
}

// What the frontend is allowed to see about a user (never the password hash).
export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName || "",
    postalCode: user.postalCode || "",
    isAdmin: isAdminEmail(user.email),
    savedJobIds: user.savedJobs.map((s) => String(s.job)),
  };
}
