import { esc } from "./common.js";
import { client, adoptSession, clearLegacySession } from "./staff.js";
const app = document.getElementById("app");
const PAGE = { qa: "/qa.html", oop: "/oop.html" };
const LABEL = { qa: "QA Office", oop: "Office of the President" };

(async () => {
  clearLegacySession();
  const sb = await client("login");

  // Accounts already signed in on this browser (QA and OP can both be signed in).
  const open = [];
  for (const role of ["qa", "oop"]) {
    const { data: { session } } = await (await client(role)).auth.getSession();
    if (session) open.push({ role, email: session.user.email });
  }

  const noaccess = new URLSearchParams(location.search).get("e") === "noaccess";
  app.innerHTML = `
    ${open.length ? `<div class="notice" style="max-width:440px;margin-bottom:18px">
      <strong>Already signed in on this browser</strong>
      ${open.map(o => `<p style="margin:6px 0 0">${LABEL[o.role]}: ${esc(o.email)} — <a href="${PAGE[o.role]}">open</a></p>`).join("")}
    </div>` : ""}
    <form id="login" class="panel" style="max-width:440px;border-top:4px solid var(--gold)" novalidate>
      <h1 style="font-size:32px">Sign in</h1>
      <p class="muted">For QA Office and Office of the President staff only.</p>
      ${noaccess ? `<div class="notice bad">This account has no access. Ask the QA Office administrator.</div>` : ""}
      <label class="l" for="email">Email</label><input type="email" id="email" autocomplete="username" maxlength="160">
      <label class="l" for="pw" style="margin-top:12px">Password</label><input type="password" id="pw" autocomplete="current-password" maxlength="200">
      <div class="err" id="login-e"></div>
      <div class="actions" style="margin-top:18px"><button class="go" type="submit" id="go">Sign in</button></div>
      <p class="hint" style="margin-top:14px">Forgot your password? Ask the QA Office administrator to reset it.</p>
    </form>`;

  document.getElementById("login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("go"), err = document.getElementById("login-e");
    err.textContent = ""; btn.disabled = true;
    const email = document.getElementById("email").value.trim(), password = document.getElementById("pw").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    // Same message for wrong email or wrong password, so accounts can't be guessed.
    if (error || !data.session) { btn.disabled = false; err.textContent = "Wrong email or password."; return; }
    const { data: s } = await sb.from("staff").select("role, active").eq("user_id", data.session.user.id).maybeSingle();
    if (!s || !s.active || !PAGE[s.role]) {
      await sb.auth.signOut({ scope: "local" });
      btn.disabled = false; err.textContent = "This account has no access. Ask the QA Office administrator."; return;
    }
    try {
      await adoptSession(s.role, data.session);   // keep this login in the role's own slot
    } catch {
      btn.disabled = false; err.textContent = "Couldn't finish signing in. Please try again."; return;
    }
    location.replace(PAGE[s.role]);
  });
})();
