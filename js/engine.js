// Golden Hour engine: understand the scam, link payments, rank recalls, draft the police report.
// Uses the two small models in js/model-weights.js. In production a language model would read
// the evidence (including screenshots); here the same steps run offline in the browser.

window.GH_ENGINE = (function () {
  const M = window.GH_MODEL;
  const D = window.GH_DATA;

  // ---------- 1. Scam type classifier (bag of words + logistic regression) ----------
  const vocabIndex = new Map(M.scam_classifier.vocab.map((w, i) => [w, i]));

  function tokens(text) {
    return (text.toLowerCase().match(/\b\w\w+\b/g) || []);
  }

  function classify(text) {
    const tk = tokens(text);
    const counts = new Map();
    const add = (g) => { if (vocabIndex.has(g)) counts.set(g, (counts.get(g) || 0) + 1); };
    tk.forEach(add);
    for (let i = 0; i < tk.length - 1; i++) add(tk[i] + " " + tk[i + 1]);
    const sc = M.scam_classifier;
    const z = sc.classes.map((c) => {
      let s = sc.intercept[c];
      counts.forEach((n, g) => { s += sc.coef[c][vocabIndex.get(g)] * n; });
      return s;
    });
    const mx = Math.max(...z);
    const ex = z.map((v) => Math.exp(v - mx));
    const sum = ex.reduce((a, b) => a + b, 0);
    const probs = sc.classes.map((c, i) => ({ cls: c, label: sc.labels[c], p: ex[i] / sum }));
    probs.sort((a, b) => b.p - a.p);
    // Words that pushed the top class up most (for "why this type")
    const top = probs[0].cls;
    const words = [];
    counts.forEach((n, g) => words.push({ g, w: sc.coef[top][vocabIndex.get(g)] * n }));
    words.sort((a, b) => b.w - a.w);
    const COMMON = new Set(["the", "and", "for", "on", "to", "we", "our", "of", "in", "is", "it", "at", "was", "but", "that", "this", "with", "they", "you", "be", "are", "has", "have", "from", "by", "an", "as", "said", "asked", "so", "to the", "of the", "on the", "in the", "and the"]);
    const useful = words.filter((x) => x.w > 0.4 && !COMMON.has(x.g) && x.g.length > 3);
    return { probs, top, evidenceWords: useful.slice(0, 6).map((x) => x.g), matched: counts.size };
  }

  // ---------- 2. Extract facts from the evidence ----------
  const STOP = new Set(["pte", "ltd", "sdn", "bhd", "llp", "trading", "the", "co", "company", "inc", "and"]);
  const nameTokens = (n) => n.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((t) => t && !STOP.has(t));

  function nameSimilarity(a, b) {
    const A = nameTokens(a), B = nameTokens(b);
    if (!A.length || !B.length) return 0;
    const setA = new Set(A), setB = new Set(B);
    const inter = [...setA].filter((t) => setB.has(t)).length;
    let s = inter / new Set([...A, ...B]).size;
    const initials = (arr, k) => arr.slice(0, k).map((t) => t[0]).join("");
    for (let k = 2; k <= 3; k++) {
      if (A.includes(initials(B, k)) || B.includes(initials(A, k))) { s += 0.5; break; }
    }
    return Math.min(1, s);
  }

  const squash = (d) => d.toLowerCase().replace(/\.(com|net|org|sg|my|hk|co)(\.[a-z]{2})?$/g, "").replace(/\.(com|net|org|sg|my|hk|co)$/g, "").replace(/[^a-z0-9]/g, "");

  function extract(text, payees) {
    const accounts = [...new Set(text.match(/\b\d{3,4}-\d{4,6}-\d{1,4}\b/g) || [])];
    const amounts = [];
    const re = /(S\$|SGD|USD|US\$)\s?([\d,]+(?:\.\d+)?)/gi;
    let m;
    while ((m = re.exec(text))) amounts.push((m[1].toUpperCase().startsWith("U") ? "USD " : "S$") + m[2]);
    const domains = [...new Set((text.match(/[\w.+-]+@([\w-]+\.)+[\w-]+/g) || []).map((e) => e.split("@")[1].toLowerCase()))];

    // Which known supplier is being impersonated? Any long-standing payee named in the text.
    const low = text.toLowerCase();
    const impersonated = payees.filter((p) => p.history > 0 && nameTokens(p.name).some((t) => t.length > 3 && low.includes(t)));

    // Look-alike email domains
    const lookalikes = [];
    domains.forEach((d) => {
      payees.forEach((p) => {
        if (!p.domain || d === p.domain) return;
        const a = squash(d), b = squash(p.domain);
        if (a && b && a !== b && (a.includes(b) || b.includes(a))) lookalikes.push({ seen: d, real: p.domain, payee: p.name });
      });
    });

    const mentionsDirector = /director|ceo|cfo|boss|managing/i.test(text);
    return { accounts, amounts, domains, impersonated, lookalikes, mentionsDirector };
  }

  // ---------- 3. Link payments to the scam ----------
  function link(ctx) {
    const { payments, payees, facts, scamStart, now } = ctx;
    const byId = Object.fromEntries(payees.map((p) => [p.id, p]));
    const out = [];
    payments.forEach((pay) => {
      if (pay.at < now - 14 * D.DAY) return;
      const pe = byId[pay.payee];
      const reasons = [];
      let score = 0;
      if (facts.accounts.includes(pe.account)) { score += 0.6; reasons.push({ t: `Account ${pe.account} is named in the scam message`, s: +1 }); }
      if (pe.addedAt >= scamStart) { score += 0.2; reasons.push({ t: `Payee added ${fmtGap(pe.addedAt - scamStart)} after the first scam message`, s: +1 }); }
      if (pe.history === 0) { score += 0.1; reasons.push({ t: "First time you have paid this account", s: +1 }); }
      facts.impersonated.forEach((real) => {
        if (real.id === pe.id) return;
        const sim = nameSimilarity(real.name, pe.name);
        if (sim >= 0.5 && real.account !== pe.account) {
          score += 0.2;
          reasons.push({ t: `Name looks like ${real.name}, but it is not their account on file (${real.account})`, s: +1 });
        }
      });
      if (pe.history >= 10) { score -= 0.6; reasons.push({ t: `Paid ${pe.history} times over ${pe.since} to the same account`, s: -1 }); }
      if (pay.at < scamStart && pay.status === "completed") { score -= 0.4; reasons.push({ t: "Paid before the scam started", s: -1 }); }
      const status = score >= 0.6 ? "confirmed" : score >= 0.35 ? "likely" : "not";
      out.push({ pay, payee: pe, score: Math.max(0, Math.min(1, score)), reasons, status });
    });
    out.sort((a, b) => ({ confirmed: 0, likely: 1, not: 2 }[a.status] - { confirmed: 0, likely: 1, not: 2 }[b.status]) || b.pay.at - a.pay.at);
    return out;
  }

  // ---------- 4. Recovery chance (logistic regression) ----------
  function recoveryChance(pay, rail, now, delayHours) {
    const r = M.recovery_model;
    const hours = Math.max(0, (now - pay.at) / 60) + (delayHours || 0);
    const x = [Math.log1p(hours), rail === "same_bank" ? 1 : 0, rail === "overseas" ? 1 : 0, Math.log10(pay.sgd / 1000)];
    const w = r.features.map((f) => r.weights[f]);
    const z = r.bias + x.reduce((s, v, i) => s + v * w[i], 0);
    return { p: 1 / (1 + Math.exp(-z)), hours };
  }

  const CHANNEL = {
    same_bank: { name: "Hold on the receiving account (same bank)", eta: "Minutes, once the fraud officer confirms" },
    local_other_bank: { name: "Interbank recall request + alert to the police Anti-Scam Command", eta: "Usually within hours" },
    overseas: { name: "Overseas recall request (SWIFT) + police overseas liaison", eta: "Hours to days" },
  };

  function recalls(links, now, delayHours) {
    return links
      .filter((l) => l.pay.status === "completed" && (l.status === "confirmed" || (l.status === "likely" && l.include)))
      .map((l) => {
        const rc = recoveryChance(l.pay, l.payee.rail, now, delayHours);
        return { ...l, chance: rc.p, hours: rc.hours, expected: rc.p * l.pay.sgd, channel: CHANNEL[l.payee.rail] };
      })
      .sort((a, b) => b.expected - a.expected);
  }

  // ---------- 4b. Priority for the fraud team, updated as new signals arrive ----------
  const RAIL_NAME = { same_bank: "Same bank", local_other_bank: "Other local bank", overseas: "Overseas" };

  function movedChance(info, now) {
    if (info.movedRail === "cash") return 0.02;
    if (info.movedRail === "crypto") return 0.08;
    const r = recoveryChance({ at: info.movedAt, sgd: Math.max(info.movedOn, 1000) }, info.movedRail, now, 0);
    return r.p * 0.6; // a second hop is harder to recover than the first
  }

  // ctx: { links, now, delay, intel (account -> known signals), secured (account -> true once frozen or replied), state (payId -> recall status) }
  function prioritise(ctx) {
    const { links, now, delay, intel, secured, state } = ctx;
    const chosen = links.filter((l) => l.pay.status === "completed" && (l.status === "confirmed" || (l.status === "likely" && l.include)));
    const totals = {};
    chosen.forEach((l) => { totals[l.payee.account] = (totals[l.payee.account] || 0) + l.pay.sgd; });
    return chosen.map((l) => {
      const base = recoveryChance(l.pay, l.payee.rail, now, delay);
      const info = intel[l.payee.account];
      const st = state[l.pay.id] || "waiting";
      const amt = l.pay.sgd;
      const signals = [
        { k: "Time since payment", v: fmtGap(base.hours * 60), tone: base.hours > 1 ? "bad" : "" },
        { k: "Receiving bank", v: RAIL_NAME[l.payee.rail], tone: l.payee.rail === "overseas" ? "bad" : l.payee.rail === "same_bank" ? "good" : "" },
        { k: "Amount", v: `S$${money(amt)}`, tone: "" },
      ];
      let expected, priority, next, frozen = 0, moved = 0, urgent = false, known = false;
      if (!info) {
        ["Account flagged", "Funds still there", "Moved on"].forEach((k) => signals.push({ k, v: "Not known until the receiving bank replies", tone: "unknown" }));
        expected = base.p * amt;
        priority = expected;
        next = st === "waiting" ? "Confirm and send the recall" : st === "rejected" ? "Rejected by the fraud officer" : "Wait for the receiving bank's reply";
      } else {
        known = true;
        const f = Math.max(0, Math.min(1, info.remaining / totals[l.payee.account]));
        frozen = amt * f; moved = amt - frozen;
        const pm = movedChance(info, now);
        signals.push({ k: "Account flagged", v: info.flagged, tone: /no earlier/i.test(info.flagged) ? "" : "bad" });
        signals.push({ k: "Funds still there", v: `S$${money(frozen)} of this payment (${Math.round(f * 100)}%)`, tone: f > 0.5 ? "good" : "bad" });
        signals.push({ k: "Moved on", v: moved > 1 ? `S$${money(moved)} to ${info.movedTo} at ${clock(info.movedAt)}` : "Nothing moved", tone: moved > 1 ? "bad" : "good" });
        if (secured[l.payee.account]) {
          expected = frozen * 0.97 + moved * pm;
          priority = moved * pm;
          next = moved > 1 ? `Trace S$${money(moved)} moved on to ${info.movedTo}, with the police` : "Frozen. Start returning the money to the company";
        } else {
          urgent = true;
          expected = frozen * 0.95 + moved * pm;
          priority = expected * 1.3;
          next = "Confirm the hold now. This looks like a mule account and money can move within minutes";
        }
      }
      return { ...l, base: base.p, hours: base.hours, chance: expected / amt, expected, priority, next, signals, frozen, moved, urgent, known, channel: CHANNEL[l.payee.rail] };
    }).sort((a, b) => b.priority - a.priority);
  }

  // ---------- 5. Police report draft ----------
  function policeReport(ctx) {
    const { company, cls, facts, links, recs, held, evidence, now } = ctx;
    const lost = recs.reduce((s, r) => s + r.pay.sgd, 0);
    const lines = [];
    lines.push("POLICE REPORT DRAFT (prepared by Golden Hour, to be checked and submitted by the reporter)");
    lines.push("");
    lines.push(`Reporter: ${company.reporter.name}, ${company.reporter.role}, ${company.name} (UEN ${company.uen})`);
    lines.push(`Contact: ${company.reporter.phone}`);
    lines.push(`Type of scam: ${cls.probs[0].label}`);
    lines.push(`Total paid to the scammers: S$${money(lost)} in ${recs.length} payment(s)`);
    lines.push(`Payments stopped before they left: ${held.length ? held.map((h) => `${h.pay.id} (S$${money(h.pay.sgd)})`).join(", ") : "none"}`);
    lines.push("");
    lines.push("What happened (summary):");
    lines.push(summaryText(cls, facts, recs, held));
    lines.push("");
    lines.push("Timeline (today unless stated):");
    const tl = [];
    evidence.forEach((e) => tl.push({ at: e.at, t: `${e.title} (received)` }));
    links.filter((l) => l.status !== "not").forEach((l) => {
      if (l.payee.addedAt > now - D.DAY) tl.push({ at: l.payee.addedAt, t: `Payee "${l.payee.name}" (${l.payee.bank}, ${l.payee.account}) added by ${l.payee.addedBy}` });
      if (l.pay.createdAt) tl.push({ at: l.pay.createdAt, t: `Payment created by ${l.pay.by}: ${l.pay.id}, ${l.pay.ccy} ${money(l.pay.amount)}, ref ${l.pay.ref}` });
      const done = l.pay.approvedBy ? `Payment approved by ${l.pay.approvedBy} and sent` : "Payment sent";
      const open = l.pay.status === "completed" ? done : "Payment created, waiting for approval (now stopped)";
      tl.push({ at: l.pay.at, t: `${open}: ${l.pay.id}, ${l.pay.ccy} ${money(l.pay.amount)} by ${l.pay.method}, ref ${l.pay.ref}` });
    });
    tl.push({ at: Math.floor(now), t: "Scam reported through Golden Hour" });
    const seen = new Set();
    tl.sort((a, b) => a.at - b.at).forEach((x) => { const k = x.at + x.t; if (!seen.has(k)) { seen.add(k); lines.push(`  ${clock(x.at)}  ${x.t}`); } });
    lines.push("");
    lines.push("Receiving accounts:");
    const accs = new Map();
    recs.concat(held).forEach((r) => accs.set(r.payee.account, r.payee));
    accs.forEach((p) => lines.push(`  ${p.name}, ${p.bank}, account ${p.account}`));
    if (facts.lookalikes.length) {
      lines.push("");
      lines.push("Look-alike email address used:");
      facts.lookalikes.forEach((l) => lines.push(`  ${l.seen} (real supplier uses ${l.real})`));
    }
    lines.push("");
    lines.push("Evidence attached:");
    evidence.forEach((e) => lines.push(`  - ${e.title} (${e.kind})`));
    lines.push("");
    if (ctx.updates && ctx.updates.length) {
      lines.push("");
      lines.push("Updates from the banks:");
      ctx.updates.forEach((u) => lines.push(`  ${clock(u.at)}  ${u.t}`));
    }
    lines.push("");
    lines.push("Actions already taken: recall requests sent to the bank's fraud team; pending payments stopped; finance mailbox password change in progress.");
    return lines.join("\n");
  }

  function summaryText(cls, facts, recs, held) {
    const t = cls.top;
    const total = recs.reduce((s, r) => s + r.pay.sgd, 0);
    const acc = [...new Set(recs.concat(held).map((r) => `${r.payee.name} (${r.payee.bank})`))].join(" and ");
    if (t === "supplier_bank_change") {
      const sup = facts.impersonated[0] ? facts.impersonated[0].name : "a regular supplier";
      const la = facts.lookalikes[0] ? ` from a look-alike address (${facts.lookalikes[0].seen})` : "";
      return `The company received an email${la} that pretended to be ${sup} and gave new bank details. Staff paid ${recs.length} invoice(s) totalling S$${money(total)} to ${acc}. The real supplier later confirmed it had not changed its bank account.`;
    }
    if (t === "boss_impersonation") {
      return `A person pretending to be the company's director asked a finance staff member, by WhatsApp and a video call, to make an urgent and secret payment. Staff paid S$${money(total)} to ${acc}. The real director did not send these messages.${held.length ? ` A further payment of S$${money(held.reduce((s, h) => s + h.pay.sgd, 0))} was requested and has been stopped.` : ""}`;
    }
    return `The company paid S$${money(total)} to ${acc || "the accounts listed below"} after being deceived (${cls.probs[0].label.toLowerCase()}).`;
  }

  // ---------- helpers ----------
  function money(n) { return Math.round(n).toLocaleString("en-SG"); }
  function clock(min) {
    let day = "";
    let m = Math.floor(min);
    if (m < 0) { const d = Math.ceil(-m / D.DAY); day = `${d} day${d > 1 ? "s" : ""} ago `; m += d * D.DAY; }
    const h = Math.floor(m / 60) % 24, mm = m % 60;
    return `${day}${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  function fmtGap(min) {
    min = Math.round(min);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  return { classify, extract, nameSimilarity, link, recoveryChance, recalls, prioritise, movedChance, policeReport, summaryText, money, clock, fmtGap, CHANNEL, RAIL_NAME };
})();
