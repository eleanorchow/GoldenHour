// Golden Hour prototype: screens, actions, fraud desk, receiving bank replies and audit trail.
(function () {
  const D = window.GH_DATA, E = window.GH_ENGINE, M = window.GH_MODEL;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = E.money, clock = E.clock;
  const pct = (p) => `${Math.round(p * 100)}%`;
  const conf = (p) => `${Math.min(99, Math.round(p * 100))}%`; // never show a model as 100% sure
  const clockSec = (min) => `${clock(min)}:${String(Math.floor((((min % 1) + 1) % 1) * 60)).padStart(2, "0")}`;
  const S = { view: "payments", aiOn: true, audit: [] };
  const nowMin = () => D.NOW + (Date.now() - S.clockStart) / 60000;
  const payeeOf = (pay) => S.payees.find((p) => p.id === pay.payee);
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const sgd = (pay) => `${pay.ccy === "SGD" ? "S$" : pay.ccy + " "}${money(pay.amount)}`;

  // ---------------- state ----------------
  function reset(scn) {
    S.scenario = scn;
    S.payees = D.payees.filter((p) => !p.only || p.only === scn).map((p) => ({ ...p }));
    S.payments = D.payments.filter((p) => !p.only || p.only === scn).map((p) => ({ ...p }));
    S.incident = null;
    S.clockStart = Date.now();
    S.draft = D.scenarios[scn].words;
    S.draftEv = new Set(D.scenarios[scn].evidence);
    S.audit = [];
    log("System", `Demo started: scenario "${D.scenarios[scn].label}"`);
  }
  function log(actor, text, at) { S.audit.push({ at: at === undefined ? nowMin() : at, actor, text }); S.audit.sort((a, b) => b.at - a.at); }
  function jumpClock(mins) { S.clockStart -= mins * 60000; }

  // Linked payments by state
  const linked = () => (S.incident && S.incident.links ? S.incident.links.filter((l) => l.status !== "not") : []);
  const sentLinked = () => linked().filter((l) => l.pay.status === "completed");
  const pausedList = () => linked().filter((l) => l.pay.status === "paused");
  const stoppedList = () => linked().filter((l) => l.pay.status === "stopped");

  // What the bank knows about each receiving account right now
  function intelNow() {
    const I = S.incident, out = {}, secured = {};
    if (!I || !I.links) return { intel: out, secured };
    linked().forEach((l) => {
      const acc = l.payee.account, info = D.accountIntel[acc];
      if (!info) return;
      if (info.internal) out[acc] = info; // this bank can see its own account straight away
      if (I.replies[acc]) { out[acc] = info; secured[acc] = true; }
    });
    return { intel: out, secured };
  }
  function priorities(delay) {
    const I = S.incident;
    if (!I || !I.links) return [];
    const { intel, secured } = intelNow();
    return E.prioritise({ links: I.links, now: nowMin(), delay: delay || 0, intel, secured, state: I.recall });
  }
  function waitingCount() {
    const I = S.incident;
    if (!I) return 0;
    if (I.dispute) return I.escalated && !I.disputeDecision ? 1 : 0;
    return Object.values(I.recall || {}).filter((s) => s === "waiting").length;
  }
  // Accounts at other banks with a recall sent but no reply yet
  function awaitingReplies() {
    const I = S.incident;
    if (!I || !I.links) return [];
    const accs = {};
    sentLinked().forEach((l) => {
      const acc = l.payee.account;
      if (I.recall[l.pay.id] !== "sent" || I.replies[acc] || !D.accountIntel[acc] || D.accountIntel[acc].internal) return;
      const t = I.sentAt[l.pay.id];
      accs[acc] = Math.min(accs[acc] === undefined ? Infinity : accs[acc], t);
    });
    return Object.entries(accs).map(([acc, t]) => ({ acc, info: D.accountIntel[acc], due: t + D.accountIntel[acc].replyAfter }));
  }
  function checkReplies() {
    const I = S.incident;
    if (!I || !I.links) return false;
    let changed = false;
    awaitingReplies().forEach((w) => {
      if (nowMin() >= w.due) {
        I.replies[w.acc] = { at: w.due };
        const i = w.info;
        log(i.bank, `Reply on account ${w.acc}: S$${money(i.remaining)} still there and now frozen. S$${money(i.movedOn)} moved on to ${i.movedTo} at ${clock(i.movedAt)}. ${i.flagged}.`, w.due);
        log("Golden Hour AI", `Re-ranked the recalls after the reply from ${i.bank}`, w.due + 0.05);
        changed = true;
      }
    });
    return changed;
  }
  function bankUpdates() {
    const I = S.incident, out = [];
    if (!I || !I.replies) return out;
    Object.entries(I.replies).forEach(([acc, r]) => {
      const i = D.accountIntel[acc];
      out.push({ at: r.at, t: `${i.bank}: S$${money(i.remaining)} frozen in account ${acc}; S$${money(i.movedOn)} moved on to ${i.movedTo} at ${clock(i.movedAt)}` });
    });
    return out.sort((a, b) => a.at - b.at);
  }

  // ---------------- navigation ----------------
  const NAV = [
    { sec: "Corporate banking" },
    { id: "payments", t: "Payments", badge: () => pausedList().length || "" },
    { id: "gh", t: "Golden Hour", badge: () => (S.incident && S.incident.stage === "done" && !S.incident.dispute && !S.incident.manual ? "Live" : "") },
    { sec: "Bank side" },
    { id: "desk", t: "Fraud desk", badge: () => waitingCount() || "" },
    { sec: "About the feature" },
    { id: "results", t: "Why minutes matter" },
    { id: "gov", t: "Governance" },
  ];
  const live = () => S.incident && S.incident.stage === "done" && !S.incident.dispute && !S.incident.manual;

  function renderNav() {
    $("sidenav").innerHTML = NAV.map((n) => n.sec
      ? `<div class="sec">${n.sec}</div>`
      : `<button class="nav-btn ${S.view === n.id ? "active" : ""}" data-act="go" data-v="${n.id}">${n.t}${n.badge && n.badge() ? ` <span class="badge">${n.badge()}</span>` : ""}</button>`).join("");
    $("who").innerHTML = `<strong>${esc(D.company.reporter.name)}</strong>Director, ${esc(D.company.name)}`;
    $("sosTop").textContent = live() ? "Open scam case" : "I've been scammed";
  }

  function go(v) {
    S.view = v;
    ["payments", "gh", "desk", "results", "gov"].forEach((id) => { $("view-" + id).hidden = id !== v; });
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    renderNav();
    if (S.view === "payments") renderPayments();
    if (S.view === "gh") renderGH();
    if (S.view === "desk") renderDesk();
    if (S.view === "results") renderResults();
    if (S.view === "gov") renderGov();
    tick();
  }

  // ---------------- shared bits ----------------
  const STATUS = {
    ai: "AI completed", you: "Waiting for you", dbs: "Waiting for DBS approval",
    bank: "Waiting for receiving bank", done: "Done", idle: "Not started",
  };
  const WHO = { ai: "AI", you: "You", dbs: "DBS fraud team", bank: "Receiving bank", police: "Police", staff: "Your staff", scam: "Scammer" };
  const st = (k, label) => `<span class="st ${k}">${esc(label || STATUS[k])}</span>`;
  const who = (k, label) => `<span class="who ${k}">${esc(label || WHO[k])}</span>`;
  const legend = () => `<div class="legend">${["ai", "you", "dbs", "bank", "done"].map((k) => st(k)).join("")}</div>`;

  function statusPill(pay) {
    if (pay.status === "paused") return st("you", "Paused: confirm the stop");
    if (pay.status === "stopped") return `<span class="pill grey">Stopped by you</span>`;
    if (pay.status === "pending") return `<span class="pill pending">Waiting for approval</span>`;
    if (pay.status === "rejected") return `<span class="pill grey">Rejected</span>`;
    return `<span class="pill done">Sent</span>`;
  }
  function pauseButtons(p) {
    return `<div class="actions"><button class="btn primary small" data-act="stop" data-id="${p.id}">Stop payment</button><button class="btn small" data-act="release" data-id="${p.id}">Release</button></div>`;
  }
  function recallState(item) {
    const I = S.incident;
    const s = I.recall[item.pay.id] || "waiting";
    const { secured } = intelNow();
    if (s === "rejected") return `<span class="pill grey">Rejected by fraud officer</span>`;
    if (s === "waiting") return st("dbs");
    if (secured[item.payee.account]) return st("done", item.moved > 1 ? `S$${money(item.frozen)} frozen · S$${money(item.moved)} moved on` : `S$${money(item.frozen)} frozen`);
    return st("bank");
  }

  // ---------------- payments ----------------
  function renderPayments() {
    const chips = Object.entries(D.scenarios).map(([k, s]) => `<button class="chip ${k === S.scenario ? "active" : ""}" data-act="scenario" data-k="${k}">${esc(s.label)}</button>`).join("");
    const pend = S.payments.filter((p) => ["pending", "paused", "stopped"].includes(p.status)).sort((a, b) => b.at - a.at);
    const done = S.payments.filter((p) => p.status === "completed" || p.status === "rejected").sort((a, b) => b.at - a.at);
    const I = S.incident;
    const caseNote = I && I.stage === "done" && !I.manual
      ? `<div class="notice">${I.dispute ? "Golden Hour checked your report and found no scam pattern." : `Golden Hour case GH-0001 is open. ${pausedList().length ? `<b>${pausedList().length} payment(s) paused: please confirm the stop.</b>` : ""}`} <button class="btn ghost small" data-act="go" data-v="gh">Open case</button></div>` : "";
    const row = (p, actions) => {
      const pe = payeeOf(p);
      return `<tr><td>${clock(p.at)}</td><td><b>${esc(pe.name)}</b>${pe.history === 0 ? ' <span class="tag">New payee today</span>' : ""}<div class="note">${esc(pe.bank)} · ${esc(pe.account)}</div></td>
        <td>${esc(p.method)}<div class="note">${esc(p.ref)} · by ${esc(p.by)}${p.approvedBy ? `, approved by ${esc(p.approvedBy)}` : ""}</div></td>
        <td class="n"><b>${sgd(p)}</b>${p.ccy !== "SGD" ? `<div class="note">≈ S$${money(p.sgd)}</div>` : ""}</td>
        <td>${statusPill(p)}</td>${actions ? `<td>${actions(p)}</td>` : ""}</tr>`;
    };
    const act = (x) => x.status === "pending"
      ? `<div class="actions"><button class="btn small" data-act="approve" data-id="${x.id}">Approve</button><button class="btn small" data-act="reject" data-id="${x.id}">Reject</button></div>`
      : x.status === "paused" ? pauseButtons(x) : "";
    $("payments").innerHTML = `
      <div class="chips" aria-label="Demo scenario">${chips}<button class="chip" data-act="reset">Reset demo</button></div>
      <div class="stage-note">Demo clock starts at <b>11:20 today</b>. Pick a scenario, then press <b>I've been scammed</b>.</div>
      ${caseNote}
      <div class="sos-card">
        <div><h2>Paid a scammer? Every minute counts.</h2><p>Golden Hour finds every payment to the scammer, pauses what has not left yet, prepares and ranks the recalls, rebuilds the timeline and drafts your police report in about a minute.</p></div>
        <button class="btn sos big" data-act="go" data-v="gh">I've been scammed</button>
      </div>
      <div class="stack">
        <div class="panel"><h2>Waiting for your approval</h2><div class="tw">
          ${pend.length ? `<table><thead><tr><th>Created</th><th>Payee</th><th>Method</th><th class="n">Amount</th><th>Status</th><th></th></tr></thead><tbody>
          ${pend.map((p) => row(p, act)).join("")}</tbody></table>` : '<div class="empty">Nothing waiting for you.</div>'}</div></div>
        <div class="panel"><h2>Recent payments (last 14 days)</h2><div class="tw"><table><thead><tr><th>Time</th><th>Payee</th><th>Method</th><th class="n">Amount</th><th>Status</th></tr></thead><tbody>
          ${done.map((p) => row(p)).join("")}</tbody></table></div></div>
      </div>`;
  }

  // ---------------- Golden Hour ----------------
  function renderGH() {
    const I = S.incident;
    const el = $("gh");
    if (!I) el.innerHTML = formHTML();
    else if (I.manual) el.innerHTML = manualHTML();
    else if (I.stage === "running") el.innerHTML = runningHTML();
    else if (I.dispute) el.innerHTML = disputeHTML();
    else el.innerHTML = headerHTML() + tabsHTML() + `<div id="tabBody">${tabBody()}</div>`;
    tick();
  }

  function formHTML() {
    const ev = D.scenarios[S.scenario].evidence.map((id) => ({ id, ...D.evidence[id] }));
    return `
      ${S.aiOn ? "" : '<div class="killbar">Golden Hour AI is switched off (kill switch). Reports go to the 24-hour fraud hotline in manual mode.</div>'}
      <div class="split">
        <div class="panel pad">
          <h2>1. Tell us what happened</h2>
          <p class="lead">Write in your own words, like you would tell a friend. Mistakes and short sentences are fine.</p>
          <textarea class="words" id="words" aria-label="What happened">${esc(S.draft)}</textarea>
          <h2>2. Attach what the scammer sent</h2>
          <p class="lead">Emails, chat screenshots or call notes. In the demo these are already on your phone.</p>
          ${ev.map((e) => `<div class="ev"><label><input type="checkbox" data-act="ev" data-id="${e.id}" ${S.draftEv.has(e.id) ? "checked" : ""}> ${esc(e.title)} <small>${esc(e.kind)} · ${clock(e.at)}</small></label>
            <details><summary class="note">Show text</summary><pre>${esc(e.text)}</pre></details></div>`).join("")}
          <div class="msg high" id="formMsg" hidden></div>
          <div class="actions"><button class="btn sos big" data-act="start">${S.aiOn ? "Start Golden Hour" : "Send to fraud hotline (manual)"}</button></div>
          <p class="note">Golden Hour only prepares actions. You confirm the stop of your own payments. A bank fraud officer confirms every recall.</p>
        </div>
        <div class="panel pad">
          <h2>What happens next (about 1 minute)</h2>
          <ol class="plain">
            <li><b>Understand the scam</b> from your words and attachments.</li>
            <li><b>Find every linked payment</b>, including ones still waiting for approval.</li>
            <li><b>Pause</b> linked payments that have not left yet. You confirm the stop.</li>
            <li><b>Prepare and rank recalls</b> for payments already sent, and send them to the bank's fraud team.</li>
            <li><b>Rebuild the timeline</b> and <b>draft your police report</b>.</li>
            <li><b>Keep the ranking up to date</b> as the receiving banks reply.</li>
          </ol>
          <div class="private"><b>Your data only.</b> Golden Hour reads your company's own payments and the evidence you attach. It never shows you another customer's details.</div>
          <div class="msg info">Police advice: if you think you have been scammed, contact your bank at once to block the transactions and make a police report.</div>
        </div>
      </div>`;
  }

  const secs = (tm) => { const [m, s] = tm.split(":").map(Number); return m * 60 + s; };

  function start() {
    const words = ($("words") ? $("words").value : S.draft).trim();
    if (words.length < 15) {
      const m = $("formMsg"); m.hidden = false; m.textContent = "Please tell us a little more about what happened (one or two sentences)."; return;
    }
    S.draft = words;
    const ev = [...S.draftEv].map((id) => ({ id, ...D.evidence[id] }));
    const t0 = nowMin();
    if (!S.aiOn) {
      S.incident = { manual: true, stage: "done", words, evidence: ev, reportedAt: t0 };
      log("Rachel Lim", "Reported a scam. AI is off, so the case went to the fraud hotline queue (manual)");
      go("gh"); return;
    }
    const text = words + "\n" + ev.map((e) => e.text).join("\n");
    const cls = E.classify(text);
    const facts = E.extract(text, S.payees);
    const newPayees = S.payees.filter((p) => p.history === 0).map((p) => p.addedAt);
    const scamStart = ev.length ? Math.min(...ev.map((e) => e.at)) : Math.min(t0 - 120, ...newPayees);
    const links = E.link({ payments: S.payments, payees: S.payees, facts, scamStart, now: t0 });
    links.forEach((l) => { l.include = l.status === "confirmed"; });
    const dispute = cls.top === "not_scam_dispute" || links.every((l) => l.status === "not");
    S.incident = { stage: "running", words, evidence: ev, cls, facts, scamStart, links, dispute, reportedAt: t0,
      tab: "status", delay: 0, recall: {}, sentAt: {}, replies: {}, todo: {}, controls: {}, submitted: false, step: 0 };
    S.incident.steps = dispute ? disputeSteps() : scamSteps();
    log("Rachel Lim", `Tapped "I've been scammed" and attached ${ev.length} item(s)`, t0);
    go("gh");
    runSteps();
  }

  function scamSteps() {
    const I = S.incident;
    const lk = I.links.filter((l) => l.status !== "not");
    const pending = lk.filter((l) => l.pay.status === "pending");
    const sent = lk.filter((l) => l.pay.status === "completed");
    const accs = new Set(lk.map((l) => l.payee.account));
    const f = I.facts;
    const factBits = [];
    if (f.accounts.length) factBits.push(`${f.accounts.length} receiving account(s)`);
    if (f.lookalikes.length) factBits.push(`look-alike email ${f.lookalikes[0].seen}`);
    if (f.impersonated.length) factBits.push(`pretends to be ${f.impersonated[0].name}`);
    if (f.mentionsDirector && I.cls.top === "boss_impersonation") factBits.push("pretends to be your director");
    const label = I.cls.probs[0].label;
    return [
      { tm: "0:03", t: `Read your words and ${I.evidence.length} attachment(s)`, r: `Scam type: ${label} (${conf(I.cls.probs[0].p)})`, log: `Identified the scam type: ${label} (${conf(I.cls.probs[0].p)})` },
      { tm: "0:07", t: "Pulled out the key facts", r: factBits.join(" · ") || "No account numbers found, matching by payment pattern", log: `Pulled out key facts: ${factBits.join("; ")}` },
      { tm: "0:12", t: `Checked ${I.links.length} payments from the last 14 days`, r: `${lk.length} linked to the scam (${sent.length} sent, ${pending.length} waiting for approval) across ${accs.size} account(s)`, log: `Found ${lk.length} linked payment(s) to ${accs.size} scam account(s)` },
      { tm: "0:15", t: "Paused linked payments still waiting for approval", r: pending.length ? `${pending.map((l) => `${l.pay.id} S$${money(l.pay.sgd)}`).join(", ")} paused. You confirm the stop.` : "No pending payments to pause", act: pausePending, log: pending.length ? `Paused ${pending.map((l) => `${l.pay.id} (S$${money(l.pay.sgd)})`).join(", ")} before approval. Waiting for the director to confirm the stop` : "" },
      { tm: "0:34", t: "Prepared and ranked recalls for payments already sent", r: "", act: queueRecalls },
      { tm: "0:52", t: "Rebuilt the incident timeline", r: "From your payments, payee changes and the attached messages", log: "Rebuilt the incident timeline from payment records and evidence" },
      { tm: "0:58", t: "Drafted your police report", r: "Ready for you to check and submit", log: "Drafted the police report for the director to check" },
      { tm: "1:08", t: "Built your checklist and prevention tips", r: `${todoItems().length} things to do now`, log: "Built the checklist and prevention tips" },
    ];
  }
  function disputeSteps() {
    const I = S.incident;
    const named = I.facts.impersonated[0];
    return [
      { tm: "0:03", t: `Read your words and ${I.evidence.length} attachment(s)`, r: `${I.cls.probs[0].label} (${conf(I.cls.probs[0].p)})`, log: `Classified the report: ${I.cls.probs[0].label}` },
      { tm: "0:07", t: "Pulled out the key facts", r: named ? `Payee named: ${named.name}. No new bank account or look-alike email.` : "No new bank account or look-alike email." },
      { tm: "0:12", t: `Checked ${I.links.length} payments from the last 14 days`, r: "No payment matches a scam pattern" },
      { tm: "0:14", t: "No pauses and no recalls", r: "A bank recall is only for scams and payment errors", log: "No scam pattern found: nothing paused or recalled" },
    ];
  }

  function pausePending() {
    S.incident.links.filter((l) => l.status !== "not" && l.pay.status === "pending").forEach((l) => { l.pay.status = "paused"; });
  }
  function queueRecalls() {
    const I = S.incident;
    const recs = priorities();
    recs.forEach((r) => { if (!I.recall[r.pay.id]) I.recall[r.pay.id] = "waiting"; });
    I.steps[4].r = recs.length ? `${recs.length} recall request(s) worth S$${money(sum(recs, (r) => r.pay.sgd))}, ranked and sent to the bank's fraud team to approve` : "No sent payments to recall";
    I.steps[4].log = recs.length ? `Prepared ${recs.length} recall request(s), ranked by expected amount back: ${recs.map((r) => r.pay.id).join(", ")}` : "";
  }

  function runSteps() {
    const I = S.incident;
    const timer = setInterval(() => {
      if (S.incident !== I) { clearInterval(timer); return; }
      const step = I.steps[I.step];
      if (step) {
        if (step.act) step.act();
        if (step.log) log("Golden Hour AI", step.log, I.reportedAt + secs(step.tm) / 60);
      }
      I.step++;
      if (I.step >= I.steps.length) {
        clearInterval(timer);
        setTimeout(() => {
          if (S.incident !== I) return;
          // The demo runs faster than production: move the demo clock to the end of the AI run.
          const end = I.reportedAt + secs(I.steps[I.steps.length - 1].tm) / 60 + 0.05;
          if (nowMin() < end) jumpClock(end - nowMin());
          I.stage = "done";
          render();
        }, 500);
      }
      if (S.view === "gh") renderGH();
      renderNav();
    }, 600);
  }

  function runningHTML() {
    const I = S.incident;
    return `<div class="panel pad">
      <h2>Golden Hour activated</h2>
      <p class="lead">Times show the target in production. The demo runs faster.</p>
      <ol class="steps">${I.steps.map((s, i) => `<li class="${i < I.step ? "on" : i === I.step ? "busy" : ""}">
        <span class="tm">${i < I.step ? s.tm : ""}</span><span class="dot">${i < I.step ? "✓" : ""}</span>
        <div><b>${esc(s.t)}</b>${i < I.step && s.r ? `<span class="res">${esc(s.r)}</span>` : ""}</div></li>`).join("")}</ol>
    </div>`;
  }

  function firstPayAt() {
    const I = S.incident;
    const done = sentLinked();
    return done.length ? Math.min(...done.map((l) => l.pay.at)) : I.reportedAt;
  }

  function nextOwner() {
    if (pausedList().length) return ["you", "You: confirm the stop"];
    if (waitingCount()) return ["dbs", "DBS fraud team"];
    if (awaitingReplies().length) return ["bank", "Receiving bank"];
    if (priorities().some((p) => p.moved > 1 && intelNow().secured[p.payee.account])) return ["dbs", "DBS and police: trace moved money"];
    return ["done", "Case under investigation"];
  }

  function headerHTML() {
    const I = S.incident;
    const recs = priorities();
    const stopped = pausedList().concat(stoppedList());
    const sentSum = sum(sentLinked(), (l) => l.pay.sgd);
    const exp = sum(recs, (r) => r.expected);
    const frozen = sum(recs.filter((r) => intelNow().secured[r.payee.account]), (r) => r.frozen);
    const [nk, nt] = nextOwner();
    return `<div class="incident">
      <div class="top">
        <div><span class="pill high">Golden Hour activated · case GH-0001</span>
          <h2 style="margin-top:6px">${esc(I.cls.probs[0].label)}</h2>
          <div class="note">Reported at ${clock(I.reportedAt)} by ${esc(D.company.reporter.name)}. Model confidence ${conf(I.cls.probs[0].p)}.</div></div>
        <div class="clock"><b class="live" data-since="${firstPayAt()}">&nbsp;</b><span class="clock-note">since the first scam payment</span></div>
      </div>
      <div class="kpis four">
        <div class="kpi"><b>S$${money(sum(stopped, (h) => h.pay.sgd))}</b><span>stopped before it left (${stoppedList().length} stopped, ${pausedList().length} waiting for you)</span></div>
        <div class="kpi"><b>S$${money(sentSum)}</b><span>sent to scam accounts in ${sentLinked().length} payment(s)</span></div>
        <div class="kpi"><b>S$${money(frozen)}</b><span>${frozen ? "frozen at the receiving banks so far" : `frozen so far. Expected back if recalled now: S$${money(exp)} (model)`}</span></div>
        <div class="kpi"><b>${st(nk, nt)}</b><span>who acts next</span></div>
      </div>
    </div>`;
  }

  const TABS = [["status", "Status board"], ["found", "AI findings"], ["timeline", "Timeline"], ["linked", "Linked payments"],
    ["recalls", "Recalls"], ["report", "Police report"], ["todo", "Checklist"], ["prevent", "Prevent"]];
  function tabsHTML() {
    const I = S.incident;
    const n = { linked: linked().length, recalls: priorities().length, todo: todoItems().filter((t, i) => !I.todo[i]).length, status: pausedList().length + waitingCount() };
    return `<div class="tabs" role="tablist">${TABS.map(([k, t]) => `<button class="tab ${I.tab === k ? "active" : ""}" role="tab" data-act="tab" data-k="${k}">${t}${n[k] ? ` <span class="badge">${n[k]}</span>` : ""}</button>`).join("")}</div>`;
  }

  function tabBody() {
    const t = S.incident.tab;
    if (t === "status") return statusTab();
    if (t === "found") return foundTab();
    if (t === "timeline") return timelineTab();
    if (t === "linked") return linkedTab();
    if (t === "recalls") return recallsTab();
    if (t === "report") return reportTab();
    if (t === "todo") return todoTab();
    return preventTab();
  }

  // ---------- Status board ----------
  function boardRows() {
    const I = S.incident;
    const lk = linked(), sent = sentLinked(), paused = pausedList(), stopped = stoppedList();
    const recs = priorities();
    const { secured } = intelNow();
    const accs = [...new Set(lk.map((l) => l.payee.account))];
    const otherBankAccs = [...new Set(sent.map((l) => l.payee).filter((p) => p.rail !== "same_bank").map((p) => p.account))];
    const sameBankAccs = [...new Set(sent.map((l) => l.payee).filter((p) => p.rail === "same_bank").map((p) => p.account))];
    const waiting = waitingCount();
    const rows = [];
    rows.push({ a: "Scam incident identified", w: "ai", s: "ai", d: `${I.cls.probs[0].label} (${conf(I.cls.probs[0].p)})` });
    rows.push({ a: "Related transactions identified", w: "ai", s: "ai", d: `${sent.length} sent payment(s) and ${paused.length + stopped.length} pending payment(s) to ${accs.length} scam account(s)` });
    if (paused.length) rows.push({ a: "Pending payments paused", w: "ai", w2: "you", s: "you", d: `${paused.map((l) => `${l.pay.id} S$${money(l.pay.sgd)}`).join(", ")} paused by the AI. Only you can stop or release your own payment.`, btn: `<button class="btn primary small" data-act="stopAll">Stop ${paused.length > 1 ? "these payments" : "this payment"}</button>` });
    else if (stopped.length) rows.push({ a: "Pending payments stopped", w: "ai", w2: "you", s: "done", d: `${stopped.map((l) => `${l.pay.id} S$${money(l.pay.sgd)}`).join(", ")} stopped by you. It never left your account.` });
    else rows.push({ a: "Pending payments", w: "ai", s: "done", d: "No linked payments waiting for approval" });
    rows.push({ a: "Payments already sent", w: "ai", s: "ai", d: sent.length ? `${sent.length} payment(s) already left your account. They cannot be paused, so the AI prepared recall requests instead.` : "None" });
    rows.push({ a: "Recall requests prepared and ranked", w: "ai", s: "ai", d: `${recs.length} request(s), ranked by expected amount back` });
    rows.push(waiting
      ? { a: "Recalls and holds approved", w: "dbs", s: "dbs", d: `${waiting} of ${recs.length} waiting for a DBS fraud officer`, btn: `<button class="btn small" data-act="go" data-v="desk">Open fraud desk (staff view)</button>` }
      : { a: "Recalls and holds approved", w: "dbs", s: "done", d: `${recs.length} confirmed by a DBS fraud officer` });
    if (sameBankAccs.length) {
      const held = sameBankAccs.every((a) => secured[a]);
      rows.push({ a: "Hold on the receiving account (same bank)", w: "dbs", s: held ? "done" : waiting ? "idle" : "dbs",
        d: held ? sameBankAccs.map((a) => `S$${money(D.accountIntel[a].remaining)} frozen in ${a} at once. No other bank needed.`).join(" ") : "The account is at this bank, so DBS can freeze it as soon as the officer confirms" });
    }
    if (otherBankAccs.length) {
      const aw = awaitingReplies();
      const replied = otherBankAccs.filter((a) => I.replies[a]);
      const notSent = otherBankAccs.filter((a) => !I.replies[a] && !aw.find((w) => w.acc === a));
      let row;
      if (replied.length === otherBankAccs.length) row = { s: "done", d: replied.map((a) => `${D.accountIntel[a].bank}: S$${money(D.accountIntel[a].remaining)} frozen, S$${money(D.accountIntel[a].movedOn)} moved on`).join(". ") };
      else if (aw.length) row = { s: "bank", d: `${aw.length} reply(ies) awaited from ${aw.map((w) => w.info.bank).join(" and ")}${replied.length ? `. Received: ${replied.map((a) => D.accountIntel[a].bank).join(", ")}` : ""}`, btn: ffButton() };
      else row = { s: "idle", d: notSent.length ? "Starts after the DBS fraud officer approves the recalls" : "" };
      rows.push({ a: "Receiving bank response", w: "bank", ...row });
    }
    const movers = recs.filter((r) => r.moved > 1 && secured[r.payee.account]);
    if (movers.length) {
      const byAcc = {};
      movers.forEach((m) => { byAcc[m.payee.account] = D.accountIntel[m.payee.account]; });
      rows.push({ a: "Follow the money moved on", w: "dbs", w2: "police", s: "dbs", sl: "DBS and police working on it", d: Object.values(byAcc).map((i) => `S$${money(i.movedOn)} to ${i.movedTo}`).join("; ") + ". Ranked first on the Recalls tab." });
    }
    rows.push(I.submitted
      ? { a: "Police report", w: "ai", w2: "you", s: "done", d: "Drafted by the AI, checked and submitted by you" }
      : { a: "Police report drafted", w: "ai", w2: "you", s: "you", d: "Drafted by the AI. Check it and submit it yourself.", btn: `<button class="btn small" data-act="tab" data-k="report">Check report</button>` });
    const items = todoItems(), doneN = items.filter((t, i) => I.todo[i]).length;
    rows.push({ a: "Checklist", w: "you", s: doneN === items.length ? "done" : "you", d: `${doneN} of ${items.length} done`, btn: doneN === items.length ? "" : `<button class="btn small" data-act="tab" data-k="todo">Open checklist</button>` });
    return rows;
  }
  function ffButton() {
    const aw = awaitingReplies();
    if (!aw.length) return "";
    const mins = Math.max(1, Math.ceil(Math.max(...aw.map((w) => w.due)) - nowMin()));
    return `<button class="btn small" data-act="ff">Fast-forward to the replies (+${mins} min)</button>`;
  }
  function statusTab() {
    const rows = boardRows();
    return `<div class="panel">
      <div class="board-head"><div><b>GOLDEN HOUR ACTIVATED</b><span class="note">Each action shows who is responsible and what it is waiting for.</span></div>${legend()}</div>
      <div class="tw"><table class="board"><thead><tr><th>Action</th><th>Who</th><th>Status</th><th>Detail</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><b>${esc(r.a)}</b></td><td>${who(r.w)}${r.w2 ? " " + who(r.w2) : ""}</td><td>${st(r.s, r.sl)}</td><td>${esc(r.d)}${r.btn ? `<div class="actions" style="margin-top:6px">${r.btn}</div>` : ""}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="pad"><div class="msg grey">A recall request does not guarantee the money comes back. It depends on the receiving bank and how fast the money moved on.</div></div>
    </div>`;
  }

  // ---------- What the AI found ----------
  function foundTab() {
    const I = S.incident, f = I.facts;
    const bars = I.cls.probs.slice(0, 3).map((p) => `<div class="contrib"><span>${esc(p.label)}</span><span class="bar"><span style="width:${Math.max(2, p.p * 100)}%"></span></span><span class="n">${conf(p.p)}</span></div>`).join("");
    const facts = [];
    if (f.accounts.length) facts.push(["Accounts in the scam messages", f.accounts.join(", ")]);
    if (f.amounts.length) facts.push(["Amounts mentioned", [...new Set(f.amounts)].join(", ")]);
    if (f.lookalikes.length) facts.push(["Look-alike email", f.lookalikes.map((l) => `${l.seen} (your supplier uses ${l.real})`).join("; ")]);
    if (f.impersonated.length) facts.push(["Who they pretended to be", f.impersonated.map((p) => p.name).join(", ")]);
    if (I.cls.top === "boss_impersonation") facts.push(["Who they pretended to be", "Your director, by WhatsApp and video call"]);
    const lk = linked();
    const fake = [...new Map(lk.map((l) => [l.payee.account, l.payee])).values()];
    return `<div class="split">
      <div class="panel pad"><h2>Scam type</h2>${bars}
        ${I.cls.evidenceWords.length ? `<div class="note">Words that point to this type: ${I.cls.evidenceWords.map((w) => `<span class="tag">${esc(w)}</span>`).join(" ")}</div>` : ""}
        <div class="label" style="margin-top:6px">Key facts pulled out</div>
        <dl class="facts">${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
      </div>
      <div class="panel pad"><h2>Fraudulent beneficiaries</h2>
        ${fake.map((p) => `<div class="radar-strip high"><b>${esc(p.name)}</b><span class="note">${esc(p.bank)} · ${esc(p.account)} · added ${clock(p.addedAt)} by ${esc(p.addedBy)}</span>
          <span class="note">${lk.filter((l) => l.payee.account === p.account).map((l) => `${l.pay.id} ${sgd(l.pay)}`).join(" · ")}</span></div>`).join("")}
        <div class="actions"><button class="btn primary small" data-act="tab" data-k="status">Back to status board</button><button class="btn small" data-act="tab" data-k="timeline">See the timeline</button></div>
      </div></div>`;
  }

  // ---------- Timeline ----------
  const ACTOR = (a) => a === "Golden Hour AI" ? "ai" : a === "Rachel Lim" ? "you" : a === "Fraud officer" || a === "Bank admin" ? "dbs" : a === "System" ? null : "bank";
  function timelineTab() {
    const I = S.incident;
    const { intel } = intelNow();
    const before = [];
    I.evidence.forEach((e) => before.push({ at: e.at, k: "scam", t: `${e.title} received` }));
    const seen = new Set();
    linked().forEach((l) => {
      const p = l.payee;
      if (!seen.has(p.id) && p.addedAt > -D.DAY) { seen.add(p.id); before.push({ at: p.addedAt, k: "staff", t: `${p.addedBy} added a new payee: ${p.name} (${p.bank}, ${p.account})` }); }
      if (l.pay.createdAt) before.push({ at: l.pay.createdAt, k: "staff", t: `${l.pay.by} created ${l.pay.id}: ${sgd(l.pay)} to ${p.name}` });
      if (l.pay.status === "completed") before.push({ at: l.pay.at, k: l.pay.approvedBy ? "you" : "staff", t: l.pay.approvedBy ? `${l.pay.approvedBy} approved ${l.pay.id} (${sgd(l.pay)}). The money left the account` : `${l.pay.by} sent ${l.pay.id}: ${sgd(l.pay)} by ${l.pay.method}` });
      else before.push({ at: l.pay.at, k: "staff", t: `${l.pay.by} created ${l.pay.id}: ${sgd(l.pay)}, waiting for approval` });
    });
    Object.entries(intel).forEach(([acc, i]) => before.push({ at: i.movedAt, k: "scam", t: `Scammers moved S$${money(i.movedOn)} out of ${acc} to ${i.movedTo}`, note: i.internal ? "Seen by this bank's own check" : `Learned from ${i.bank}'s reply` }));
    before.sort((a, b) => a.at - b.at);
    const after = S.audit.filter((a) => a.at >= I.reportedAt - 0.01 && ACTOR(a.actor)).slice().sort((a, b) => a.at - b.at)
      .map((a) => ({ at: a.at, k: ACTOR(a.actor), t: a.text, actor: a.actor }));
    const item = (e, sec) => `<li class="tl ${e.k}"><span class="tt">${sec ? clockSec(e.at) : clock(e.at)}</span><span class="td"></span>
      <div>${who(e.k, e.actor && e.k === "bank" ? e.actor : undefined)} ${esc(e.t)}${e.note ? `<div class="note">${esc(e.note)}</div>` : ""}</div></li>`;
    return `<div class="panel pad">
      <h2>Scam incident timeline</h2>
      <p class="lead">Rebuilt by the AI from your payment records, payee changes and the messages you attached. It updates as the banks reply.</p>
      <ol class="timeline">
        <li class="tl-sec">How the scam happened</li>
        ${before.map((e) => item(e)).join("")}
        <li class="tl-sec now">${clock(I.reportedAt)} Scam reported. Golden Hour activated</li>
        ${after.map((e) => item(e, true)).join("")}
      </ol>
    </div>`;
  }

  // ---------- Linked payments ----------
  function linkedTab() {
    const I = S.incident;
    const label = { confirmed: ["high", "Linked to the scam"], likely: ["review", "Likely linked: please confirm"], not: ["low", "Not linked"] };
    return `<p class="lead" style="margin-bottom:12px">Golden Hour checked every payment from the last 14 days and every payment waiting for approval. ↑ points to the scam, ↓ points away from it.</p>
      <div class="stack">${I.links.map((l) => {
        const [c, t] = label[l.status];
        return `<div class="lk ${l.status}"><div class="h"><div><span class="pill ${c}">${t}</span> <b>${esc(l.payee.name)}</b></div><b>${sgd(l.pay)}</b></div>
          <div class="m">${l.pay.id} · ${esc(l.payee.bank)} · ${esc(l.payee.account)} · ${esc(l.pay.method)} · ${clock(l.pay.at)} · ${statusPill(l.pay)}</div>
          <ul class="why-list">${l.reasons.map((r) => `<li><span class="${r.s > 0 ? "up" : "down"}">${r.s > 0 ? "↑" : "↓"}</span><span>${esc(r.t)}</span></li>`).join("")}</ul>
          ${l.pay.status === "paused" ? pauseButtons(l.pay) : ""}
          ${l.status === "likely" && l.pay.status === "completed" ? `<label class="check"><input type="checkbox" data-act="include" data-id="${l.pay.id}" ${l.include ? "checked" : ""}> <span>Yes, this payment was part of the scam. Add it to the recalls.</span></label>` : ""}
        </div>`;
      }).join("")}</div>`;
  }

  // ---------- Recalls and priority ----------
  function recallsTab() {
    const I = S.incident;
    const recs = priorities(I.delay);
    const now = priorities(0);
    if (!recs.length) return '<div class="empty">No sent payments to recall. Pending payments were paused instead.</div>';
    const total = sum(recs, (r) => r.pay.sgd);
    const exp = sum(recs, (r) => r.expected), expNow = sum(now, (r) => r.expected);
    const replies = bankUpdates();
    const rerank = replies.length ? `<div class="msg info">Re-ranked at ${clock(replies[replies.length - 1].at)} after the reply from ${esc(replies.map((u) => u.t.split(":")[0]).join(" and "))}. Frozen money is safe for now, so the money that moved on goes to the top.</div>` : "";
    return `${rerank}<div style="margin-top:${rerank ? "12px" : "0"}">${planHTML()}</div><div class="panel pad" style="margin:14px 0">
        <div class="slider"><label for="delay"><b>What if we wait?</b></label><input id="delay" type="range" min="0" max="24" step="1" value="${I.delay}" data-act="delay"><span><b>${I.delay ? `+${I.delay} h` : "Now"}</b></span></div>
        <div class="note">Expected back: <b>S$${money(exp)}</b> of S$${money(total)} (${pct(exp / total)})${I.delay ? `, against S$${money(expNow)} now. Waiting ${I.delay} h loses about S$${money(expNow - exp)}.` : ". Drag the slider to see how fast this falls."}</div>
      </div>
      <div class="stack">${recs.map((r, i) => {
        const cc = r.chance >= 0.7 ? "" : r.chance >= 0.4 ? "mid" : "lowc";
        return `<div class="rcard">
          <div class="rc"><span class="rank">${i + 1}</span>
            <div><b>${esc(r.payee.name)}</b>${r.urgent ? ' <span class="pill high">Urgent</span>' : ""}<div class="m">${r.pay.id} · ${sgd(r.pay)} · ${esc(r.payee.bank)} · ${esc(r.payee.account)}</div></div>
            <div class="chance ${cc}"><span>Chance of recovery <b>${pct(r.chance)}</b></span><span class="bar"><span style="width:${r.chance * 100}%"></span></span><span class="m">Expected back S$${money(r.expected)}</span></div>
            <div>${recallState(r)}<div class="m" style="margin-top:4px">${esc(r.channel.name)}</div></div>
          </div>
          <div class="sig">${r.signals.map((s) => `<span class="sg ${s.tone}"><small>${esc(s.k)}</small>${esc(s.v)}</span>`).join("")}</div>
          <div class="nextstep"><b>Recommended next step:</b> ${esc(r.next)}</div>
        </div>`;
      }).join("")}</div>
      <p class="note" style="margin-top:10px">Ranking uses six signals: time since payment, receiving bank type and amount (recovery model trained on synthetic data), then whether the account was flagged, whether the money is still there and whether it moved on. The last three come from the receiving bank's reply, or straight away for accounts at this bank. Frozen money drops down the list because it is safe for now. When several payments went to one account, the frozen and moved amounts are split across them in proportion.</p>`;
  }

  // What the fraud team should do first, grouped by receiving account
  function actionPlan() {
    const I = S.incident;
    const recs = priorities();
    const { secured } = intelNow();
    const byAcc = {};
    recs.forEach((r) => { (byAcc[r.payee.account] = byAcc[r.payee.account] || []).push(r); });
    const out = [];
    Object.entries(byAcc).forEach(([acc, rs]) => {
      const p = rs[0].payee, info = D.accountIntel[acc];
      const amt = sum(rs, (r) => r.pay.sgd);
      const waiting = rs.filter((r) => (I.recall[r.pay.id] || "waiting") === "waiting");
      if (waiting.length) {
        out.push({ v: sum(waiting, (r) => r.priority), k: "dbs", t: `Confirm ${waiting.length > 1 ? `${waiting.length} recalls` : "the recall"} on ${acc} (${p.bank}): S$${money(sum(waiting, (r) => r.pay.sgd))} at stake${rs[0].urgent ? ". Urgent: mule pattern, money can move within minutes" : ""}`, c: `${pct(sum(waiting, (r) => r.expected) / sum(waiting, (r) => r.pay.sgd))} chance` });
      } else if (secured[acc]) {
        if (info.movedOn > 1) {
          const pm = E.movedChance(info, nowMin());
          out.push({ v: info.movedOn * pm, k: "dbs", t: `Trace S$${money(info.movedOn)} moved on from ${acc} to ${info.movedTo} at ${clock(info.movedAt)}, with the police`, c: `${pct(pm)} chance` });
        }
        out.push({ v: -1, k: "done", t: `S$${money(Math.min(info.remaining, amt))} frozen in ${acc} at ${p.bank === "This bank" ? "this bank" : p.bank}. Start returning it to the company`, c: "Secured" });
      } else if (rs.some((r) => I.recall[r.pay.id] === "sent")) {
        out.push({ v: sum(rs, (r) => r.expected), k: "bank", t: `Wait for ${p.bank}'s reply on ${acc} (S$${money(amt)}). Chase if there is no reply by ${clock(Math.min(...rs.map((r) => I.sentAt[r.pay.id] || nowMin())) + info.replyAfter)}`, c: `${pct(sum(rs, (r) => r.expected) / amt)} chance` });
      }
    });
    return out.sort((a, b) => b.v - a.v);
  }
  function planHTML() {
    const plan = actionPlan();
    if (!plan.length) return "";
    return `<div class="panel pad plan"><h2>What the fraud team should do first</h2>
      <ol class="planlist">${plan.map((x) => `<li><span class="pn"></span><div>${esc(x.t)}</div><div class="pr">${st(x.k, x.k === "dbs" ? "DBS fraud team" : x.k === "bank" ? "Receiving bank" : "Done")}<span class="note">${esc(x.c)}</span></div></li>`).join("")}</ol>
      <p class="note">Grouped by receiving account. Money that moved on comes first because it can still move again. Frozen money is safe for now, so it goes last.</p></div>`;
  }

  function reportText() {
    const I = S.incident;
    return E.policeReport({ company: D.company, cls: I.cls, facts: I.facts, links: I.links, recs: priorities(), held: pausedList().concat(stoppedList()), evidence: I.evidence, now: I.reportedAt, updates: bankUpdates() });
  }
  function reportTab() {
    const I = S.incident;
    return `<div class="split report-grid">
      <div class="panel pad"><h2>Police report draft</h2><pre class="report" id="report">${esc(reportText())}</pre>
        <div class="actions"><button class="btn primary small" data-act="copy">Copy text</button><button class="btn small" data-act="download">Download .txt</button>
        <button class="btn small" data-act="submitted" ${I.submitted ? "disabled" : ""}>${I.submitted ? "Marked as submitted" : "I have submitted it"}</button></div>
        <div class="note" id="copyNote"></div></div>
      <div class="panel pad"><h2>Before you submit</h2>
        <ul class="plain"><li>Check every line. You sign the report, not the AI.</li><li>Submit it online through the police e-services website or at a police station.</li><li>Attach the original emails and screenshots, not copies of this text.</li><li>Give the police the case number GH-0001 so they can work with the bank's fraud team.</li></ul>
        <div class="private"><b>How the draft is written.</b> In production a language model writes it only from the facts on this screen (the timeline, accounts and evidence), so it cannot add facts that are not there. The prototype uses templates so it runs offline. Replies from the banks are added as they arrive.</div>
      </div></div>`;
  }

  function todoItems() {
    const I = S.incident;
    return (D.checklist[I.cls.top] || []).concat(D.checklist.common);
  }
  function todoTab() {
    const I = S.incident;
    const items = todoItems();
    const done = items.filter((t, i) => I.todo[i]).length;
    return `<div class="panel pad"><h2>Your checklist (${done} of ${items.length} done)</h2>
      <ul class="todo">${items.map((t, i) => `<li class="${I.todo[i] ? "done" : ""}"><input type="checkbox" data-act="todo" data-i="${i}" ${I.todo[i] ? "checked" : ""} aria-label="Done"><span>${esc(t)}</span></li>`).join("")}</ul></div>`;
  }

  // What went wrong in this account, used to explain each control
  function weaknesses() {
    const I = S.incident, out = [];
    const lk = linked();
    const firstPaid = {};
    lk.forEach((l) => { if (l.pay.status === "completed") firstPaid[l.payee.id] = Math.min(firstPaid[l.payee.id] || Infinity, l.pay.at); });
    Object.entries(firstPaid).forEach(([pid, at]) => {
      const p = S.payees.find((x) => x.id === pid);
      out.push(`${p.addedBy} added ${p.name} at ${clock(p.addedAt)} and it was paid ${E.fmtGap(at - p.addedAt)} later, with no call-back to check.`);
    });
    const big = lk.find((l) => l.pay.approvedBy);
    if (big) out.push(`${big.pay.id} (${sgd(big.pay)}) was approved by ${big.pay.approvedBy} on the maker's word, ${E.fmtGap(big.pay.at - big.pay.createdAt)} after it was created.`);
    if (I.facts.lookalikes.length) out.push(`The email came from ${I.facts.lookalikes[0].seen}, not ${I.facts.lookalikes[0].real}. Nobody spotted the difference.`);
    if (I.cls.top === "boss_impersonation") out.push("The maker could pay up to S$50,000 alone, so a S$48,000 payment did not need a second person.");
    return out;
  }
  function preventTab() {
    const I = S.incident;
    const list = D.controls[I.cls.top] || [];
    return `<div class="split">
      <div class="panel pad"><h2>What went wrong in your account</h2>
        <p class="lead">Found by the AI in your payment and payee records.</p>
        <ul class="plain">${weaknesses().map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>
      <div class="panel pad"><h2>Controls that would have stopped this</h2>
        <p class="lead">Turning one on changes your payment settings (simulated in the demo).</p>
        <div class="stack">${list.map((c) => `<div class="ctrl"><div><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div>
          <button class="btn small ${I.controls[c.id] ? "" : "primary"}" data-act="control" data-id="${c.id}">${I.controls[c.id] ? "On ✓" : "Turn on"}</button></div>`).join("")}</div></div>
    </div>`;
  }

  function disputeHTML() {
    const I = S.incident;
    const p = I.facts.impersonated[0];
    const pay = p ? S.payments.find((x) => x.payee === p.id) : null;
    return `<div class="incident">
      <div class="top"><div><span class="pill grey">No scam pattern found</span><h2 style="margin-top:6px">This looks like a commercial dispute, not a scam</h2>
        <div class="note">Model confidence ${conf(I.cls.probs[0].p)}.</div></div></div>
      <ul class="checks">
        ${p ? `<li><span class="ok">✓</span><span>${esc(p.name)} has been paid ${p.history} times over ${esc(p.since)} to the same account.</span></li>` : ""}
        <li><span class="ok">✓</span><span>No new payee, no bank detail change and no look-alike email.</span></li>
        <li><span class="ok">✓</span><span>Your words describe delivered goods and a disagreement on quality or price.</span></li>
      </ul>
      <div class="msg grey"><b>What Golden Hour did:</b> nothing was paused or recalled. A bank recall is only for scams and payment errors, so a genuine payment cannot be clawed back this way. This protects your suppliers too.</div>
      <div><div class="label">What you can do instead</div><ul class="plain"><li>Write to the supplier with photos and the delivery note, and ask for a credit note or replacement.</li><li>Try mediation, or get legal advice on the contract.</li><li>Keep all records${pay ? ` of payment ${pay.id} (S$${money(pay.sgd)})` : ""}.</li></ul></div>
      <div class="actions">${I.escalated ? st("dbs", "Sent to a DBS fraud officer for review") : `<button class="btn small" data-act="escalate">I still think this is fraud: ask a fraud officer</button>`}
        <button class="btn small" data-act="restart">Start over</button></div>
      ${I.disputeDecision ? `<div class="msg info">Fraud officer: ${esc(I.disputeDecision)}</div>` : ""}
    </div>`;
  }

  function manualHTML() {
    return `<div class="killbar">Golden Hour AI is switched off. This is the manual process it replaces.</div>
      <div class="panel pad"><h2>Your report is in the fraud hotline queue</h2>
      <ul class="plain"><li>A fraud officer will call you back. Average wait in the synthetic pilot: about ${Math.round(M.pilot.manual.median_minutes_to_first_action)} minutes to first action.</li>
      <li>You will need to list every payment to the scammer yourself, including ones in other accounts.</li>
      <li>Payments waiting for approval are <b>not</b> paused automatically. Reject them yourself on the Payments screen.</li>
      <li>You write the police report and the timeline yourself.</li></ul>
      <div class="actions"><button class="btn small" data-act="go" data-v="payments">Go to Payments</button><button class="btn small" data-act="restart">Start over</button></div></div>`;
  }

  // ---------------- fraud desk ----------------
  function renderDesk() {
    const I = S.incident;
    const el = $("desk");
    if (!I || I.stage !== "done") { el.innerHTML = '<div class="panel"><div class="empty">No cases waiting. Report a scam on the Golden Hour screen first.</div></div>'; return; }
    if (I.manual) { el.innerHTML = '<div class="panel pad"><h2>Manual hotline case</h2><p class="lead">AI is off. The officer must call the customer, collect the payments by phone and write the recall requests by hand.</p></div>'; return; }
    if (I.dispute && !I.escalated) { el.innerHTML = '<div class="panel"><div class="empty">No cases waiting. Golden Hour found no scam pattern in the last report, so nothing was sent here.</div></div>'; return; }

    const recs = I.dispute ? [] : priorities();
    const payees = I.dispute ? I.facts.impersonated : recs.map((r) => r.payee);
    const longStanding = payees.filter((p) => p.history >= 10);
    const internal = [...new Set(recs.filter((r) => D.accountIntel[r.payee.account] && D.accountIntel[r.payee.account].internal).map((r) => r.payee.account))];
    const checks = [
      ["ok", "Reporter is an authorised approver on this account"],
      [I.evidence.length ? "ok" : "warn", I.evidence.length ? `${I.evidence.length} item(s) of evidence attached` : "No evidence attached"],
      ["ok", "No scam claims by this company in the last 12 months"],
      [I.dispute ? "bad" : "ok", `Classifier: ${I.cls.probs[0].label} (${conf(I.cls.probs[0].p)})`],
      longStanding.length ? ["bad", `${longStanding.map((p) => `${p.name} was paid ${p.history} times over ${p.since}`).join("; ")}: probably a genuine supplier`]
        : ["ok", "All receiving accounts were added today and never paid before"],
    ];
    internal.forEach((a) => checks.push(["warn", `This bank's own check on ${a}: ${D.accountIntel[a].flagged}`]));
    const rec = I.dispute ? "Do not recall. Refer the customer to the dispute process." : "Evidence supports a scam. Confirm the recalls in priority order.";
    const aw = awaitingReplies();
    const replied = Object.keys(I.replies).filter((a) => !D.accountIntel[a].internal);
    el.innerHTML = `<div class="incident">
      <div class="top"><div>${(I.dispute ? st("dbs", "Review requested by customer") : waitingCount() ? st("dbs", `Scam case GH-0001 · ${waitingCount()} waiting for you`) : st("done", "Scam case GH-0001 · all recalls confirmed"))}
        <h2 style="margin-top:6px">${esc(D.company.name)}</h2><div class="note">Reported by ${esc(D.company.reporter.name)} at ${clock(I.reportedAt)} · ${esc(I.cls.probs[0].label)}</div></div>
        ${I.dispute ? "" : `<div class="clock"><b class="live" data-since="${firstPayAt()}">&nbsp;</b><span class="clock-note">since the first scam payment</span></div>`}</div>
      <div><div class="label">Misuse checks (stops false scam claims)</div><ul class="checks">${checks.map(([c, t]) => `<li><span class="${c}">${c === "ok" ? "✓" : c === "warn" ? "!" : "✕"}</span><span>${esc(t)}</span></li>`).join("")}</ul></div>
      <div class="msg ${I.dispute ? "grey" : "info"}"><b>Golden Hour suggests:</b> ${esc(rec)}</div>
    </div>
    ${I.dispute ? `<div class="panel pad"><h2>Decision</h2><div class="actions">
        <button class="btn primary small" data-act="disputeRefer" ${I.disputeDecision ? "disabled" : ""}>Refer to dispute process</button>
        <button class="btn small" data-act="disputeOpen" ${I.disputeDecision ? "disabled" : ""}>Open a fraud investigation anyway</button></div>
        ${I.disputeDecision ? `<div class="msg info">${esc(I.disputeDecision)}</div>` : ""}</div>`
      : `${planHTML()}<div class="panel" style="margin-top:16px"><h2>Recall requests by payment</h2><div class="tw"><table><thead><tr><th>#</th><th>Receiving account</th><th class="n">Amount</th><th>New signals</th><th>Chance</th><th>Next step</th><th>Status</th><th></th></tr></thead><tbody>
        ${recs.map((r, i) => {
          const s = I.recall[r.pay.id] || "waiting";
          const sig = r.known ? r.signals.slice(3).map((x) => `<div class="note">${esc(x.k)}: ${esc(x.v)}</div>`).join("") : '<span class="note">Not known until the receiving bank replies</span>';
          return `<tr><td>${i + 1}</td><td><b>${esc(r.payee.name)}</b><div class="note">${esc(r.payee.bank)} · ${esc(r.payee.account)} · ${r.pay.id}</div></td>
          <td class="n">S$${money(r.pay.sgd)}</td><td>${sig}</td><td>${pct(r.chance)}</td><td class="note">${esc(r.next)}</td><td>${recallState(r)}</td>
          <td>${s === "waiting" ? `<div class="actions"><button class="btn primary small" data-act="confirm" data-id="${r.pay.id}">Confirm</button><button class="btn small" data-act="rejectRecall" data-id="${r.pay.id}">Reject</button></div>` : ""}</td></tr>`;
        }).join("")}</tbody></table></div>
        <div class="pad"><div class="actions"><button class="btn primary" data-act="confirmAll" ${waitingCount() ? "" : "disabled"}>Confirm all waiting</button>${ffButton()}</div>
        <p class="note">The AI prepared and ranked these. Only a fraud officer can send a recall or place a hold. Other banks freeze funds under their own procedures. Every decision goes to the audit trail.</p></div></div>
      ${aw.length || replied.length ? `<div class="panel" style="margin-top:16px"><h2>Receiving bank replies</h2><div class="pad"><ul class="checks">
        ${replied.map((a) => { const i = D.accountIntel[a]; return `<li><span class="ok">✓</span><span><b>${esc(i.bank)}</b> (${clock(I.replies[a].at)}): S$${money(i.remaining)} frozen in ${a}. S$${money(i.movedOn)} moved on to ${esc(i.movedTo)}. ${esc(i.flagged)}.</span></li>`; }).join("")}
        ${aw.map((w) => `<li><span class="warn">…</span><span><b>${esc(w.info.bank)}</b>: recall sent, reply expected around ${clock(w.due)}</span></li>`).join("")}
      </ul></div></div>` : ""}`}`;
  }

  // ---------------- results ----------------
  function renderResults() {
    const P = M.pilot;
    const R = M.recovery_model;
    const cmp = (t, a, b, unit, better) => {
      const mx = Math.max(a, b) || 1;
      return `<div><div class="t">${t}</div>
        <div class="cbar"><span>Manual</span><span class="track"><span class="fill" style="width:${(a / mx) * 100}%"></span></span><span class="v">${a}${unit}</span></div>
        <div class="cbar"><span>Golden Hour</span><span class="track"><span class="fill ai" style="width:${(b / mx) * 100}%"></span></span><span class="v">${b}${unit}</span></div>
        <div class="note">${better}</div></div>`;
    };
    $("results").innerHTML = `<div class="grid2">
      <div class="panel pad"><h2>Chance of recovery falls fast</h2>
        <p class="lead">Recovery model (synthetic), S$20,000 payment, by hours since the payment was sent.</p>
        <div class="chart">${chartSVG(R)}</div>
        <p class="note">The shape follows public cases: money sent to a mule account is often moved on within hours. The exact numbers are assumptions.</p></div>
      <div class="panel pad"><h2>Synthetic pilot: ${P.incidents.toLocaleString("en-SG")} incidents</h2>
        <div class="cmp">
          ${cmp("Median minutes from report to first bank action", P.manual.median_minutes_to_first_action, P.golden_hour.median_minutes_to_first_action, " min", "Lower is better. Golden Hour prepares the recall pack in about 2 minutes, then a fraud officer confirms.")}
          ${cmp("Share of money recovered", P.manual.recovered_pct, P.golden_hour.recovered_pct, "%", "Higher is better. Faster recalls and fewer missed payments.")}
          ${cmp("Pending scam payments stopped", P.manual.pending_stopped_pct, P.golden_hour.pending_stopped_pct, "%", "Higher is better. Golden Hour pauses linked payments before anyone approves them.")}
        </div>
        <p class="note">Assumptions: scam found a median 3 hours after the first payment in both cases. Manual: median 95 minutes to reach and brief the bank, 25% of linked payments missed. Golden Hour: 2 minutes for the AI plus a median 12 minutes for the officer, 5% missed. See <code>model/train_model.py</code>.</p></div>
      <div class="panel pad"><h2>Value</h2>
        <ul class="plain"><li><b>For the SME:</b> a clear plan in the worst hour, money back more often, and a police report in minutes instead of an afternoon.</li>
        <li><b>For the bank:</b> fewer losses and complaints, a ranked case for the fraud team, and trust kept at the moment the client is most worried.</li>
        <li><b>For the police:</b> complete reports with timelines and accounts, so they can act sooner.</li>
        <li><b>After the case:</b> controls that close the gap the scammer used, so it becomes a payment security tool too.</li></ul></div>
      <div class="panel pad"><h2>Cost (assumption)</h2>
        <ul class="plain"><li>About 15,000 language-model tokens per case to read the evidence and write the report.</li><li>At S$0.02 per 1,000 tokens, that is about S$0.30 per case.</li><li>The recovery and scam-type models are tiny and cost almost nothing to run.</li><li>Suggested pricing: free for all business clients, as a security feature.</li></ul></div>
    </div>`;
  }

  function chartSVG(R) {
    const W = 640, H = 270, L = 46, Rr = 150, T = 16, B = 40;
    const hours = R.curve_hours.filter((h) => h <= 24);
    const x = (h) => L + (h / 24) * (W - L - Rr);
    const y = (v) => T + (1 - v / 100) * (H - T - B);
    const cols = { same_bank: "var(--low)", local_other_bank: "var(--review)", overseas: "var(--high)" };
    const names = { same_bank: "Same bank", local_other_bank: "Other local bank", overseas: "Overseas" };
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Recovery chance falls with every hour after the payment">`;
    [0, 25, 50, 75, 100].forEach((v) => { s += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e5ea"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5f6b76">${v}%</text>`; });
    [0, 4, 8, 12, 16, 20, 24].forEach((h) => { s += `<text x="${x(h)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="#5f6b76">${h}h</text>`; });
    s += `<text x="${(L + W - Rr) / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#5f6b76">Hours since the payment was sent</text>`;
    s += `<line x1="${x(1)}" x2="${x(1)}" y1="${T}" y2="${H - B}" stroke="#1f2328" stroke-dasharray="4 3"/><text x="${x(1) + 5}" y="${y(6)}" font-size="11" fill="#1f2328">First hour</text>`;
    const ends = [];
    Object.keys(cols).forEach((k) => {
      const pts = hours.map((h, i) => `${x(h)},${y(R.curve_pct_at_20k[k][i])}`).join(" ");
      s += `<polyline points="${pts}" fill="none" stroke="${cols[k]}" stroke-width="2.5"/>`;
      const last = R.curve_pct_at_20k[k][hours.length - 1];
      ends.push({ k, yy: y(last), v: last });
    });
    ends.sort((a, b) => a.yy - b.yy).forEach((e, i, arr) => { if (i && e.yy - arr[i - 1].yy < 14) e.yy = arr[i - 1].yy + 14; });
    ends.forEach((e) => { s += `<text x="${x(24) + 8}" y="${e.yy + 4}" font-size="12" font-weight="700" fill="${cols[e.k]}">${names[e.k]} ${Math.round(e.v)}%</text>`; });
    return s + "</svg>";
  }

  // ---------------- governance ----------------
  function renderGov() {
    const sc = M.scam_classifier, rm = M.recovery_model;
    $("gov").innerHTML = `
      ${S.aiOn ? "" : '<div class="killbar">Kill switch is ON: Golden Hour AI is off. Reports go to the manual fraud hotline.</div>'}
      <div class="grid2">
        <div class="panel pad" style="grid-column:1/-1"><h2>Who decides what</h2>${legend()}<div class="tw"><table>
          <tr><th>Action</th><th>Who is responsible</th><th>Notes</th></tr>
          <tr><td>Analyse the scam evidence</td><td>${who("ai")}</td><td>Prepares only</td></tr>
          <tr><td>Identify related transactions and rebuild the timeline</td><td>${who("ai")}</td><td>Shows its reasons for every link</td></tr>
          <tr><td>Pause payments still waiting for approval</td><td>${who("ai")} ${who("you")}</td><td>The AI pauses. Only the SME director can stop or release their own payment</td></tr>
          <tr><td>Payments already sent</td><td>${who("dbs")}</td><td>Cannot be paused. They need a recall</td></tr>
          <tr><td>Approve recall requests, and holds on receiving accounts at this bank</td><td>${who("dbs")}</td><td>Authorised fraud officer, under bank procedures</td></tr>
          <tr><td>Freeze funds at another bank</td><td>${who("bank")}</td><td>Under that bank's own procedures. Reply feeds the ranking</td></tr>
          <tr><td>Trace money moved on, and recover across borders</td><td>${who("dbs")} ${who("police")}</td><td>With other banks and the police</td></tr>
          <tr><td>Submit the police report</td><td>${who("you")}</td><td>The SME checks the AI draft and submits it</td></tr></table></div></div>
        <div class="panel pad"><h2>Kill switch</h2>
          <label class="switch"><input type="checkbox" data-act="kill" ${S.aiOn ? "" : "checked"}> Switch off Golden Hour AI</label>
          <p class="lead">For example if the model behaves badly or a new scam type confuses it. The bank falls back to the manual hotline process. Existing cases stay open.</p></div>
        <div class="panel pad"><h2>Stopping false scam claims</h2>
          <ul class="plain"><li>A recall needs evidence and a fraud officer's approval.</li><li>Long-standing payees (10 or more payments) are flagged as probably genuine.</li><li>Words that describe a quality or price dispute route the case to the dispute path, not a recall.</li><li>Repeat claims by the same company raise the check level.</li></ul></div>
        <div class="panel pad"><h2>Privacy and fairness</h2>
          <ul class="plain"><li>The SME sees only its own payments and the evidence it attached.</li><li>Details of the receiving accounts stay with the fraud team and police (PDPA and banking secrecy). The SME sees only what it needs, such as "frozen" or "moved on".</li><li>No scoring by nationality, race or name origin. Names are matched only to the SME's own payee list.</li><li>Evidence is kept for the case and the legal retention period, then deleted.</li></ul></div>
        <div class="panel pad"><h2>Honest limits</h2>
          <ul class="plain"><li>A recall request does not guarantee recovery.</li><li>Whether money is still there is usually known only after the receiving bank replies. Only accounts at this bank can be checked straight away.</li><li>Golden Hour cannot see payments made from other banks. The SME must add them.</li></ul></div>
        <div class="panel pad" style="grid-column:1/-1"><h2>Model card</h2><div class="tw"><table>
          <tr><th>Model</th><th>What it does</th><th>Training data</th><th>Test result</th><th>Limits</th></tr>
          <tr><td>Scam type classifier</td><td>Bag of words (single words and word pairs, ${sc.vocab.length} features) + logistic regression over ${sc.classes.length} types, including "not a scam: dispute"</td><td>${sc.train_size.toLocaleString("en-SG")} synthetic descriptions built from templates</td><td>${pct(sc.test_accuracy)} accuracy on held-out synthetic text</td><td>Synthetic text is easier than real reports. In production a language model would read messy text and screenshots, with this model as a cross-check.</td></tr>
          <tr><td>Recovery chance</td><td>Logistic regression on time since payment, receiving bank type and amount</td><td>20,000 synthetic recall outcomes from an assumed curve</td><td>${pct(rm.test_accuracy)} accuracy on held-out synthetic cases</td><td>Not real bank recovery rates. A pilot would retrain it on the bank's own recall history.</td></tr>
          <tr><td>Priority update</td><td>Explainable rules on top of the model: money still there, money moved on (and where), account flagged</td><td>None (rules)</td><td>Re-ranks the demo cases as replies arrive</td><td>Depends on how fast and how fully the receiving bank replies.</td></tr>
          <tr><td>Payment linker</td><td>Explainable rules: account named in evidence, payee added after the scam started, first-time payee, look-alike name, long-standing payee</td><td>None (rules)</td><td>All demo payments linked correctly</td><td>Cannot see payments made from other banks.</td></tr></table></div></div>
        <div class="panel pad" style="grid-column:1/-1"><h2>Audit trail</h2><div class="tw"><table><tr><th>Time</th><th>Who</th><th>What</th></tr>
          ${S.audit.map((a) => `<tr><td>${clockSec(a.at)}</td><td>${esc(a.actor)}</td><td>${esc(a.text)}</td></tr>`).join("")}</table></div></div>
      </div>`;
  }

  // ---------------- live clock ----------------
  function tick() {
    document.querySelectorAll(".live").forEach((el) => {
      const mins = nowMin() - Number(el.dataset.since);
      const sec = Math.max(0, Math.floor(mins * 60));
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      el.textContent = h ? `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s` : `${m}m ${String(s).padStart(2, "0")}s`;
      const note = el.parentElement.querySelector(".clock-note");
      if (note) note.textContent = mins >= 60 ? "since the first scam payment. The first hour has passed: act now, chances keep falling" : "since the first scam payment";
    });
  }
  let lastRefresh = Date.now();
  setInterval(() => {
    tick();
    if (checkReplies()) { render(); return; }
    const I = S.incident;
    if (Date.now() - lastRefresh > 20000 && S.view === "gh" && live() && document.activeElement.id !== "delay") {
      lastRefresh = Date.now();
      renderGH();
    }
  }, 1000);

  // ---------------- events ----------------
  function copyReport() {
    const text = reportText();
    const done = () => { const n = $("copyNote"); if (n) n.textContent = "Copied."; };
    try { navigator.clipboard.writeText(text).then(done, fallback); } catch (e) { fallback(); }
    function fallback() {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ }
      ta.remove();
    }
  }
  function downloadReport() {
    const blob = new Blob([reportText()], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "golden-hour-police-report-GH-0001.txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function confirmRecall(id) {
    const I = S.incident;
    const r = priorities().find((x) => x.pay.id === id);
    if (!r || I.recall[id] !== "waiting") return;
    const t = nowMin();
    if (r.payee.rail === "same_bank") {
      I.recall[id] = "held";
      log("Fraud officer", `Confirmed ${id}: hold placed on receiving account ${r.payee.account} (same bank)`, t);
      if (!I.replies[r.payee.account]) {
        I.replies[r.payee.account] = { at: t };
        const i = D.accountIntel[r.payee.account];
        log("This bank", `Account ${r.payee.account}: S$${money(i.remaining)} frozen at once. S$${money(i.movedOn)} had already gone (${i.movedTo} at ${clock(i.movedAt)})`, t + 0.02);
      }
    } else {
      I.recall[id] = "sent"; I.sentAt[id] = t;
      log("Fraud officer", `Confirmed ${id}: recall sent to ${r.payee.bank} for S$${money(r.pay.sgd)}`, t);
    }
  }
  function setPause(id, stop) {
    const p = S.payments.find((x) => x.id === id);
    if (!p || p.status !== "paused") return;
    p.status = stop ? "stopped" : "pending";
    log("Rachel Lim", stop ? `Confirmed the stop of ${p.id} (S$${money(p.sgd)} to ${payeeOf(p).name}). It never left the account` : `Released the pause on ${p.id}: says it is a genuine payment`);
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t || t.tagName === "INPUT") return;
    const a = t.dataset.act, I = S.incident;
    if (a === "go") go(t.dataset.v);
    else if (a === "scenario") { reset(t.dataset.k); render(); }
    else if (a === "reset" || a === "restart") { reset(S.scenario); go(a === "reset" ? "payments" : "gh"); }
    else if (a === "start") start();
    else if (a === "tab") { I.tab = t.dataset.k; renderGH(); window.scrollTo(0, 0); }
    else if (a === "approve" || a === "reject") {
      const p = S.payments.find((x) => x.id === t.dataset.id);
      if (a === "approve") { p.status = "completed"; p.at = nowMin(); log("Rachel Lim", `Approved ${p.id} (S$${money(p.sgd)} to ${payeeOf(p).name})`); }
      else { p.status = "rejected"; log("Rachel Lim", `Rejected ${p.id}`); }
      render();
    }
    else if (a === "stop" || a === "release") { setPause(t.dataset.id, a === "stop"); render(); }
    else if (a === "stopAll") { pausedList().forEach((l) => setPause(l.pay.id, true)); render(); }
    else if (a === "confirm") { confirmRecall(t.dataset.id); render(); }
    else if (a === "confirmAll") { priorities().forEach((r) => confirmRecall(r.pay.id)); render(); }
    else if (a === "rejectRecall") { I.recall[t.dataset.id] = "rejected"; log("Fraud officer", `Rejected recall ${t.dataset.id}`); render(); }
    else if (a === "ff") {
      const aw = awaitingReplies();
      if (aw.length) { const target = Math.max(...aw.map((w) => w.due)) + 0.1; jumpClock(target - nowMin()); log("System", "Demo clock moved forward to the receiving bank replies"); checkReplies(); }
      render();
    }
    else if (a === "copy") copyReport();
    else if (a === "download") { downloadReport(); log("Rachel Lim", "Downloaded the police report draft"); }
    else if (a === "submitted") { I.submitted = true; log("Rachel Lim", "Submitted the police report"); renderGH(); }
    else if (a === "control") {
      I.controls[t.dataset.id] = !I.controls[t.dataset.id];
      const c = (D.controls[I.cls.top] || []).find((x) => x.id === t.dataset.id);
      log("Rachel Lim", `${I.controls[t.dataset.id] ? "Turned on" : "Turned off"} control: ${c.title}`);
      renderGH();
    }
    else if (a === "escalate") { I.escalated = true; log("Rachel Lim", "Asked a fraud officer to review the case anyway"); render(); }
    else if (a === "disputeRefer") { I.disputeDecision = "Referred to the dispute process. No recall, because the payee is a long-standing supplier and the goods were delivered."; log("Fraud officer", "Dispute case: referred to dispute process, no recall"); render(); }
    else if (a === "disputeOpen") { I.disputeDecision = "Fraud investigation opened. The officer will call the director before any recall."; log("Fraud officer", "Dispute case: opened a fraud investigation, no recall yet"); render(); }
  });

  document.addEventListener("change", (e) => {
    const t = e.target, a = t.dataset.act, I = S.incident;
    if (a === "ev") { if (t.checked) S.draftEv.add(t.dataset.id); else S.draftEv.delete(t.dataset.id); }
    else if (a === "include") {
      const l = I.links.find((x) => x.pay.id === t.dataset.id);
      l.include = t.checked;
      if (t.checked && !I.recall[l.pay.id]) I.recall[l.pay.id] = "waiting";
      if (!t.checked && I.recall[l.pay.id] === "waiting") delete I.recall[l.pay.id];
      log("Rachel Lim", `${t.checked ? "Confirmed" : "Removed"} ${l.pay.id} as part of the scam`);
      render();
    }
    else if (a === "todo") { I.todo[t.dataset.i] = t.checked; renderGH(); }
    else if (a === "kill") { S.aiOn = !t.checked; log("Bank admin", S.aiOn ? "Kill switch off: Golden Hour AI back on" : "Kill switch on: Golden Hour AI off, manual hotline mode"); render(); }
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "words") S.draft = t.value;
    if (t.dataset.act === "delay") { S.incident.delay = Number(t.value); const tb = $("tabBody"); if (tb) { tb.innerHTML = recallsTab(); const d = $("delay"); if (d) d.focus(); } }
  });

  $("sosTop").addEventListener("click", () => go("gh"));

  reset("bec");
  go("payments");
})();
