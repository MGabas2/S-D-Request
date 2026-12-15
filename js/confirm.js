import { api, esc } from "./common.js";
const app = document.getElementById("app");
// The token is in the #fragment, so it is never sent to any server log by the browser.
const token = new URLSearchParams(location.hash.slice(1)).get("t") || "";
(async () => {
  if (!token) { app.innerHTML = `<div class="notice bad">This link is incomplete. Open the confirmation link from your email again.</div>`; return; }
  const r = await api("/api/confirm", { token });
  if (!r.ok) { app.innerHTML = `<div class="notice bad">${esc(r.data.error || "This link is not valid.")}</div><a class="btn" href="/">Back to request forms</a>`; return; }
  history.replaceState(null, "", "/confirm.html");   // don't leave the token in the address bar
  location.replace("/track.html#t=" + encodeURIComponent(token));
})();
