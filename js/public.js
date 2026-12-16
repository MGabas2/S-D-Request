// ============================================================
//  QA Office Requests — public page (forms + track a request)
// ============================================================
import { esc, api, config, checkFile, uploadToSlot, stepsHtml, WHERE } from "./common.js";
import { OFFICES, OTHER_OFFICE } from "./offices.js";

const SR_CHOICES = ["Review of documents", "Request for activity/program evaluation", "Documents for signature"];
const DOC_TYPES = ["Original copy", "Photocopy", "E-Copy", "Link (Google Form)"];
const SPECIFIC = ["Certificate on Client Satisfaction Rating", "Activity / Program Evaluation", "Other"];
const SEMS = ["1st Semester", "2nd Semester", "Summer"];
const GOOGLE_FORM = /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[^\s<>"']+$/i;
const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;

const app = document.getElementById("app");
document.addEventListener("change", (ev) => {
  const p = ev.target?.dataset?.office;
  if (!p) return;
  const wrap = document.getElementById(p + "-office-other-wrap");
  wrap.hidden = ev.target.value !== OTHER_OFFICE;
  if (!wrap.hidden) document.getElementById(p + "-office-other").focus();
});
const val = (id) => (document.getElementById(id)?.value || "").trim();
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value || "";
const manilaYear = () => Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date()));
const fiscalYears = () => { const y = manilaYear(); return [y - 2, y - 1, y, y + 1].map(s => `${s}-${s + 1}`); };

