// Short-lived download link for staff. QA: any confirmed request's files.
// Office of the President: only the requester's file of a forwarded request.
import { admin, send, onlyPost, getStaff, BUCKET } from "./_lib.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const staff = await getStaff(req);
    if (!staff) return send(res, 401, { error: "Please sign in again." });
    const { id, which } = req.body || {};
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || !["request", "record"].includes(which)) return send(res, 400, { error: "Invalid request." });
    const db = admin();
    const { data: r } = await db.from("requests").select("id, status, file_path, file_name, record_path, record_name").eq("id", id).maybeSingle();
    if (!r || ["pending_upload", "pending_confirmation"].includes(r.status)) return send(res, 404, { error: "File not found." });
    if (staff.role === "oop") {
      if (which !== "request") return send(res, 403, { error: "Not allowed." });
      const { count } = await db.from("request_history").select("id", { count: "exact", head: true }).eq("request_id", id).eq("status", "for_president");
      if (!count) return send(res, 404, { error: "File not found." });
    }
    const path = which === "request" ? r.file_path : r.record_path;
    const name = which === "request" ? r.file_name : r.record_name;
    if (!path) return send(res, 404, { error: "No file attached." });
    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 60, { download: name || true });
    if (error) { console.error(error); return send(res, 500, { error: "Couldn't open the file." }); }
    return send(res, 200, { url: data.signedUrl });
  } catch (e) { console.error(e); return send(res, 500, { error: "Something went wrong. Please try again." }); }
}
