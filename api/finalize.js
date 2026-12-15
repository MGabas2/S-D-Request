// Step 2 (only for requests with a file): the browser has uploaded the file
// straight to private storage; now check its real contents before emailing
// the confirm link. A bad file deletes the whole request.
import { admin, send, onlyPost, ipKey, allow, newToken, sha256, verifyStoredFile, removeFiles } from "./_lib.js";
import { sendConfirmEmail } from "./submit.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const { id, finalize } = req.body || {};
    if (!(await allow("finalize", ipKey(req), 10, 3600))) return send(res, 429, { error: "Too many attempts. Try again later." });
    if (typeof id !== "string" || typeof finalize !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: "Invalid request." });
    const db = admin();
    const { data: r } = await db.from("requests").select("id, kind, name, email, status, finalize_hash, file_path, doc_type, specific").eq("id", id).maybeSingle();
    if (!r || r.status !== "pending_upload" || r.finalize_hash !== sha256(finalize)) return send(res, 400, { error: "This upload has expired. Please submit the form again." });

    const allowed = r.kind === "SR" ? ["docx"] : ["pdf", "docx"];
    const check = await verifyStoredFile(r.file_path, allowed);
    if (check.error) {
      await removeFiles([r.file_path]);
      await db.from("requests").delete().eq("id", r.id);
      return send(res, 400, { errors: { file: check.error } });
    }
    const token = newToken();
    await db.from("requests").update({ status: "pending_confirmation", token_hash: sha256(token), finalize_hash: null, file_size: check.size }).eq("id", r.id);
    await sendConfirmEmail(r, token);
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: e.message === "email_failed" ? "Your request was saved but the confirmation email couldn't be sent. Please try again in a few minutes." : "Something went wrong. Please try again." });
  }
}
