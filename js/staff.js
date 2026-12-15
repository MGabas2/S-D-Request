// Staff session helpers (QA Office and Office of the President).
import { config } from "./common.js";

let _sb;
export async function client() {
  if (!_sb) {
    const c = await config();
    _sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  return _sb;
}

// Returns { sb, token, staff } or redirects to the sign-in page.
export async function requireStaff(role) {
  const sb = await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace("/staff.html"); return null; }
  const { data: staff } = await sb.from("staff").select("user_id, name, role, active").eq("user_id", session.user.id).maybeSingle();
  if (!staff || !staff.active) { await sb.auth.signOut(); location.replace("/staff.html?e=noaccess"); return null; }
  if (staff.role !== role) { location.replace(staff.role === "qa" ? "/qa.html" : "/oop.html"); return null; }
  document.getElementById("who").textContent = `Signed in as ${staff.name}`;
  const out = document.getElementById("signout");
  out.hidden = false;
  out.onclick = async () => { await sb.auth.signOut(); location.replace("/staff.html"); };
  return { sb, staff, token: async () => (await sb.auth.getSession()).data.session?.access_token };
}
