// Public, non-secret settings the browser needs. Never put secret keys here.
import { send } from "./_lib.js";
export default function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
  res.setHeader("Cache-Control", "public, max-age=300");
  res.status(200).json({
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "",
  });
}