// ── Router ──
function route() {
  removeCaptcha();   // switching pages: stop the old security check before the page is replaced
  const v = (location.hash.slice(1) || "home").split("-")[0];
  document.querySelectorAll("nav a").forEach(a => {
    const on = a.dataset.v === (v === "service" || v === "document" ? "home" : v);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  ({ home: vHome, service: vService, document: vDocument, track: vTrack }[v] || vHome)();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

function vHome() {
  app.innerHTML = `
    <h2>What do you need from the QA Office?</h2>
    <p class="lead">No account needed. You'll confirm your email, then get a tracking number to follow where your request is. Finished documents are picked up in person at the QA Office.</p>
    <div class="choices">
      <a class="choice" href="#service"><b>Service request</b><span>Review of documents, activity/program evaluation, or documents for signature.</span></a>
      <a class="choice" href="#document"><b>Document request</b><span>Certificate on Client Satisfaction Rating, activity/program evaluation results, or other documents.</span></a>
    </div>
    <p style="margin-top:22px"><a href="#track">Already submitted? Track a request →</a></p>`;
}

// ── Track a request (status and dates only) ──
function vTrack() {
  app.innerHTML = `
    <form id="trk" style="max-width:760px">
      <h2>Track a request</h2>
      <label class="l" for="trk-no" style="font-weight:400">Tracking number</label>
      <div style="display:flex;flex-wrap:wrap;gap:10px"><input type="text" id="trk-no" maxlength="20" placeholder="e.g. SR-2026-K7P4QX" autocomplete="off" style="flex:1 1 220px;width:auto;text-transform:uppercase"><button type="submit" class="dark" id="trk-go">Track</button></div>
      <div class="err" id="trk-e"></div>
    </form>
    <div id="trk-out"></div>`;
  document.getElementById("trk").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const err = document.getElementById("trk-e"), out = document.getElementById("trk-out"), btn = document.getElementById("trk-go");
    err.textContent = ""; out.innerHTML = "";
    const no = val("trk-no").toUpperCase().replace(/\s+/g, "");
    if (!/^(SR|DR)-\d{4}-[A-Z0-9]{6}$/.test(no)) { err.textContent = "Enter a tracking number like SR-2026-K7P4QX."; return; }
    btn.disabled = true;
    const r = await api("/api/track", { no });
    btn.disabled = false;
    if (!r.ok) { err.textContent = r.data.error || "Not found."; return; }
    const d = r.data;
    out.innerHTML = `<div class="panel" style="margin-top:14px">
      <p class="muted" style="margin:0">Tracking number</p><div class="track">${esc(d.tracking_no)}</div>
      <p style="margin:6px 0 0">${d.kind === "SR" ? "Service request" : "Document request"}</p>
      <p class="notice" style="margin:14px 0"><b>Where it is now:</b> ${esc(WHERE[d.status] || d.status)}</p>
      ${stepsHtml(d)}
      ${d.status === "released" ? `<p style="margin:14px 0 0"><b>Bring your tracking number when you pick it up at the QA Office.</b></p>` : ""}
    </div>`;
  });
}

// ── Shared requester fields ──
const who = (p) => `
  <div class="row2">
    <div><label class="l" for="${p}-name">Name of requestor</label><input type="text" id="${p}-name" maxlength="120" autocomplete="name"><div class="err" id="${p}-name-e"></div></div>
    <div><label class="l" for="${p}-email">Email address</label><input type="email" id="${p}-email" maxlength="160" autocomplete="email" aria-describedby="${p}-email-h"><p class="hint hint-below" id="${p}-email-h">Your confirmation link and updates go here.</p><div class="err" id="${p}-email-e"></div></div>
  </div>
  <div><span style="display:block;font-weight:600;margin:14px 0 6px">Date and time</span><div class="ro" id="${p}-when"></div><p class="hint" style="margin-top:4px">Recorded automatically by the server when you submit.</p></div>
  <div class="row2">
    <div><label class="l" for="${p}-position">Position/Designation</label><input type="text" id="${p}-position" maxlength="120"><div class="err" id="${p}-position-e"></div></div>
    <div><label class="l" for="${p}-office">Office/Unit</label>
      <select id="${p}-office" data-office="${p}"><option value="">Select your office or unit</option>${OFFICES.map(o => `<option>${esc(o)}</option>`).join("")}<option value="${OTHER_OFFICE}">Other (not in the list)</option></select>
      <div id="${p}-office-other-wrap" hidden style="margin-top:8px"><label class="l" for="${p}-office-other">Type your office or unit</label><input type="text" id="${p}-office-other" maxlength="120"></div>
      <div class="err" id="${p}-office-e"></div></div>
  </div>`;
const captchaBox = (p) => `<fieldset style="margin-top:18px"><legend>Security check</legend><div class="ts-box" id="${p}-ts"></div><div class="err" id="${p}-captcha-e"></div></fieldset>`;

let clock, tsWidget = null, tsToken = "";
function startClock(p) {
  clearInterval(clock);
  const tick = () => { const el = document.getElementById(p + "-when"); if (el) el.textContent = new Date().toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Manila" }); };
  tick(); clock = setInterval(tick, 15000);
}
async function mountCaptcha(p) {
  removeCaptcha();
  const box = document.getElementById(p + "-ts");
  const cfg = await config();
  const wait = (n = 0) => {
    if (window.turnstile) {
      tsWidget = window.turnstile.render(box, {
        sitekey: cfg.turnstileSiteKey,
        size: "flexible",   // fills the box width (min 300px) instead of a small fixed box
        theme: "light",     // always a white box, so it stands out on the dark form
        callback: (t) => { tsToken = t; document.getElementById(p + "-captcha-e").textContent = ""; },
        "expired-callback": () => { tsToken = ""; },
        "error-callback": () => { tsToken = ""; },
      });
    } else if (n < 50) setTimeout(() => wait(n + 1), 200);
    else box.textContent = "The security check couldn't load. Check your connection and reload the page.";
  };
  wait();
}
// Fully remove a security check that is no longer on screen. Without this, Cloudflare keeps
// running the old (already removed) box, which fills the console with postMessage errors.
function removeCaptcha() {
  tsToken = "";
  if (window.turnstile && tsWidget !== null) { try { window.turnstile.remove(tsWidget); } catch { /* already gone */ } }
  tsWidget = null;
}
const resetCaptcha = () => { tsToken = ""; if (window.turnstile && tsWidget !== null) window.turnstile.reset(tsWidget); };

function showErrors(p, errs) {
  app.querySelectorAll(".err").forEach(e => e.textContent = "");
  Object.entries(errs).forEach(([k, m]) => {
    const e = document.getElementById(`${p}-${k}-e`) || document.getElementById(`${p}-form-e`);
    if (e) e.textContent = m;
  });
  const first = app.querySelector(".err:not(:empty)");
  if (first) first.scrollIntoView({ block: "center", behavior: "smooth" });
}
function commonErrors(p) {
  const e = {};
  if (!val(p + "-name")) e.name = "Enter your name.";
  if (!EMAIL.test(val(p + "-email"))) e.email = "Enter a valid email address.";
  if (!val(p + "-position")) e.position = "Enter your position or designation.";
  if (!val(p + "-office")) e.office = "Select your office or unit.";
  else if (val(p + "-office") === OTHER_OFFICE && !val(p + "-office-other")) e.office = "Type your office or unit.";
  if (!val(p + "-purpose")) e.purpose = "Enter the purpose of your request.";
  if (!tsToken) e.captcha = "Complete the security check.";
  return e;
}

// Send → (upload file → server checks it) → "check your email".
async function submitRequest(p, payload, file, btn) {
  btn.disabled = true; btn.textContent = "Submitting…";
  try {
    const r = await api("/api/submit", { ...payload, turnstile: tsToken, file: file ? { name: file.name, size: file.size } : null });
    if (!r.ok) { resetCaptcha(); showErrors(p, r.data.errors || { form: r.data.error || "Something went wrong." }); return; }
    if (r.data.upload) {
      btn.textContent = "Uploading file…";
      const up = await uploadToSlot(r.data.upload.url, file);
      if (!up) { resetCaptcha(); showErrors(p, { file: "Upload failed. Check your connection and submit again." }); return; }
      btn.textContent = "Checking file…";
      const f = await api("/api/finalize", { id: r.data.id, finalize: r.data.finalize });
      if (!f.ok) { resetCaptcha(); showErrors(p, f.data.errors || { form: f.data.error || "Something went wrong." }); return; }
    }
    clearInterval(clock);
    app.innerHTML = `
      <div class="panel">
        <h2>Check your email</h2>
        <p>We sent a confirmation link to <b>${esc(payload.email)}</b>. Your request reaches the QA Office only after you click it.</p>
        <p class="muted">The link expires in 24 hours. Check your spam folder if you don't see it.</p>
        <div class="actions"><a class="btn" href="#home">Back to forms</a></div>
      </div>`;
  } finally { btn.disabled = false; if (btn.isConnected) btn.textContent = "Submit request"; }
}

// ── Service request ──
function vService() {
  app.innerHTML = `
    <h2>Service request</h2>
    <p class="lead">All fields are required.</p>
    <form id="sr" novalidate>
      <fieldset><legend>A. Type of service</legend>
        ${SR_CHOICES.map((c, i) => `<label class="opt"><input type="radio" name="sr-choice" value="${esc(c)}" id="sr-choice-${i}"> ${esc(c)}</label>`).join("")}
        <div class="err" id="sr-choice-e"></div></fieldset>
      ${who("sr")}
      <div style="margin-top:14px"><label class="l" for="sr-purpose">Purpose of request</label><textarea id="sr-purpose" maxlength="1000"></textarea><div class="err" id="sr-purpose-e"></div></div>
      <div style="margin-top:14px"><label class="l" for="sr-file">Document/File</label><p class="hint">Editable Word document (.docx), up to 10 MB.</p><input type="file" id="sr-file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"><div class="err" id="sr-file-e"></div></div>
      ${captchaBox("sr")}
      <div class="err" id="sr-form-e"></div>
      <div class="actions"><button type="submit" class="go" id="sr-submit">Submit request</button><a class="btn" href="#home">Cancel</a></div>
    </form>`;
  startClock("sr"); mountCaptcha("sr");
  document.getElementById("sr").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById("sr-submit");
    if (btn.disabled) return;
    const e = commonErrors("sr");
    if (!radio("sr-choice")) e.choice = "Choose a type of service.";
    const f = document.getElementById("sr-file").files[0];
    const fe = await checkFile(f, ["docx"]); if (fe) e.file = fe;
    if (Object.keys(e).length) return showErrors("sr", e);
    await submitRequest("sr", {
      kind: "SR", choice: radio("sr-choice"), name: val("sr-name"), email: val("sr-email"),
      position: val("sr-position"), office: val("sr-office"), officeOther: val("sr-office-other"), purpose: val("sr-purpose"),
    }, f, btn);
  });
}

