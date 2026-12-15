// Step 1 of a request: check CAPTCHA + rate limit + every field, save it,
// and either email the confirm link (no file) or hand back a one-time,
// private upload slot for the file (finalize.js checks it afterwards).
import { admin, send, onlyPost, clientIp, ipKey, allow, verifyTurnstile, newToken, sha256,
         sendMail, cleanupExpired, extOf, BUCKET, APP_URL } from "./_lib.js";
import { validate } from "./_validate.js";

export async function sendConfirmEmail(row, token) {
  await sendMail({
    to: row.email,
    subject: "Confirm your request to the QA Office",
    lines: [
      `Hi ${row.name},`,
      `Please confirm your ${row.kind === "SR" ? "service" : "document"} request so the QA Office can receive it. This link expires in 24 hours.`,
      "If you didn't make this request, you can ignore this email.",
    ],
    button: { label: "Confirm my request", url: `${APP_URL}/confirm.html#t=${token}` },
  });
}

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const b = req.body || {};
    const ip = clientIp(req), key = ipKey(req);
    if (!(await allow("submit", key, 5, 3600))) return send(res, 429, { error: "Too many requests from this device in the last hour. Try again later." });
    if (!(await verifyTurnstile(b.turnstile, ip))) return send(res, 400, { errors: { captcha: "Security check failed. Please try again." } });

    const { errors, row, file } = validate(b);
    if (Object.keys(errors).length) return send(res, 400, { errors });
    await cleanupExpired();

    const db = admin();
    const token = newToken();
    const finalize = file ? newToken() : null;
    const insert = {
      ...row,
      status: file ? "pending_upload" : "pending_confirmation",
      // A file request gets its real tracking token only after the upload checks out.
      token_hash: sha256(file ? newToken() : token),
      finalize_hash: finalize ? sha256(finalize) : null,
    };
    const { data: saved, error } = await db.from("requests").insert(insert).select("id").single();
    if (error) { console.error(error); return send(res, 500, { error: "Couldn't save your request. Please try again." }); }
    await db.from("request_history").insert({ request_id: saved.id, status: "pending_confirmation", actor_role: "requester", actor_name: "Requester", note: "Submitted" });

    if (file) {
      const path = `${saved.id}/request.${extOf(file.name)}`;
      const { data: up, error: upErr } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
      if (upErr) { console.error(upErr); await db.from("requests").delete().eq("id", saved.id); return send(res, 500, { error: "Couldn't prepare the upload. Please try again." }); }
      await db.from("requests").update({ file_path: path, file_name: String(file.name).slice(0, 180) }).eq("id", saved.id);
      return send(res, 200, { ok: true, id: saved.id, finalize, upload: { url: up.signedUrl } });
    }
    await sendConfirmEmail(row, token);
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: e.message === "email_failed" ? "Your request was saved but the confirmation email couldn't be sent. Please try again in a few minutes." : "Something went wrong. Please try again." });
  }
}
