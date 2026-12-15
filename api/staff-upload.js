// QA only: private upload slot for the final copy kept for QA records.
import { admin, send, onlyPost, getStaff, checkFileMeta, extOf, BUCKET } from "./_lib.js";

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  try {
    const staff = await getStaff(req);
    if (!staff || staff.role !== "qa") return send(res, 403, { error: "Not allowed." });
    const { id, file } = req.body || {};
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: "Invalid request." });
    const fe = checkFileMeta(file, ["pdf", "docx"]);
    if (fe) return send(res, 400, { error: fe });
    const { data: r } = await admin().from("requests").select("status").eq("id", id).maybeSingle();
    if (!r || !["in_progress", "signed"].includes(r.status)) return send(res, 409, { error: "This request has changed. Refresh the page." });
    const path = `${id}/record-${Date.now()}.${extOf(file.name)}`;
    const { data, error } = await admin().storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) { console.error(error); return send(res, 500, { error: "Couldn't prepare the upload." }); }
    return send(res, 200, { url: data.signedUrl, path });
  } catch (e) { console.error(e); return send(res, 500, { error: "Something went wrong. Please try again." }); }
}
