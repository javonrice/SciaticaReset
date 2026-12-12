// Cloudflare Worker: serves /public as static assets and handles the quiz API.
// Bindings (wrangler.jsonc): ASSETS (static files), DB (D1).
// No secrets live in this file. Email sending (Resend) is wired later with `wrangler secret put`.

import { QUESTIONS, PATTERNS, scoreAnswers, isComplete } from "../public/js/quiz-data.js";

const EVENT_NAMES = new Set([
  "page_view", "quiz_start", "question_answered", "red_flag_stop", "red_flag_clear",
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

  // Keep only known question ids and option ids.
  const answers = {};
  for (const q of QUESTIONS) {
    const v = body.answers?.[q.id];
    if (q.options.some((o) => o.id === v)) answers[q.id] = v;
  }
  if (!isComplete(answers)) return json({ ok: false, error: "incomplete" }, 400);

  // Score on the server; never trust the client's pattern.
  const { pattern } = scoreAnswers(answers);
  await env.DB.prepare(
    `INSERT INTO leads (email, pattern, answers, utm, consent_health_data, consent_text_version, created_at)
     VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
     ON CONFLICT(email) DO UPDATE SET pattern = ?2, answers = ?3, utm = ?4, consent_health_data = 1,
       consent_text_version = ?5, updated_at = ?6`
  )
    .bind(email, pattern, JSON.stringify(answers), JSON.stringify(cleanUtm(body.utm)), "v1", new Date().toISOString())
    .run();
  return json({ ok: true, pattern, name: PATTERNS[pattern].name });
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
    if (["q", "step", "pattern"].includes(k)) props[k] = String(v).slice(0, 40);
  }
  await env.DB.prepare("INSERT INTO events (name, props, utm, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(body.name, JSON.stringify(props), JSON.stringify(cleanUtm(body.utm)), new Date().toISOString())
    .run();
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/lead" && request.method === "POST") return handleLead(request, env);
    if (url.pathname === "/api/event" && request.method === "POST") return handleEvent(request, env);
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "not_found" }, 404);
    return env.ASSETS.fetch(request);
  },
};
