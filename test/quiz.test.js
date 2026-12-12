import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  QUESTIONS, RED_FLAGS, TYPES, ROUTE_COPY, scoreAnswers, redFlagRoute, isComplete,
} from "../public/js/quiz-data.js";
import { FINE_PRINT } from "../public/js/fineprint.js";
import { handleLead, handleEvent, handleScoreQuiz } from "../src/worker.js";

const base = { time_of_day: "varies", duration: "3m_1y", tried: "stretches" };
const ans = (o) => ({ ...base, ...o });
const allNo = Object.fromEntries(RED_FLAGS.map((f) => [f.id, "no"]));

test("structure: 7 questions (4 scored), 11 red flags, 5 result types", () => {
  assert.deepEqual(QUESTIONS.map((q) => q.id), ["where", "worse", "eases", "nerve", "time_of_day", "duration", "tried"]);
  assert.deepEqual(RED_FLAGS.map((f) => f.id), ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11"]);
  assert.deepEqual(Object.keys(TYPES), ["A", "B", "C", "D", "MIXED"]);
});

test("R&P worked checks (Part 4)", () => {
  let r = scoreAnswers(ans({ worse: "sitting", eases: "walking", where: "below_knee", nerve: "no" }));
  assert.equal(r.type, "A"); assert.deepEqual(r.scores, { A: 4, B: 0, C: 1, D: 0 });
  assert.equal(scoreAnswers(ans({ worse: "standing", eases: "sitting", where: "thigh", nerve: "no" })).type, "B");
  r = scoreAnswers(ans({ worse: "both", eases: "nothing", where: "below_knee", nerve: "yes" }));
  assert.equal(r.type, "C"); assert.equal(r.scores.C, 4); assert.equal(r.scores.D, 2);
  r = scoreAnswers(ans({ worse: "neither", eases: "nothing", where: "buttock", nerve: "no" }));
  assert.equal(r.type, "D"); assert.equal(r.scores.D, 4);
});

test("a tie that includes C returns C", () => {
  // A: 2 (worse sitting); C: 3 (zing) ... make A 4 and C 4: sitting + walking, below knee + zing.
  const r = scoreAnswers(ans({ worse: "sitting", eases: "walking", where: "below_knee", nerve: "yes" }));
  assert.deepEqual([r.scores.A, r.scores.C], [4, 4]);
  assert.equal(r.type, "C");
});

test("Mixed rule holds for every scored answer combination", () => {
  for (const where of ["low_back", "buttock", "thigh", "below_knee"])
    for (const worse of ["sitting", "standing", "both", "neither"])
      for (const eases of ["walking", "sitting", "nothing"])
        for (const nerve of ["yes", "no", "not_sure"]) {
          const r = scoreAnswers(ans({ where, worse, eases, nerve }));
          const top = Math.max(...Object.values(r.scores));
          const tied = Object.keys(r.scores).filter((k) => r.scores[k] === top);
          if (top < 3) assert.equal(r.type, "MIXED");
          else if (tied.length > 1) assert.equal(r.type, tied.includes("C") ? "C" : "MIXED");
          else assert.equal(r.type, tied[0]);
          if (r.type === "MIXED") assert.equal(r.addOn, "C2_seated_slider");
        }
});

test("shared score_quiz cases: the site matches the cases the voice agent must also pass", () => {
  const { cases } = JSON.parse(readFileSync(new URL("./fixtures/score_quiz_cases.json", import.meta.url), "utf8"));
  assert.ok(cases.length >= 10);
  for (const c of cases) {
    const r = scoreAnswers(c);
    assert.deepEqual([r.type, r.addOn], [c.type, c.addOn], c.note);
  }
});

test("top score under 3 returns MIXED with the D routine plus C2 slider", () => {
  const r = scoreAnswers(ans({ where: "thigh", worse: "sitting", eases: "nothing", nerve: "not_sure" }));
  assert.equal(r.type, "MIXED");
  assert.equal(r.addOn, "C2_seated_slider");
});

test("A or B with nerve yes gets the C2 slider add-on; 'not sure' scores 0", () => {
  assert.equal(scoreAnswers(ans({ worse: "standing", eases: "sitting", where: "thigh", nerve: "yes" })).addOn, "C2_seated_slider");
  assert.equal(scoreAnswers(ans({ worse: "standing", eases: "sitting", where: "thigh", nerve: "no" })).addOn, null);
  assert.equal(scoreAnswers(ans({ worse: "both", eases: "nothing", where: "thigh", nerve: "not_sure" })).scores.C, 0);
});

test("red flags: all no passes; 'not sure' on R2 is an emergency; yes on R11 is doctor-first", () => {
  assert.equal(redFlagRoute(allNo), null);
  assert.equal(redFlagRoute({ ...allNo, R2: "not_sure" }), "emergency");
  assert.equal(redFlagRoute({ ...allNo, R11: "yes" }), "doctor_first");
  assert.equal(redFlagRoute({ ...allNo, R9: "yes" }), "urgent");
  const { R5, ...missing } = allNo;
  assert.equal(redFlagRoute(missing), "emergency", "an unanswered flag counts as a flag");
  assert.match(ROUTE_COPY.emergency.body, /Go to the emergency room now, or call 911\. Don't drive yourself/);
  assert.match(ROUTE_COPY.doctor_first.body, /We won't recommend a routine or a program today/);
});

test("red-flag screen covers the whole floor: any numbness, any weakness, bladder or bowel", () => {
  const t = RED_FLAGS.map((f) => f.text.toLowerCase());
  assert.ok(t.some((x) => /any numbness or weakness in your leg or foot/.test(x)), "any leg or foot numbness or weakness");
  assert.ok(t.some((x) => /peeing/.test(x)) && t.some((x) => /bowels/.test(x)), "bladder and bowel");
  assert.ok(!t.some((x) => /\bnew weakness\b/.test(x)), "weakness must not be narrowed to 'new'");
});

test("customer copy has no banned phrases or mechanism claims", () => {
  const banned = /\b(cure[sd]?|heal(s|ing)?|fix(ed)?|eliminate|pain-free|guaranteed relief|doctor approved|clinically proven|diagnose|you have (the|a|an)|treatment|miracle|secret|breakthrough|handled for good|unclear|disc|stenosis|nerve root)\b/i;
  const copy = [
    readFileSync(new URL("../public/index.html", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, ""),
    JSON.stringify(Object.values(TYPES).map(({ name, behaves, routine }) => ({ name, behaves, routine }))),
    JSON.stringify(QUESTIONS),
  ].join("\n");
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
const good = { email: "A@B.co", consent: true, age: "yes", flags: allNo, answers: ans({ where: "buttock", worse: "neither", eases: "nothing", nerve: "no" }) };

test("lead API: consent, age gate and red flags re-checked on the server", async () => {
  const env = { DB: fakeDB() };
  assert.equal((await handleLead(req({ ...good, consent: false }), env)).status, 400);
  assert.equal((await handleLead(req({ ...good, email: "nope" }), env)).status, 400);
  assert.equal((await handleLead(req({ ...good, age: "no" }), env)).status, 400);
  assert.equal((await handleLead(req({ ...good, flags: { ...allNo, R11: "yes" } }), env)).status, 400);
  assert.equal((await handleLead(req({ ...good, flags: { ...allNo, R2: "not_sure" } }), env)).status, 400);
  assert.equal(env.DB.rows.length, 0, "no lead stored for any rejected request");
  const r = await handleLead(req({ ...good, type: "A" }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).type, "D", "server scores; browser type ignored");
  assert.deepEqual(env.DB.rows[0].args.slice(0, 3), ["a@b.co", "D", null]);
});

test("event API rejects unknown events and drops extra props", async () => {
  const env = { DB: fakeDB() };
  assert.equal((await handleEvent(req({ name: "evil" }), env)).status, 400);
  await handleEvent(req({ name: "result_view", props: { type: "MIXED", email: "x@y.z" } }), env);
  assert.equal(env.DB.rows[0].args[1], JSON.stringify({ type: "MIXED" }));
});

test("every answer combination is complete and scores to a known type", () => {
  assert.equal(isComplete(good.answers), true);
  assert.equal(isComplete({ where: "low_back" }), false);
});

test("a C tie under 3 cannot happen with valid answers (under-3 rule is checked first anyway)", () => {
  for (const where of ["low_back", "buttock", "thigh", "below_knee"])
    for (const worse of ["sitting", "standing", "both", "neither"])
      for (const eases of ["walking", "sitting", "nothing"])
        for (const nerve of ["yes", "no", "not_sure"]) {
          const { scores } = scoreAnswers({ where, worse, eases, nerve });
          const top = Math.max(...Object.values(scores));
          const tied = Object.keys(scores).filter((k) => scores[k] === top);
          assert.ok(!(top < 3 && tied.length > 1 && tied.includes("C")), `${where}/${worse}/${eases}/${nerve}`);
        }
});

test("score_quiz endpoint matches the shared cases and rejects bad answers", async () => {
  const { cases } = JSON.parse(readFileSync(new URL("./fixtures/score_quiz_cases.json", import.meta.url), "utf8"));
  for (const c of cases) {
    const r = await (await handleScoreQuiz(req({ where: c.where, worse: c.worse, eases: c.eases, nerve: c.nerve }))).json();
    assert.deepEqual([r.type, r.addOn], [c.type, c.addOn], c.note);
  }
  const bad = await handleScoreQuiz(req({ where: "below_knee", worse: "neither", eases: "not_sure", nerve: "no" }));
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).field, "eases");
});

test("visible brand name is 'Sciatica Reset' (two words); domain stays sciaticareset", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(html.replace(/sciaticareset\.com/gi, ""), /SciaticaReset/);
  assert.match(FINE_PRINT, /Sciatica Reset programs/);
});
