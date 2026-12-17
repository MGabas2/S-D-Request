// ============================================================
//  Office of the President — requests QA has initialed and forwarded
//  (the database only returns those; RLS enforces it, not this page)
// ============================================================
import { esc, fmt, sizeTxt, api, ask, flash, STATUS } from "./common.js";
import { requireStaff } from "./staff.js";

const app = document.getElementById("app");
const COLS = "id, kind, tracking_no, status, name, position, office, purpose, choice, specific, doc_type, file_name, file_size, confirmed_at, request_history(status, at, actor_name, actor_role, note)";
const GROUPS = { for_president: "For signature", signed: "Signed", other: "Back with QA" };
let S, rows = [], group = "for_president", timer;

const hist = (r) => [...(r.request_history || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
const forward = (r) => hist(r).filter(h => h.status === "for_president").at(-1);
const groupOf = (r) => r.status === "for_president" ? "for_president" : r.status === "signed" ? "signed" : "other";

async function load() {
  const { data, error } = await S.sb.from("requests").select(COLS).limit(2000);
  if (error) { flash("Couldn't load requests. Refresh the page."); return false; }
  rows = (data || []).sort((a, b) => new Date(forward(b)?.at || 0) - new Date(forward(a)?.at || 0));
  return true;
}

function route() {
  clearInterval(timer);
  const id = location.hash.startsWith("#r-") ? location.hash.slice(3) : "";
  if (id) return detail(id);
  list();
  timer = setInterval(async () => { if (!document.hidden && !document.querySelector("dialog[open]") && await load()) list(); }, 60000);
}
window.addEventListener("hashchange", route);

function list() {
  const shown = rows.filter(r => groupOf(r) === group);
  app.innerHTML = `
    <div class="pagehead">
      <div><h1>For the President's signature</h1><p>Requests the QA Office has initialed and forwarded.</p></div>
      <button type="button" id="refresh">Refresh</button>
    </div>
    <div class="chips" role="group" aria-label="Filter" style="margin-top:24px">${Object.entries(GROUPS).map(([k, l]) => `<button type="button" class="chip" data-g="${k}" aria-pressed="${group === k}">${l} ${rows.filter(r => groupOf(r) === k).length}</button>`).join("")}</div>
    ${shown.length ? `<div class="tablecard" style="margin-top:16px"><table class="stack"><thead><tr><th>Tracking no.</th><th>Forwarded</th><th>Requestor</th><th>Request</th><th>Status</th></tr></thead><tbody>
      ${shown.map(r => `<tr data-id="${esc(r.id)}" tabindex="0"><td data-l="Tracking no."><b>${esc(r.tracking_no)}</b></td><td data-l="Forwarded">${fmt(forward(r)?.at)}<br><span class="muted" style="font-size:13px">${esc(forward(r)?.actor_name || "")}</span></td>
        <td data-l="Requestor">${esc(r.name)}<br><span class="muted" style="font-size:13px">${esc(r.office)}</span></td><td data-l="Request">${esc(r.kind === "SR" ? r.choice : r.specific)}</td>
        <td data-l="Status"><span class="tag ${esc(r.status)}">${esc(STATUS[r.status])}</span></td></tr>`).join("")}
      </tbody></table></div>`
      : `<div class="empty" style="margin-top:16px">${group === "for_president" ? "Nothing waiting for signature. Requests appear here when the QA Office initials and forwards them." : "Nothing here."}</div>`}`;
  app.querySelectorAll(".chip").forEach(b => b.onclick = () => { group = b.dataset.g; list(); });
  document.getElementById("refresh").onclick = async () => { if (await load()) list(); };
  app.querySelectorAll("tbody tr").forEach(tr => { const go = () => location.hash = "#r-" + tr.dataset.id; tr.onclick = go; tr.onkeydown = (e) => { if (e.key === "Enter") go(); }; });
}

async function detail(id) {
  let r = rows.find(x => x.id === id);
  if (!r) { await load(); r = rows.find(x => x.id === id); }
  if (!r) { app.innerHTML = `<div class="notice bad">Request not found, or it was never forwarded to the Office of the President.</div><a class="btn" href="#">Back</a>`; return; }
  const field = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : "";
  const fwd = forward(r);
  app.innerHTML = `
    <a class="back" href="#">← Back to list</a>
    <div class="detailhead"><h1>${esc(r.tracking_no)}</h1><span class="tag ${esc(r.status)}">${esc(STATUS[r.status])}</span></div>
    <p class="muted" style="margin:6px 0 0">${fwd ? `${esc(fwd.note || "Forwarded")} · ${esc(fwd.actor_name)} · ${fmt(fwd.at)}` : ""}</p>
    <div class="grid2">
      <div class="panel"><h3 style="margin-top:0">Request</h3><dl>
        ${field("Requestor", r.name)}${field("Position/Designation", r.position)}${field("Office/Unit", r.office)}
        ${field(r.kind === "SR" ? "Type of service" : "Document requested", r.kind === "SR" ? r.choice : r.specific)}${field("Purpose", r.purpose)}
      </dl>
      ${r.file_name ? `<h3>File to print</h3><p style="margin:0">${esc(r.file_name)} ${r.file_size ? "(" + sizeTxt(r.file_size) + ")" : ""}</p>
        <div class="actions"><button type="button" id="dl">Download to print</button></div>` : `<p class="muted">No file attached.</p>`}
      </div>
      <div>
        <div class="panel" id="acts"><h3 style="margin-top:0">Actions</h3>
          ${r.status === "for_president"
            ? `<p>After printing and signing, mark it signed so the QA Office knows it's coming back.</p>
               <div class="actions"><button type="button" class="go" data-a="sign">Mark as signed</button><button type="button" data-a="oop_return">Return unsigned</button></div>`
            : `<p class="muted">No action needed. ${r.status === "signed" ? "Waiting for the QA Office to receive the signed copy." : "This request is back with the QA Office."}</p>`}
        </div>
        <div class="panel" style="margin-top:18px"><h3 style="margin-top:0">History</h3><ul class="hist">
          ${[...hist(r)].reverse().map(h => `<li><b>${esc(STATUS[h.status] || (h.status === "pending_confirmation" ? "Submitted" : h.status))}</b><small>${fmt(h.at)} · ${esc(h.actor_role === "oop" ? h.actor_name + " (Office of the President)" : h.actor_name)}</small>${h.note ? esc(h.note) : ""}</li>`).join("")}
        </ul></div>
      </div>
    </div>`;
  const dl = document.getElementById("dl");
  if (dl) dl.onclick = async () => {
    dl.disabled = true;
    const res = await api("/api/staff-file", { id: r.id, which: "request" }, await S.token());
    dl.disabled = false;
    if (!res.ok) return flash(res.data.error || "Couldn't open the file.");
    location.assign(res.data.url);
  };
  document.querySelectorAll("#acts [data-a]").forEach(b => b.onclick = () => {
    const sign = b.dataset.a === "sign";
    ask(sign ? "Mark as signed" : "Return unsigned to the QA Office",
      [{ id: "note", label: sign ? "Remarks (optional)" : "Reason (QA and the requester will see this)", type: "textarea", req: !sign }],
      async (v, setErr) => {
        const res = await api("/api/staff-action", { id: r.id, action: b.dataset.a, note: v.note }, await S.token());
        if (!res.ok) return setErr("form", res.data.error || "Something went wrong.");
        await load(); detail(r.id);
        flash(`${r.tracking_no}: ${STATUS[res.data.status]}.`);
        return true;
      });
  });
}

(async () => {
  S = await requireStaff("oop");
  if (!S) return;
  if (await load()) route();
})();
