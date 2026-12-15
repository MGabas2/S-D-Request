import { api, esc, WHERE, stepsHtml, drawQR } from "./common.js";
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
    <div class="grid2">
      <div class="panel">
        <p class="muted" style="margin:0">Tracking number</p>
        <div class="track">${esc(d.tracking_no)}</div>
        <p style="margin:6px 0 0">${d.kind === "SR" ? "Service request" : "Document request"}: ${esc(d.request || "")}</p>
        <p class="notice" style="margin:14px 0"><b>Where it is now:</b> ${esc(WHERE[d.status] || d.status)}</p>
        ${stepsHtml(d)}
        ${last ? `<div class="notice" style="margin-top:14px"><b>Note from ${esc(last.by || "the QA Office")}</b><br>${esc(last.note)}</div>` : ""}
        ${d.status === "released" ? `<p style="margin:14px 0 0"><b>Bring your tracking number when you pick it up at the QA Office.</b></p>` : ""}
      </div>
      <div class="panel" style="text-align:center">
        <p style="margin-top:0;font-weight:600">Your tracking QR</p>
        <div class="qr" id="qr"></div>
        <p class="muted" style="font-size:13px">Scan to open this page again. Keep it private. The document itself is picked up at the QA Office.</p>
      </div>
    </div>`;
  drawQR(document.getElementById("qr"), location.origin + "/track.html#t=" + encodeURIComponent(token), 180);
})();
