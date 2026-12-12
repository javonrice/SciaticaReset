// Cloudflare Worker: serves /public as static assets and handles the quiz API.
// Bindings (wrangler.jsonc): ASSETS (static files), DB (D1).
// No secrets live in this file. Email sending (Resend) is wired later with `wrangler secret put`.

import { handleConfig, handleCheckout, handleOrder, handleUpsell, handleDay1, handlePortal, handleWebhook } from "./checkout.js";
import { checkoutMode } from "./stripe.js";
import { QUESTIONS, TYPES, RED_FLAGS, DOCTOR_CLEARANCE_TEXT, scoreAnswers, isComplete, redFlagRoute } from "../public/js/quiz-data.js";

const EVENT_NAMES = new Set([
  "page_view", "quiz_start", "question_answered", "red_flag_stop", "red_flag_clear", "doctor_recheck_start", "doctor_clearance",
  "email_submitted", "result_view", "cta_click",
]);

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function readJson(request, maxBytes = 8192) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text);
}

function cleanUtm(utm) {
  const out = {};
  if (utm && typeof utm === "object") {
    for (const [k, v] of Object.entries(utm).slice(0, 8)) {
      if (/^(utm_[a-z]+|src)$/.test(k) && typeof v === "string") out[k] = v.slice(0, 100);
    }
  }
  return out;
}

export async function handleLead(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ ok: false, error: "bad_email" }, 400);
  if (body.consent !== true) return json({ ok: false, error: "no_consent" }, 400);
  // Re-check the safety screen on the server: adults only, and every red flag answered exactly "no".
  if (body.age !== "yes") return json({ ok: false, error: "age_gate" }, 400);
  const doctorCleared = body.doctorCleared === true;
  if (redFlagRoute(body.flags, { doctorCleared }) !== null) return json({ ok: false, error: "red_flag" }, 400);
  // Doctor-first clearance is logged with the server's timestamp and the browser's tick time.
  const clearedAt = doctorCleared ? new Date().toISOString() : null;
  const clearedAtClient = doctorCleared && typeof body.clearedAt === "string" ? body.clearedAt.slice(0, 40) : null;

  // Keep only known question ids and option ids.
  const answers = {};
  for (const q of QUESTIONS) {
    const v = body.answers?.[q.id];
    if (q.options.some((o) => o.id === v)) answers[q.id] = v;
  }
  if (!isComplete(answers)) return json({ ok: false, error: "incomplete" }, 400);

  // Score on the server; never trust a type sent by the browser. Type is logged on every completion
  // so Numbers can track the Mixed share.
  const { type, addOn } = scoreAnswers(answers);
  await env.DB.prepare(
    `INSERT INTO leads (email, type, add_on, answers, utm, consent_health_data, consent_text_version, created_at,
       doctor_cleared_at, doctor_cleared_at_client)
     VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?7, ?8, ?9)
     ON CONFLICT(email) DO UPDATE SET type = ?2, add_on = ?3, answers = ?4, utm = ?5, consent_health_data = 1,
       consent_text_version = ?6, updated_at = ?7, doctor_cleared_at = ?8, doctor_cleared_at_client = ?9`
  )
    .bind(email, type, addOn, JSON.stringify(answers), JSON.stringify(cleanUtm(body.utm)), "v1", new Date().toISOString(),
      clearedAt, clearedAtClient)
    .run();
  if (doctorCleared) await logDoctorOk(env, email, "site", clearedAtClient);
  return json({ ok: true, type, addOn, name: TYPES[type].name });
}

