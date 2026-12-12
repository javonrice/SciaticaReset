// Checkout tests with a fake Stripe and a real SQLite database standing in for D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  handleCheckout, handleOrder, handleUpsell, handleDay1, handleWebhook, stickyArm, ARMS,
} from "../src/checkout.js";
import { checkoutMode, encode, verifyWebhook } from "../src/stripe.js";
import { routineFor, ROUTINES } from "../public/js/routines.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["migrations/0001_init.sql", "migrations/0002_checkout.sql"]) db.exec(readFileSync(f, "utf8"));
  return {
    raw: db,
    prepare(sql) {
      let args = [];
      const st = db.prepare(sql);
      const api = {
        bind: (...a) => ((args = a), api),
        run: async () => ({ meta: { changes: st.run(...args).changes } }),
        first: async () => st.get(...args) ?? null,
        all: async () => ({ results: st.all(...args) }),
      };
      return api;
    },
  };
}

function fakeStripe() {
  const calls = [];
  const paidAt = Math.floor(Date.now() / 1000);
  let n = 0;
  const s = {
    calls,
    get: async (path, params) => {
      calls.push(["GET", path, params]);
      if (path === "/prices") return { data: [] };
      if (path.startsWith("/checkout/sessions/")) {
        const id = path.split("/").pop();
        return {
          id, payment_status: s.paid === false ? "unpaid" : "paid", customer: "cus_1", customer_details: { email: "a@b.co" },
          amount_total: 6400, metadata: { bump: "1" },
          payment_intent: { id: "pi_reset", payment_method: "pm_1", created: paidAt },
        };
      }
      if (path.startsWith("/invoices/")) return { id: "in_1", subscription: "sub_plan" };
      if (path.startsWith("/subscriptions/")) return { id: "sub_plan", status: "active", schedule: "sub_sched_1", metadata: { product: "rebuild_plan" } };
      if (path.startsWith("/payment_intents/")) return { id: "pi_x", payment_method: "pm_1", metadata: { product: "reset" } };
      throw new Error("unexpected GET " + path);
    },
    post: async (path, params, idem) => {
      calls.push(["POST", path, params, idem]);
      if (path === "/products") return { id: "prod_" + ++n };
      if (path === "/prices") return { id: "price_" + params.lookup_key };
      if (path === "/checkout/sessions") return { id: "cs_test_abc", url: "https://checkout.stripe.com/c/pay/cs_test_abc" };
      if (path === "/payment_intents") return { id: "pi_rebuild", status: "succeeded" };
      if (path === "/subscription_schedules") return { id: "sub_sched_1", subscription: "sub_plan" };
      if (path === "/subscriptions") return { id: "sub_club" };
      return { id: "ok" };
    },
    del: async (path) => (calls.push(["DELETE", path]), { id: "ok" }),
  };
  return s;
}

const env = (db, extra = {}) => ({ DB: db, STRIPE_SECRET_KEY: "sk_test_x", REBUILD_ARM: "a297", ...extra });
const req = (body, headers = {}) => new Request("https://x/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });
const addLead = (db, email = "a@b.co", type = "A") =>
  db.raw.prepare("INSERT INTO leads (email, type, add_on, answers, utm, consent_health_data, consent_text_version, created_at) VALUES (?,?,?,?,?,1,'v1',?)")
    .run(email, type, null, "{}", "{}", new Date().toISOString());
const events = (db, name) => db.raw.prepare("SELECT COUNT(*) c FROM events WHERE name = ?").get(name).c;

test("checkout is off without a key, test with a test key, never live without CHECKOUT_MODE=live", () => {
  assert.equal(checkoutMode({}), "off");
  assert.equal(checkoutMode({ STRIPE_SECRET_KEY: "sk_test_1" }), "test");
  assert.equal(checkoutMode({ STRIPE_SECRET_KEY: "rk_test_1" }), "test");
  assert.equal(checkoutMode({ STRIPE_SECRET_KEY: "sk_live_1" }), "off");
  assert.equal(checkoutMode({ STRIPE_SECRET_KEY: "sk_live_1", CHECKOUT_MODE: "live" }), "live");
});

test("stripe form encoding handles nested objects and arrays", () => {
  const s = encode({ a: 1, line_items: [{ price: "p", quantity: 1 }], m: { k: "v" }, skip: undefined }).toString();
  assert.equal(decodeURIComponent(s), "a=1&line_items[0][price]=p&line_items[0][quantity]=1&m[k]=v");
});

test("checkout needs the safety tick and a quiz lead", async () => {
  const db = d1();
  const stripe = fakeStripe();
  let r = await handleCheckout(req({ email: "a@b.co", safety: false }), env(db), "https://x", { stripe });
  assert.equal((await r.json()).error, "safety_required");
  r = await handleCheckout(req({ email: "a@b.co", safety: true }), env(db), "https://x", { stripe });
  assert.equal((await r.json()).error, "take_quiz");
  r = await handleCheckout(req({ email: "a@b.co", safety: true }), env(db, { STRIPE_SECRET_KEY: "" }), "https://x", { stripe });
  assert.equal(r.status, 503);
});

test("checkout session: Reset, bump only if ticked, card saved for one-click, no health data to Stripe", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  const r = await handleCheckout(req({ email: "A@b.co", safety: true, bump: true }), env(db), "https://x", { stripe });
  const j = await r.json();
  assert.equal(j.url, "https://checkout.stripe.com/c/pay/cs_test_abc");
  const cs = stripe.calls.find((c) => c[1] === "/checkout/sessions")[2];
  assert.equal(cs.line_items.length, 2);
  assert.equal(cs.payment_intent_data.setup_future_usage, "off_session");
  assert.equal(cs.customer_email, "a@b.co");
  assert.ok(!JSON.stringify(cs).match(/Sitting|type|pattern|answers/i), "no pattern or answers sent to Stripe");
  assert.equal(events(db, "checkout_start"), 1);

  const s2 = fakeStripe();
  await handleCheckout(req({ email: "a@b.co", safety: true }), env(db), "https://x", { stripe: s2 });
  assert.equal(s2.calls.find((c) => c[1] === "/checkout/sessions")[2].line_items.length, 1, "bump unchecked by default");
});

