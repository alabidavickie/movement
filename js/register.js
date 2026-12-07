import { supabase, SUPABASE_URL, SUPABASE_KEY, esc, flag, createCombo, renderSponsors } from "./common.js";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
} from "https://cdn.jsdelivr.net/npm/libphonenumber-js@1/max/+esm";

const $ = (s) => document.querySelector(s);
document.getElementById("yr").textContent = new Date().getFullYear();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const names = new Intl.DisplayNames(["en"], { type: "region" });
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const countries = getCountries()
  .map((cc) => {
    const label = names.of(cc);
    const dial = getCountryCallingCode(cc);
    return { value: cc, label, dial, flag: flag(cc), search: norm(`${label} ${cc} ${dial}`) };
  })
  .filter((c) => c.label && c.label !== c.value)
  .sort((a, b) => a.label.localeCompare(b.label));

const localeRegion = (navigator.language.split("-")[1] || "").toUpperCase();
const defaultDial = countries.some((c) => c.value === localeRegion) ? localeRegion : "NG";

const touched = new Set();
let settings = null;

const dialCombo = createCombo($("#dialCombo"), {
  id: "dialBtn",
  items: countries,
  placeholder: "Code",
  buttonText: (it) => `<span class="flag">${it.flag}</span><span>+${it.dial}</span>`,
  onChange: () => { touched.add("phone"); validate(); $("#phone").focus(); },
});
dialCombo.set(defaultDial);
dialCombo.button.setAttribute("aria-label", "Country calling code");

let phoneEdited = false;
const countryCombo = createCombo($("#countryCombo"), {
  id: "countryBtn",
  items: countries,
  placeholder: "Search and select your country",
  buttonText: (it) => `<span class="flag">${it.flag}</span><span>${esc(it.label)}</span>`,
  onChange: (it) => {
    touched.add("country");
    if (!phoneEdited) dialCombo.set(it.value); // keep calling code in step until they type a number
    validate();
  },
});
countryCombo.button.setAttribute("aria-labelledby", "countryLabel countryBtn");

/* ---------- Optional fields (admin-controlled) ---------- */
const OPTIONAL = {
  gender: { label: "Gender", options: ["Male", "Female", "Prefer not to say"] },
  age_range: { label: "Age range", options: ["Under 18", "18-24", "25-34", "35-44", "45-54", "55+"] },
  heard_from: { label: "How did you hear about us?", options: ["Social media", "Friend or family", "Community member", "Event or meetup", "Other"] },
  organisation: { label: "Organisation or school", text: true },
};
function renderExtras(of) {
  const html = Object.entries(OPTIONAL)
    .filter(([k]) => of?.[k])
    .map(([k, f]) => {
      const control = f.text
        ? `<input class="input" id="${k}" name="${k}" maxlength="120" autocomplete="organization">`
        : `<select class="select" id="${k}" name="${k}"><option value="">Select…</option>${f.options.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`;
      return `<div class="field" data-f="${k}"><label for="${k}">${esc(f.label)} <span class="req">*</span></label>${control}<div class="err">${f.text ? "Enter your organisation or school" : "Select an option"}</div></div>`;
    })
    .join("");
  $("#extraFields").innerHTML = html;
}

/* ---------- Validation ---------- */
function phoneCheck() {
  const raw = $("#phone").value.trim();
  const cc = dialCombo.value;
  if (!raw) return "Enter your phone number";
  if (!cc) return "Select your country code";
  if (/[^\d\s\-().+]/.test(raw)) return "Use digits only";
  const len = validatePhoneNumberLength(raw, cc);
  if (len === "TOO_SHORT") return "This number is too short for the selected country";
  if (len === "TOO_LONG") return "This number is too long for the selected country";
  const p = parsePhoneNumberFromString(raw, cc);
  if (!p || !p.isValid()) return "This isn't a valid number for the selected country";
  if (p.country !== cc) return `This number belongs to another country. Check the country code.`;
  return "";
}

function collectErrors() {
  const e = {};
  const name = $("#full_name").value.trim();
  if (name.length < 2 || !/\p{L}/u.test(name)) e.full_name = "Enter your full name";
  if (!EMAIL_RE.test($("#email").value.trim())) e.email = "Enter a valid email address";
  const pe = phoneCheck();
  if (pe) e.phone = pe;
  if (!countryCombo.value) e.country = "Select your country";
  if (!document.querySelector('input[name="member_type"]:checked')) e.member_type = "Choose one option";
  for (const [k, f] of Object.entries(OPTIONAL)) {
    if (!settings?.optional_fields?.[k]) continue;
    const v = $("#" + k).value.trim();
    if (f.text ? v.length < 2 : !v) e[k] = f.text ? "Enter your organisation or school" : "Select an option";
  }
  if (!$("#consent").checked) e.consent = "You must agree to continue";
  return e;
}

