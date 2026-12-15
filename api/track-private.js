// Private tracking link from the requester's email: status, dates and the QA notes meant for them.
import { admin, send, onlyPost, ipKey, allow, sha256 } from "./_lib.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const { token } = req.body || {};
    if (!(await allow("track-private", ipKey(req), 30, 60))) return send(res, 429, { error: "Too many requests. Wait a minute and try again." });
    if (typeof token !== "string" || token.length < 30 || token.length > 80) return send(res, 400, { error: "Tracking link not valid." });
    const { data, error } = await admin().rpc("private_track", { p_token_hash: sha256(token) });
    if (error) { console.error(error); return send(res, 500, { error: "Something went wrong. Please try again." }); }
    if (!data) return send(res, 404, { error: "Tracking link not found. Check the link in your email." });
    return send(res, 200, data);
  } catch (e) { console.error(e); return send(res, 500, { error: "Something went wrong. Please try again." }); }
}
