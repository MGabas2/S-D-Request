import { api, esc, stepsHtml, nowHtml, drawQR } from "./common.js";
const app = document.getElementById("app");
const token = new URLSearchParams(location.hash.slice(1)).get("t") || "";
(async () => {
  if (!token) { app.innerHTML = `<div class="notice bad">Tracking link not found. Open the link from your email, or <a href="/#track">track by tracking number</a>.</div>`; return; }
  const r = await api("/api/track-private", { token });
  if (!r.ok) { app.innerHTML = `<div class="notice bad">${esc(r.data.error || "Tracking link not found.")}</div>`; return; }
  const d = r.data;
  const notes = d.steps.filter(s => s.note);
  const last = notes[notes.length - 1];
  app.innerHTML = `
    <h1>Your request</h1>
    <div class="grid2" style="margin-top:20px">
      <div class="panel">
        <p class="muted" style="margin:0;font-size:14px">Tracking number</p>
        <div class="track">${esc(d.tracking_no)}</div>
        <p style="margin:4px 0 0;color:#4a4843">${d.kind === "SR" ? "Service request" : "Document request"}${d.request ? " · " + esc(d.request) : ""}</p>
        ${nowHtml(d)}
        ${stepsHtml(d)}
        ${last ? `<div class="notice" style="margin:16px 0 0"><b>Note from ${esc(last.by || "the QA Office")}</b><br>${esc(last.note)}</div>` : ""}
        ${d.status === "released" ? `<p class="notice" style="margin:16px 0 0"><b>Bring your tracking number when you pick it up at the QA Office.</b></p>` : ""}
      </div>
      <div class="panel" style="text-align:center">
        <h2 style="font-size:20px">Your tracking QR</h2>
        <div class="qr" id="qr"></div>
        <p class="muted" style="font-size:14px;margin-bottom:0">Bookmark this page or screenshot the QR code to check back anytime. Keep it private. The document itself is picked up at the QA Office.</p>
      </div>
    </div>`;
  drawQR(document.getElementById("qr"), location.origin + "/track.html#t=" + encodeURIComponent(token), 180);
})();
