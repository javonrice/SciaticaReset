// Checkout, one-click upsells, Club, welcome, cancel and refunds (Offer Architect spec, offer stack v1).
// Flow: result page -> /checkout (our page: summary, SOS bump unchecked, required safety tick)
//   -> Stripe Checkout (card, Apple Pay, Google Pay; card saved for one-click with consent)
//   -> /upgrade: Rebuild (one click) -> if no: 3 payments -> if no: Club (first charge day 22) -> /welcome
// No health data goes to Stripe: only the email and product ids. The pattern stays in D1.

import { stripeClient, checkoutMode, verifyWebhook, StripeError } from "./stripe.js";

const DAY = 86400;

// Prices in cents. Rebuild arm is sticky per email (offer_arms). Council: $297 first, then $497 after 50 sales,
// switched by changing REBUILD_ARM in wrangler.jsonc. Existing emails keep the arm they saw.
export const CATALOG = {
  reset: { lookup: "sr_reset_47", name: "The 21-Day Sciatica Reset", amount: 4700 },
  sos: { lookup: "sr_sos_17", name: "Flare-up SOS", amount: 1700 },
  club: { lookup: "sr_club_29_month", name: "Reset Club", amount: 2900, interval: "month" },
};
export const ARMS = {
  a297: { full: 29700, plan: 10900, payments: 3 },
  a497: { full: 49700, plan: 17900, payments: 3 },
  a197: { full: 19700, plan: 7200, payments: 3 },
};
const rebuildPlanLookup = (arm) => `sr_rebuild_plan_${ARMS[arm].plan}_month`;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function body(request, max = 4096) {
  const t = await request.text();
  if (t.length > max) throw new Error("too_large");
  return JSON.parse(t);
}

const now = () => new Date().toISOString();

async function logEvent(env, name, props = {}) {
  await env.DB.prepare("INSERT INTO events (name, props, utm, created_at) VALUES (?1, ?2, '{}', ?3)")
    .bind(name, JSON.stringify(props), now())
    .run();
}

// Find or create a price by lookup key, so a fresh Stripe account (test or live) needs no manual setup.
export async function priceFor(stripe, lookup, { name, amount, interval }) {
  const found = await stripe.get("/prices", { "lookup_keys[0]": lookup, active: "true", limit: 1 });
  if (found.data?.length) return found.data[0].id;
  const product = await stripe.post("/products", { name, metadata: { sr_lookup: lookup } }, `product_${lookup}`);
  const price = await stripe.post(
    "/prices",
    {
      product: product.id, currency: "usd", unit_amount: amount, lookup_key: lookup,
      ...(interval ? { recurring: { interval } } : {}),
    },
    `price_${lookup}`
  );
  return price.id;
}

export async function stickyArm(env, email) {
  const row = await env.DB.prepare("SELECT arm FROM offer_arms WHERE email = ?1").bind(email).first();
  if (row && ARMS[row.arm]) return row.arm;
  const arm = ARMS[env.REBUILD_ARM] ? env.REBUILD_ARM : "a297";
  await env.DB.prepare("INSERT OR IGNORE INTO offer_arms (email, arm, assigned_at) VALUES (?1, ?2, ?3)").bind(email, arm, now()).run();
  const again = await env.DB.prepare("SELECT arm FROM offer_arms WHERE email = ?1").bind(email).first();
  return again?.arm || arm;
}

export function handleConfig(env) {
  return json({ checkout: checkoutMode(env) });
}

// POST /api/checkout { email, bump, safety: true } -> { url } (Stripe Checkout)
export async function handleCheckout(request, env, origin, deps = {}) {
  if (checkoutMode(env) === "off") return json({ ok: false, error: "checkout_off" }, 503);
  let b;
  try {
    b = await body(request);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const email = String(b.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ ok: false, error: "bad_email" }, 400);
  // The required checkbox repeats the red-flag screen. No tick, no checkout.
  if (b.safety !== true) return json({ ok: false, error: "safety_required" }, 400);
  // Only people who passed the quiz screen (a saved lead) can buy. The lead row is only written after the server re-checks it.
  const lead = await env.DB.prepare("SELECT type FROM leads WHERE email = ?1").bind(email).first();
  if (!lead) return json({ ok: false, error: "take_quiz" }, 400);

  const stripe = deps.stripe || stripeClient(env);
  const lineItems = [{ price: await priceFor(stripe, CATALOG.reset.lookup, CATALOG.reset), quantity: 1 }];
  if (b.bump === true) lineItems.push({ price: await priceFor(stripe, CATALOG.sos.lookup, CATALOG.sos), quantity: 1 });
  const session = await stripe.post("/checkout/sessions", {
    mode: "payment",
    customer_email: email,
    customer_creation: "always",
    line_items: lineItems,
    // Saved with consent (text below the pay button) so the next page can add the Rebuild in one click.
    payment_intent_data: { setup_future_usage: "off_session", metadata: { product: b.bump === true ? "reset+sos" : "reset" } },
    custom_text: {
      submit: { message: "Your card is saved securely with Stripe so you can add to your order in one click on the next page. Nothing else is charged unless you say yes." },
    },
    metadata: { product: "reset", bump: b.bump === true ? "1" : "0", safety_tick: now() },
    success_url: `${origin}/upgrade?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout?canceled=1`,
  });
  await env.DB.prepare(
    "INSERT OR IGNORE INTO orders (session_id, email, bump, safety_tick_at, status, created_at) VALUES (?1, ?2, ?3, ?4, 'open', ?5)"
  ).bind(session.id, email, b.bump === true ? 1 : 0, now(), now()).run();
  await logEvent(env, "checkout_start", { bump: b.bump === true ? "1" : "0" });
  return json({ ok: true, url: session.url });
}

