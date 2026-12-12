// Free starting routine per pattern, shown as text on the result page (Auditor fix P4).
// Source: Research and Program, "4 types, routine specs and red-flag screen v1", Part 2 (rules) and Part 3 (moves).
// Day 1 levels only. Doses marked [default] in Part 3 are starting points, not prescriptions.
// Changes go through Research and Program.

export const TRAFFIC_LIGHT =
  "A gentle pull or mild ache that settles is fine. Stop that move if pain gets sharply worse or spreads further down your leg, and use the gentler version.";

const C2 = {
  name: "Seated nerve slider",
  how: "Sit on the front of a chair, back tall. Slowly straighten your sore knee and look up at the ceiling at the same time, then bend the knee and bring your chin down. Only as far as it goes without a strong pull.",
  dose: "10 slow reps",
};

const D_MOVES = [
  { name: "Cat-camel", how: "On hands and knees, slowly round your back up (chin and tail tucked), then let it sag gently (chest and tail lifted), within comfort.", dose: "10 slow reps" },
  { name: "Bird dog, arm only", how: "Hands under shoulders, knees under hips. Reach one arm forward and hold 3 to 5 seconds, keeping your back still. Swap sides.", dose: "6 each side" },
  { name: "Bridge", how: "On your back, knees bent, feet hip-width. Squeeze your glutes and lift your hips until shoulders, hips and knees are in one line. Hold 2 seconds, lower slowly.", dose: "8 reps" },
  { name: "Child's pose", how: "From hands and knees, sit your hips back toward your heels, arms long, forehead down. Breathe slowly.", dose: "30 seconds, twice" },
  { name: "Walk", how: "Easy pace, upright.", dose: "5 minutes" },
];

export const ROUTINES = {
  A: {
    moves: [
      { name: "Lying face down", how: "Lie on your front, arms by your sides or hands under your forehead. Relax and breathe. Notice if leg symptoms ease or move toward your back. Too much? Put a pillow under your hips.", dose: "1 to 2 minutes" },
      { name: "Face down on elbows", how: "From there, prop up on your elbows, elbows under shoulders. Hips stay down, low back relaxed. Breathe slowly.", dose: "30 seconds" },
      { name: "Press-up", how: "Hands flat under your shoulders. Straighten your elbows to push your upper body up as far as is comfortable, hips staying on the floor and belly relaxed. Pause, breathe out, lower slowly.", dose: "10 reps" },
      { name: "Standing back bend", how: "Stand, hands on the back of your pelvis. Lean back as far as is comfortable, then return upright. Do this after every long sit.", dose: "10 reps" },
      { name: "Walk", how: "Easy pace, upright.", dose: "3 to 5 minutes" },
    ],
    badDay: "Bad day: the first two moves on your bed, then get up and walk around the house for a minute or two every hour. Skip the press-up if it spreads symptoms.",
  },
  B: {
    moves: [
      { name: "Single knee to chest", how: "On your back, knees bent, feet flat. Hold behind one thigh and draw that knee toward your chest until you feel a comfortable stretch. Swap sides.", dose: "20 to 30 seconds, 3 each side" },
      { name: "Double knee to chest", how: "Bring both knees toward your chest, hands behind your thighs. Rock gently 5 times, then hold.", dose: "20 to 30 seconds, 3 times" },
      { name: "Seated forward lean", how: "Sit toward the front of a chair, feet wide. Lean forward, forearms on thighs, and let your back round. Use it any time standing or walking builds symptoms.", dose: "20 to 30 seconds, 3 times" },
      { name: "Bridge", how: "On your back, knees bent. Squeeze your glutes and lift your hips until shoulders, hips and knees are in one line. Don't arch past that line. Hold 2 seconds, lower.", dose: "2 sets of 8" },
      { name: "Walk in intervals", how: "Walk until symptoms build to mild, then sit and lean forward until they settle. Repeat.", dose: "5 minutes in total" },
    ],
    badDay: "Bad day: just the two knee-to-chest moves and the forward lean, from bed or a chair, with short walks and sit-down breaks.",
  },
  C: {
    moves: [
      { name: "Lying nerve slider", how: "On your back, one knee bent. Hold behind the sore thigh with the hip and knee bent. Slowly straighten the knee as far as is comfortable while tipping your head back, then bend the knee while tucking your chin.", dose: "10 slow reps" },
      C2,
      { name: "Bird dog, arm only", how: "Hands under shoulders, knees under hips. Reach one arm forward and hold 3 to 5 seconds. Swap sides.", dose: "6 each side" },
      { name: "Bridge", how: "On your back, knees bent. Squeeze your glutes and lift your hips into one line with shoulders and knees. Hold 2 seconds, lower.", dose: "8 reps" },
      { name: "Walk", how: "Easy pace.", dose: "5 minutes" },
    ],
    badDay: "Bad day: just the lying slider, small range, one set, from bed, plus gentle walks around the house. No hard hamstring stretches or toe touches.",
  },
  D: {
    moves: D_MOVES,
    badDay: "Bad day: on your back, knees bent, slowly rock your knees side to side for a minute, breathe slowly for a minute, then take a short walk.",
  },
  MIXED: {
    moves: [...D_MOVES.slice(0, 4), C2, D_MOVES[4]],
    badDay: "Bad day: on your back, knees bent, slowly rock your knees side to side for a minute, breathe slowly for a minute, then take a short walk.",
  },
};

// A or B with nerve = yes gets the seated slider added at the end (R&P Part 4).
export function routineFor(type, addOn) {
  const r = ROUTINES[type];
  const moves = addOn && (type === "A" || type === "B") ? [...r.moves, C2] : r.moves;
  return { moves, badDay: r.badDay };
}
