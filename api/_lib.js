// ============================================================
//  QA Office Requests — shared server helpers (Vercel functions)
//  Secrets come only from Vercel environment variables:
//    SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY,
//    TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY,
//    BREVO_API_KEY, MAIL_FROM_EMAIL, MAIL_FROM_NAME,
//    APP_URL, RATE_SALT
// ============================================================
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

export const BUCKET = "request-files";
export const MAX_BYTES = 10 * 1024 * 1024;
export const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");

let _admin;
export function admin() {
  if (!_admin) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Server is not configured.");
    _admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

export const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("base64url");

export function send(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(body);
}

export function onlyPost(req, res) {
  if (req.method !== "POST") { send(res, 405, { error: "Method not allowed." }); return false; }
  if (!String(req.headers["content-type"] || "").includes("application/json")) { send(res, 415, { error: "Send JSON." }); return false; }
  return true;
}

export function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
}
// IPs are never stored; only a salted hash for rate limiting.
export const ipKey = (req) => sha256("ip|" + clientIp(req) + "|" + (process.env.RATE_SALT || ""));

export async function allow(bucket, key, max, windowSeconds) {
  const { data, error } = await admin().rpc("rate_hit", {
    p_bucket: bucket, p_key_hash: key, p_max: max, p_window: `${windowSeconds} seconds`,
  });
  if (error) throw error;
  return data === true;
}

export async function verifyTurnstile(token, ip) {
  if (!token || typeof token !== "string" || token.length > 2048) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY || "", response: token, remoteip: ip }),
  });
  const j = await r.json().catch(() => ({}));
  return j.success === true;
}

// ── Email (Brevo transactional API) ──
const escHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export async function sendMail({ to, subject, lines, button }) {
  const text = lines.join("\n\n") + (button ? `\n\n${button.label}: ${button.url}` : "");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#111;max-width:560px">
    <p style="font-size:13px;color:#555;margin:0 0 12px">QA Office Requests</p>
    ${lines.map(l => `<p style="margin:0 0 12px">${escHtml(l).replace(/\n/g, "<br>")}</p>`).join("")}
    ${button ? `<p style="margin:18px 0"><a href="${escHtml(button.url)}" style="background:#ffe600;color:#111;border:1px solid #111;padding:12px 18px;text-decoration:none;font-weight:bold;display:inline-block">${escHtml(button.label)}</a></p>
    <p style="font-size:12px;color:#555;word-break:break-all">If the button doesn't work, open: ${escHtml(button.url)}</p>` : ""}
    <p style="font-size:12px;color:#555;margin-top:20px">This is an automated message. Please don't reply.</p></div>`;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY || "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_FROM_EMAIL, name: process.env.MAIL_FROM_NAME || "QA Office Requests" },
      to: [{ email: to }], subject, textContent: text, htmlContent: html,
    }),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    console.error("Brevo send failed", r.status, body.slice(0, 300));
    throw new Error("email_failed");
  }
}

// ── Staff session (Supabase Auth JWT) → staff row ──
export async function getStaff(req) {
  const h = String(req.headers.authorization || "");
  const jwt = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!jwt) return null;
  const { data, error } = await admin().auth.getUser(jwt);
  if (error || !data?.user) return null;
  const { data: s } = await admin().from("staff").select("user_id, name, role, active").eq("user_id", data.user.id).maybeSingle();
  return s && s.active ? s : null;
}

// ── File checks: by extension, size AND the file's first bytes ──
export function extOf(name) { return String(name || "").split(".").pop().toLowerCase(); }
export const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
};
export function checkFileMeta(file, allowed) {
  if (!file || typeof file !== "object") return "Choose a file.";
  const name = String(file.name || "");
  const ext = extOf(name);
  if (name.length > 180) return "File name is too long.";
  if (ext === "docm") return "Macro-enabled Word files (.docm) are not accepted.";
  if (!allowed.includes(ext)) return `Only ${allowed.map(a => "." + a).join(" or ")} files are accepted.`;
  const size = Number(file.size);
  if (!Number.isInteger(size) || size <= 0) return "File is empty.";
  if (size > MAX_BYTES) return "File is larger than 10 MB.";
  return "";
}
export async function verifyStoredFile(path, allowed) {
  const { data, error } = await admin().storage.from(BUCKET).download(path);
  if (error || !data) return { error: "Upload not found. Please try again." };
  const buf = Buffer.from(await data.arrayBuffer());
  const ext = extOf(path);
  if (!allowed.includes(ext)) return { error: "File type not allowed." };
  if (buf.length === 0 || buf.length > MAX_BYTES) return { error: "File is empty or larger than 10 MB." };
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isPdf = buf.subarray(0, 5).toString("latin1") === "%PDF-";
  if (ext === "docx" && !isZip) return { error: "This doesn't look like a real Word (.docx) file." };
  if (ext === "docx" && buf.includes(Buffer.from("vbaProject.bin"))) return { error: "Word files with macros are not accepted." };
  if (ext === "pdf" && !isPdf) return { error: "This doesn't look like a real PDF file." };
  return { size: buf.length };
}
export async function removeFiles(paths) {
  const list = paths.filter(Boolean);
  if (list.length) await admin().storage.from(BUCKET).remove(list).catch(() => {});
}

// Remove never-confirmed requests (and their files) older than 24 hours.
export async function cleanupExpired() {
  const { data } = await admin().rpc("cleanup_expired");
  if (Array.isArray(data) && data.length) await removeFiles(data);
}

export const STATUS_LABEL = {
  received: "Received at the QA Office",
  in_progress: "Under review at the QA Office",
  for_president: "At the Office of the President for signature",
  signed: "Signed by the President, on its way back to the QA Office",
  released: "Ready for pickup at the QA Office",
  claimed: "Claimed at the QA Office",
  returned: "Returned to the requester",
};
