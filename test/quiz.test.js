import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUESTIONS, RED_FLAGS, PATTERNS, scoreAnswers, hasRedFlag, isComplete } from "../public/js/quiz-data.js";
import { FINE_PRINT } from "../public/js/fineprint.js";
import { handleLead, handleEvent } from "../src/worker.js";

const base = { duration: "3m_1y", tried: "stretches" };
const pick = (o) => ({ ...base, ...o });

test("6 questions and 5 red flags", () => {
  assert.equal(QUESTIONS.length, 6);
  assert.deepEqual(QUESTIONS.map((q) => q.id), ["where", "worse", "sit_stand", "time_of_day", "duration", "tried"]);
  assert.equal(RED_FLAGS.length, 6);
});

test("clear patterns score correctly", () => {
  assert.equal(scoreAnswers(pick({ where: "low_back", worse: "bending", sit_stand: "sitting", time_of_day: "morning" })).pattern, "sitter");
  assert.equal(scoreAnswers(pick({ where: "low_back", worse: "leaning_back", sit_stand: "standing", time_of_day: "end_of_day" })).pattern, "stander");
  assert.equal(scoreAnswers(pick({ where: "below_knee", worse: "stretching", sit_stand: "neither", time_of_day: "varies" })).pattern, "nerve");
  assert.equal(scoreAnswers(pick({ where: "buttock", worse: "stairs_crossing", sit_stand: "neither", time_of_day: "night" })).pattern, "hip");
});

test("conflicting answers fall back to mixed", () => {
  assert.equal(scoreAnswers(pick({ where: "low_back", worse: "bending", sit_stand: "standing", time_of_day: "varies" })).pattern, "mixed");
  assert.equal(scoreAnswers(pick({ where: "thigh", worse: "leaning_back", sit_stand: "neither", time_of_day: "varies" })).pattern, "mixed");
});

test("every answer combination yields a known pattern", () => {
  const [a, b, c, d] = QUESTIONS;
  for (const x of a.options) for (const y of b.options) for (const z of c.options) for (const w of d.options) {
    const { pattern } = scoreAnswers(pick({ where: x.id, worse: y.id, sit_stand: z.id, time_of_day: w.id }));
    assert.ok(PATTERNS[pattern], pattern);
  }
});

test("red flag and completeness", () => {
  assert.equal(hasRedFlag({}), false);
  assert.equal(hasRedFlag({ bladder_bowel: true }), true);
  assert.equal(isComplete({ where: "low_back" }), false);
});

test("customer copy has no banned phrases", () => {
  const banned = /\b(cure[sd]?|heal(s|ing)?|fix(ed)?|eliminate|pain-free|guaranteed relief|doctor approved|clinically proven|diagnose|you have (the|a|an)|treatment|miracle|secret|breakthrough|handled for good)\b/i;
  const copy = [
    readFileSync(new URL("../public/index.html", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, ""),
    JSON.stringify(PATTERNS), JSON.stringify(QUESTIONS),
  ].join("\n");
  // The fine print legitimately says "not medical advice, diagnosis, or treatment".
  const m = copy.replace(FINE_PRINT, "").match(banned);
  assert.equal(m, null, `banned phrase found: ${m?.[0]}`);
});

test("fine print is word for word with bowel and now", () => {
  assert.match(FINE_PRINT, /loss of bladder or bowel control means see a doctor now/);
  assert.match(FINE_PRINT, /^Our host is an AI presenter/);
});

test("no third-party trackers on the quiz page", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /fbq|facebook\.net|tiktok|googletagmanager|gtag|analytics\.js/i);
});

function fakeDB() {
  const rows = [];
  return { rows, prepare: (sql) => ({ bind: (...args) => ({ run: async () => rows.push({ sql, args }) }) }) };
}
const req = (body) => new Request("https://x/api", { method: "POST", body: JSON.stringify(body) });
const goodAnswers = pick({ where: "buttock", worse: "stairs_crossing", sit_stand: "neither", time_of_day: "night" });

test("lead API scores on the server and requires consent", async () => {
  const env = { DB: fakeDB() };
  let r = await handleLead(req({ email: "a@b.co", consent: false, answers: goodAnswers }), env);
  assert.equal(r.status, 400);
  r = await handleLead(req({ email: "nope", consent: true, answers: goodAnswers }), env);
  assert.equal(r.status, 400);
  r = await handleLead(req({ email: "A@B.co", consent: true, answers: goodAnswers, pattern: "sitter" }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).pattern, "hip");
  assert.equal(env.DB.rows[0].args[0], "a@b.co");
});

test("event API rejects unknown events and drops extra props", async () => {
  const env = { DB: fakeDB() };
  assert.equal((await handleEvent(req({ name: "evil" }), env)).status, 400);
  await handleEvent(req({ name: "result_view", props: { pattern: "hip", email: "x@y.z" } }), env);
  assert.equal(env.DB.rows[0].args[1], JSON.stringify({ pattern: "hip" }));
});

test("red-flag screen covers the whole floor: any numbness, any weakness, bladder or bowel", () => {
  const t = RED_FLAGS.map((f) => f.text.toLowerCase());
  assert.ok(t.some((x) => /^any numbness in a leg or foot/.test(x)), "any leg or foot numbness");
  assert.ok(t.some((x) => /^any weakness in a leg or foot/.test(x)), "any leg or foot weakness");
  assert.ok(t.some((x) => /bladder or bowel/.test(x)), "bladder or bowel");
  assert.ok(!t.some((x) => /\bnew weakness\b/.test(x)), "weakness must not be narrowed to 'new'");
});