test("paid order is recorded once, with bump take", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  const url = new URL("https://x/api/order?session_id=cs_test_abc");
  const j = await (await handleOrder(url, env(db), { stripe })).json();
  assert.equal(j.ok, true);
  assert.equal(j.arm.full, 297);
  assert.equal(j.arm.plan, 109);
  assert.equal(j.type, "A");
  await handleOrder(url, env(db), { stripe });
  assert.equal(events(db, "reset_sale"), 1);
  assert.equal(events(db, "bump_take"), 1);
  // Club first charge is day 22: 21 days after the purchase day.
  const days = Math.round((new Date(j.clubFirstCharge) - new Date(new Date().toISOString().slice(0, 10))) / 86400000);
  assert.equal(days, 21);
});

test("unpaid sessions and bad ids get nothing", async () => {
  const db = d1();
  const stripe = fakeStripe();
  stripe.paid = false;
  assert.equal((await handleOrder(new URL("https://x/?session_id=cs_test_abc"), env(db), { stripe })).status, 404);
  assert.equal((await handleOrder(new URL("https://x/?session_id=../../x"), env(db), { stripe })).status, 404);
});

test("Rebuild one click charges the sticky arm off-session, then skips the Club", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  assert.equal(await stickyArm(env(db), "a@b.co"), "a297");
  // Council moves the test to $497 later: this buyer keeps $297.
  const e2 = env(db, { REBUILD_ARM: "a497" });
  const r = await (await handleUpsell(req({ session_id: "cs_test_abc", action: "rebuild_full" }), e2, { stripe })).json();
  assert.equal(r.next, "welcome");
  const pi = stripe.calls.find((c) => c[1] === "/payment_intents");
  assert.equal(pi[2].amount, ARMS.a297.full);
  assert.equal(pi[2].off_session, true);
  assert.equal(pi[2].payment_method, "pm_1");
  assert.equal(pi[3], "rebuild_full_cs_test_abc", "idempotent: a double click can't charge twice");
  const again = await (await handleUpsell(req({ session_id: "cs_test_abc", action: "rebuild_full" }), e2, { stripe })).json();
  assert.equal(again.already, true);
  const club = await (await handleUpsell(req({ session_id: "cs_test_abc", action: "club_join" }), e2, { stripe })).json();
  assert.equal(club.already, true);
  assert.ok(!stripe.calls.some((c) => c[1] === "/subscriptions" && c[0] === "POST"), "Rebuild buyers never get a Club charge");
  assert.equal(events(db, "rebuild_take"), 1);
  // A fresh email gets the new arm.
  assert.equal(await stickyArm(e2, "new@b.co"), "a497");
});

