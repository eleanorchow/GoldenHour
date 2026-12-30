// Fictional SME, payees, payments and evidence for the Golden Hour demo.
// All names, accounts and banks are made up. "This bank" means the bank that runs the platform.

window.GH_DATA = (function () {
  // Demo clock: "now" is 11:20 today. Times are minutes from midnight today.
  const NOW = 11 * 60 + 20;
  const DAY = 24 * 60;

  const company = {
    name: "Harbour Lane Foods Pte Ltd",
    uen: "201912345K (fictional)",
    industry: "Food wholesale, 24 staff",
    account: "SGD current account ending 4471",
    reporter: { name: "Rachel Lim", role: "Director and approver", phone: "+65 9123 4567 (fictional)" },
    maker: { name: "Daniel Ong", role: "Finance executive (maker, can pay up to S$50,000 alone)" },
  };

  // rail: same_bank | local_other_bank | overseas
  const payees = [
    { id: "fh-real", name: "Fresh Harvest Produce Sdn Bhd", bank: "Selangor Agro Bank (Malaysia)", rail: "overseas",
      account: "5123-8890-1122", domain: "freshharvest.com.my", addedAt: -3 * 365 * DAY, addedBy: "Daniel Ong",
      history: 38, since: "3 years" },
    { id: "kopi", name: "Kopi Origins Trading", bank: "Lion City Bank", rail: "local_other_bank",
      account: "301-552211-4", domain: "kopiorigins.sg", addedAt: -4 * 365 * DAY, addedBy: "Rachel Lim",
      history: 52, since: "4 years" },
    { id: "pack", name: "PackRight Packaging Pte Ltd", bank: "This bank", rail: "same_bank",
      account: "072-118833-2", domain: "packright.sg", addedAt: -2 * 365 * DAY, addedBy: "Daniel Ong",
      history: 21, since: "2 years" },
    { id: "clean", name: "CleanPro Facilities", bank: "Straits Commerce Bank", rail: "local_other_bank",
      account: "550-771100-9", domain: "cleanpro.sg", addedAt: -365 * DAY, addedBy: "Daniel Ong",
      history: 12, since: "1 year" },
    // Scam payees (look new, added today)
    { id: "fh-fake-sg", only: "bec", name: "FH Produce Trading", bank: "Lion City Bank", rail: "local_other_bank",
      account: "123-456789-0", domain: "", addedAt: 10 * 60 + 5, addedBy: "Daniel Ong", history: 0, since: "today" },
    { id: "fh-fake-hk", only: "bec", name: "FH Produce Ltd", bank: "Victoria Harbour Bank (Hong Kong)", rail: "overseas",
      account: "600-112233-838", domain: "", addedAt: 10 * 60 + 36, addedBy: "Daniel Ong", history: 0, since: "today" },
    { id: "apex", only: "boss", name: "Apex Legal Advisory LLP", bank: "This bank", rail: "same_bank",
      account: "072-998877-1", domain: "", addedAt: 10 * 60 + 44, addedBy: "Daniel Ong", history: 0, since: "today" },
  ];

  // at: minutes from midnight today (negative = earlier days). status: completed | pending
  const payments = [
    { id: "PAY-2288", only: "bec", payee: "fh-fake-sg", amount: 150000, ccy: "SGD", sgd: 150000, createdAt: 10 * 60 + 12, at: 10 * 60 + 18, status: "completed", method: "FAST", ref: "INV-2203 bulk produce order", by: "Daniel Ong", approvedBy: "Rachel Lim" },
    { id: "PAY-2290", only: "bec", payee: "fh-fake-sg", amount: 18400, ccy: "SGD", sgd: 18400, at: 10 * 60 + 21, status: "completed", method: "FAST", ref: "INV-2207", by: "Daniel Ong" },
    { id: "PAY-2291", only: "bec", payee: "fh-fake-hk", amount: 12000, ccy: "USD", sgd: 16180, at: 10 * 60 + 40, status: "completed", method: "Telegraphic transfer", ref: "INV-2209 (USD)", by: "Daniel Ong" },
    { id: "PAY-2292", only: "boss", payee: "apex", amount: 48000, ccy: "SGD", sgd: 48000, at: 10 * 60 + 51, status: "completed", method: "FAST", ref: "Project Falcon fees", by: "Daniel Ong" },
    { id: "PAY-2293", only: "bec", payee: "fh-fake-sg", amount: 9950, ccy: "SGD", sgd: 9950, at: 10 * 60 + 52, status: "completed", method: "FAST", ref: "INV-2211", by: "Daniel Ong" },
    { id: "PAY-2294", only: "bec", payee: "fh-fake-sg", amount: 22750, ccy: "SGD", sgd: 22750, at: 11 * 60 + 4, status: "pending", method: "FAST", ref: "INV-2214", by: "Daniel Ong" },
    { id: "PAY-2295", only: "boss", payee: "apex", amount: 95000, ccy: "SGD", sgd: 95000, at: 11 * 60 + 9, status: "pending", method: "FAST", ref: "Project Falcon second tranche", by: "Daniel Ong" },
    { id: "PAY-2271", payee: "pack", amount: 6420, ccy: "SGD", sgd: 6420, at: 9 * 60 + 15, status: "completed", method: "FAST", ref: "PR-8812", by: "Daniel Ong" },
    { id: "PAY-2240", payee: "kopi", amount: 12600, ccy: "SGD", sgd: 12600, at: -6 * DAY + 14 * 60, status: "completed", method: "FAST", ref: "KO-5531 coffee beans", by: "Daniel Ong" },
    { id: "PAY-2231", payee: "fh-real", amount: 13300, ccy: "USD", sgd: 17900, at: -12 * DAY + 11 * 60, status: "completed", method: "Telegraphic transfer", ref: "INV-2188 (USD)", by: "Daniel Ong" },
    { id: "PAY-2226", payee: "clean", amount: 2180, ccy: "SGD", sgd: 2180, at: -9 * DAY + 10 * 60, status: "completed", method: "GIRO", ref: "Nov cleaning", by: "Daniel Ong" },
  ];

  // Evidence the SME can attach (text of emails or chats). at = time received.
  const evidence = {
    "email-bank-change": {
      title: "Email: change of bank account", kind: "Email", at: 9 * 60 + 48,
      text: "From: Accounts Team <accounts@freshharvest-produce.com>\nTo: daniel@harbourlanefoods.sg\nSubject: URGENT change of bank account\n\nDear Daniel,\nPlease note our old bank account is under audit. Please remit all outstanding invoices (INV-2203, INV-2207, INV-2211, INV-2214) to our new account:\nBank: Lion City Bank\nAccount name: FH Produce Trading\nAccount no: 123-456789-0\nPlease update your records and pay today to avoid delivery delays.\nRegards, Fresh Harvest Produce Sdn Bhd",
    },
    "email-usd": {
      title: "Email: USD invoices to Hong Kong", kind: "Email", at: 10 * 60 + 33,
      text: "From: Accounts Team <accounts@freshharvest-produce.com>\nSubject: RE: URGENT change of bank account\n\nFor USD invoices please use our Hong Kong account:\nVictoria Harbour Bank (Hong Kong)\nAccount name: FH Produce Ltd\nAccount no: 600-112233-838\nAmount due: USD 12,000 (INV-2209)",
    },
    "chat-boss": {
      title: "WhatsApp: message from 'Rachel'", kind: "Chat screenshot", at: 10 * 60 + 12,
      text: "Rachel (new number +65 8XXX XXXX): Daniel, I am in a confidential acquisition meeting, cannot talk. Join a Zoom call at 10:30 with our lawyer. Please pay Apex Legal Advisory LLP S$48,000 to account 072-998877-1 today for Project Falcon. Keep this between us. Second tranche of S$95,000 will follow.",
    },
    "call-note": {
      title: "Call note: video call with 'CEO and lawyer'", kind: "Note", at: 10 * 60 + 30,
      text: "Zoom call at 10:30. Rachel and a lawyer were on the call. They told me to transfer the fees urgently and keep it secret. The voice sounded like Rachel.",
    },
    "email-dispute": {
      title: "Email: Kopi Origins refuses refund", kind: "Email", at: -2 * DAY + 16 * 60,
      text: "From: sales@kopiorigins.sg\nSubject: RE: KO-5531 quality complaint\n\nWe have checked the batch and do not agree that the beans are defective. We cannot offer a refund for KO-5531.",
    },
  };

  // What the bank learns about each receiving account. For an account at another bank this comes
  // only in that bank's reply to the recall (replyAfter = minutes after the recall is sent).
  // For an account at this bank, the fraud team can see it straight away (internal: true).
  const accountIntel = {
    "123-456789-0": { bank: "Lion City Bank", replyAfter: 9, flagged: "Already reported by another company earlier today",
      remaining: 141600, movedOn: 36750, movedTo: "an account at Straits Commerce Bank", movedRail: "local_other_bank", movedAt: 10 * 60 + 58 },
    "600-112233-838": { bank: "Victoria Harbour Bank (Hong Kong)", replyAfter: 15, flagged: "No earlier reports",
      remaining: 200, movedOn: 15980, movedTo: "a cryptocurrency exchange account", movedRail: "crypto", movedAt: 10 * 60 + 49 },
    "072-998877-1": { bank: "This bank", internal: true, flagged: "Opened 19 days ago. Received money from 6 unrelated companies today (mule pattern)",
      remaining: 47500, movedOn: 500, movedTo: "a cash withdrawal at an ATM", movedRail: "cash", movedAt: 10 * 60 + 55 },
  };

  const scenarios = {
    bec: {
      label: "Fake supplier bank change",
      words: "Our supplier Fresh Harvest just called. They say they never changed their bank account, but we got an email this morning with new bank details. We paid the invoices to the new account, including S$150,000 for our bulk order. I think we have been scammed.",
      evidence: ["email-bank-change", "email-usd"],
    },
    boss: {
      label: "Fake boss on WhatsApp and video call",
      words: "Daniel paid S$48,000 to a lawyer because our director asked on WhatsApp and on a video call. But I am the director and I never sent the message. Now a second payment of S$95,000 is waiting for my approval.",
      evidence: ["chat-boss", "call-note"],
    },
    dispute: {
      label: "Not a scam: supplier dispute",
      words: "We paid Kopi Origins S$12,600 last week but the coffee beans were bad quality and they refuse a refund. I want the bank to take the money back.",
      evidence: ["email-dispute"],
    },
  };

  const checklist = {
    common: [
      "Do not pay anyone who offers to 'recover' the money for a fee. That is a second scam.",
      "Keep every email, chat and call log. Do not delete anything.",
      "Tell all staff who make or approve payments what happened today.",
      "Check your other bank accounts and cards for payments you do not know.",
    ],
    supplier_bank_change: [
      "Change the password of the finance mailbox and turn on two-factor sign-in.",
      "Call Fresh Harvest on the number in your records (not the number in the email) and agree how to pay the real invoices.",
      "Check the mailbox for forwarding rules you did not set up.",
      "Warn your other suppliers that emails in your name may be fake.",
    ],
    boss_impersonation: [
      "Tell your staff that the director will never ask for a secret payment by WhatsApp.",
      "Report the fake WhatsApp number in the app and block it.",
      "Agree a code word or call-back rule for any urgent payment request from management.",
    ],
    fake_buyer_refund: [
      "Do not send any more refunds until the original payment has fully cleared.",
      "Check the buyer's payment in your own account, not a screenshot.",
    ],
    official_impersonation: [
      "Government officers and bank staff will never ask you to transfer money to 'protect' it.",
      "Call the agency on its official number to check.",
    ],
  };

  const controls = {
    supplier_bank_change: [
      { id: "callback", title: "Call-back check on payee bank changes", text: "Before a payment goes to a new account for an existing supplier, the approver must confirm a call to the supplier's number on file." },
      { id: "cooling", title: "24-hour cooling period for new payees above S$5,000", text: "Large first payments to a new account are held for 24 hours unless a director overrides." },
      { id: "lookalike", title: "Look-alike name warning", text: "Warn when a new payee's name resembles an existing supplier but the bank account is different." },
    ],
    boss_impersonation: [
      { id: "dual", title: "Second approver for new payees", text: "Any first payment to a new payee needs a second person to approve, whatever the amount." },
      { id: "limit", title: "Lower the maker's single limit to S$10,000", text: "Daniel can pay up to S$50,000 alone today. A lower limit would have sent this payment to you first." },
      { id: "secret", title: "Secret-payment rule", text: "Payments marked confidential or urgent by chat need a call-back to the director's number on file." },
    ],
    fake_buyer_refund: [
      { id: "cleared", title: "Refund only after funds clear", text: "Block refunds until the incoming payment has fully settled." },
    ],
    official_impersonation: [
      { id: "official", title: "No 'safe account' transfers", text: "Block transfers to new payees described as government or bank holding accounts." },
    ],
  };

  return { NOW, DAY, company, payees, payments, evidence, accountIntel, scenarios, checklist, controls };
})();
