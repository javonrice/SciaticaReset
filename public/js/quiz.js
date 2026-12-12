import {
  TYPES, QUESTIONS, AGE_GATE, RED_FLAG_INTRO, RED_FLAGS, ROUTE_COPY, DOCTOR_CLEARANCE_TEXT, TINGLING_LINE,
  redFlagRoute, scoreAnswers, isComplete,
} from "./quiz-data.js";
import { FINE_PRINT } from "./fineprint.js";
import { routineFor, TRAFFIC_LIGHT } from "./routines.js";

// Section framing (Auditor P6), so the safety checks don't feel like a wall.
const SAFETY_FRAME = `First, ${RED_FLAGS.length} quick safety checks (about 20 seconds). Then ${QUESTIONS.length} questions about your pain. Just yes, no or not sure.`;
const PAIN_FRAME = `Safety checks done. Now ${QUESTIONS.length} questions about your pain.`;
void RED_FLAG_INTRO; // The voice agent reads RED_FLAG_INTRO; the site uses SAFETY_FRAME.

// Order (R&P Part 4): age gate, red-flag screen, type questions, email, result.
const STEPS = [
  { kind: "age", id: "age", text: AGE_GATE.text, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] },
  ...RED_FLAGS.map((f, i) => ({
    kind: "flag", id: f.id, route: f.route, text: f.text, intro: i === 0 ? SAFETY_FRAME : null,
    options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }, { id: "not_sure", label: "Not sure" }],
  })),
  ...QUESTIONS.map((q, i) => ({ kind: "type", ...q, intro: i === 0 ? PAIN_FRAME : null })),
];
const TOTAL = STEPS.length + 1; // + email
const FIRST_FLAG = STEPS.findIndex((s) => s.kind === "flag");
const FIRST_TYPE = STEPS.findIndex((s) => s.kind === "type");

const fresh = () => ({ i: 0, age: null, flags: {}, answers: {}, type: null, addOn: null, recheck: false, doctorCleared: false, clearedAt: null, email: null });
const state = fresh();
// During the doctor-check re-check, only the emergency and urgent questions (R1-R10) are asked again.
const skip = (step) => step?.kind === "flag" && step.route === "doctor_first" && state.recheck;

const $ = (sel) => document.querySelector(sel);
const screens = [...document.querySelectorAll("[data-screen]")];
const utm = Object.fromEntries(
  [...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_") || k === "src")
);

// Anonymous funnel events for Numbers. No email, no answers, no red-flag detail beyond the route.
function track(name, props = {}) {
  const body = JSON.stringify({ name, props, utm, ts: Date.now() });
  try {
    if (!navigator.sendBeacon?.("/api/event", new Blob([body], { type: "application/json" }))) {
      fetch("/api/event", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {}
}

function show(name) {
  screens.forEach((s) => (s.hidden = s.dataset.screen !== name));
  window.scrollTo(0, 0);
  const h = document.querySelector(`[data-screen="${name}"] h1, [data-screen="${name}"] h2`);
  h?.setAttribute("tabindex", "-1");
  h?.focus({ preventScroll: true });
}

function currentAnswer(step) {
  if (step.kind === "age") return state.age;
  if (step.kind === "flag") return state.flags[step.id];
  return state.answers[step.id];
}

function label(step) {
  if (step.kind === "age") return "Before we start";
  if (step.kind === "flag") {
    const list = RED_FLAGS.filter((f) => !(state.recheck && f.route === "doctor_first"));
    return `Safety check ${list.findIndex((f) => f.id === step.id) + 1} of ${list.length}`;
  }
  return `Question ${QUESTIONS.findIndex((q) => q.id === step.id) + 1} of ${QUESTIONS.length}`;
}

function render() {
  const step = STEPS[state.i];
  $(".step").textContent = label(step);
  const intro = $(".intro-line");
  intro.hidden = !step.intro;
  intro.textContent = step.intro || "";
  $(".q-text").textContent = step.text;
  $('[data-screen="question"] .bar').style.width = `${Math.round((state.i / TOTAL) * 100)}%`;
  $('[data-screen="question"] .options').replaceChildren(
    ...step.options.map((o) => {
      const b = document.createElement("button");
      b.className = "option";
      b.textContent = o.label;
      if (currentAnswer(step) === o.id) b.classList.add("selected");
      b.addEventListener("click", () => answer(step, o.id));
      return b;
    })
  );
  show("question");
}

function stop(title, body, route) {
  $("#stop-title").textContent = title;
  $("#stop-body").textContent = body;
  $("#return-path").hidden = route !== "doctor_first";
  track("red_flag_stop", { route });
  show("stop");
}

function advance() {
  do state.i++; while (skip(STEPS[state.i]));
  // After a doctor-check re-check passes R1-R10, ask for the tick before the type questions.
  if (state.recheck && !state.doctorCleared && state.i === FIRST_TYPE) return showClearance();
  if (state.i < STEPS.length) render();
  else show("email");
}

function answer(step, value) {
  if (step.kind === "age") {
    state.age = value;
    if (value !== "yes") return stop("Our programs are for adults.", AGE_GATE.stop, "under_18");
  } else if (step.kind === "flag") {
    state.flags[step.id] = value;
    // Any yes or not sure stops here, on its question's route: emergency, urgent or doctor check.
    if (value !== "no") {
      const copy = ROUTE_COPY[step.route];
      return stop(copy.title, copy.body, step.route);
    }
    if (step.id === RED_FLAGS.at(-1).id || (state.recheck && step.id === "R10")) track("red_flag_clear");
  } else {
    state.answers[step.id] = value;
    track("question_answered", { q: step.id });
  }
  advance();
}

function showClearance() {
  $("#clear-box").checked = false;
  $("#clear-error").hidden = true;
  show("clearance");
}

function showResult() {
  const t = TYPES[state.type];
  $("#result-name").textContent = state.type === "MIXED" ? "Your result: a combined pattern" : `Your result: ${t.name}`;
  $("#result-summary").textContent = t.behaves;
  $("#result-routine").textContent = t.routine;
  const r = routineFor(state.type, state.addOn);
  $("#routine-moves").replaceChildren(
    ...r.moves.map((m) => {
      const li = document.createElement("li");
      const h = document.createElement("strong");
      h.textContent = `${m.name}. `;
      const dose = document.createElement("em");
      dose.textContent = ` ${m.dose}.`;
      li.append(h, m.how, dose);
      return li;
    })
  );
  $("#routine-badday").textContent = r.badDay;
  $("#result-addon").hidden = true; // The slider is now listed in the routine itself.
  $("#result-tingling").hidden = state.answers.nerve !== "yes";
  $("#offer-pattern").textContent = state.type === "MIXED" ? "combined pattern" : t.name;
  track("result_view", { type: state.type });
  show("result");
}

async function submitEmail(e) {
  e.preventDefault();
  const email = $("#email").value.trim();
  const consent = $("#consent").checked;
  const err = $("#email-error");
  err.hidden = true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    err.textContent = "Please enter a valid email.";
    err.hidden = false;
    return;
  }
  if (!consent) {
    err.textContent = "Please tick the box so we can store your answers and send your result.";
    err.hidden = false;
    return;
  }
  // Never show a result unless the age gate and the red-flag screen were passed.
  if (state.age !== "yes" || redFlagRoute(state.flags, { doctorCleared: state.doctorCleared }) || !isComplete(state.answers)) return restart();
  const { type, addOn } = scoreAnswers(state.answers);
  Object.assign(state, { type, addOn, email });
  try {
    await fetch("/api/lead", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email, consent, age: state.age, flags: state.flags, answers: state.answers, utm,
        doctorCleared: state.doctorCleared, clearedAt: state.clearedAt,
      }),
    });
  } catch {
    // Preview without the API still shows the result.
  }
  track("email_submitted", { type });
  showResult();
}

