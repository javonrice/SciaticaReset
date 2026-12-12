import "./page.js";
import { routineFor, TRAFFIC_LIGHT } from "./routines.js";

const $ = (s) => document.querySelector(s);
const sid = new URLSearchParams(location.search).get("session_id");
const fmtDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
let score = null;

async function load() {
  const o = await (await fetch(`/api/order?session_id=${encodeURIComponent(sid || "")}`)).json();
  if (!o.ok) {
    $("#w-error").textContent = "We couldn't find a paid order for this link. If you were charged, email support@sciaticareset.com.";
    $("#w-error").hidden = false;
    return;
  }
  $("#w-body").hidden = false;
  const items = ["The 21-Day Sciatica Reset"];
  if (o.bump) items.push("Flare-up SOS");
  if (o.rebuild === "full") items.push("The 90-Day Back Rebuild");
  if (o.rebuild === "plan") items.push("The 90-Day Back Rebuild (3 payments)");
  $("#w-products").textContent = `Your order: ${items.join(", ")}.`;
  if (o.club === "joined") {
    $("#w-club").textContent = `Reset Club: your first charge of $29 is on ${fmtDate(o.clubFirstCharge)}. Cancel before then and you pay nothing.`;
    $("#w-club").hidden = false;
    $("#w-portal").hidden = false;
  } else if (o.club === "included_90") {
    $("#w-club").textContent = "Reset Club: included free for your 90 days.";
    $("#w-club").hidden = false;
  }
  if (o.rebuild === "plan") $("#w-portal").hidden = false;
  const r = routineFor(o.type || "MIXED", false);
  $("#routine-moves").replaceChildren(
    ...r.moves.map((m) => {
      const li = document.createElement("li");
      const h = document.createElement("strong");
      h.textContent = `${m.name}. `;
      const d = document.createElement("em");
      d.textContent = ` ${m.dose}.`;
      li.append(h, m.how, d);
      return li;
    })
  );
  $("#routine-badday").textContent = r.badDay;
  if (o.day1 !== null && o.day1 !== undefined) {
    score = o.day1;
    $("#w-saved").hidden = false;
  }
  renderScores();
}

function renderScores() {
  $("#w-score").replaceChildren(
    ...Array.from({ length: 15 }, (_, n) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = n === 14 ? "14+" : String(n);
      if (score === n) b.classList.add("selected");
      b.addEventListener("click", () => {
        score = n;
        renderScores();
      });
      return b;
    })
  );
}

$("#w-save").addEventListener("click", async () => {
  $("#w-score-error").hidden = score !== null;
  if (score === null) return;
  const r = await (await fetch("/api/day1", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ session_id: sid, flareups: score, reminder: $("#w-remind").value }),
  })).json();
  $("#w-saved").hidden = !r.ok;
});

$("#w-portal").addEventListener("click", async () => {
  const r = await (await fetch("/api/portal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ session_id: sid }),
  })).json();
  if (r.url) location.assign(r.url);
});

$("#traffic-light").textContent = TRAFFIC_LIGHT;
load();