// Load a paid order by Checkout Session id. Records the sale once (also done by the webhook).
async function paidOrder(env, stripe, sessionId) {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId || "")) return null;
  let order = await env.DB.prepare("SELECT * FROM orders WHERE session_id = ?1").bind(sessionId).first();
  if (order?.status === "paid") return order;
  const s = await stripe.get(`/checkout/sessions/${sessionId}`, { "expand[0]": "payment_intent" });
  if (s.payment_status !== "paid") return null;
  await recordSale(env, s);
  order = await env.DB.prepare("SELECT * FROM orders WHERE session_id = ?1").bind(sessionId).first();
  return order;
}

async function recordSale(env, s) {
  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const email = (s.customer_details?.email || s.customer_email || "").toLowerCase();
  const res = await env.DB.prepare(
    `INSERT INTO orders (session_id, email, bump, status, customer, payment_intent, payment_method, amount_total, paid_at, created_at)
     VALUES (?1, ?2, ?3, 'paid', ?4, ?5, ?6, ?7, ?8, ?8)
     ON CONFLICT(session_id) DO UPDATE SET status = 'paid', customer = ?4, payment_intent = ?5,
       payment_method = COALESCE(?6, payment_method), amount_total = ?7, paid_at = COALESCE(paid_at, ?8)
     WHERE orders.status != 'paid'`
  ).bind(
    s.id, email, s.metadata?.bump === "1" ? 1 : 0, s.customer, pi?.id || s.payment_intent, pi?.payment_method || null,
    s.amount_total, now()
  ).run();
  if (res.meta?.changes) {
    await logEvent(env, "reset_sale", {});
    if (s.metadata?.bump === "1") await logEvent(env, "bump_take", {});
  }
}

function dayDate(paidAt, day) {
  // Day 1 is the purchase day, so day N starts N-1 days later.
  return new Date(new Date(paidAt).getTime() + (day - 1) * DAY * 1000);
}

// GET /api/order?session_id= -> what the upgrade and welcome pages show.
export async function handleOrder(url, env, deps = {}) {
  if (checkoutMode(env) === "off") return json({ ok: false, error: "checkout_off" }, 503);
  const stripe = deps.stripe || stripeClient(env);
  const order = await paidOrder(env, stripe, url.searchParams.get("session_id"));
  if (!order) return json({ ok: false, error: "not_paid" }, 404);
  const arm = await stickyArm(env, order.email);
  const lead = await env.DB.prepare("SELECT type FROM leads WHERE email = ?1").bind(order.email).first();
  const clubDate = dayDate(order.paid_at, 22);
  return json({
    ok: true,
    mode: checkoutMode(env),
    bump: !!order.bump,
    type: lead?.type || null,
    rebuild: order.rebuild || null,
    club: order.club || null,
    offerStep: order.offer_step || "rebuild",
    arm: { id: arm, full: ARMS[arm].full / 100, plan: ARMS[arm].plan / 100, payments: ARMS[arm].payments },
    clubFirstCharge: clubDate.toISOString().slice(0, 10),
    day1: order.day1_flareups,
  });
}