// ── Document request ──
function vDocument() {
  app.innerHTML = `
    <h2>Document request</h2>
    <p class="lead">Parts of the form open based on your answers.</p>
    <form id="dr" novalidate>
      ${who("dr")}
      <fieldset style="margin-top:16px"><legend>E. Type of document</legend>
        ${DOC_TYPES.map((c, i) => `<label class="opt"><input type="radio" name="dr-type" value="${esc(c)}" id="dr-type-${i}"> ${esc(c)}</label>`).join("")}
        <div class="err" id="dr-type-e"></div>
        <div id="dr-link-box" hidden style="margin-top:6px"><label class="l" for="dr-link">Google Form link</label><p class="hint">Must start with https://docs.google.com/forms/ or https://forms.gle/</p><input type="url" id="dr-link" maxlength="500" placeholder="https://forms.gle/…"><div class="err" id="dr-link-e"></div></div>
      </fieldset>
      <fieldset><legend>F. Number of copies</legend>
        <label class="opt"><input type="radio" name="dr-copies" value="na" id="dr-copies-na"> Not applicable</label>
        <label class="opt"><input type="radio" name="dr-copies" value="n" id="dr-copies-n"> 1 to 10</label>
        <div id="dr-n-box" hidden style="margin:0 0 6px 30px;max-width:200px"><label class="l" for="dr-n">How many?</label><select id="dr-n">${Array.from({ length: 10 }, (_, i) => `<option>${i + 1}</option>`).join("")}</select></div>
        <label class="opt"><input type="radio" name="dr-copies" value="other" id="dr-copies-other"> Others</label>
        <div id="dr-other-box" hidden style="margin:0 0 6px 30px;max-width:200px"><label class="l" for="dr-othern">Number of copies</label><input type="number" id="dr-othern" min="11" max="500" inputmode="numeric"></div>
        <div class="err" id="dr-copies-e"></div>
        <p class="hint" id="dr-copies-note" hidden>Not applicable for E-Copy and Link.</p>
      </fieldset>
      <fieldset><legend>G. Specific document requested</legend>
        ${SPECIFIC.map((c, i) => `<label class="opt"><input type="radio" name="dr-doc" value="${esc(c)}" id="dr-doc-${i}"> ${esc(c)}</label>`).join("")}
        <div id="dr-docother-box" hidden style="margin:0 0 6px 30px"><label class="l" for="dr-docother">Which document?</label><input type="text" id="dr-docother" maxlength="200"><div class="err" id="dr-docother-e"></div></div>
        <div class="err" id="dr-doc-e"></div>
      </fieldset>
      <div id="dr-fyblock" hidden style="margin-bottom:18px"><span style="display:block;font-weight:600;margin-bottom:6px">H. Fiscal year and semester (coverage)</span>
        <div class="row2"><div><label class="l" for="dr-fy" style="font-weight:400">Fiscal year</label><select id="dr-fy"><option value="">Select…</option>${fiscalYears().map(y => `<option>${y}</option>`).join("")}</select></div>
        <div><label class="l" for="dr-sem" style="font-weight:400">Semester</label><select id="dr-sem"><option value="">Select…</option>${SEMS.map(s => `<option>${s}</option>`).join("")}</select></div></div>
        <div class="err" id="dr-fy-e"></div></div>
      <div id="dr-upload" hidden style="margin-bottom:18px"><label class="l" for="dr-file">I. Upload file requirement</label><p class="hint">Approved Activity Proposal (.pdf or .docx), up to 10 MB.</p><input type="file" id="dr-file" accept=".pdf,.docx"><div class="err" id="dr-file-e"></div></div>
      <div><label class="l" for="dr-purpose">J. Purpose of request</label><textarea id="dr-purpose" maxlength="1000"></textarea><div class="err" id="dr-purpose-e"></div></div>
      ${captchaBox("dr")}
      <div class="err" id="dr-form-e"></div>
      <div class="actions"><button type="submit" class="go" id="dr-submit">Submit request</button><a class="btn" href="#home">Cancel</a></div>
    </form>`;
  startClock("dr"); mountCaptcha("dr");
  const form = document.getElementById("dr");
  const sync = () => {
    const t = radio("dr-type"), d = radio("dr-doc");
    const digital = t === "E-Copy" || t === "Link (Google Form)";
    document.getElementById("dr-link-box").hidden = t !== "Link (Google Form)";
    ["n", "other"].forEach(v => { document.getElementById("dr-copies-" + v).disabled = digital; });
    if (digital) document.getElementById("dr-copies-na").checked = true;
    document.getElementById("dr-copies-note").hidden = !digital;
    const c = radio("dr-copies");
    document.getElementById("dr-n-box").hidden = c !== "n";
    document.getElementById("dr-other-box").hidden = c !== "other";
    document.getElementById("dr-docother-box").hidden = d !== "Other";
    // H. Fiscal year and semester: only for the Certificate on Client Satisfaction Rating
    document.getElementById("dr-fyblock").hidden = d !== "Certificate on Client Satisfaction Rating";
    // I. Upload file requirement: only for Activity / Program Evaluation
    document.getElementById("dr-upload").hidden = d !== "Activity / Program Evaluation";
  };
  form.addEventListener("change", sync); sync();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById("dr-submit");
    if (btn.disabled) return;
    const e = commonErrors("dr");
    const t = radio("dr-type"), c = radio("dr-copies"), d = radio("dr-doc");
    const digital = t === "E-Copy" || t === "Link (Google Form)";
    if (!t) e.type = "Choose a type of document.";
    if (t === "Link (Google Form)" && !GOOGLE_FORM.test(val("dr-link"))) e.link = "Paste a Google Form link (https://docs.google.com/forms/… or https://forms.gle/…).";
    if (!c) e.copies = "Choose the number of copies.";
    else if (digital && c !== "na") e.copies = "Not applicable for E-Copy and Link.";
    else if (c === "other") { const n = Number(val("dr-othern")); if (!Number.isInteger(n) || n < 11 || n > 500) e.copies = "Enter a number from 11 to 500."; }
    if (!d) e.doc = "Choose the document you need.";
    if (d === "Other" && !val("dr-docother")) e.docother = "Say which document you need.";
    let f = null;
    if (d === "Activity / Program Evaluation") { f = document.getElementById("dr-file").files[0]; const fe = await checkFile(f, ["pdf", "docx"]); if (fe) e.file = fe; }
    const needsFY = d === "Certificate on Client Satisfaction Rating";
    if (needsFY && (!val("dr-fy") || !val("dr-sem"))) e.fy = "Choose the fiscal year and semester.";
    if (Object.keys(e).length) return showErrors("dr", e);
    await submitRequest("dr", {
      kind: "DR", name: val("dr-name"), email: val("dr-email"), position: val("dr-position"), office: val("dr-office"), officeOther: val("dr-office-other"),
      docType: t, link: t === "Link (Google Form)" ? val("dr-link") : "", copies: c, copiesN: Number(val("dr-n")), copiesOther: Number(val("dr-othern")),
      specific: d, specificOther: val("dr-docother"), fiscalYear: needsFY ? val("dr-fy") : "", semester: needsFY ? val("dr-sem") : "",
      purpose: val("dr-purpose"),
    }, f, btn);
  });
}

route();