export async function handleEvent(request, env) {
  let body;
  try {
    body = await readJson(request, 2048);
  } catch {
    return json({ ok: false }, 400);
  }
  if (!EVENT_NAMES.has(body.name)) return json({ ok: false }, 400);
  const props = {};
  for (const [k, v] of Object.entries(body.props || {}).slice(0, 5)) {
    if (["q", "type", "route"].includes(k)) props[k] = String(v).slice(0, 40);
  }
  await env.DB.prepare("INSERT INTO events (name, props, utm, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(body.name, JSON.stringify(props), JSON.stringify(cleanUtm(body.utm)), new Date().toISOString())
    .run();
  return json({ ok: true });
}

// Doctor-check return path (R11, R12). One record for the site's tick and the voice agent's log_doctor_ok.
async function logDoctorOk(env, email, source, clientTime = null) {
  await env.DB.prepare(
    "INSERT INTO doctor_clearances (email, statement, source, cleared_at, cleared_at_client) VALUES (?1, ?2, ?3, ?4, ?5)"
  )
    .bind(email, DOCTOR_CLEARANCE_TEXT, source, new Date().toISOString(), clientTime)
    .run();
}

// Voice agent server tool. Called only after the caller re-answers R1-R10 all "no" and confirms the statement.
// Input: { email, flags: { R1..R10: "no" }, confirmed: true }. Needs `Authorization: Bearer <AGENT_TOKEN>`
// (set with `wrangler secret put AGENT_TOKEN`; never committed).
export async function handleDoctorOk(request, env) {
  if (!env.AGENT_TOKEN || request.headers.get("authorization") !== `Bearer ${env.AGENT_TOKEN}`) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  let body;
  try {
    body = await readJson(request, 2048);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "bad_email" }, 400);
  if (body.confirmed !== true) return json({ ok: false, error: "not_confirmed" }, 400);
  if (redFlagRoute(body.flags, { doctorCleared: true }) !== null) return json({ ok: false, error: "red_flag" }, 400);
  await logDoctorOk(env, email, "voice_agent");
  return json({ ok: true, logged: true });
}

// Shared score_quiz for the site and the ElevenLabs voice agent (server tool).
// Input: { where, worse, eases, nerve } using the quiz option ids. Output: { ok, type, addOn, name, scores }.
// No email or identity is sent or stored here.
const SCORED = ["where", "worse", "eases", "nerve"];
export async function handleScoreQuiz(request) {
  let body;
  try {
    body = await readJson(request, 1024);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const answers = {};
  for (const id of SCORED) {
    const q = QUESTIONS.find((x) => x.id === id);
    if (!q.options.some((o) => o.id === body?.[id])) {
      return json({ ok: false, error: "bad_answer", field: id, allowed: q.options.map((o) => o.id) }, 400);
    }
    answers[id] = body[id];
  }
  const { type, addOn, scores } = scoreAnswers(answers);
  return json({ ok: true, type, addOn, name: TYPES[type].name, scores });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      return await route(request, env, url);
    } catch (e) {
      console.error("unhandled", url.pathname, e?.message);
      return json({ ok: false, error: "server_error" }, 500);
    }
  },
};

async function route(request, env, url) {
  {
    if (url.pathname === "/api/lead" && request.method === "POST") return handleLead(request, env);
    if (url.pathname === "/api/event" && request.method === "POST") return handleEvent(request, env);
    if (url.pathname === "/api/score_quiz" && request.method === "POST") return handleScoreQuiz(request);
    if (url.pathname === "/api/doctor_ok" && request.method === "POST") return handleDoctorOk(request, env);
    if (url.pathname === "/api/config" && request.method === "GET") return handleConfig(env);
    if (url.pathname === "/api/checkout" && request.method === "POST") return handleCheckout(request, env, url.origin);
    if (url.pathname === "/api/order" && request.method === "GET") return handleOrder(url, env);
    if (url.pathname === "/api/upsell" && request.method === "POST") return handleUpsell(request, env);
    if (url.pathname === "/api/day1" && request.method === "POST") return handleDay1(request, env);
    if (url.pathname === "/api/portal" && request.method === "POST") return handlePortal(request, env, url.origin);
    if (url.pathname === "/api/stripe/webhook" && request.method === "POST") return handleWebhook(request, env);
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "not_found" }, 404);
    const res = await env.ASSETS.fetch(request);
    if (env.SITE_MODE !== "preview") return res;
    const mode = checkoutMode(env);
    const banner =
      mode === "test"
        ? "Test site. Checkout is in Stripe test mode: no real money. Test card 4242 4242 4242 4242, any future date, any CVC."
        : mode === "live"
          ? "Test site."
          : "Test site. Checkout is off.";
    // Test site: banner on every page, and keep it out of search results.
    const out = new HTMLRewriter()
      .on("body", {
        element(el) {
          el.prepend(
            `<p style="background:#FFF4D6;margin:0;padding:8px 16px;font:600 14px system-ui">${banner}</p>`,
            { html: true }
          );
        },
      })
      .transform(res);
    const headers = new Headers(out.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(out.body, { status: out.status, headers });
  }
}
