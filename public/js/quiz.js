import { PATTERNS, QUESTIONS, RED_FLAGS, scoreAnswers, isComplete } from "./quiz-data.js";
import { FINE_PRINT } from "./fineprint.js";

const state = { step: 0, answers: {}, redFlag: null, pattern: null };
const $ = (sel) => document.querySelector(sel);
const screens = [...document.querySelectorAll("[data-screen]")];
const utm = Object.fromEntries(
  [...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_") || k === "src")
);

// Anonymous funnel events for Numbers. No email or answers in events.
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

function renderQuestion() {
  const q = QUESTIONS[state.step];
  const total = QUESTIONS.length + 2; // + red flags + email
  $(".step").textContent = `Question ${state.step + 1} of ${QUESTIONS.length}`;
  $(".q-text").textContent = q.text;
  $('[data-screen="question"] .bar').style.width = `${Math.round((state.step / total) * 100)}%`;
  const box = $('[data-screen="question"] .options');
  box.replaceChildren(
    ...q.options.map((o) => {
      const b = document.createElement("button");
      b.className = "option";
      b.textContent = o.label;
      if (state.answers[q.id] === o.id) b.classList.add("selected");
      b.addEventListener("click", () => {
        state.answers[q.id] = o.id;
        track("question_answered", { q: q.id, step: state.step + 1 });
        next();
      });
      return b;
    })
  );
  show("question");
}

function next() {
  if (state.step < QUESTIONS.length - 1) {
    state.step++;
    renderQuestion();
  } else {
    state.step = QUESTIONS.length;
    show("redflags");
  }
}

function back() {
  if (state.step === 0) return show("intro");
  state.step--;
  renderQuestion();
}

function fillList(el) {
  el.replaceChildren(...RED_FLAGS.map((f) => Object.assign(document.createElement("li"), { textContent: f.text })));
}

function showResult() {
  const p = PATTERNS[state.pattern];
  $("#result-name").textContent = p.name;
  $("#result-summary").textContent = p.summary;
  $("#result-why").textContent = p.why;
  $("#offer-pattern").textContent = `${p.short} pattern`;
  track("result_view", { pattern: state.pattern });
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
  if (!isComplete(state.answers) || state.redFlag !== false) return show("intro");
  const { pattern, totals } = scoreAnswers(state.answers);
  state.pattern = pattern;
  try {
    await fetch("/api/lead", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, consent, answers: state.answers, pattern, totals, utm }),
    });
  } catch {
    // Preview without the API still shows the result.
  }
  track("email_submitted", { pattern });
  showResult();
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-action]")?.dataset.action;
  if (!a) return;
  if (a === "start") {
    state.step = 0;
    track("quiz_start");
    renderQuestion();
  } else if (a === "back") {
    if ($('[data-screen="redflags"]').hidden === false) {
      state.step = QUESTIONS.length - 1;
      renderQuestion();
    } else back();
  } else if (a === "flag-yes") {
    state.redFlag = true;
    track("red_flag_stop");
    show("stop");
  } else if (a === "flag-no") {
    state.redFlag = false;
    track("red_flag_clear");
    show("email");
  } else if (a === "restart") {
    Object.assign(state, { step: 0, answers: {}, redFlag: null, pattern: null });
    show("intro");
  } else if (a === "cta") {
    track("cta_click", { pattern: state.pattern });
  }
});

$("#email-form").addEventListener("submit", submitEmail);
document.querySelectorAll("[data-fineprint]").forEach((el) => (el.textContent = FINE_PRINT));
fillList($("#flag-list"));
fillList($("#stop-list"));
track("page_view");
