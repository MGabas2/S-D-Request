// ============================================================
//  QA Office Requests — shared browser helpers
// ============================================================
export const STATUS = {
  received: "Received",
  in_progress: "In progress",
  for_president: "For President's signature",
  signed: "Signed by the President",
  released: "Ready for pickup",
  claimed: "Claimed",
  returned: "Returned",
};
// Where the document is, as the requester sees it (like a parcel tracker).
export const WHERE = {
  received: "Received at the QA Office",
  in_progress: "Under review at the QA Office",
  for_president: "At the Office of the President for signature",
  signed: "Signed, on its way back to the QA Office",
  released: "Ready for pickup at the QA Office",
  claimed: "Claimed at the QA Office",
  returned: "Returned to the requester",
};
export const MAX_BYTES = 10 * 1024 * 1024;
export const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
};

// Everything from the server or the database is text, never markup.
export const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const fmt = (iso) => iso
  ? new Date(iso).toLocaleString("en-PH", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })
  : "—";
export const daysSince = (iso, end) => iso ? Math.max(0, Math.floor(((end ? new Date(end) : new Date()) - new Date(iso)) / 86400000)) : "";
export const sizeTxt = (n) => !n ? "" : n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
export const extOf = (name) => String(name || "").split(".").pop().toLowerCase();

let _config;
export async function config() {
  if (!_config) {
    const r = await fetch("/api/config");
    _config = await r.json();
  }
  return _config;
}

// JSON POST to our API. Returns { ok, status, data }.
export async function api(path, body, token) {
  try {
    const r = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body || {}),
    });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { error: "Can't reach the server. Check your internet connection." } };
  }
}

// Upload straight to private storage through a one-time signed slot from the server.
export async function uploadToSlot(url, file) {
  const type = MIME[extOf(file.name)] || "application/octet-stream";
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", new File([file], file.name, { type }));
  const r = await fetch(url, { method: "PUT", headers: { "x-upsert": "false" }, body: form }).catch(() => null);
  return !!(r && r.ok);
}

// Quick check in the browser; the server checks again after upload.
export async function checkFile(file, allowed) {
  if (!file) return "Choose a file.";
  const ext = extOf(file.name);
  if (ext === "docm") return "Macro-enabled Word files (.docm) are not accepted.";
  if (!allowed.includes(ext)) return `Only ${allowed.map(a => "." + a).join(" or ")} files are accepted.`;
  if (file.size > MAX_BYTES) return "File is larger than 10 MB.";
  if (file.size === 0) return "File is empty.";
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  const isPdf = String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
  if (ext === "docx" && !isZip) return "This doesn't look like a real Word (.docx) file.";
  if (ext === "pdf" && !isPdf) return "This doesn't look like a real PDF file.";
  return "";
}

export function drawQR(el, text, size) {
  if (!el) return;
  if (typeof QRCode === "undefined") { el.textContent = "QR code couldn't load. Use the link instead."; el.style.lineHeight = "1.4"; return; }
  el.innerHTML = "";
  new QRCode(el, { text, width: size, height: size, correctLevel: QRCode.CorrectLevel.M });
}

// Tracker steps (used by the public lookup and the private link).
const CHECK = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>`;
export function stepsHtml(d) {
  const path = ["received", "in_progress"];
  if (d.needs_president || d.steps.some(s => s.status === "for_president")) path.push("for_president", "signed");
  if (d.status === "returned") path.push("returned"); else path.push("released", "claimed");
  const last = (st) => [...d.steps].reverse().find(s => s.status === st);
  const closed = d.status === "claimed" || d.status === "returned";
  return `<ol class="timeline">${path.map(st => {
    const s = last(st);
    const cls = !s ? "todo" : st === "returned" ? "bad-step" : (st === d.status && !closed) ? "now-step" : "done";
    const label = cls === "now-step" ? "Current step: " : cls === "todo" ? "Not yet: " : "";
    return `<li class="${cls}"><span class="dot">${cls === "done" ? CHECK : ""}</span><span class="sr-only">${label}</span><b>${esc(WHERE[st])}</b><small>${s ? fmt(s.at) + (s.by ? " · " + esc(s.by) : "") : "Not yet"}</small></li>`;
  }).join("")}</ol>`;
}
// The "Where it is now" box.
export const nowHtml = (d) => `<div class="now"><span>Where it is now</span><b>${esc(WHERE[d.status] || d.status)}</b></div>`;

let flashT;
export function flash(msg, host = document.querySelector("main .wrap") || document.body) {
  let el = document.getElementById("flash");
  if (!el) { el = document.createElement("div"); el.id = "flash"; el.setAttribute("role", "status"); el.style.cssText = "position:sticky;bottom:12px;margin-top:18px;background:var(--ink);color:var(--gold-lt);padding:12px 16px;max-width:560px;z-index:5;border-radius:8px"; }
  host.appendChild(el); el.textContent = msg; clearTimeout(flashT); flashT = setTimeout(() => el.remove(), 5000);
}

// ── Small modal dialog for staff actions ──
export function ask(title, fields, onOk) {
  let dlg = document.getElementById("dlg");
  if (!dlg) {
    dlg = document.createElement("dialog"); dlg.id = "dlg";
    dlg.innerHTML = `<form method="dialog" id="dlgform" style="background:none;border:0;padding:0"></form>`;
    document.body.appendChild(dlg);
  }
  const f = dlg.querySelector("form");
  f.innerHTML = `<h2 style="font-size:20px">${esc(title)}</h2>` + fields.map(x => `
    <div style="margin:12px 0"><label class="l" for="d-${x.id}">${esc(x.label)}</label>
    ${x.type === "textarea" ? `<textarea id="d-${x.id}" maxlength="1000"></textarea>`
      : x.type === "file" ? `<input type="file" id="d-${x.id}" accept=".pdf,.docx">`
      : `<input type="${x.type}" id="d-${x.id}" maxlength="120" value="${esc(x.value || "")}">`}
    <div class="err" id="d-${x.id}-e"></div></div>`).join("") +
    `<div class="err" id="d-form-e"></div><div class="actions"><button type="button" class="go" id="d-ok">Confirm</button><button type="button" id="d-cancel">Cancel</button></div>`;
  const setErr = (id, m) => { const e = document.getElementById(`d-${id}-e`) || document.getElementById("d-form-e"); e.textContent = m; return false; };
  document.getElementById("d-cancel").onclick = () => dlg.close();
  const ok = document.getElementById("d-ok");
  ok.onclick = async () => {
    f.querySelectorAll(".err").forEach(e => e.textContent = "");
    const v = {}; let bad = false;
    for (const x of fields) {
      const el = document.getElementById("d-" + x.id);
      v[x.id] = x.type === "file" ? el.files[0] : el.value.trim();
      if (x.req && !v[x.id]) { setErr(x.id, "Required."); bad = true; }
    }
    if (bad) return;
    ok.disabled = true; ok.textContent = "Working…";
    try { const res = await onOk(v, setErr); if (res !== false) dlg.close(); }
    finally { ok.disabled = false; ok.textContent = "Confirm"; }
  };
  dlg.showModal();
}
