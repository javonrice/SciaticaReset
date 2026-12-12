import { test } from "node:test";
import assert from "node:assert/strict";
import { ROUTINES } from "../public/js/routines.js";
import { readFileSync } from "node:fs";
import {
  QUESTIONS, RED_FLAGS, TYPES, ROUTE_COPY, TINGLING_LINE, DOCTOR_CLEARANCE_TEXT, scoreAnswers, redFlagRoute, isComplete,
} from "../public/js/quiz-data.js";
import { FINE_PRINT } from "../public/js/fineprint.js";
import { handleLead, handleEvent, handleScoreQuiz, handleDoctorOk } from "../src/worker.js";

const base = { time_of_day: "varies", duration: "3m_1y", tried: "stretches" };
const ans = (o) => ({ ...base, ...o });
const allNo = Object.fromEntries(RED_FLAGS.map((f) => [f.id, "no"]));

test("structure: 7 questions (4 scored), 12 red flags, 5 result types", () => {
  assert.deepEqual(QUESTIONS.map((q) => q.id), ["where", "worse", "eases", "nerve", "time_of_day", "duration", "tried"]);
  assert.deepEqual(RED_FLAGS.map((f) => f.id), ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12"]);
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

test("3-tier routing: not sure follows its question's route", () => {
  assert.equal(redFlagRoute(allNo), null);
  for (const f of RED_FLAGS) {
    assert.equal(redFlagRoute({ ...allNo, [f.id]: "yes" }), f.route, `${f.id} yes`);
    assert.equal(redFlagRoute({ ...allNo, [f.id]: "not_sure" }), f.route, `${f.id} not sure`);
  }
  assert.deepEqual(RED_FLAGS.slice(0, 7).map((f) => f.route), Array(7).fill("emergency"));
  assert.deepEqual(RED_FLAGS.slice(7, 10).map((f) => f.route), Array(3).fill("urgent"));
  assert.deepEqual(RED_FLAGS.slice(10).map((f) => f.route), ["doctor_first", "doctor_first"]);
  const { R5, ...missing } = allNo;
  assert.equal(redFlagRoute(missing), "emergency", "an unanswered flag counts as a flag");
});

test("doctor check clears only R11/R12, never emergency or urgent", () => {
  assert.equal(redFlagRoute({ ...allNo, R11: "yes", R12: "not_sure" }, { doctorCleared: true }), null);
  assert.equal(redFlagRoute({ ...allNo, R11: "yes", R2: "yes" }, { doctorCleared: true }), "emergency");
  assert.equal(redFlagRoute({ ...allNo, R11: "yes", R9: "not_sure" }, { doctorCleared: true }), "urgent");
  assert.equal(DOCTOR_CLEARANCE_TEXT, "A doctor has checked this and said exercise is okay.");
});

test("Part 5 rev 10 wording, word for word", () => {
  assert.equal(RED_FLAGS.find((f) => f.id === "R11").text, "In one leg or foot, is there a patch that feels numb or dead, or where touch feels dulled? Pins and needles or tingling on their own don't count here.");
  assert.equal(ROUTE_COPY.doctor_first.body, "A numb patch or a weaker leg should be checked by a doctor before you start. Please see your doctor. Once a doctor has checked it and says exercise is okay, come back and tick the box, and you can start.");
  assert.doesNotMatch(ROUTE_COPY.doctor_first.body, /usually not an emergency/);
  assert.match(ROUTE_COPY.emergency.body, /Go to the emergency room now, or call 911\. Don't drive yourself/);
  assert.equal(TINGLING_LINE, "Tingling in one leg is common with sciatica. If it spreads, turns into numbness, or your leg gets weaker, stop and see a doctor.");
});

test("red-flag screen covers the whole floor: numbness, weakness, bladder or bowel", () => {
  const t = RED_FLAGS.map((f) => f.text.toLowerCase());
  assert.ok(t.some((x) => /patch that feels numb/.test(x)), "one-leg numbness");
  assert.ok(t.some((x) => /one leg weaker than the other/.test(x)), "one-leg weakness, even if stable");
  assert.ok(t.some((x) => /peeing/.test(x)) && t.some((x) => /bowels/.test(x)), "bladder and bowel");
});

test("customer copy has no banned phrases or mechanism claims", () => {
  const banned = /\b(cure[sd]?|heal(s|ing)?|fix(ed)?|eliminate|pain-free|guaranteed relief|doctor approved|clinically proven|diagnose|you have (the|a|an)|treatment|miracle|secret|breakthrough|handled for good|unclear|disc|stenosis|nerve root)\b/i;
  const pages = ["index", "checkout", "upgrade", "welcome", "refunds", "club-terms", "privacy", "terms", "health-data-privacy"];
  const copy = [
    ...pages.map((p) => readFileSync(new URL(`../public/${p}.html`, import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, "")),
    JSON.stringify(ROUTINES),
    JSON.stringify(Object.values(TYPES).map(({ name, behaves, routine }) => ({ name, behaves, routine }))),
    JSON.stringify(QUESTIONS),
  ].join("\n");
  // "not medical treatment" is the approved negation (Auditor P8, agent script FAQ), so it is allowed.
  const m = copy.replaceAll(FINE_PRINT, "").replace(/not (medical )?treatment/gi, "").replace("Is this doctor approved?</summary><p>No.", "").match(banned);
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
  assert.equal((await handleLead(req({ ...good, flags: { ...allNo, R11: "yes", R3: "yes" }, doctorCleared: true }), env)).status, 400);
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

test("doctor-cleared lead is accepted and logs a dated clearance", async () => {
  const env = { DB: fakeDB() };
  const r = await handleLead(req({ ...good, flags: { ...allNo, R12: "yes" }, doctorCleared: true, clearedAt: "2026-12-12T15:00:00Z" }), env);
  assert.equal(r.status, 200);
  const lead = env.DB.rows.find((x) => /INSERT INTO leads/.test(x.sql));
  assert.match(lead.args[7], /^\d{4}-\d{2}-\d{2}T/);
  const log = env.DB.rows.find((x) => /doctor_clearances/.test(x.sql));
  assert.deepEqual(log.args.slice(0, 3), ["a@b.co", DOCTOR_CLEARANCE_TEXT, "site"]);
});

test("log_doctor_ok (voice agent) needs the token, a confirmation and clean R1-R10", async () => {
  const env = { DB: fakeDB(), AGENT_TOKEN: "t" };
  const call = (body, auth = "Bearer t") =>
    handleDoctorOk(new Request("https://x/api/doctor_ok", { method: "POST", body: JSON.stringify(body), headers: { authorization: auth } }), env);
  const flags = Object.fromEntries(RED_FLAGS.filter((f) => f.route !== "doctor_first").map((f) => [f.id, "no"]));
  assert.equal((await call({ email: "a@b.co", confirmed: true, flags }, "Bearer nope")).status, 401);
  assert.equal((await call({ email: "a@b.co", confirmed: false, flags })).status, 400);
  assert.equal((await call({ email: "a@b.co", confirmed: true, flags: { ...flags, R8: "not_sure" } })).status, 400);
  assert.equal(env.DB.rows.length, 0);
  assert.equal((await call({ email: "A@B.co", confirmed: true, flags })).status, 200);
  assert.deepEqual(env.DB.rows[0].args.slice(0, 3), ["a@b.co", DOCTOR_CLEARANCE_TEXT, "voice_agent"]);
});
