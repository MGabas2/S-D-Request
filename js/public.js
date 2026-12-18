// ============================================================
//  QA Office Requests — public page (forms + track a request)
// ============================================================
import { esc, api, config, checkFile, uploadToSlot, stepsHtml, nowHtml } from "./common.js";
import { OFFICES, OTHER_OFFICE } from "./offices.js";

const SR_CHOICES = ["Review of documents", "Request for activity/program evaluation", "Documents for signature"];
const DOC_TYPES = ["Original copy", "Photocopy", "E-Copy", "Link (Google Form)"];
const SPECIFIC = ["Certificate on Client Satisfaction Rating", "Activity / Program Evaluation", "Other"];
const SEMS = ["1st Semester", "2nd Semester", "Summer"];
const GOOGLE_FORM = /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[^\s<>"']+$/i;
const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;

const app = document.getElementById("app");
const ICON = {
  doc: `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#7A5A12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M9 14l2 2 4-4"/></svg>`,
  list: `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#7A5A12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`,
  upload: `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#7A5A12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>`,
  clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
};
const SIDE = `
  <aside class="side">
    <div class="dark-card">
      <h2>What happens next</h2>
      <ol>
        <li>We email you a link. Open it to confirm the request.</li>
        <li>You get a tracking number and a private tracking page.</li>
        <li>Use your tracking number on the "Track a request" page to see where your request is anytime, and bring it when you claim your document at the QA Office.</li>
      </ol>
    </div>
    <div class="tip"><b>Can't find the email?</b> Check your Spam folder. The confirmation link expires in 24 hours.</div>
  </aside>`;

document.addEventListener("change", (ev) => {
  const p = ev.target?.dataset?.office;
  if (!p) return;
  const wrap = document.getElementById(p + "-office-other-wrap");
  wrap.hidden = ev.target.value !== OTHER_OFFICE;
  if (!wrap.hidden) document.getElementById(p + "-office-other").focus();
});
const val = (id) => (document.getElementById(id)?.value || "").trim();
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value || "";
// Fiscal year choices for the Certificate. Keep in sync with api/_validate.js.
const fiscalYears = () => ["2026", "2027","2028","2029","2030","2031","2032","2033","2034","2035"];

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
    <p class="eyebrow">Service &amp; document requests</p>
    <h1>What do you need from the QA Office?</h1>
    <p class="lead">No account needed. Submit your request online, confirm your email, and follow it with a tracking number until it's ready for pickup.</p>
    <ol class="howto">
      <li><span class="num">1</span><span><b>Fill out a form</b>Choose a service or document request.</span></li>
      <li><span class="num">2</span><span><b>Confirm your email</b>We send a link to activate the request.</span></li>
      <li><span class="num">3</span><span><b>Track and pick up</b>Claim the document.</span></li>
    </ol>
    <div class="choices">
      <a class="choice" href="#service">${ICON.doc}<b>Service request</b>
        <ul>${SR_CHOICES.map(c => `<li>${esc(c)}</li>`).join("")}</ul>
        <span class="more">Start a service request →</span></a>
      <a class="choice" href="#document">${ICON.list}<b>Document request</b>
        <ul><li>Certificate on Client Satisfaction Rating</li><li>Activity/program evaluation results</li><li>Other documents</li></ul>
        <span class="more">Start a document request →</span></a>
    </div>
    <section class="trackbox" aria-labelledby="home-trk-h">
      <div><h2 id="home-trk-h">Already submitted?</h2><p>Enter your tracking number to see where your request is.</p></div>
      <form id="home-trk" novalidate>
        <label class="sr-only" for="home-trk-no">Tracking number</label>
        <input type="text" id="home-trk-no" maxlength="20" placeholder="e.g. SR-2026-K7P4QX" autocomplete="off">
        <button type="submit" class="gold">Track</button>
        <div class="err" id="home-trk-e"></div>
      </form>
    </section>`;
  document.getElementById("home-trk").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const no = val("home-trk-no").toUpperCase().replace(/\s+/g, "");
    if (!/^(SR|DR)-\d{4}-[A-Z0-9]{6}$/.test(no)) { document.getElementById("home-trk-e").textContent = "Enter a tracking number like SR-2026-K7P4QX."; return; }
    location.hash = "#track-" + no;
  });
}

// ── Track a request (status and dates only) ──
function vTrack() {
  const pre = location.hash.startsWith("#track-") ? decodeURIComponent(location.hash.slice(7)) : "";
  app.innerHTML = `
    <h1>Track a request</h1>
    <p class="lead">Enter the tracking number from your confirmation email.</p>
    <form id="trk" class="panel trackform" style="margin-top:24px" novalidate>
      <label class="l" for="trk-no">Tracking number</label>
      <div class="row"><input type="text" id="trk-no" maxlength="20" placeholder="e.g. SR-2026-K7P4QX" autocomplete="off" value="${esc(pre)}"><button type="submit" class="go" id="trk-go">Track</button></div>
      <div class="err" id="trk-e"></div>
    </form>
    <div id="trk-out"></div>`;
  const form = document.getElementById("trk");
  form.addEventListener("submit", async (ev) => {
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
    out.innerHTML = `<div class="panel trackform" style="margin-top:16px">
      <p class="muted" style="margin:0;font-size:14px">Tracking number</p><div class="track">${esc(d.tracking_no)}</div>
      <p style="margin:4px 0 0;color:#4a4843">${d.kind === "SR" ? "Service request" : "Document request"}</p>
      ${nowHtml(d)}
      ${stepsHtml(d)}
      ${d.status === "released" ? `<p class="notice" style="margin:16px 0 0"><b>Bring your tracking number when you pick it up at the QA Office.</b></p>` : ""}
    </div>`;
  });
  if (pre) form.requestSubmit();
}

// ── Shared requester fields ──
const who = (p) => `
  <fieldset class="sec"><legend>1 · Your details</legend>
  <div class="row2">
    <div><label class="l" for="${p}-name">Name of requestor</label><input type="text" id="${p}-name" maxlength="120" autocomplete="name"><div class="err" id="${p}-name-e"></div></div>
    <div><label class="l" for="${p}-email">Email address</label><input type="email" id="${p}-email" maxlength="160" autocomplete="email" aria-describedby="${p}-email-h"><p class="hint hint-below" id="${p}-email-h">Your confirmation link and updates go here.</p><div class="err" id="${p}-email-e"></div></div>
  </div>
  <div class="row2">
    <div><label class="l" for="${p}-position">Position/Designation</label><input type="text" id="${p}-position" maxlength="120"><div class="err" id="${p}-position-e"></div></div>
    <div><label class="l" for="${p}-office">Office/Unit</label>
      <select id="${p}-office" data-office="${p}"><option value="">Select your office or unit</option>${OFFICES.map(o => `<option>${esc(o)}</option>`).join("")}<option value="${OTHER_OFFICE}">Other (not in the list)</option></select>
      <div id="${p}-office-other-wrap" hidden style="margin-top:8px"><label class="l" for="${p}-office-other">Type your office or unit</label><input type="text" id="${p}-office-other" maxlength="120"></div>
      <div class="err" id="${p}-office-e"></div></div>
  </div>
  <p class="auto-note">${ICON.clock}<span>Date and time: <span id="${p}-when"></span>. The server records the exact time when you submit.</span></p>
  </fieldset>`;
const captchaBox = (p, n) => `<fieldset class="sec"><legend>${n} · Security check</legend><div class="ts-box" id="${p}-ts"></div><div class="err" id="${p}-captcha-e"></div></fieldset>`;
const dropBox = (p, title, hint, accept) => `
  <div class="drop">${ICON.upload}<label for="${p}-file"><b>${title}</b></label><span id="${p}-file-h">${hint}</span>
    <input type="file" id="${p}-file" accept="${accept}" aria-describedby="${p}-file-h"></div>
  <div class="err" id="${p}-file-e"></div>`;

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
    window.scrollTo(0, 0);
    app.innerHTML = `
      <div class="panel" style="max-width:640px;border-top:4px solid var(--gold)">
        <h1 style="font-size:32px;margin-bottom:12px">Check your email</h1>
        <p>We sent a confirmation link to <b>${esc(payload.email)}</b>. Your request reaches the QA Office only after you click it.</p>
        <p class="muted">The link expires in 24 hours. Check your spam folder if you don't see it.</p>
        <div class="actions"><a class="btn" href="#home">Back to forms</a></div>
      </div>`;
  } finally { btn.disabled = false; if (btn.isConnected) btn.textContent = "Submit request"; }
}

// ── Service request ──
function vService() {
  app.innerHTML = `
    <a class="back" href="#home">← All request forms</a>
    <h1>Service request</h1>
    <p class="lead">All fields are required. It takes about 3 minutes.</p>
    <div class="formlayout">
    <form id="sr" novalidate>
      ${who("sr")}
      <fieldset class="sec"><legend>2 · Type of service</legend>
        <div class="optgrid">${SR_CHOICES.map((c, i) => `<label class="opt"><input type="radio" name="sr-choice" value="${esc(c)}" id="sr-choice-${i}"><span>${esc(c)}${c === "Documents for signature" ? "<small>May be forwarded to the Office of the President.</small>" : ""}</span></label>`).join("")}</div>
        <div class="err" id="sr-choice-e"></div>
        <div class="callout" id="sr-sign-note" hidden><b>Note:</b> For communication letters, no need to print and submit to the Office of the President. Just upload your document here.</div>
        <label class="l" for="sr-purpose" style="margin-top:20px">Purpose of request</label><textarea id="sr-purpose" maxlength="1000"></textarea><div class="err" id="sr-purpose-e"></div>
      </fieldset>
      <fieldset class="sec"><legend>3 · Document</legend>
        ${dropBox("sr", "Choose your Word document", "Editable Word document (.docx) only, up to 10 MB", ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document")}
      </fieldset>
      ${captchaBox("sr", 4)}
      <div class="err" id="sr-form-e"></div>
      <div class="actions"><button type="submit" class="go" id="sr-submit">Submit request</button><a class="btn" href="#home">Cancel</a></div>
    </form>
    ${SIDE}
    </div>`;
  startClock("sr"); mountCaptcha("sr");
  document.getElementById("sr").addEventListener("change", () => {
    document.getElementById("sr-sign-note").hidden = radio("sr-choice") !== "Documents for signature";
  });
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
    <a class="back" href="#home">← All request forms</a>
    <h1>Document request</h1>
    <p class="lead">More questions appear based on your answers.</p>
    <div class="formlayout">
    <form id="dr" novalidate>
      ${who("dr")}
      <fieldset class="sec"><legend>2 · Format and copies</legend>
        <span class="sub" style="margin-top:0" id="dr-type-l">Type of document</span>
        <div class="optgrid" role="radiogroup" aria-labelledby="dr-type-l">${DOC_TYPES.map((c, i) => `<label class="opt"><input type="radio" name="dr-type" value="${esc(c)}" id="dr-type-${i}"><span>${esc(c)}</span></label>`).join("")}</div>
        <div class="err" id="dr-type-e"></div>
        <div id="dr-link-box" hidden class="reveal"><label class="l" for="dr-link">Google Form link</label><p class="hint">Must start with https://docs.google.com/forms/ or https://forms.gle/</p><input type="url" id="dr-link" maxlength="500" placeholder="https://forms.gle/…"><div class="err" id="dr-link-e"></div></div>
        <span class="sub" id="dr-copies-l">Copies</span>
        <div role="radiogroup" aria-labelledby="dr-copies-l">
        <label class="opt"><input type="radio" name="dr-copies" value="count" id="dr-copies-count"> Number of copies</label>
        <div id="dr-count-box" hidden class="indent"><label class="l" for="dr-count">How many copies?</label><input type="number" id="dr-count" min="1" max="500" inputmode="numeric" placeholder="1–500"></div>
        <label class="opt"><input type="radio" name="dr-copies" value="na" id="dr-copies-na"> Not applicable</label>
        </div>
        <div class="err" id="dr-copies-e"></div>
        <p class="hint" id="dr-copies-note" hidden>Not applicable for E-Copy and Link.</p>
      </fieldset>
      <fieldset class="sec"><legend>3 · Document requested</legend>
        <div class="optgrid">${SPECIFIC.map((c, i) => `<label class="opt"><input type="radio" name="dr-doc" value="${esc(c)}" id="dr-doc-${i}"><span>${esc(c)}</span></label>`).join("")}</div>
        <div class="err" id="dr-doc-e"></div>
        <div id="dr-docother-box" hidden class="reveal"><label class="l" for="dr-docother">Which document?</label><input type="text" id="dr-docother" maxlength="200"><div class="err" id="dr-docother-e"></div></div>
        <div id="dr-fyblock" hidden class="reveal"><span class="sub" style="margin-top:0">Coverage (fiscal year and semester)</span>
          <div class="row2"><div><label class="l" for="dr-fy" style="font-weight:400">Fiscal year</label><select id="dr-fy"><option value="">Select…</option>${fiscalYears().map(y => `<option>${y}</option>`).join("")}</select></div>
          <div><label class="l" for="dr-sem" style="font-weight:400">Semester</label><select id="dr-sem"><option value="">Select…</option>${SEMS.map(s => `<option>${s}</option>`).join("")}</select></div></div>
          <div class="err" id="dr-fy-e"></div></div>
        <div id="dr-upload" hidden style="margin-top:12px"><span class="sub" style="margin-top:0">Upload file requirement</span>
          ${dropBox("dr", "Choose your Approved Activity Proposal", ".pdf or .docx, up to 10 MB", ".pdf,.docx")}</div>
        <label class="l" for="dr-purpose" style="margin-top:20px">Purpose of request</label><textarea id="dr-purpose" maxlength="1000"></textarea><div class="err" id="dr-purpose-e"></div>
      </fieldset>
      ${captchaBox("dr", 4)}
      <div class="err" id="dr-form-e"></div>
      <div class="actions"><button type="submit" class="go" id="dr-submit">Submit request</button><a class="btn" href="#home">Cancel</a></div>
    </form>
    ${SIDE}
    </div>`;
  startClock("dr"); mountCaptcha("dr");
  const form = document.getElementById("dr");
  const sync = () => {
    const t = radio("dr-type"), d = radio("dr-doc");
    const digital = t === "E-Copy" || t === "Link (Google Form)";
    document.getElementById("dr-link-box").hidden = t !== "Link (Google Form)";
    // E-Copy and Link: "Number of copies" stays visible but can't be chosen
    document.getElementById("dr-copies-count").disabled = digital;
    if (digital) document.getElementById("dr-copies-na").checked = true;
    document.getElementById("dr-copies-note").hidden = !digital;
    const c = radio("dr-copies");
    document.getElementById("dr-count-box").hidden = c !== "count";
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
    else if (c === "count") { const n = Number(val("dr-count")); if (!val("dr-count") || !Number.isInteger(n) || n < 1 || n > 500) e.copies = "Enter the number of copies (1 to 500)."; }
    if (!d) e.doc = "Choose the document you need.";
    if (d === "Other" && !val("dr-docother")) e.docother = "Say which document you need.";
    let f = null;
    if (d === "Activity / Program Evaluation") { f = document.getElementById("dr-file").files[0]; const fe = await checkFile(f, ["pdf", "docx"]); if (fe) e.file = fe; }
    const needsFY = d === "Certificate on Client Satisfaction Rating";
    if (needsFY && (!val("dr-fy") || !val("dr-sem"))) e.fy = "Choose the fiscal year and semester.";
    if (Object.keys(e).length) return showErrors("dr", e);
    await submitRequest("dr", {
      kind: "DR", name: val("dr-name"), email: val("dr-email"), position: val("dr-position"), office: val("dr-office"), officeOther: val("dr-office-other"),
      docType: t, link: t === "Link (Google Form)" ? val("dr-link") : "", copies: c, copiesCount: Number(val("dr-count")),
      specific: d, specificOther: val("dr-docother"), fiscalYear: needsFY ? val("dr-fy") : "", semester: needsFY ? val("dr-sem") : "",
      purpose: val("dr-purpose"),
    }, f, btn);
  });
}

route();