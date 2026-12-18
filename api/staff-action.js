// Every QA / Office of the President status change. The database function
// staff_action() re-checks the staff role and the allowed order of steps,
// and writes the date/time/who into the history.
import { admin, send, onlyPost, getStaff, verifyStoredFile, removeFiles, sendMail, STATUS_LABEL, APP_URL } from "./_lib.js";

const ACTIONS = { qa: ["start", "needs_president", "forward", "ready", "return", "claim", "reopen"], oop: ["sign", "oop_return"] };
const MESSAGES = {
  not_staff: [403, "Your account is not allowed to do this."],
  not_found: [404, "Request not found."],
  bad_state: [409, "This request has changed. Refresh the page and try again."],
  bad_action: [400, "Unknown action."],
  reason_required: [400, "Please give a reason."],
  name_required: [400, "Enter the name of the person who picked it up."],
  note_too_long: [400, "The note is too long (1,000 characters max)."],
};

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const staff = await getStaff(req);
    if (!staff) return send(res, 401, { error: "Please sign in again." });
    const b = req.body || {};
    if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return send(res, 400, { error: "Invalid request." });
    if (!ACTIONS[staff.role].includes(b.action)) return send(res, 403, { error: "Your account is not allowed to do this." });

    // Optional final copy for QA records: must be a file this request's upload slot created, and pass the content check.
    let rec = { path: null, name: null, size: null };
    if (b.action === "ready" && b.record && b.record.path) {
      const p = String(b.record.path);
      if (!p.startsWith(`${b.id}/record-`)) return send(res, 400, { error: "Invalid file." });
      const check = await verifyStoredFile(p, ["pdf", "docx"]);
      if (check.error) { await removeFiles([p]); return send(res, 400, { error: check.error }); }
      rec = { path: p, name: String(b.record.name || "").slice(0, 180), size: check.size };
    }

    const { data, error } = await admin().rpc("staff_action", {
      p_actor: staff.user_id, p_request: b.id, p_action: b.action,
      p_note: typeof b.note === "string" ? b.note.slice(0, 1000) : null,
      p_flag: typeof b.flag === "boolean" ? b.flag : null,
      p_claimed_by: typeof b.claimedBy === "string" ? b.claimedBy.slice(0, 120) : null,
      p_record_path: rec.path, p_record_name: rec.name, p_record_size: rec.size,
    });
    if (error) {
      const code = Object.keys(MESSAGES).find(k => String(error.message).includes(k));
      if (!code) console.error(error);
      const [status, msg] = MESSAGES[code] || [500, "Something went wrong. Please try again."];
      if (rec.path) await removeFiles([rec.path]);
      return send(res, status, { error: msg });
    }
    const r = Array.isArray(data) ? data[0] : null;

    // Email the requester only when they have to act: pick it up, or fix and resubmit.
    // Every other step shows on their tracking page. null = no email for this step.
    let emailed = null;
    if (r && ["released", "returned"].includes(r.status)) {
      emailed = false;
      const show = Boolean(r.note); // the "ready" or "return" note is meant for the requester
      try {
        await sendMail({
          to: r.email,
          subject: `${r.tracking_no}: ${STATUS_LABEL[r.status] || r.status}`,
          lines: [
            `Hi ${r.name},`,
            `Your request ${r.tracking_no} is now: ${STATUS_LABEL[r.status] || r.status}.`,
            ...(show ? [`Note from the ${staff.role === "oop" ? "Office of the President" : "QA Office"}: ${r.note}`] : []),
            ...(r.status === "released" ? ["Please bring your tracking number when you pick it up at the QA Office."] : []),
            "You can check its progress anytime with your tracking link or tracking number.",
          ],
          button: APP_URL ? { label: "Track my request", url: `${APP_URL}/#track` } : null,
        });
        emailed = true;
      } catch (e) { console.error("status mail", e); }
    }
    return send(res, 200, { ok: true, status: r?.status, emailed });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Something went wrong. Please try again." });
  }
}
