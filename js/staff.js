// Staff session helpers (QA Office and Office of the President).
//
// Each role keeps its own saved session, so a QA account and an OP account
// can be signed in at the same time in one browser (different tabs) without
// one logging the other out. The sign-in page uses a short-lived "login"
// slot, then hands the session to the role's slot.
import { config } from "./common.js";

export const SLOTS = { qa: "sdr-auth-qa", oop: "sdr-auth-oop", login: "sdr-auth-login" };
const _sb = {};

export async function client(slot = "login") {
  if (!SLOTS[slot]) throw new Error("Unknown session slot");
  if (!_sb[slot]) {
    const c = await config();
    _sb[slot] = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
      auth: {
        storageKey: SLOTS[slot],
        persistSession: slot !== "login",
        autoRefreshToken: slot !== "login",
        detectSessionInUrl: false,
      },
    });
  }
  return _sb[slot];
}

// Move a fresh sign-in into the role's own slot.
export async function adoptSession(role, session) {
  const sb = await client(role);
  const { error } = await sb.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw error;
}

// Remove the old single shared session left by earlier versions (sb-<project>-auth-token).
export function clearLegacySession() {
  try {
    for (const k of Object.keys(localStorage)) if (/^sb-.+-auth-token$/.test(k)) localStorage.removeItem(k);
  } catch { /* storage blocked: nothing to clear */ }
}

// Returns { sb, token, staff } or redirects to the sign-in page.
export async function requireStaff(role) {
  const sb = await client(role);
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace("/staff.html"); return null; }
  const { data: staff } = await sb.from("staff").select("user_id, name, role, active").eq("user_id", session.user.id).maybeSingle();
  if (!staff || !staff.active) { await sb.auth.signOut({ scope: "local" }); location.replace("/staff.html?e=noaccess"); return null; }
  if (staff.role !== role) { await sb.auth.signOut({ scope: "local" }); location.replace("/staff.html"); return null; }
  document.getElementById("who").textContent = `Signed in as ${staff.name}`;
  const out = document.getElementById("signout");
  out.hidden = false;
  // "local" signs out only this browser's session for this role, not the person's other devices.
  out.onclick = async () => { await sb.auth.signOut({ scope: "local" }); location.replace("/staff.html"); };
  return { sb, staff, token: async () => (await sb.auth.getSession()).data.session?.access_token };
}
