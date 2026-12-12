// Quiz content and scoring. Source: Research and Program, "SciaticaReset 4 types, routine specs and
// red-flag screen v1", Part 4 (score_quiz) and Part 5 (red-flag screen). Source IDs (L01..L27) refer to
// the SciaticaReset research library v1. The voice agent uses the same weights, so both give the same type.
// Types locked by Council: A Sitting-sensitive, B Standing-sensitive, C Nerve-sensitive, D Back-and-buttock, Mixed.
// Mixed is shown as "combined pattern", never "unclear". Public names remain Javon's call.
// Customer copy only describes how pain behaves (Part 1), never what is behind it.

export const TYPES = {
  A: {
    name: "Sitting-sensitive",
    behaves:
      "Your pain tends to be worse when you sit, bend forward or get up from a chair, and better when you stand and walk.",
    routine: "Your starting routine leans on moves that people with this pattern often find easing, less slumped time, and walking.",
    sources: ["L05", "L15", "L16", "L18", "L20"],
  },
  B: {
    name: "Standing-sensitive",
    behaves:
      "Your pain tends to be worse when you stand still or walk further, and better when you sit or lean forward.",
    routine: "Your starting routine leans on forward-bend moves, stretches, leg and trunk strength, and walking or cycling in short intervals.",
    sources: ["L21", "L22", "L23"],
  },
  C: {
    name: "Nerve-sensitive",
    behaves:
      "Your pain tends to be felt mostly in the leg, as burning, zinging or pins and needles, and flares when you straighten the leg with your body bent forward.",
    routine: "Your starting routine begins with gentle nerve sliders, no hard stretches, then builds strength and walking.",
    sources: ["L12", "L13", "L14", "L25"],
  },
  D: {
    name: "Back-and-buttock",
    behaves:
      "Your pain tends to stay mostly in the low back and buttock, rarely below the knee, with no clear position that helps or hurts.",
    routine: "Your starting routine follows the general exercise guidelines: mobility, control, strength, walking and calm breathing work.",
    sources: ["L01", "L02", "L03", "L04"],
  },
  MIXED: {
    name: "Combined pattern",
    behaves:
      "Your answers show a combined pattern: a few things affect your pain, rather than one clear trigger. That's common.",
    routine: "Your starting routine follows the general exercise guidelines (mobility, control, strength, walking and calm breathing work), plus a gentle seated nerve slider.",
    sources: ["L01", "L02", "L03", "L04", "L14"],
  },
};

// Scored questions (Part 4) plus unscored personalisation questions.
export const QUESTIONS = [
  {
    id: "where",
    text: "Where do you feel it most?",
    options: [
      { id: "low_back", label: "Low back only" },
      { id: "buttock", label: "My buttock" },
      { id: "thigh", label: "Down the back of my thigh" },
      { id: "below_knee", label: "Below the knee, into my calf or foot" },
    ],
  },
  {
    id: "worse",
    text: "What makes it worse?",
    options: [
      { id: "sitting", label: "Sitting or bending forward" },
      { id: "standing", label: "Standing or walking" },
      { id: "both", label: "Both" },
      { id: "neither", label: "Neither clearly" },
    ],
  },
  {
    id: "eases",
    text: "What eases it?",
    options: [
      { id: "walking", label: "Standing up and walking around" },
      { id: "sitting", label: "Sitting down or leaning forward" },
      { id: "nothing", label: "Nothing clearly" },
    ],
  },
  {
    id: "nerve",
    text: "If you sit and straighten your sore leg out in front of you, or bend forward to touch your toes, do you get a zing, burning or pins and needles down the leg?",
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
      { id: "not_sure", label: "Not sure" },
    ],
  },
  {
    id: "time_of_day",
    text: "When is it worst?",
    options: [
      { id: "morning", label: "Mornings" },
      { id: "end_of_day", label: "End of the day" },
      { id: "night", label: "At night" },
      { id: "varies", label: "It changes day to day" },
    ],
  },
  {
    id: "duration",
    text: "How long has this been going on?",
    options: [
      { id: "under_6w", label: "Less than 6 weeks" },
      { id: "6w_3m", label: "6 weeks to 3 months" },
      { id: "3m_1y", label: "3 months to a year" },
      { id: "over_1y", label: "More than a year" },
    ],
  },
  {
    id: "tried",
    text: "What have you already tried?",
    options: [
      { id: "nothing", label: "Nothing yet" },
      { id: "stretches", label: "Stretches or videos online" },
      { id: "pt_chiro", label: "Physical therapy or a chiropractor" },
      { id: "meds_injections", label: "Medication or injections" },
    ],
  },
];

export const AGE_GATE = {
  text: "Are you 18 or over?",
  stop: "Our programs are for adults. Please talk with a parent and a doctor about your back.",
};

export const RED_FLAG_INTRO = "Before anything else, a few safety questions. Just yes or no.";