function showField(k, msg) {
  const f = document.querySelector(`.field[data-f="${k}"]`);
  if (!f) return;
  f.classList.toggle("invalid", !!msg);
  f.classList.toggle("valid", !msg && k !== "consent" && k !== "member_type");
  if (msg) f.querySelector(".err").textContent = msg;
}

function validate(showAll = false) {
  const errs = collectErrors();
  const fields = ["full_name", "email", "phone", "country", "member_type", "consent", ...Object.keys(OPTIONAL)];
  for (const k of fields) {
    if (showAll || touched.has(k)) showField(k, errs[k]);
  }
  const n = Object.keys(errs).length;
  const btn = $("#submit");
  btn.disabled = n > 0;
  btn.querySelector(".txt").textContent = n ? `Complete ${n} more field${n > 1 ? "s" : ""} to register` : "Register now";
  return errs;
}

const form = $("#form");
form.addEventListener("input", (e) => {
  const k = e.target.closest(".field")?.dataset.f;
  if (e.target.id === "phone") phoneEdited = true;
  if (k && (k === "member_type" || k === "consent" || e.target.tagName === "SELECT")) touched.add(k);
  // live-validate fields already touched
  validate();
});
form.addEventListener("focusout", (e) => {
  const k = e.target.closest(".field")?.dataset.f;
  if (k && !e.target.closest(".combo") && e.target.type !== "radio" && e.target.type !== "checkbox") {
    touched.add(k);
    if (e.target.id === "phone") {
      const p = parsePhoneNumberFromString($("#phone").value, dialCombo.value || undefined);
      if (p?.isValid()) $("#phone").value = p.formatNational();
    }
    validate();
  }
});
// Only allow phone characters
$("#phone").addEventListener("beforeinput", (e) => {
  if (e.data && /[^\d\s\-().+]/.test(e.data)) e.preventDefault();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const errs = validate(true);
  if (Object.keys(errs).length) {
    document.querySelector(".field.invalid input, .field.invalid button, .field.invalid select")?.focus();
    return;
  }
  const btn = $("#submit");
  const alertEl = $("#formError");
  alertEl.classList.remove("show");
  btn.disabled = true;
  btn.classList.add("loading");
  btn.querySelector(".txt").textContent = "Registering…";

  const payload = {
    full_name: $("#full_name").value.trim(),
    email: $("#email").value.trim(),
    phone: $("#phone").value.trim(),
    phone_country: dialCombo.value,
    country: countryCombo.value,
    member_type: document.querySelector('input[name="member_type"]:checked').value,
    consent: true,
    website: form.website.value,
  };
  for (const k of Object.keys(OPTIONAL)) if (settings?.optional_fields?.[k]) payload[k] = $("#" + k).value.trim();

  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (data.fields) for (const [k, m] of Object.entries(data.fields)) { touched.add(k); showField(k, m); }
      alertEl.textContent = data.error || "Something went wrong. Please try again.";
      alertEl.classList.add("show");
      btn.classList.remove("loading");
      validate();
      if (data.fields) btn.disabled = false;
      return;
    }
    showSuccess(data);
  } catch {
    alertEl.textContent = "Network error. Check your connection and try again.";
    alertEl.classList.add("show");
    btn.classList.remove("loading");
    btn.disabled = false;
    btn.querySelector(".txt").textContent = "Try again";
  }
});

function showSuccess({ code, name }) {
  const first = (name || "").split(" ")[0];
  const emailOn = settings?.email_enabled;
  $("#card").innerHTML = `
    <div class="success">
      <div class="tick" aria-hidden="true">✓</div>
      <h2>You're in${first ? `, ${esc(first)}` : ""}!</h2>
      <p class="muted">Your registration is confirmed. Keep your registration ID:</p>
      <div class="code">${esc(code)}</div>
      <p class="muted" style="font-size:14px">${emailOn ? "A confirmation has been sent to your email. Check your spam folder if you don't see it." : "Take a screenshot of this page for your records."}</p>
      <button class="btn ghost small" onclick="location.reload()">Register someone else</button>
    </div>`;
  $("#card").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- Load settings ---------- */
async function load() {
  const { data } = await supabase.from("settings").select("*").eq("id", 1).single();
  settings = data;
  if (data) {
    document.querySelectorAll("[data-s]").forEach((el) => {
      const v = data[el.dataset.s];
      if (v != null) el.textContent = v;
    });
    document.title = `Register | ${data.event_name}`;
    renderExtras(data.optional_fields);
    if (!data.registration_open) {
      $(".eyebrow").textContent = "Registration closed";
      $("#card").innerHTML = `<div class="closed"><h2>Registration is closed</h2><p class="muted">Thank you for your interest. Follow our updates for the next event.</p></div>`;
    }
  }
  validate();
}
load();
renderSponsors($("#sponsors"));
