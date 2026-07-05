/* BizOps AI · SOP Generator — frontend logic. No dependencies. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const generateBtn = $("generate");
  const errorBox = $("error");
  const errorText = $("errorText");
  const results = $("results");

  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
    );

  const AV_COLORS = ["#2a78d6", "#1baf7a", "#eda100", "#4a3aa7", "#e34948", "#e87ba4", "#eb6834", "#008300"];
  function avatar(name) {
    const s = String(name || "?");
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const color = AV_COLORS[h % AV_COLORS.length];
    const initials = s.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
    return `<span class="av" style="background:${color}">${esc(initials)}</span>`;
  }

  const EXAMPLE_NAME = "Customer refund request handling";
  const EXAMPLE_TEAM = "Support, Finance · Zendesk, Stripe, internal admin tool";
  const EXAMPLE = `When a customer asks for a refund, it usually comes in through a Zendesk ticket or occasionally by phone. Right now it's a bit inconsistent — sometimes support just refunds it, sometimes they escalate.

We want a clear process. Support should first check the order in the admin tool, confirm the purchase date and whether it's within our 30-day window, and check the reason. If it's a straightforward case under $100 and within the window, support can approve and issue the refund directly in Stripe. Anything over $100, or outside the window, or where the customer is disputing a charge, should be escalated to a Finance reviewer who makes the call.

Once approved, the refund is processed in Stripe, the customer gets a confirmation, and the ticket is tagged and closed. We also want to log the reason so we can spot patterns (e.g. a product defect). Occasionally customers file a chargeback with their bank instead — those need to go straight to Finance and we shouldn't also refund in Stripe or we'll pay twice. Fraud-looking requests should be flagged to the Trust & Safety team.`;

  // Pre-baked SOP — renders instantly (no API call) for demos and is the
  // graceful fallback if a live generation can't complete.
  const SAMPLE_RESULT = {
    title: "Customer Refund Request Handling",
    purpose:
      "Ensure every customer refund request is handled consistently, fairly, and quickly — protecting both the customer experience and the company against duplicate payouts, fraud, and revenue leakage.",
    scope:
      "Covers all inbound refund requests for completed purchases, from intake through resolution, across Support and Finance. Excludes subscription cancellations without a refund, and pricing/billing disputes that do not involve returning funds.",
    roles: [
      { role: "Support Agent", responsibility: "First point of contact. Verifies the order, applies the standard refund policy, and either resolves low-risk cases or routes them onward." },
      { role: "Finance Reviewer", responsibility: "Reviews and approves higher-value, out-of-policy, and disputed refunds, and owns chargeback handling in the payment processor." },
      { role: "Trust & Safety", responsibility: "Investigates requests that show signs of fraud or abuse before any refund is issued." },
      { role: "Support Lead", responsibility: "Owns the process, monitors refund metrics, and resolves edge cases the policy doesn't cover." },
    ],
    prerequisites: [
      "Access to the order admin tool, Zendesk, and Stripe (scoped to the agent's role).",
      "Current refund policy on hand: 30-day window and the $100 approval threshold.",
      "A defined tag taxonomy in Zendesk for refund reason codes.",
      "The customer's order ID or the email address used at purchase.",
    ],
    steps: [
      { title: "Log and acknowledge the request", detail: "Capture the refund request as a Zendesk ticket (create one if it came in by phone). Acknowledge the customer and set expectations on timing.", owner: "Support Agent" },
      { title: "Verify the order", detail: "Look up the order in the admin tool. Confirm the purchase date, amount, payment method, and that the order is completed and not already refunded.", owner: "Support Agent" },
      { title: "Check eligibility against policy", detail: "Confirm the request is within the 30-day window and note the stated reason. Determine the amount and whether it's above or below the $100 threshold.", owner: "Support Agent" },
      { title: "Resolve or escalate", detail: "If it's within the window, under $100, and not a dispute or fraud signal, approve it. Otherwise escalate: over $100 or out-of-window to Finance; suspected fraud to Trust & Safety; a bank chargeback straight to Finance (do not also refund).", owner: "Support Agent" },
      { title: "Review escalated cases", detail: "For escalations, review the order history and reason, decide to approve, partially approve, or deny, and record the rationale on the ticket.", owner: "Finance Reviewer" },
      { title: "Process the refund in Stripe", detail: "Issue the approved refund to the original payment method in Stripe. Never issue a Stripe refund on an order that already has an active bank chargeback.", owner: "Support Agent" },
      { title: "Confirm, tag, and close", detail: "Send the customer a confirmation with the refunded amount and expected settlement time. Apply the reason-code tag and close the ticket.", owner: "Support Agent" },
      { title: "Log the reason for trend analysis", detail: "Ensure the tagged reason (e.g. product defect, shipping issue, changed mind) is captured so recurring problems surface in reporting.", owner: "Support Lead" },
    ],
    edge_cases: [
      { situation: "Customer filed a bank chargeback", handling: "Route to Finance immediately and do not issue a Stripe refund — the disputed funds are already being reclaimed. Finance handles the chargeback in the processor to avoid paying twice." },
      { situation: "Request is outside the 30-day window", handling: "Do not auto-approve. Escalate to Finance, who may make a goodwill exception based on the customer's history and the reason." },
      { situation: "Request looks fraudulent (mismatched details, repeated refunds, stolen-card signals)", handling: "Hold the refund and flag to Trust & Safety for investigation before any funds move." },
      { situation: "Only part of the order is being returned", handling: "Verify which line items apply, calculate the partial amount, and issue a partial refund in Stripe referencing the specific items on the ticket." },
      { situation: "Original payment method is no longer valid", handling: "Finance arranges an alternative payout method per policy; document the exception on the ticket." },
    ],
    success_metrics: [
      "Median time from refund request to resolution under 24 hours.",
      "Zero duplicate payouts (Stripe refund + chargeback on the same order).",
      "95%+ of eligible refunds resolved by Support without escalation.",
      "Refund reason coded on 100% of closed refund tickets.",
      "Refund rate tracked by product/reason to catch defects early.",
    ],
    notes:
      "Thresholds ($100, 30 days) reflect the described policy — adjust to match current guidelines. Revisit the escalation rules quarterly with Finance, and review top refund reason codes monthly to catch systemic product or fulfillment issues.",
  };

  $("loadExample").addEventListener("click", () => {
    $("processName").value = EXAMPLE_NAME;
    $("description").value = EXAMPLE;
    $("team").value = EXAMPLE_TEAM;
    hideError();
    $("description").focus();
  });

  function hideError() { errorBox.style.display = "none"; }
  function showError(msg) { errorText.textContent = msg; errorBox.style.display = "flex"; }
  function setLoading(on) {
    generateBtn.disabled = on;
    generateBtn.innerHTML = on ? '<span class="spinner"></span> Generating…' : "Generate SOP";
  }

  generateBtn.addEventListener("click", run);
  $("sample").addEventListener("click", () => { hideError(); renderSOP(SAMPLE_RESULT, null, true); });

  function fallbackToSample(reason) {
    console.warn("Live generation unavailable, showing sample:", reason);
    renderSOP(SAMPLE_RESULT, null, true);
  }

  async function run() {
    hideError();
    const description = $("description").value.trim();
    if (description.length < 30) { showError("Describe the process first — at least a couple of sentences."); return; }
    setLoading(true);
    results.classList.remove("show");
    try {
      const resp = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description,
          processName: $("processName").value.trim(),
          team: $("team").value.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) { fallbackToSample(data.error || `HTTP ${resp.status}`); return; }
      renderSOP(data.result, data.usage, false);
    } catch (e) {
      fallbackToSample("network error");
    } finally {
      setLoading(false);
    }
  }

  function liList(items, cls) {
    if (!Array.isArray(items) || !items.length) return '<div class="hint">None noted.</div>';
    return `<ul class="clean ${cls || ""}">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }

  function rolesTable(roles) {
    if (!Array.isArray(roles) || !roles.length) return '<div class="hint">None noted.</div>';
    return `<table class="roles"><thead><tr><th>Role</th><th>Responsibility</th></tr></thead><tbody>${roles
      .map(
        (r) =>
          `<tr><td class="r-role">${avatar(r.role)}${esc(r.role)}</td><td>${esc(r.responsibility)}</td></tr>`
      )
      .join("")}</tbody></table>`;
  }

  function stepItem(s) {
    return `<li>
      <div class="step-head"><span class="step-title">${esc(s.title)}</span>${s.owner ? `<span class="step-owner">${esc(s.owner)}</span>` : ""}</div>
      <div class="step-detail">${esc(s.detail)}</div>
    </li>`;
  }

  function edgeItem(e) {
    return `<div class="edge">
      <div class="e-sit"><span class="tag">If</span><span>${esc(e.situation)}</span></div>
      <div class="e-hand">${esc(e.handling)}</div>
    </div>`;
  }

  function renderSOP(d, usage, isSample) {
    if (!d || typeof d !== "object") { showError("The SOP came back empty. Please try again."); return; }
    results.innerHTML = `
      <div class="card doc">
        <div class="doc-head">
          <div class="eyebrow">Standard Operating Procedure${isSample ? ' <span class="sample-tag">Sample</span>' : ""}</div>
          <h2>${esc(d.title)}</h2>
          <div class="doc-actions">
            <button class="btn ghost small" id="copyText" type="button">Copy as text</button>
            <button class="btn ghost small" id="printBtn" type="button">Print / Save PDF</button>
          </div>
        </div>

        <div class="cols">
          <div class="sec"><h3>Purpose</h3><p class="lead">${esc(d.purpose)}</p></div>
          <div class="sec"><h3>Scope</h3><p class="lead">${esc(d.scope)}</p></div>
        </div>

        <div class="sec"><h3>Roles &amp; responsibilities</h3>${rolesTable(d.roles)}</div>

        <div class="sec"><h3>Prerequisites</h3>${liList(d.prerequisites)}</div>

        <div class="sec"><h3>Procedure</h3><ol class="steps">${(d.steps || []).map(stepItem).join("")}</ol></div>

        ${(d.edge_cases || []).length ? `<div class="sec"><h3>Edge cases</h3>${(d.edge_cases || []).map(edgeItem).join("")}</div>` : ""}

        <div class="sec"><h3>Success metrics</h3>${liList(d.success_metrics, "metrics")}</div>

        ${d.notes ? `<div class="sec"><h3>Notes</h3><div class="notes-box">${esc(d.notes)}</div></div>` : ""}

        ${usage ? `<div class="usage">Generated with Claude · ${usage.input_tokens} in / ${usage.output_tokens} out tokens</div>` : ""}
      </div>`;

    const copyBtn = $("copyText");
    if (copyBtn) copyBtn.addEventListener("click", () => {
      const text = sopToText(d);
      navigator.clipboard.writeText(text).then(
        () => { copyBtn.textContent = "Copied ✓"; setTimeout(() => (copyBtn.textContent = "Copy as text"), 1800); },
        () => { copyBtn.textContent = "Copy failed"; setTimeout(() => (copyBtn.textContent = "Copy as text"), 1800); }
      );
    });
    const printBtn = $("printBtn");
    if (printBtn) printBtn.addEventListener("click", () => window.print());

    results.classList.add("show");
    results.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function sopToText(d) {
    const lines = [];
    lines.push((d.title || "Standard Operating Procedure").toUpperCase());
    lines.push("");
    lines.push("PURPOSE");
    lines.push(d.purpose || "");
    lines.push("");
    lines.push("SCOPE");
    lines.push(d.scope || "");
    lines.push("");
    lines.push("ROLES & RESPONSIBILITIES");
    (d.roles || []).forEach((r) => lines.push(`- ${r.role}: ${r.responsibility}`));
    lines.push("");
    lines.push("PREREQUISITES");
    (d.prerequisites || []).forEach((p) => lines.push(`- ${p}`));
    lines.push("");
    lines.push("PROCEDURE");
    (d.steps || []).forEach((s, i) =>
      lines.push(`${i + 1}. ${s.title}${s.owner ? ` [${s.owner}]` : ""}\n   ${s.detail}`)
    );
    lines.push("");
    if ((d.edge_cases || []).length) {
      lines.push("EDGE CASES");
      (d.edge_cases || []).forEach((e) => lines.push(`- If ${e.situation}: ${e.handling}`));
      lines.push("");
    }
    lines.push("SUCCESS METRICS");
    (d.success_metrics || []).forEach((m) => lines.push(`- ${m}`));
    if (d.notes) {
      lines.push("");
      lines.push("NOTES");
      lines.push(d.notes);
    }
    return lines.join("\n");
  }

  window.renderSOP = renderSOP;
})();
