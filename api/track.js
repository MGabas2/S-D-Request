// Public lookup by tracking number: status and dates ONLY (nothing personal).
import { admin, send, onlyPost, ipKey, allow } from "./_lib.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const no = String((req.body || {}).no || "").toUpperCase().replace(/\s+/g, "");
    if (!(await allow("track", ipKey(req), 10, 60))) return send(res, 429, { error: "Too many lookups. Wait a minute and try again." });
    if (!/^(SR|DR)-\d{4}-[A-Z0-9]{6}$/.test(no)) return send(res, 400, { error: "Enter a tracking number like SR-2026-K7P4QX." });
    const { data, error } = await admin().rpc("public_track", { p_tracking_no: no });
    if (error) { console.error(error); return send(res, 500, { error: "Something went wrong. Please try again." }); }
    if (!data) return send(res, 404, { error: "No request found with that tracking number." });
    return send(res, 200, data);
  } catch (e) { console.error(e); return send(res, 500, { error: "Something went wrong. Please try again." }); }
}
