// Email confirmation link → tracking number + private tracking link by email.
import { admin, send, onlyPost, ipKey, allow, sha256, sendMail, APP_URL } from "./_lib.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const { token } = req.body || {};
    if (!(await allow("confirm", ipKey(req), 30, 3600))) return send(res, 429, { error: "Too many attempts. Try again later." });
    if (typeof token !== "string" || token.length < 30 || token.length > 80) return send(res, 400, { error: "This link is not valid." });
    const { data, error } = await admin().rpc("confirm_request", { p_token_hash: sha256(token) });
    if (error) { console.error(error); return send(res, 500, { error: "Something went wrong. Please try again." }); }
    const r = Array.isArray(data) ? data[0] : null;
    if (!r) return send(res, 400, { error: "This link is not valid or has expired. Please submit your request again." });
    if (!r.already) {
      await sendMail({
        to: r.email,
        subject: `${r.tracking_no}: request received`,
        lines: [
          `Hi ${r.name},`,
          "Your request has been received by the QA Office.",
          `Tracking number: ${r.tracking_no}`,
          "Check where your request is anytime: enter the tracking number under \"Track a request\" on the request page, or use the button below (it also shows a QR code). Finished documents are picked up in person at the QA Office.",
          "We'll email you again when it's ready for pickup, or if it's returned to you with a note.",
        ],
        button: { label: "Open my tracking page", url: `${APP_URL}/track.html#t=${token}` },
      }).catch((e) => console.error("confirm mail", e));
    }
    return send(res, 200, { ok: true, trackingNo: r.tracking_no });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Something went wrong. Please try again." });
  }
}
