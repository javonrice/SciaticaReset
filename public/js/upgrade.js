import "./page.js";

const $ = (s) => document.querySelector(s);
const sid = new URLSearchParams(location.search).get("session_id");
const welcome = () => location.replace(`/welcome?session_id=${encodeURIComponent(sid)}`);
const fmtDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

function showStep(step) {
  if (step === "done" || !["rebuild", "plan", "club"].includes(step)) return welcome();
  document.querySelectorAll("[data-step]").forEach((s) => (s.hidden = s.dataset.step !== step));
  post({ action: `view_${step}` }).catch(() => {});
  window.scrollTo(0, 0);
}

async function post(payload) {
  const res = await fetch("/api/upsell", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ session_id: sid, ...payload }),
  });
  return res.json();
}

async function load() {
  const res = await fetch(`/api/order?session_id=${encodeURIComponent(sid || "")}`);
  const o = await res.json();
  if (!o.ok) {
    $("#paid-line").textContent = "We couldn't find a paid order for this link. If you were charged, email support@sciaticareset.com.";
    return;
  }
  sessionStorage.removeItem("sr_checkout");
  document.querySelectorAll(".arm-full").forEach((el) => (el.textContent = o.arm.full));
  document.querySelectorAll(".arm-plan").forEach((el) => (el.textContent = o.arm.plan));
  document.querySelectorAll(".club-date").forEach((el) => (el.textContent = fmtDate(o.clubFirstCharge)));
  showStep(o.rebuild ? "done" : o.offerStep);
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-up]");
  if (!btn) return;
  document.querySelectorAll("[data-up]").forEach((b) => (b.disabled = true));
  $("#up-error").hidden = true;
  try {
    const r = await post({ action: btn.dataset.up });
    if (r.ok) showStep(r.next === "welcome" ? "done" : r.next);
    else {
      $("#up-error").textContent = r.message || "That didn't go through. Nothing was added.";
      $("#up-error").hidden = false;
      if (r.error === "card_declined" || r.error === "offer_expired") setTimeout(welcome, 2500);
    }
  } catch {
    $("#up-error").textContent = "That didn't go through. Nothing was added. Please try again.";
    $("#up-error").hidden = false;
  }
  document.querySelectorAll("[data-up]").forEach((b) => (b.disabled = false));
});

load();
