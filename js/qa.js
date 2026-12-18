// ============================================================
//  QA Office — tracker, request detail and actions
// ============================================================
import { esc, fmt, daysSince, sizeTxt, api, ask, flash, uploadToSlot, checkFile, STATUS } from "./common.js";
import { requireStaff } from "./staff.js";

const app = document.getElementById("app");
const CHIPS = ["", "received", "in_progress", "for_president", "signed", "released", "claimed", "returned"];
const COLS = "id, kind, tracking_no, status, needs_president, email, name, position, office, purpose, choice, doc_type, link, copies, specific, fiscal_year, semester, file_name, file_size, record_name, record_size, claimed_by, confirmed_at, request_history(status, at, actor_name, actor_role, note)";
let S, rows = [], filter = { status: "", q: "", kind: "" }, timer, loadedAt = null;

const hist = (r) => [...(r.request_history || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
const lastAt = (r) => hist(r).at(-1)?.at;
const readyAt = (r) => hist(r).filter(h => h.status === "released").at(-1)?.at;
const claimedAt = (r) => hist(r).filter(h => h.status === "claimed").at(-1)?.at;
const what = (r) => r.kind === "SR" ? r.choice : r.specific;

async function load() {
  const { data, error } = await S.sb.from("requests").select(COLS).order("confirmed_at", { ascending: false }).limit(2000);
  if (error) { flash("Couldn't load requests. Refresh the page."); return false; }
  rows = data || [];
  loadedAt = new Date();
  return true;
}

function route() {
  clearInterval(timer);
  const id = location.hash.startsWith("#r-") ? location.hash.slice(3) : "";
  if (id) return detail(id);
  list();
  timer = setInterval(async () => { if (!document.hidden && !document.querySelector("dialog[open]") && await load()) list(true); }, 60000);
}
window.addEventListener("hashchange", route);

function list(keepFocus) {
  const q = filter.q.toLowerCase();
  const pool = rows.filter(r => (!filter.kind || r.kind === filter.kind) &&
    (!q || [r.tracking_no, r.name, r.office, r.position, r.email].join(" ").toLowerCase().includes(q)));
  const shown = filter.status ? pool.filter(r => r.status === filter.status) : pool;
  const count = (s) => s ? pool.filter(r => r.status === s).length : pool.length;
  const focusPos = keepFocus && document.activeElement?.id === "q" ? document.activeElement.selectionStart : null;
  const updated = loadedAt ? loadedAt.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : "";
  const all = (st) => rows.filter(r => r.status === st).length;
  app.innerHTML = `
    <div class="pagehead">
      <div><h1>Requests</h1><p>Updated ${esc(updated)} · refreshes every minute</p></div>
      <div class="actions" style="margin:0"><button type="button" id="refresh">Refresh</button><button type="button" id="xlsx" ${shown.length ? "" : "disabled"}>Export to Excel</button><a class="btn dark" href="/poster.html" target="_blank" rel="noopener">QR poster</a></div>
    </div>
    <div class="stats">
      <div class="stat"><span>New, received</span><b>${all("received")}</b></div>
      <div class="stat"><span>In progress</span><b>${all("in_progress")}</b></div>
      <div class="stat"><span>With the President</span><b>${all("for_president") + all("signed")}</b></div>
      <div class="stat"><span>Ready for pickup</span><b>${all("released")}</b></div>
      <div class="stat all"><span>All requests</span><b>${rows.length}</b></div>
    </div>
    <div class="filters">
      <input type="search" id="q" placeholder="Search tracking no., name, office, email" value="${esc(filter.q)}" aria-label="Search requests">
      <select id="kind" aria-label="Request type"><option value="">All types</option><option value="SR" ${filter.kind === "SR" ? "selected" : ""}>Service requests</option><option value="DR" ${filter.kind === "DR" ? "selected" : ""}>Document requests</option></select>
    </div>
    <div class="chips" role="group" aria-label="Filter by status">${CHIPS.map(s => `<button type="button" class="chip" data-s="${s}" aria-pressed="${filter.status === s}">${s ? STATUS[s] : "All"} ${count(s)}</button>`).join("")}</div>
    ${shown.length ? `<div class="tablecard" style="margin-top:16px"><table class="stack"><thead><tr><th>Tracking no.</th><th>Received</th><th>Requestor</th><th>Request</th><th>Status</th><th>Last update</th><th>Days</th></tr></thead><tbody>
      ${shown.map(r => `<tr data-id="${esc(r.id)}" tabindex="0"><td data-l="Tracking no."><b>${esc(r.tracking_no)}</b></td><td data-l="Received">${fmt(r.confirmed_at)}</td>
        <td data-l="Requestor">${esc(r.name)}<br><span class="muted" style="font-size:13px">${esc(r.office)}</span></td><td data-l="Request">${esc(what(r))}</td>
        <td data-l="Status"><span class="tag ${esc(r.status)}">${esc(STATUS[r.status] || r.status)}</span></td><td data-l="Last update">${fmt(lastAt(r))}</td>
        <td data-l="Days">${daysSince(r.confirmed_at, readyAt(r))}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="hint" style="margin-top:12px">Click a request to open it, update its status, or forward it to the Office of the President.</p>`
      : `<div class="empty" style="margin-top:16px">${rows.length ? "No requests match these filters." : "No requests yet. They appear here once the requester confirms their email."}</div>`}`;
  app.querySelectorAll(".chip").forEach(b => b.onclick = () => { filter.status = b.dataset.s; list(); });
  const qi = document.getElementById("q");
  qi.oninput = () => { filter.q = qi.value; const pos = qi.selectionStart; list(); const n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos); };
  if (focusPos !== null) { qi.focus(); qi.setSelectionRange(focusPos, focusPos); }
  document.getElementById("kind").onchange = (e) => { filter.kind = e.target.value; list(); };
  document.getElementById("refresh").onclick = async () => { if (await load()) list(); };
  app.querySelectorAll("tbody tr").forEach(tr => { const go = () => location.hash = "#r-" + tr.dataset.id; tr.onclick = go; tr.onkeydown = (e) => { if (e.key === "Enter") go(); }; });
  document.getElementById("xlsx").onclick = () => exportXlsx(shown);
}

function exportXlsx(list) {
  if (typeof XLSX === "undefined") return flash("The Excel tool couldn't load. Check your connection.");
  const data = list.map(r => ({
    "Tracking no.": r.tracking_no, Type: r.kind === "SR" ? "Service" : "Document", Request: what(r),
    Requestor: r.name, "Position/Designation": r.position, "Office/Unit": r.office, Email: r.email,
    "Type of document": r.doc_type || "", Copies: r.copies || "", Coverage: r.fiscal_year ? `FY ${r.fiscal_year}, ${r.semester}` : "",
    Received: fmt(r.confirmed_at), Status: STATUS[r.status] || r.status,
    "Ready for pickup": readyAt(r) ? fmt(readyAt(r)) : "", Claimed: claimedAt(r) ? fmt(claimedAt(r)) : "", "Claimed by": r.claimed_by || "",
    Days: daysSince(r.confirmed_at, readyAt(r)),
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Requests");
  const d = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  XLSX.writeFile(wb, `QA-Requests-${d}.xlsx`);
}

async function detail(id) {
  let r = rows.find(x => x.id === id);
  if (!r) { await load(); r = rows.find(x => x.id === id); }
  if (!r) { app.innerHTML = `<div class="notice bad">Request not found.</div><a class="btn" href="#">Back to requests</a>`; return; }
  const field = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : "";
  const extra = r.kind === "SR" ? field("Type of service", r.choice)
    : field("Type of document", r.doc_type) +
      (r.link ? `<dt>Google Form link</dt><dd><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Open link</a> <span class="muted">${esc(r.link)}</span></dd>` : "") +
      field("Number of copies", r.copies) + field("Document requested", r.specific) + field("Coverage", r.fiscal_year ? `FY ${r.fiscal_year}, ${r.semester}` : "");
  app.innerHTML = `
    <a class="back" href="#">← Back to requests</a>
    <div class="detailhead"><h1>${esc(r.tracking_no)}</h1><span class="tag ${esc(r.status)}">${esc(STATUS[r.status])}</span></div>
    <p class="muted" style="margin:6px 0 0">${r.kind === "SR" ? "Service request" : "Document request"} · received ${fmt(r.confirmed_at)} · ${daysSince(r.confirmed_at)} day(s) ago</p>
    <div class="grid2">
      <div class="panel"><h3 style="margin-top:0">Request</h3><dl>
        ${field("Requestor", r.name)}${field("Position/Designation", r.position)}${field("Office/Unit", r.office)}${field("Email (confirmed)", r.email)}
        ${extra}${field("Purpose", r.purpose)}
        ${r.file_name ? `<dt>${r.kind === "SR" ? "Uploaded document" : "Approved Activity Proposal"}</dt><dd>${esc(r.file_name)} ${r.file_size ? "(" + sizeTxt(r.file_size) + ")" : ""} <button type="button" data-dl="request">Download</button></dd>` : ""}
        ${r.record_name ? `<dt>Final copy (QA records)</dt><dd>${esc(r.record_name)} <button type="button" data-dl="record">Download</button></dd>` : ""}
        ${field("Claimed by", r.claimed_by)}
      </dl></div>
      <div>
        <div class="panel" id="acts"><h3 style="margin-top:0">Actions</h3>${actionsHtml(r)}</div>
        <div class="panel" style="margin-top:18px"><h3 style="margin-top:0">History</h3><ul class="hist">
          ${[...hist(r)].reverse().map(h => `<li><b>${esc(STATUS[h.status] || (h.status === "pending_confirmation" ? "Submitted" : h.status))}</b><small>${fmt(h.at)} · ${esc(h.actor_role === "oop" ? h.actor_name + " (Office of the President)" : h.actor_name)}</small>${h.note ? esc(h.note) : ""}</li>`).join("")}
        </ul><p class="hint" style="margin-top:10px">History can't be edited or deleted.</p></div>
      </div>
    </div>`;
  app.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => download(r.id, b.dataset.dl, b));
  bindActions(r);
}

async function download(id, which, btn) {
  btn.disabled = true;
  const res = await api("/api/staff-file", { id, which }, await S.token());
  btn.disabled = false;
  if (!res.ok) return flash(res.data.error || "Couldn't open the file.");
  location.assign(res.data.url);
}

function actionsHtml(r) {
  const s = r.status;
  if (s === "received") return `<p>Start working on this request.</p><button type="button" class="dark" data-a="start">Start review</button>`;
  if (s === "in_progress") return `
    <label class="opt"><input type="checkbox" id="needs-op" ${r.needs_president ? "checked" : ""}> Needs the President's signature</label>
    <div class="actions">
      ${r.needs_president ? `<button type="button" class="dark" data-a="forward">Initial and forward to Office of the President</button>`
                          : `<button type="button" class="go" data-a="ready">Ready for pickup</button>`}
      <button type="button" data-a="return">Return to requester</button>
    </div>`;
  if (s === "for_president") return `<p>With the Office of the President. They sign it, or return it unsigned, from their own account.</p>`;
  if (s === "signed") return `<p>Signed by the Office of the President. Mark it ready once the signed copy is back at the QA Office.</p>
    <button type="button" class="go" data-a="ready">Signed copy received: ready for pickup</button>`;
  if (s === "released") return `<p>Waiting for the requester to pick it up at the QA Office.</p>
    <div class="actions"><button type="button" class="go" data-a="claim">Mark as claimed</button><button type="button" data-a="reopen">Re-open (with reason)</button></div>`;
  return `<p class="muted">This request is closed and locked.</p><button type="button" data-a="reopen">Re-open (with reason)</button>`;
}

function bindActions(r) {
  const cb = document.getElementById("needs-op");
  if (cb) cb.onchange = async () => {
    cb.disabled = true;
    const res = await api("/api/staff-action", { id: r.id, action: "needs_president", flag: cb.checked }, await S.token());
    if (!res.ok) { cb.checked = !cb.checked; cb.disabled = false; return flash(res.data.error || "Couldn't save."); }
    r.needs_president = cb.checked;
    document.getElementById("acts").innerHTML = `<h3 style="margin-top:0">Actions</h3>${actionsHtml(r)}`; bindActions(r);
  };
  document.querySelectorAll("#acts [data-a]").forEach(b => b.onclick = () => act(r, b.dataset.a));
}

async function run(r, body, setErr) {
  const res = await api("/api/staff-action", { id: r.id, ...body }, await S.token());
  if (!res.ok) return setErr ? setErr("form", res.data.error || "Something went wrong.") : (flash(res.data.error || "Something went wrong."), false);
  await load(); detail(r.id);
  flash(`${r.tracking_no}: ${STATUS[res.data.status] || "updated"}.${res.data.emailed === true ? " The requester was emailed." : res.data.emailed === false ? " (The email to the requester couldn't be sent.)" : ""}`);
  return true;
}

function act(r, a) {
  if (a === "start") return run(r, { action: "start" });
  if (a === "forward") return ask("Initial and forward to the Office of the President", [{ id: "note", label: "Note for the Office of the President (optional, not shown to the requester)", type: "textarea" }],
    (v, setErr) => run(r, { action: "forward", note: v.note }, setErr));
  if (a === "return") return ask("Return to requester", [{ id: "note", label: "Reason (the requester will see this)", type: "textarea", req: true }],
    (v, setErr) => run(r, { action: "return", note: v.note }, setErr));
  if (a === "reopen") return ask("Re-open this request", [{ id: "note", label: "Reason for re-opening (the requester will see this)", type: "textarea", req: true }],
    (v, setErr) => run(r, { action: "reopen", note: v.note }, setErr));
  if (a === "claim") return ask("Mark as claimed", [{ id: "by", label: "Claimed by (name of the person who picked it up)", type: "text", req: true }],
    (v, setErr) => run(r, { action: "claim", claimedBy: v.by }, setErr));
  if (a === "ready") return ask(r.status === "signed" ? "Signed copy received: ready for pickup" : "Ready for pickup", [
      { id: "file", label: "Final copy for QA records (optional, .pdf or .docx). The requester never sees it.", type: "file" },
      { id: "note", label: "Note to requester (optional)", type: "textarea" },
    ], async (v, setErr) => {
      let record = null;
      if (v.file) {
        const fe = await checkFile(v.file, ["pdf", "docx"]); if (fe) return setErr("file", fe);
        const slot = await api("/api/staff-upload", { id: r.id, file: { name: v.file.name, size: v.file.size } }, await S.token());
        if (!slot.ok) return setErr("file", slot.data.error || "Couldn't upload.");
        if (!(await uploadToSlot(slot.data.url, v.file))) return setErr("file", "Upload failed. Try again.");
        record = { path: slot.data.path, name: v.file.name };
      }
      return run(r, { action: "ready", note: v.note, record }, setErr);
    });
}

(async () => {
  S = await requireStaff("qa");
  if (!S) return;
  if (await load()) route();
})();
