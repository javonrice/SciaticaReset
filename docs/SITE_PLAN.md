# SciaticaReset: site plan and stack choice

Owner: Dev · Dec 12, 2026 · Status: draft for Hormozi Auditor review
Source of truth: the kickoff plan ("The website", "CTAs and the funnel") and claims-and-standards.md v1.0.

## The one number this moves

Quiz start → email → $47 Reset. The site's only job is to turn a click from a video into a quiz result and a Reset sale. One page, one action.

## Stack (recommended): Cloudflare + Stripe + Resend. $0 extra a month for the site itself (ManyChat stays free until launch; Pro at about $39 a month needs Javon's yes then).

| Job | Tool | Why | Cost |
| --- | --- | --- | --- |
| Site, quiz, API | Cloudflare Workers with static assets | sciaticareset.com is already on Javon's Cloudflare account. Fast, no server to babysit. | $0 (free tier: 100K requests a day) |
| Leads and events | Cloudflare D1 (SQLite) | Keeps health answers in our own database, not a third-party form tool. | $0 (free tier) |
| Routine videos for members | Cloudflare R2 | No egress fees. | $0 up to 10 GB |
| Checkout: $47 Reset + $17 bump | Stripe Checkout | Stripe is already connected. Bump is a checkbox line item on the same page. | Stripe fees only (2.9% + 30¢) |
| $297 Rebuild upsell | Stripe, one click after checkout | Card saved at the first checkout, charged on "Yes" with no re-entry. Biggest lever on cash per customer. | Stripe fees |
| $29 Club | Stripe Billing subscription + Customer Portal | Portal gives one-click online cancel (ROSCA and state auto-renew laws). | Stripe fees (+0.7% Billing) |
| Email | Resend, sending from mail.sciaticareset.com; footer address P.O. Box 2000, Arlington Heights, Illinois 60004 (CAN-SPAM, Javon Dec 12) | Same setup as credigician.com. Inbound mail already forwards to Javon via Cloudflare. | $0 up to 3K emails a month |
| Analytics | First-party events in D1 + Cloudflare Web Analytics | Cookieless. No health data ever leaves our systems. | $0 |
| Ad pixels (later) | Meta / TikTok / Google | Pageview and purchase only. Never quiz answers, pattern, red-flag result or check-ins (FTC GoodRx and BetterHelp cases). | $0 |
| Comment-to-DM | ManyChat (Instagram) | The plan's NERVE keyword flow needs it. Built by Funnel and AI Agent; Dev wires it. | Free plan for build and beta (Javon Dec 12); Pro, about $39 a month, at the day-14 launch, **confirm with Javon then** |
| Voice plan-check agent | ElevenLabs Agents, web voice widget only (no phone number, Javon Dec 12) | Already connected. Says it's an AI in the first line. Embedded on the quiz result page and the plan-check landing page; calls our `/api/score_quiz`. | $0.08 a minute |

**Considered and passed on:** Whop (checkout plus member area in one, but higher fees, its brand on our checkout, and less control of the one-click upsell); Lovable or a page builder (fast, but health answers sit in a third-party tool and the quiz logic is harder to test).

## Pages

1. **/ (quiz).** Headline, sub, one button, 20-second spine loop. Age gate → 12 red-flag questions, one per screen, in 3 tiers (CL-014): R1–R7 emergency and R8–R10 urgent are hard stops; R11–R12 (one-leg numb patch or weaker leg) show the doctor-check copy with a return button that re-asks R1–R10 and then logs the tick "A doctor has checked this and said exercise is okay" with the date. Not sure follows its question's route. One-leg tingling continues, with the tingling line on the result → 7 questions (4 scored: where, worse with, eases with, nerve; 3 for personalising) → email with a separate unchecked health-data consent box → result. Scoring is R&P Part 4 plus Council's Mixed rule, shared with the voice agent through `test/fixtures/score_quiz_cases.json`. Built in this PR.
2. **Result (same page).** "Not a diagnosis" line first, pattern name, 3-minute pattern video, free routine, then the $47 Reset with the guarantee and fine print under the button. Research links. Proof section empty until real results with permission.
3. **/checkout** → Stripe Checkout ($47 + $17 bump checkbox).
4. **/upgrade** → $297 Rebuild one-click (or 3 × $109), guarantee conditions shown in full next to the price. "No thanks" → $29 Club offer → member area.
5. **/members** → magic-link login, the 21 routines for their pattern, each with its source, red-flag warning and "stop if it gets sharply worse" line.
6. **Legal:** /privacy, /health-data-privacy (Consumer Health Data Privacy Policy, Washington MHMDA), /terms, /refunds, /club-terms. Linked from every page footer. ⚖️ Worth a lawyer's quick look before launch.

## Rules baked into the code

- Fine print from claims-and-standards.md Section 4 lives in one file (`public/js/fineprint.js`) and renders in the footer and under every buy button. A test fails if "bowel" or "now" go missing.
- Red-flag screen comes before any type question. Any yes or not sure ends the quiz with R&P's emergency, urgent or doctor-first copy: no email capture, no routine, no offer. The server rejects any lead whose age gate or red flags aren't clean.
- The server re-scores answers and ignores any pattern the browser sends.
- Tests fail if banned phrases (cure, heal, fix, diagnose, "you have a…", etc.) or third-party tracker tags appear on the quiz page.
- Events are anonymous (event name, question id, pattern). No email or answers in events.
- No secrets in the repo. The repo is **public**, so keys only ever go in `wrangler secret put`.

## score_quiz endpoint (site and voice agent)

`POST /api/score_quiz` with `{ "where", "worse", "eases", "nerve" }` (quiz option ids) returns `{ ok, type, addOn, name, scores }`. Bad or missing answers return 400 with the field and the allowed values. Allowed values: where `low_back | buttock | thigh | below_knee`; worse `sitting | standing | both | neither`; eases `walking | sitting | nothing`; nerve `yes | no | not_sure`. No email or identity goes to this endpoint. The red-flag screen is not part of it: the agent screens first, as the site does. The live URL exists only after Javon approves deploying.

## log_doctor_ok endpoint (voice agent)

`POST /api/doctor_ok` with `Authorization: Bearer <AGENT_TOKEN>` and `{ "email", "confirmed": true, "flags": { "R1": "no", … "R10": "no" } }` logs the doctor-check clearance with the date in `doctor_clearances`, the same table the site's tick writes. The token is set with `wrangler secret put AGENT_TOKEN` and never committed.

## Funnel events for Numbers

`page_view → quiz_start → red_flag_stop (with route) | red_flag_clear → question_answered (×7) → email_submitted → result_view (with type, so Numbers can track the Mixed share) → cta_click`, then Stripe for purchases. Daily briefing can read: quiz starts, completion rate, email rate, red-flag stop rate, result → checkout click rate, by `utm_source`.

## Build order (days 4 to 6 in the plan)

1. Quiz and lead capture (this PR, not deployed).
2. Legal pages, then Resend: result email with the free routine.
3. Stripe Checkout in test mode: $47 + $17 bump, then the $297 one-click and the $29 Club.
4. Member area and routine pages (needs Research and Program specs and Video Studio videos).
5. Deploy to a preview URL for review. Going live on sciaticareset.com and live payments wait for Javon's yes.

## Open items owned by other threads

- Guarantee text, bump and upsell copy: Offer Architect, then Javon.
- Pattern videos and the 20-second hero loop: Video Studio.
- Red-flag bullets: Research and Program to add NICE source IDs.