// POST /api/upsell { session_id, action } — one click, no card re-entry.
// actions: view_rebuild, rebuild_full, decline_rebuild, rebuild_plan, decline_plan, club_join, decline_club
export async function handleUpsell(request, env, deps = {}) {
  if (checkoutMode(env) === "off") return json({ ok: false, error: "checkout_off" }, 503);
  let b;
  try {
    b = await body(request, 1024);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const stripe = deps.stripe || stripeClient(env);
  const order = await paidOrder(env, stripe, b.session_id);
  if (!order) return json({ ok: false, error: "not_paid" }, 404);
  const arm = await stickyArm(env, order.email);
  const A = ARMS[arm];
  // Update offer_step plus any named columns, all as bound values.
  const setStep = (step, fields = {}) => {
    const cols = Object.keys(fields);
    const sets = cols.map((c, i) => `, ${c} = ?${i + 3}`).join("");
    return env.DB.prepare(`UPDATE orders SET offer_step = ?2${sets} WHERE session_id = ?1`)
      .bind(order.session_id, step, ...cols.map((c) => fields[c])).run();
  };
  const VIEWS = { view_rebuild: "upsell_view", view_plan: "downsell_view", view_club: "club_view" };
  if (VIEWS[b.action]) {
    await logEvent(env, VIEWS[b.action], { arm });
    return json({ ok: true });
  }
  // One-click charges only right after the purchase, and only in offer order.
  const fresh = Date.now() - new Date(order.paid_at).getTime() < DAY * 1000;
  if (!fresh && /^(rebuild_|club_join)/.test(b.action)) return json({ ok: false, error: "offer_expired" }, 410);
  if (b.action === "club_join" && order.rebuild) return json({ ok: true, already: true, next: "welcome" });
  const included = { club: "included_90", club_included_until: dayDate(order.paid_at, 91).toISOString().slice(0, 10) };
  const pm = order.payment_method || (await stripe.get(`/payment_intents/${order.payment_intent}`)).payment_method;

  try {
    switch (b.action) {
      case "rebuild_full": {
        if (order.rebuild) return json({ ok: true, already: true, next: "welcome" });
        await stripe.post(
          "/payment_intents",
          {
            amount: A.full, currency: "usd", customer: order.customer, payment_method: pm,
            off_session: true, confirm: true, description: "90-Day Back Rebuild",
            metadata: { product: "rebuild", arm, session_id: order.session_id },
          },
          `rebuild_full_${order.session_id}`
        );
        await setStep("done", { rebuild: "full", ...included });
        await logEvent(env, "rebuild_take", { arm, plan: "full" });
        return json({ ok: true, next: "welcome" });
      }
      case "decline_rebuild":
        await setStep("plan");
        return json({ ok: true, next: "plan" });
      case "rebuild_plan": {
        if (order.rebuild) return json({ ok: true, already: true, next: "welcome" });
        const price = await priceFor(stripe, rebuildPlanLookup(arm), { name: `90-Day Back Rebuild, ${A.payments} payments`, amount: A.plan, interval: "month" });
        // Exactly 3 monthly charges, then it ends by itself. The first is charged now.
        const sched = await stripe.post(
          "/subscription_schedules",
          {
            customer: order.customer, start_date: "now", end_behavior: "cancel",
            default_settings: { default_payment_method: pm, collection_method: "charge_automatically" },
            phases: [{ items: [{ price, quantity: 1 }], iterations: A.payments, metadata: { product: "rebuild_plan", arm } }],
            metadata: { product: "rebuild_plan", arm, session_id: order.session_id },
          },
          `rebuild_plan_${order.session_id}`
        );
        // Tag the subscription so refunds can find and stop remaining payments.
        if (sched.subscription) await stripe.post(`/subscriptions/${sched.subscription}`, { metadata: { product: "rebuild_plan", arm, schedule: sched.id } });
        await setStep("done", { rebuild: "plan", rebuild_schedule: sched.id, ...included });
        await logEvent(env, "downsell_take", { arm });
        return json({ ok: true, next: "welcome" });
      }
      case "decline_plan":
        await setStep("club");
        return json({ ok: true, next: "club" });
      case "club_join": {
        if (order.club) return json({ ok: true, already: true, next: "welcome" });
        const price = await priceFor(stripe, CATALOG.club.lookup, CATALOG.club);
        const first = dayDate(order.paid_at, 22);
        const sub = await stripe.post(
          "/subscriptions",
          {
            customer: order.customer, items: [{ price }], default_payment_method: pm,
            trial_end: Math.floor(first.getTime() / 1000), proration_behavior: "none",
            trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
            metadata: { product: "club", session_id: order.session_id },
          },
          `club_${order.session_id}`
        );
        await setStep("done", { club: "joined", club_subscription: sub.id });
        await logEvent(env, "club_join", {});
        return json({ ok: true, next: "welcome", firstCharge: first.toISOString().slice(0, 10) });
      }
      case "decline_club":
        await setStep("done");
        return json({ ok: true, next: "welcome" });
      default:
        return json({ ok: false, error: "bad_action" }, 400);
    }
  } catch (e) {
    if (e instanceof StripeError && (e.code === "card_declined" || e.code === "authentication_required")) {
      return json({ ok: false, error: "card_declined", message: "Your bank declined that charge. Nothing was added. You can carry on to your Reset." }, 402);
    }
    throw e;
  }
}

// POST /api/day1 { session_id, flareups, reminder } — baseline for the tracker and the Rebuild guarantee.
export async function handleDay1(request, env, deps = {}) {
  if (checkoutMode(env) === "off") return json({ ok: false, error: "checkout_off" }, 503);
  let b;
  try {
    b = await body(request, 1024);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const stripe = deps.stripe || stripeClient(env);
  const order = await paidOrder(env, stripe, b.session_id);
  if (!order) return json({ ok: false, error: "not_paid" }, 404);
  const n = Number(b.flareups);
  if (!Number.isInteger(n) || n < 0 || n > 50) return json({ ok: false, error: "bad_score" }, 400);
  const reminder = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.reminder || "") ? b.reminder : null;
  await env.DB.prepare("UPDATE orders SET day1_flareups = ?2, day1_at = ?3, reminder_time = ?4 WHERE session_id = ?1")
    .bind(order.session_id, n, now(), reminder).run();
  await logEvent(env, "day1_score", {});
  return json({ ok: true });
}

// POST /api/portal { session_id } -> Stripe customer portal (one-click Club cancel, receipts).
export async function handlePortal(request, env, origin, deps = {}) {
  if (checkoutMode(env) === "off") return json({ ok: false, error: "checkout_off" }, 503);
  let b;
  try {
    b = await body(request, 1024);
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  const stripe = deps.stripe || stripeClient(env);
  const order = await paidOrder(env, stripe, b.session_id);
  if (!order) return json({ ok: false, error: "not_paid" }, 404);
  const params = { customer: order.customer, return_url: `${origin}/welcome?session_id=${order.session_id}` };
  let portal;
  try {
    portal = await stripe.post("/billing_portal/sessions", params);
  } catch (e) {
    // A brand-new account has no portal settings yet: create them once (cancel right away, invoices), then retry.
    if (!(e instanceof StripeError)) throw e;
    const conf = await stripe.post(
      "/billing_portal/configurations",
      {
        business_profile: { headline: "Sciatica Reset: manage your Club" },
        features: {
          subscription_cancel: { enabled: true, mode: "immediately" },
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
        },
      },
      "sr_portal_config_v1"
    );
    portal = await stripe.post("/billing_portal/sessions", { ...params, configuration: conf.id });
  }
  return json({ ok: true, url: portal.url });
}

// POST /api/stripe/webhook — sales, refunds by product, Club cancels.
// A refund on any Rebuild 3-pay charge cancels the remaining payments (offer spec: refunds cancel the plan).
export async function handleWebhook(request, env, deps = {}) {
  const raw = await request.text();
  const ok = await verifyWebhook(raw, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return json({ ok: false }, 400);
  const evt = JSON.parse(raw);
  if (checkoutMode(env) === "off") return json({ ok: true, ignored: "checkout_off" });
  if ((evt.livemode === true) !== (checkoutMode(env) === "live")) return json({ ok: true, ignored: "mode" });
  const stripe = deps.stripe || stripeClient(env);
  const o = evt.data?.object || {};
  if (evt.type === "checkout.session.completed" && o.payment_status === "paid") {
    const s = await stripe.get(`/checkout/sessions/${o.id}`, { "expand[0]": "payment_intent" });
    await recordSale(env, s);
  } else if (evt.type === "charge.refunded") {
    let product = "unknown";
    if (o.invoice) {
      const inv = await stripe.get(`/invoices/${o.invoice}`);
      const sub = inv.subscription ? await stripe.get(`/subscriptions/${inv.subscription}`) : null;
      product = sub?.metadata?.product || "subscription";
      if (product === "rebuild_plan" && sub.status !== "canceled") {
        if (sub.schedule) await stripe.post(`/subscription_schedules/${sub.schedule}/cancel`, {});
        else await stripe.del(`/subscriptions/${sub.id}`);
        await logEvent(env, "rebuild_plan_canceled_by_refund", {});
      }
    } else if (o.payment_intent) {
      const pi = await stripe.get(`/payment_intents/${o.payment_intent}`);
      product = pi.metadata?.product || "unknown";
      // A Reset refund for a 3-pay Rebuild buyer does not touch the Rebuild; each product refunds on its own.
    }
    await logEvent(env, "refund", { product, full: o.refunded ? "1" : "0" });
  } else if (evt.type === "customer.subscription.deleted" && o.metadata?.product === "club") {
    await env.DB.prepare("UPDATE orders SET club = 'canceled' WHERE club_subscription = ?1").bind(o.id).run();
    await logEvent(env, "club_cancel", {});
  }
  return json({ ok: true });
}
