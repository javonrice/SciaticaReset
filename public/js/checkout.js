import "./page.js";
import { TYPES } from "./quiz-data.js";

const $ = (s) => document.querySelector(s);
let saved = null;
try {
  saved = JSON.parse(sessionStorage.getItem("sr_checkout") || "null");
} catch {}

function total() {
  const sos = $("#ck-bump").checked;
  $("#row-sos").hidden = !sos;
  $("#ck-total").textContent = sos ? "$64" : "$47";
}

if (!saved?.email) {
  $("#no-quiz").hidden = false;
} else {
  $("#checkout-form").hidden = false;
  $("#ck-email").value = saved.email;
  $("#ck-bump").checked = saved.bump === true;
  const t = TYPES[saved.type];
  $("#ck-pattern").textContent = t ? `Matched to your pattern: ${saved.type === "MIXED" ? "combined pattern" : t.name}` : "";
  total();
  if (new URLSearchParams(location.search).has("canceled")) {
    $("#ck-error").textContent = "Payment wasn't completed, so nothing was charged. You can try again.";
    $("#ck-error").hidden = false;
  }
}
$("#ck-bump").addEventListener("change", total);

$("#checkout-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#ck-error");
  err.hidden = true;
  if (!$("#ck-safety").checked) {
    err.textContent = "Please tick the safety box. If you do have numbness, weakness, or loss of bladder or bowel control, please see a doctor now instead of starting.";
    err.hidden = false;
    return;
  }
  $("#ck-pay").disabled = true;
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: $("#ck-email").value.trim(), bump: $("#ck-bump").checked, safety: true }),
    });
    const data = await res.json();
    if (data.url) return location.assign(data.url);
    err.textContent =
      data.error === "take_quiz" ? "We couldn't find a quiz result for that email. Please use the email you gave in the quiz."
      : data.error === "checkout_off" ? "Checkout isn't open yet."
      : "Something went wrong. Nothing was charged. Please try again.";
  } catch {
    err.textContent = "Something went wrong. Nothing was charged. Please try again.";
  }
  err.hidden = false;
  $("#ck-pay").disabled = false;
});