// Part 5 (final, CL-014). Asked one at a time, before any type question. "Not sure" follows its question's route.
export const RED_FLAGS = [
  { id: "R1", route: "emergency", text: "Any numbness or odd feeling in your groin, genitals, inner thighs, or around your bottom? For example, toilet paper feels different when you wipe." },
  { id: "R2", route: "emergency", text: "Any new change with peeing? For example, trouble starting or stopping, leaking, or not feeling when your bladder is full." },
  { id: "R3", route: "emergency", text: "Any new change with your bowels? For example, leaking, or not feeling or controlling when you need to go." },
  { id: "R4", route: "emergency", text: "Any new change in sexual feeling or function?" },
  { id: "R5", route: "emergency", text: "Pain, numbness, tingling or weakness in both legs, not just one?" },
  { id: "R6", route: "emergency", text: "Is a leg getting weaker week to week? For example, a foot that now drags or slaps when you walk." },
  { id: "R7", route: "emergency", text: "Did this start after a serious accident or fall? Or do you have chest pain?" },
  { id: "R8", route: "urgent", text: "Do you feel feverish or generally unwell? Or did severe pain start suddenly, or is it getting worse fast?" },
  { id: "R9", route: "urgent", text: "Have you ever had cancer, lost weight without trying, or taken steroid tablets or immune-suppressing medicine for a long time?" },
  { id: "R10", route: "urgent", text: "Is the pain constant, even at night or lying still, whatever position you're in?" },
  { id: "R11", route: "doctor_first", text: "In one leg or foot, is there a patch that feels numb or dead, or where touch feels dulled? Pins and needles or tingling on their own don't count here." },
  { id: "R12", route: "doctor_first", text: "Is one leg weaker than the other, even if it isn't getting worse? For example, that leg gives way or the foot catches on steps." },
];

export const ROUTE_COPY = {
  emergency: {
    title: "Please stop here.",
    body: "What you've described can be a sign of a serious problem that needs a doctor now, not an exercise program. Go to the emergency room now, or call 911. Don't drive yourself; ask someone to take you. We won't recommend a routine or a program today. Once a doctor has checked you and says exercise is okay, you're welcome back.",
  },
  urgent: {
    title: "Please see a doctor today.",
    body: "Please see a doctor today, or go to urgent care. What you've described needs checking before you start any exercise program. We won't recommend a routine or a program today. Once a doctor has checked you and says exercise is okay, you're welcome back.",
  },
  doctor_first: {
    title: "Please get this checked by a doctor first.",
    body: "A numb patch or a weaker leg should be checked by a doctor before you start. Please see your doctor. Once a doctor has checked it and says exercise is okay, come back and tick the box, and you can start.",
  },
};

// Tingling in one leg only is not a stop (L07). Shown with the routine when the nerve question is yes.
export const TINGLING_LINE =
  "Tingling in one leg is common with sciatica. If it spreads, turns into numbness, or your leg gets weaker, stop and see a doctor.";

// 3-tier routing (Javon, Dec 12, via Council):
//   emergency    -> hard stop, "see a doctor now", no product.
//   urgent       -> hard stop, "see a doctor today", no product.
//   doctor_first -> doctor-check copy, then a return path: the person re-answers R1-R10 (all no), then ticks
//                   "A doctor has checked this and said exercise is okay" (logged with the date). Never a dead end.
// Any answer other than exactly "no" (yes, not sure, missing) counts as a flag.
export const DOCTOR_CLEARANCE_TEXT = "A doctor has checked this and said exercise is okay.";

export function redFlagRoute(flagAnswers, { doctorCleared = false } = {}) {
  const hit = RED_FLAGS.find((f) => {
    if (flagAnswers?.[f.id] === "no") return false;
    if (f.route === "doctor_first" && doctorCleared) return false;
    return true;
  });
  return hit ? hit.route : null;
}

// Part 4 score_quiz.
export function scoreAnswers(a) {
  const s = { A: 0, B: 0, C: 0, D: 0 };
  if (a.worse === "sitting") s.A += 2;
  if (a.eases === "walking") s.A += 2;
  if (a.worse === "standing") s.B += 2;
  if (a.eases === "sitting") s.B += 2;
  if (a.nerve === "yes") s.C += 3;
  if (a.where === "below_knee") s.C += 1;
  if (a.where === "low_back" || a.where === "buttock") s.D += 2;
  if (a.worse === "both" || a.worse === "neither") s.D += 1;
  if (a.eases === "nothing") s.D += 1;

  const top = Math.max(...Object.values(s));
  const tied = Object.keys(s).filter((k) => s[k] === top);
  // Council-approved rule: top score under 3 -> MIXED (checked first, so a low C tie is also MIXED);
  // a tie that includes C -> C; any other tie -> MIXED.
  let type;
  if (top < 3) type = "MIXED";
  else if (tied.length === 1) type = tied[0];
  else type = tied.includes("C") ? "C" : "MIXED";
  // Add-ons: A or B with a nerve "yes" get the C2 seated slider; MIXED always gets it (D routine + C2).
  const addOn = type === "MIXED" || ((type === "A" || type === "B") && a.nerve === "yes") ? "C2_seated_slider" : null;
  return { type, scores: s, addOn };
}

export function isComplete(answers) {
  return QUESTIONS.every((q) => q.options.some((o) => o.id === answers?.[q.id]));
}
