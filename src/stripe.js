// Minimal Stripe REST client for Workers (no SDK). Test mode only unless CHECKOUT_MODE is "live".
// Keys come from Worker secrets (`wrangler secret put STRIPE_SECRET_KEY`), never from this repo.

const API = "https://api.stripe.com/v1";
// Pinned so subscription schedule `iterations` and Checkout params keep their meaning.
const VERSION = "2024-06-20";

// Which mode the site's checkout runs in: "off", "test" or "live".
// A live key only ever works when CHECKOUT_MODE is "live", which needs Javon's yes.
export function checkoutMode(env) {
  const key = env.STRIPE_SECRET_KEY || "";
  if (/^(sk|rk)_test_/.test(key)) return "test";
  if (/^(sk|rk)_live_/.test(key) && env.CHECKOUT_MODE === "live") return "live";
  return "off";
}

// Stripe form encoding: nested objects as a[b][c]=v, arrays as a[0][b]=v.
export function encode(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") encode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export class StripeError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `stripe_${status}`);
    this.status = status;
    this.code = body?.error?.code;
    this.type = body?.error?.type;
    this.declineCode = body?.error?.decline_code;
    this.paymentIntent = body?.error?.payment_intent;
  }
}

export function stripeClient(env, fetchImpl = fetch) {
  if (checkoutMode(env) === "off") throw new Error("checkout_off");
  async function call(method, path, params, idempotencyKey) {
    const headers = { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "stripe-version": VERSION };
    let url = API + path;
    let body;
    if (params && method === "GET") url += "?" + encode(params).toString();
    else if (params) {
      body = encode(params).toString();
      headers["content-type"] = "application/x-www-form-urlencoded";
    }
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    const res = await fetchImpl(url, { method, headers, body });
    const data = await res.json();
    if (!res.ok) throw new StripeError(res.status, data);
    return data;
  }
  return {
    get: (path, params) => call("GET", path, params),
    post: (path, params, idem) => call("POST", path, params, idem),
    del: (path) => call("DELETE", path),
  };
}

// Webhook signature check (Stripe-Signature: t=...,v1=...), HMAC-SHA256 over `${t}.${body}`.
export async function verifyWebhook(rawBody, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = header.split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${rawBody}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && timingSafeEqual(s, hex));
}

function timingSafeEqual(a, b) {
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