test("decline -> 3 payments: a schedule of exactly 3 monthly charges that ends by itself", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  const e = env(db);
  assert.equal((await (await handleUpsell(req({ session_id: "cs_test_abc", action: "decline_rebuild" }), e, { stripe })).json()).next, "plan");
  await handleUpsell(req({ session_id: "cs_test_abc", action: "rebuild_plan" }), e, { stripe });
  const sched = stripe.calls.find((c) => c[1] === "/subscription_schedules")[2];
  assert.equal(sched.phases[0].iterations, 3);
  assert.equal(sched.end_behavior, "cancel");
  const price = stripe.calls.find((c) => c[1] === "/prices" && c[0] === "POST")[2];
  assert.equal(price.unit_amount, 10900);
  assert.equal(price.recurring.interval, "month");
  assert.equal(events(db, "downsell_take"), 1);
});

test("Club: first charge on day 22, only after both Rebuild offers are declined", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  const e = env(db);
  for (const action of ["decline_rebuild", "decline_plan"]) await handleUpsell(req({ session_id: "cs_test_abc", action }), e, { stripe });
  const r = await (await handleUpsell(req({ session_id: "cs_test_abc", action: "club_join" }), e, { stripe })).json();
  const sub = stripe.calls.find((c) => c[1] === "/subscriptions")[2];
  const paid = new Date(db.raw.prepare("SELECT paid_at FROM orders").get().paid_at).getTime();
  assert.equal(Math.round((sub.trial_end * 1000 - paid) / 86400000), 21);
  assert.equal(sub.items[0].price, "price_sr_club_29_month");
  assert.equal(r.firstCharge.length, 10);
  assert.equal(events(db, "club_join"), 1);
});

test("day 1 baseline is stored and validated", async () => {
  const db = d1();
  addLead(db);
  const stripe = fakeStripe();
  assert.equal((await handleDay1(req({ session_id: "cs_test_abc", flareups: 99 }), env(db), { stripe })).status, 400);
  assert.equal((await (await handleDay1(req({ session_id: "cs_test_abc", flareups: 4, reminder: "07:30" }), env(db), { stripe })).json()).ok, true);
  const row = db.raw.prepare("SELECT day1_flareups, reminder_time FROM orders").get();
  assert.deepEqual({ ...row }, { day1_flareups: 4, reminder_time: "07:30" });
});

async function sign(body, secret, t = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  return `t=${t},v1=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

test("webhook: bad signature rejected; a refund on a 3-pay charge cancels the remaining payments", async () => {
  const db = d1();
  const stripe = fakeStripe();
  const e = env(db, { STRIPE_WEBHOOK_SECRET: "whsec_test" });
  const evt = JSON.stringify({ type: "charge.refunded", livemode: false, data: { object: { id: "ch_1", invoice: "in_1", refunded: true } } });
  assert.equal((await handleWebhook(req(evt, { "stripe-signature": "t=1,v1=00" }), e, { stripe })).status, 400);
  const ok = await handleWebhook(req(evt, { "stripe-signature": await sign(evt, "whsec_test") }), e, { stripe });
  assert.equal(ok.status, 200);
  assert.ok(stripe.calls.some((c) => c[1] === "/subscription_schedules/sub_sched_1/cancel"));
  assert.equal(events(db, "refund"), 1);
  assert.equal(events(db, "rebuild_plan_canceled_by_refund"), 1);
  // Live events are ignored by the test site.
  const live = JSON.stringify({ type: "charge.refunded", livemode: true, data: { object: {} } });
  const r = await (await handleWebhook(req(live, { "stripe-signature": await sign(live, "whsec_test") }), e, { stripe })).json();
  assert.equal(r.ignored, "mode");
});

test("webhook signature: old timestamps fail", async () => {
  const body = "{}";
  assert.equal(await verifyWebhook(body, await sign(body, "s", 1000), "s"), false);
  assert.equal(await verifyWebhook(body, await sign(body, "s"), "s"), true);
});

test("free routine: every pattern has moves and a bad-day version; A or B with nerve gets the slider", () => {
  for (const t of ["A", "B", "C", "D", "MIXED"]) {
    assert.ok(ROUTINES[t].moves.length >= 4, t);
    assert.ok(ROUTINES[t].badDay.length > 20, t);
    for (const m of ROUTINES[t].moves) assert.ok(m.name && m.how && m.dose, `${t} ${m.name}`);
  }
  assert.ok(routineFor("A", "C2_seated_slider").moves.some((m) => m.name === "Seated nerve slider"));
  assert.ok(!routineFor("A", null).moves.some((m) => m.name === "Seated nerve slider"));
  assert.ok(routineFor("MIXED", null).moves.some((m) => m.name === "Seated nerve slider"));
});
