# QA Office Requests — BatSC

Service Request and Document Request forms for the Quality Assurance Office, with tracking for requesters and staff pages for QA and the Office of the President (OP).

- **Requesters** have no account. They fill in the form, confirm their email, and get a tracking number, a private tracking link, and a QR code. They can only *view* status, never download or edit.
- **QA staff** receive every confirmed request, update its status, initial and forward it to OP when a signature is needed, and mark it Ready for pickup / Claimed.
- **OP staff** only see requests QA has forwarded. They download the file to print, then mark it Signed or Return it unsigned with a reason.
- Every status change is recorded with the time and the staff member's name. History can't be edited or deleted.

## Pages

| Page | Who | What |
|---|---|---|
| `/` | Anyone | Home, both forms, "Track a request" lookup (status and dates only) |
| `/confirm.html` | Requester | Opened from the confirmation email |
| `/track.html` | Requester | Private tracking page with QR (link from email) |
| `/poster.html` | QA | Printable QR poster for the office |
| `/staff.html` | Staff | Sign in |
| `/qa.html` | QA | Tracker, actions, history, Excel export |
| `/oop.html` | OP | Forwarded requests, download to print, sign / return |

## Stack

Static pages + Vercel serverless functions (`/api`) + Supabase (Postgres, Auth, Storage) + Cloudflare Turnstile (CAPTCHA) + Brevo (email).
Libraries are served from `/vendor` (no CDN scripts), so the Content-Security-Policy only allows this site and Cloudflare Turnstile.

## Security model

- Browsers never write to the database. Every write goes through `/api/*`, which uses the service-role key (server only) and calls database functions that check roles and allowed status changes.
- Staff read through Row Level Security: QA sees confirmed requests; OP sees only forwarded ones. Token columns are hidden from staff.
- Tracking tokens are stored only as SHA-256 hashes and travel in the URL `#fragment`, so they don't reach server logs or the Referer header.
- Uploads: .docx/.pdf only, 10 MB max, checked by extension and real file contents; Word files with macros are rejected. Files sit in a private bucket; staff get 60-second download links.
- Rate limits per IP (hashed with `RATE_SALT`), Turnstile on every form submit, unconfirmed requests auto-deleted after 24 hours.

---

## Setup (one time)

### 1. Database — already done
The Supabase project `besvswicmvfecwzmxrtx` already has everything. `sql/schema.sql` is a copy, only for rebuilding on a new empty project.

In Supabase → **Authentication → Sign In / Providers → Email**: turn **off "Allow new users to sign up"**. Staff accounts are created by you only.

### 2. Cloudflare Turnstile
Cloudflare dashboard → Turnstile → Add widget → add your Vercel domain (e.g. `qa-office-requests.vercel.app`) → Managed. Copy the site key and secret key.
For a first test you can use Cloudflare's test keys (always pass): site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`. Replace them before real use.

### 3. Brevo
Brevo → Senders, Domains & Dedicated IPs → add and verify the sender email. Then SMTP & API → API keys → create a key.
Note: a Gmail sender sent through Brevo often lands in spam. A school-domain address (@batanesstatecollege.edu.ph) with the domain authenticated in Brevo is much more reliable.

### 4. GitHub + Vercel
1. GitHub Desktop → File → Add local repository → this folder → "create a repository" → Publish (keep it **Private** if you like; nothing secret is in the code either way).
2. Vercel → Add New → Project → import the repo → Framework preset **Other** → no build command.
3. Settings → Environment Variables → add everything in `.env.example` (Production and Preview). Never paste keys in chat or commit them.
4. Redeploy after adding the variables.

### 5. Staff accounts (one per person)
1. Supabase → Authentication → Users → **Add user** → email + strong password → tick "Auto confirm user".
2. Supabase → SQL Editor:
   ```sql
   insert into public.staff (user_id, name, role)
   select id, 'Full Name', 'qa'     -- 'oop' for the Office of the President
   from auth.users where email = 'person@example.com';
   ```
3. To disable someone: `update public.staff set active = false where user_id = (select id from auth.users where email = '...');`
4. Password reset: set a new password from Authentication → Users (or set up Brevo SMTP under Authentication → Emails to send reset emails).

### 6. Poster
Open `/poster.html` on the live site and print it for the QA Office.

## Things to know

- **Free plan pause:** Supabase pauses a free project after about a week with no activity. Restore it from the dashboard if the site stops loading requests.
- **Emails have no QR image** (many mail apps block images). The QR is on the private tracking page.
- The sandbox where this was built could not reach Supabase, Brevo or Cloudflare, so the first real end-to-end test has to happen after deploy (see checklist).
