import { esc } from "./common.js";
import { client } from "./staff.js";
const app = document.getElementById("app");
(async () => {
  const sb = await client();
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    const { data: s } = await sb.from("staff").select("role, active").eq("user_id", session.user.id).maybeSingle();
    if (s && s.active) return location.replace(s.role === "qa" ? "/qa.html" : "/oop.html");
    await sb.auth.signOut();
  }
  const noaccess = new URLSearchParams(location.search).get("e") === "noaccess";
  app.innerHTML = `
    <form id="login" style="max-width:420px" novalidate>
      <h2>Sign in</h2>
      <p class="muted">For QA Office and Office of the President staff only.</p>
      ${noaccess ? `<div class="notice bad">This account has no access. Ask the QA Office administrator.</div>` : ""}
      <label class="l" for="email">Email</label><input type="email" id="email" autocomplete="username" maxlength="160">
      <label class="l" for="pw" style="margin-top:12px">Password</label><input type="password" id="pw" autocomplete="current-password" maxlength="200">
      <div class="err" id="login-e"></div>
      <div class="actions"><button class="dark" type="submit" id="go">Sign in</button></div>
      <p class="hint" style="margin-top:14px">Forgot your password? Ask the QA Office administrator to reset it.</p>
    </form>`;
  document.getElementById("login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("go"), err = document.getElementById("login-e");
    err.textContent = ""; btn.disabled = true;
    const email = document.getElementById("email").value.trim(), password = document.getElementById("pw").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    // Same message for wrong email or wrong password, so accounts can't be guessed.
    if (error || !data.session) { err.textContent = "Wrong email or password."; return; }
    const { data: s } = await sb.from("staff").select("role, active").eq("user_id", data.session.user.id).maybeSingle();
    if (!s || !s.active) { await sb.auth.signOut(); err.textContent = "This account has no access. Ask the QA Office administrator."; return; }
    location.replace(s.role === "qa" ? "/qa.html" : "/oop.html");
  });
})();
