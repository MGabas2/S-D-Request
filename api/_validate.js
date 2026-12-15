// Server-side form rules. The browser checks the same things for quick
// feedback, but only this file decides what gets saved.
import { checkFileMeta } from "./_lib.js";
import { OFFICES, OTHER_OFFICE } from "../js/offices.js";

export const SR_CHOICES = ["Review of documents", "Request for activity/program evaluation", "Documents for signature"];
export const DOC_TYPES = ["Original copy", "Photocopy", "E-Copy", "Link (Google Form)"];
export const SPECIFIC = ["Certificate on Client Satisfaction Rating", "Activity / Program Evaluation", "Other"];
export const SEMS = ["1st Semester", "2nd Semester", "Summer"];
const GOOGLE_FORM = /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[^\s<>"']+$/i;
const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;

const str = (v, max) => {
  if (typeof v !== "string") return "";
  // strip control characters, trim
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
};

function fiscalYears() {
  const y = Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date()));
  return [y - 2, y - 1, y, y + 1].map(s => `${s}-${s + 1}`);
}

function common(b, e) {
  const out = {
    name: str(b.name, 120), email: str(b.email, 160).toLowerCase(),
    position: str(b.position, 120), office: str(b.office, 120), purpose: str(b.purpose, 1000),
  };
  if (!out.name) e.name = "Enter your name.";
  if (!EMAIL.test(out.email)) e.email = "Enter a valid email address.";
  if (!out.position) e.position = "Enter your position or designation.";
  // Office must be one from the list, or "Other" with the office typed in (that typed text is what's saved).
  if (out.office === OTHER_OFFICE) {
    out.office = str(b.officeOther, 120);
    if (!out.office) e.office = "Type your office or unit.";
  } else if (!OFFICES.includes(out.office)) e.office = "Select your office or unit from the list.";
  if (!out.purpose) e.purpose = "Enter the purpose of your request.";
  return out;
}

export function validate(b) {
  const e = {};
  const kind = b.kind === "SR" || b.kind === "DR" ? b.kind : "";
  if (!kind) return { errors: { form: "Unknown request type." } };
  const row = { kind, ...common(b, e) };
  let file = null, fileAllowed = null;

  if (kind === "SR") {
    row.choice = SR_CHOICES.includes(b.choice) ? b.choice : "";
    if (!row.choice) e.choice = "Choose a type of service.";
    const fe = checkFileMeta(b.file, ["docx"]);
    if (fe) e.file = fe; else { file = b.file; fileAllowed = ["docx"]; }
  } else {
    row.doc_type = DOC_TYPES.includes(b.docType) ? b.docType : "";
    if (!row.doc_type) e.type = "Choose a type of document.";
    const digital = row.doc_type === "E-Copy" || row.doc_type === "Link (Google Form)";
    row.link = null;
    if (row.doc_type === "Link (Google Form)") {
      const link = str(b.link, 500);
      if (!GOOGLE_FORM.test(link)) e.link = "Paste a Google Form link (https://docs.google.com/forms/… or https://forms.gle/…).";
      else row.link = link;
    }
    const c = b.copies;
    if (c === "na") row.copies = "Not applicable";
    else if (digital) e.copies = "Not applicable for E-Copy and Link.";
    else if (c === "n" && Number.isInteger(Number(b.copiesN)) && Number(b.copiesN) >= 1 && Number(b.copiesN) <= 10) row.copies = String(Number(b.copiesN));
    else if (c === "other" && Number.isInteger(Number(b.copiesOther)) && Number(b.copiesOther) >= 11 && Number(b.copiesOther) <= 500) row.copies = String(Number(b.copiesOther));
    else e.copies = c ? "Enter a valid number of copies." : "Choose the number of copies.";

    const d = SPECIFIC.includes(b.specific) ? b.specific : "";
    if (!d) e.doc = "Choose the document you need.";
    if (d === "Other") {
      const other = str(b.specificOther, 200);
      if (!other) e.docother = "Say which document you need."; else row.specific = "Other: " + other;
    } else row.specific = d;

    const needsFile = d === "Activity / Program Evaluation";
    // Fiscal year and semester only for the Certificate; Activity / Program Evaluation needs the file only.
    const needsFY = d === "Certificate on Client Satisfaction Rating";
    if (needsFile) {
      const fe = checkFileMeta(b.file, ["pdf", "docx"]);
      if (fe) e.file = fe; else { file = b.file; fileAllowed = ["pdf", "docx"]; }
    }
    row.fiscal_year = null; row.semester = null;
    if (needsFY) {
      if (!fiscalYears().includes(b.fiscalYear) || !SEMS.includes(b.semester)) e.fy = "Choose the fiscal year and semester.";
      else { row.fiscal_year = b.fiscalYear; row.semester = b.semester; }
    }
  }
  return { errors: e, row, file, fileAllowed };
}