function restart() {
  Object.assign(state, fresh());
  show("intro");
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-action]")?.dataset.action;
  if (!a) return;
  if (a === "start") {
    state.i = 0;
    track("quiz_start");
    render();
  } else if (a === "back") {
    if (state.i === 0) return show("intro");
    do state.i--; while (state.i > 0 && skip(STEPS[state.i]));
    render();
  } else if (a === "recheck") {
    // Return path, step 1: re-answer R1-R10. The doctor-check answers stay on record.
    state.recheck = true;
    for (const f of RED_FLAGS) if (f.route !== "doctor_first") delete state.flags[f.id];
    state.i = FIRST_FLAG;
    track("doctor_recheck_start");
    render();
  } else if (a === "cleared") {
    // Return path, step 2: the tick, logged with the date.
    if (!$("#clear-box").checked) return ($("#clear-error").hidden = false);
    state.doctorCleared = true;
    state.clearedAt = new Date().toISOString();
    track("doctor_clearance");
    render();
  } else if (a === "restart") {
    restart();
  } else if (a === "cta" || a === "cta-repeat") {
    if (!checkoutOn) return;
    track("cta_click", { type: state.type });
    // Hand the email and pattern to our checkout page in this tab only (sessionStorage), never in the URL.
    sessionStorage.setItem("sr_checkout", JSON.stringify({ email: state.email, type: state.type, bump: $("#bump").checked }));
    location.href = "/checkout";
  }
});

$("#email-form").addEventListener("submit", submitEmail);
document.querySelectorAll("[data-fineprint]").forEach((el) => (el.textContent = FINE_PRINT));
$("#clear-text").textContent = DOCTOR_CLEARANCE_TEXT;
$("#result-tingling").textContent = TINGLING_LINE;
$("#traffic-light").textContent = TRAFFIC_LIGHT;
track("page_view");

// Checkout switch. The Worker says "test" only when Stripe test keys are set on the test site; otherwise "off".
let checkoutOn = false;
fetch("/api/config")
  .then((r) => r.json())
  .then((c) => {
    if (c.checkout !== "test" && c.checkout !== "live") return;
    checkoutOn = true;
    for (const b of [$("#cta"), $("#cta2")]) {
      b.disabled = false;
      b.removeAttribute("aria-disabled");
      b.textContent = "Get my 21-Day Reset, $47";
    }
  })
  .catch(() => {});
