// Quiz content and scoring config.
// Patterns locked by Council (plan doc CL-005): Sitter, Stander, Nerve-Tension, Hip-Driven, plus Mixed.
// Scoring weights and pattern copy are DRAFTS for Research and Program to confirm against the library.
// Copy rules: claims-and-standards.md v1.0 (no diagnosis, no cure, no timelines).

export const PATTERNS = {
  sitter: {
    name: "The Sitter pattern",
    short: "Sitter",
    summary:
      "Your pain tends to flare when you sit or bend forward, and often eases when you stand up or walk.",
    // DRAFT: needs a library source ID from Research and Program before launch.
    why: "For many people with this pattern, long stretches of sitting or bending forward seem to be the trigger. The routine is built around changing position often and gentle movements aimed at easing that.",
  },
  stander: {
    name: "The Stander pattern",
    short: "Stander",
    summary:
      "Your pain tends to flare when you stand or walk for a while, and often eases when you sit or lean forward.",
    why: "For many people with this pattern, standing tall or leaning back seems to be the trigger, and leaning forward feels better. The routine is built around movements aimed at easing that.",
  },
  nerve: {
    name: "The Nerve-Tension pattern",
    short: "Nerve-Tension",
    summary:
      "Your pain tends to travel down the leg and flares when you straighten your leg, reach for your toes or stretch.",
    why: "For many people with this pattern, stretching hard seems to flare the leg pain. The routine is built around gentle nerve-gliding movements instead of hard stretches.",
  },
  hip: {
    name: "The Hip-Driven pattern",
    short: "Hip-Driven",
    summary:
      "Your pain tends to sit deep in the buttock or hip and flares with stairs, crossing your legs or lying on that side.",
    why: "For many people with this pattern, the hip and buttock area seems to be where it starts. The routine is built around hip and glute movements aimed at easing that.",
  },
  mixed: {
    name: "The Mixed pattern",
    short: "Mixed",
    summary:
      "Your answers don't point clearly to one pattern. That's common, and it just means you start with the routine that covers the basics of all four.",
    why: "When no single trigger stands out, the routine starts with the gentle moves shared by all four patterns, then you notice which ones feel best.",
  },
};

// The 6 questions from the plan: where it hurts, what makes it worse, sitting or standing,
// morning or night, how long, what they've tried.
// `score` adds points per pattern. `tag` is stored for personalization and segmenting only.
export const QUESTIONS = [
  {
    id: "where",
    text: "Where do you feel it most?",
    options: [
      { id: "low_back", label: "Lower back, mostly", score: { sitter: 1, stander: 1 } },
      { id: "buttock", label: "Deep in the buttock or hip", score: { hip: 3 } },
      { id: "thigh", label: "Down the back of my thigh", score: { nerve: 1, sitter: 1 } },
      { id: "below_knee", label: "Below the knee, into the calf or foot", score: { nerve: 3 } },
    ],
  },
  {
    id: "worse",
    text: "What makes it worse?",
    options: [
      { id: "bending", label: "Bending forward or lifting", score: { sitter: 2 } },
      { id: "leaning_back", label: "Leaning back or standing up straight", score: { stander: 2 } },
      { id: "stretching", label: "Straightening my leg or stretching", score: { nerve: 3 } },
      { id: "stairs_crossing", label: "Stairs, crossing my legs or lying on that side", score: { hip: 3 } },
    ],
  },
  {
    id: "sit_stand",
    text: "Which is harder?",
    options: [
      { id: "sitting", label: "Sitting for a long time", score: { sitter: 3 } },
      { id: "standing", label: "Standing or walking for a long time", score: { stander: 3 } },
      { id: "both", label: "Both are hard", score: { nerve: 1, hip: 1 } },
      { id: "neither", label: "Neither really changes it", score: {} },
    ],
  },
  {
    id: "time_of_day",
    text: "When is it worst?",
    options: [
      { id: "morning", label: "Mornings, getting out of bed", score: { sitter: 1 } },
      { id: "end_of_day", label: "End of the day, after being on my feet", score: { stander: 1 } },
      { id: "night", label: "At night, trying to sleep", score: { hip: 1 } },
      { id: "varies", label: "It changes day to day", score: {} },
    ],
  },
  {
    id: "duration",
    text: "How long has this been going on?",
    options: [
      { id: "under_6w", label: "Less than 6 weeks", tag: "acute" },
      { id: "6w_3m", label: "6 weeks to 3 months", tag: "subacute" },
      { id: "3m_1y", label: "3 months to a year", tag: "chronic" },
      { id: "over_1y", label: "More than a year", tag: "chronic_long" },
    ],
  },
  {
    id: "tried",
    text: "What have you already tried?",
    options: [
      { id: "nothing", label: "Nothing yet", tag: "new" },
      { id: "stretches", label: "Stretches or videos online", tag: "diy" },
      { id: "pt_chiro", label: "Physical therapy or a chiropractor", tag: "pro_care" },
      { id: "meds_injections", label: "Medication or injections", tag: "medical" },
    ],
  },
];

// Red-flag screen. Wording follows claims-and-standards.md Section 3b.
// Floor (Standing rules): numbness, weakness, loss of bladder or bowel control. Kept broad until Javon decides drift D-013.
// Research and Program: confirm each against NICE NG59 / NICE CKS and add source IDs.
export const RED_FLAGS = [
  { id: "saddle", text: "Numbness or tingling in your groin, inner thighs, or around your bottom" },
  { id: "leg_numbness", text: "Any numbness in a leg or foot" },
  { id: "weakness", text: "Any weakness in a leg or foot, or a foot that drags or slaps" },
  { id: "bladder_bowel", text: "Loss of bladder or bowel control, or trouble starting to pee" },
  { id: "both_legs", text: "Pain in both legs that is getting worse" },
  { id: "systemic", text: "Back pain with fever, unexplained weight loss, a history of cancer, or after a fall or accident" },
];

// Winner must beat the runner-up by this many points, and score at least MIN_SCORE, or the result is Mixed.
export const MIN_MARGIN = 2;
export const MIN_SCORE = 3;

export function scoreAnswers(answers) {
  const totals = { sitter: 0, stander: 0, nerve: 0, hip: 0 };
  for (const q of QUESTIONS) {
    const opt = q.options.find((o) => o.id === answers[q.id]);
    if (!opt || !opt.score) continue;
    for (const [k, v] of Object.entries(opt.score)) totals[k] += v;
  }
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const [[top, topScore], [, second]] = ranked;
  const pattern = topScore >= MIN_SCORE && topScore - second >= MIN_MARGIN ? top : "mixed";
  return { pattern, totals };
}

export function hasRedFlag(flagAnswers) {
  return RED_FLAGS.some((f) => flagAnswers[f.id] === true);
}

export function isComplete(answers) {
  return QUESTIONS.every((q) => q.options.some((o) => o.id === answers[q.id]));
}
