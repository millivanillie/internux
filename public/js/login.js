// Log in / create account (one form that switches modes).
import { api, renderNav } from "./common.js";

const form = document.querySelector("#auth-form");
const error = document.querySelector("#error");
let mode = "login";

// Only allow redirects back to pages on this site.
const next = new URLSearchParams(location.search).get("next");
const goNext = () => (location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/");

function setMode(m) {
  mode = m;
  const register = m === "register";
  document.querySelector("#title").textContent = register ? "Create an account" : "Log in";
  document.querySelector("#submit").textContent = register ? "Create account" : "Log in";
  document.querySelector("#name-field").hidden = !register;
  document.querySelector("#pw-hint").hidden = !register;
  document.querySelector("#switch-text").textContent = register ? "Already have an account?" : "New here?";
  document.querySelector("#switch").textContent = register ? "Log in" : "Create an account";
  form.password.autocomplete = register ? "new-password" : "current-password";
  error.textContent = "";
}

document.querySelector("#switch").addEventListener("click", () => setMode(mode === "login" ? "register" : "login"));

// The footer's "Create an account" link goes to /login.html#signup
const modeFromHash = () => setMode(location.hash === "#signup" ? "register" : "login");
if (location.hash === "#signup") modeFromHash();
window.addEventListener("hashchange", modeFromHash);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  error.textContent = "";
  const body = { email: form.email.value.trim(), password: form.password.value };
  if (!body.email || !body.password) {
    error.textContent = "Please enter your email and password.";
    return;
  }
  if (mode === "register") body.displayName = form.displayName.value.trim();

  const button = document.querySelector("#submit");
  button.disabled = true;
  try {
    await api(`/auth/${mode}`, { method: "POST", body });
    goNext();
  } catch (err) {
    error.textContent = err.message;
    button.disabled = false;
  }
});

const me = await renderNav();
if (me) goNext();
