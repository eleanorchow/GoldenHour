# Golden Hour

**An AI feature for corporate banking that helps an SME act within minutes after it pays a scammer.**

> Student concept prototype for the Commercial Banking group project (Part II), styled after a corporate banking platform such as DBS IDEAL. Not a DBS product or website. There is no login, and all companies, people, banks and accounts are fictional. The models are trained on synthetic data.

![Golden Hour status board](docs/screenshot-status-board.png)

## The problem

- Most scams cannot be stopped before the money leaves. In 2025, **81.8%** of reported scams in Singapore involved self-effected transfers: the victim was tricked into making the payment, and the scammer never took control of the account (SPF Annual Scam and Cybercrime Brief 2025).
- Money moves on fast. In a 2025 deepfake case, a finance director paid over US$499,000 to a local corporate account that was a money mule account, and over US$494,000 was moved on to Hong Kong bank accounts (SPF, 7 April 2025).
- Speed and teamwork work. The police and the Hong Kong police traced and held the money in that case. In October 2026, police, OCBC and the Cambodian police recovered the full **US$12.8 million** lost by a Singapore company to a business email compromise scam (SPF, 29 October 2026).
- Recovery is a big lever. The police's Anti-Scam Command recovered **S$140.5 million** in 2025.
- But SMEs have no incident plan. In the first hour they panic, call the wrong number, forget a payment, or approve a second payment the scammer asked for.

Everyone builds fraud **prevention**. Golden Hour is the **response**: what the SME and the bank do in the first hour after a scam gets through. After the case, it also closes the gap the scammer used.

## What the prototype shows

| Screen | What to click |
|---|---|
| **Payments** | Pick a demo scenario. Press **I've been scammed**. |
| **Golden Hour: report** | The SME writes what happened in its own words and attaches the scam email or chat. |
| **Golden Hour activated** | Eight AI steps in about a minute: understand the scam, pull out facts, find linked payments, pause pending ones, prepare and rank recalls, rebuild the timeline, draft the police report, build the checklist. |
| **Status board** | Every action with **who is responsible** and **what it is waiting for**: AI completed, waiting for you, waiting for DBS approval, waiting for the receiving bank, done. |
| **AI findings** | Scam type with confidence, the words that point to it, the look-alike email, and the fraudulent beneficiaries. |
| **Timeline** | The incident rebuilt from payment records, payee changes and the attached messages, then every response step. It updates as the banks reply. |
| **Linked payments** | Every payment from the last 14 days, with ↑ reasons that point to the scam and ↓ reasons that point away. |
| **Recalls** | "What the fraud team should do first", then each recall with six signals and a recommended next step. Drag **What if we wait?** to see the chance fall. |
| **Police report** | A draft with summary, timeline, receiving accounts, evidence and bank updates. The SME checks and submits it. |
| **Checklist / Prevent** | Things to do now, what went wrong in this account, and the controls that would have stopped it. |
| **Fraud desk (bank staff view)** | Misuse checks, the action plan, **Confirm** or **Reject** each recall, and the receiving bank replies. **Fast-forward to the replies** moves the demo clock. |
| **Why minutes matter** | Recovery curve by receiving bank type, and a synthetic pilot of manual response vs Golden Hour. |
| **Governance** | Who decides what, misuse checks, privacy, honest limits, kill switch, model card and a live audit trail. |

![Recalls re-ranked after the receiving bank replies](docs/screenshot-recalls.png)

## The demo scenarios

| Scenario | What happens | What it shows |
|---|---|---|
| **Fake supplier bank change** | A look-alike email (`freshharvest-produce.com`) gives new bank details. The director approves a **S$150,000** bulk order payment, and three more invoices go to Singapore and Hong Kong accounts (S$194,530 in total). A fifth payment of S$22,750 is waiting for approval. | Look-alike domain and payee name found. The pending payment is paused and the director stops it. Four recalls are ranked. After the replies, S$141,800 is frozen. The S$36,750 that moved on to another bank goes to the top of the list. The real supplier's old payment is correctly **not** linked. |
| **Fake boss on WhatsApp and video call** | "The director" asks the finance executive for a secret S$48,000 payment, then a second S$95,000 tranche. | The second payment is paused before approval. The receiving account is at the same bank, so DBS sees the mule pattern straight away and can freeze S$47,500 as soon as the officer confirms. |
| **Not a scam: supplier dispute** | The SME wants its money back from a long-standing supplier after a quality dispute. | **Misuse guard.** No pauses and no recalls. The SME is sent to the dispute path. If it insists, a fraud officer reviews it. |

![Incident timeline](docs/screenshot-timeline.png)

## How the AI works

1. **Understand the scam.** A scam type classifier (single words and word pairs + logistic regression) reads the SME's words and the attachments. It picks one of five types, including "looks like a commercial dispute, not a scam". In production a language model would read messy text and screenshots, with this model as a cross-check.
2. **Pull out the facts.** Account numbers, amounts, email domains, look-alike domains (`freshharvest-produce.com` vs `freshharvest.com.my`) and which supplier is being impersonated.
3. **Link payments.** Explainable signals: account named in the evidence, payee added after the first scam message, first-time payee, a name that looks like a real supplier but with a different account, and long-standing payees, which point away from a scam.
4. **Pause, do not hold.** Payments still waiting for approval are paused, and only the director can stop or release them. Payments already sent cannot be paused, so the AI prepares recall requests instead.
5. **Rank, then re-rank.** The first ranking uses a recovery model (logistic regression) on time since payment, receiving bank type and amount. When the receiving bank replies, three more signals arrive: whether the account was already flagged, how much is still there, and how much moved on and where. The AI then re-ranks: money that moved on goes first, because it can still move again, and frozen money goes last. For accounts at the same bank, DBS can see these signals straight away.
6. **Rebuild the timeline and draft the police report.** Both come only from the facts on screen, so the AI cannot add facts. The prototype uses templates so it runs offline.
7. **Prevent next time.** The AI lists what went wrong in this account (for example "payee added at 10:05 and paid 13 minutes later, with no call-back") and suggests the controls that would have stopped it.

### Who decides what

| Action | Who is responsible |
|---|---|
| Analyse the scam evidence, identify related transactions, rebuild the timeline | AI |
| Pause payments still waiting for approval | AI pauses, **the SME director** stops or releases |
| Payments already sent | Cannot be paused. They need a recall |
| Approve recall requests, and holds on receiving accounts at the same bank | **DBS fraud team**, under bank procedures |
| Freeze funds at another bank | **The receiving bank**, under its own procedures |
| Trace money moved on, and recover across borders | **DBS fraud team and the police** |
| Submit the police report | **The SME**, after checking the AI draft |

A recall request does not guarantee recovery. The prototype says so on the status board, the recalls screen and the Governance page.

### Why AI, not just a checklist

A checklist cannot read a panicked message and a forwarded email and work out the scam type. It cannot find the second account in a follow-up email, or tell a look-alike supplier from the real one. It cannot rebuild the timeline or re-rank the recalls when a bank replies. It also cannot write a full police report in a minute.

### Synthetic pilot (2,000 incidents, from `model/train_model.py`)

| | Manual hotline | Golden Hour |
|---|---|---|
| Median minutes from report to first bank action | 95.3 | **14.2** |
| Share of money recovered | 45.8% | **66.2%** |
| Pending scam payments stopped | 68.0% | **96.2%** |

Both use the same discovery delay (a median 3 hours after the first payment). Golden Hour only speeds up what happens after the SME realises.

![Fraud desk with action plan and bank replies](docs/screenshot-fraud-desk.png)

More screens: [AI findings](docs/screenshot-summary.png) · [police report](docs/screenshot-report.png) · [dispute path](docs/screenshot-dispute.png) · [why minutes matter](docs/screenshot-results.png)

## Put it on GitHub (no coding needed)

1. Unzip the download on a computer. Open the folder until you can see `index.html`.
2. On github.com click **+ → New repository**, name it `golden-hour`, choose **Public**, leave everything else unticked, then **Create repository**.
3. Click **uploading an existing file**. Select everything inside the folder (`index.html`, `README.md`, `css`, `js`, `model`, `docs`) with Ctrl + A and drag it all into the box. Click **Commit changes**.
4. Check the **Code** tab shows `index.html` at the top level (not inside another folder).
5. Go to **Settings → Pages**, set Source to **Deploy from a branch**, Branch **main**, folder **/ (root)**, then **Save**.
6. Wait for the green tick in the **Actions** tab. Your site is at `https://<your-username>.github.io/golden-hour/`.

If you already uploaded the first version, upload the new files over the old ones (same names) and commit again.

To run it without GitHub, just double-click `index.html`.

### Retrain the models (optional)

```bash
pip install numpy scikit-learn
python model/train_model.py
```

This regenerates `model/weights.json` and `js/model-weights.js` and prints the test results, the recovery curve and the pilot table.

## Project structure

```
index.html            Page layout (app bar, left menu, five views)
css/styles.css        Corporate-banking style, phone friendly
js/data.js            Fictional SME, payees, payments, scam evidence, receiving bank replies, checklists, controls
js/engine.js          Scam classifier, fact extraction, payment linking, recovery chance, priority update, police report
js/app.js             Screens, status board, timeline, fraud desk, governance and audit trail
js/model-weights.js   Generated by the training script
model/train_model.py  Synthetic data, training, evaluation and pilot simulation
model/weights.json    Same weights, readable
docs/                 Screenshots for this README
```

## 3-minute demo script

1. **Payments:** "It is 11:20. Our supplier just called: they never changed their bank account. We paid S$150,000 this morning." Press **I've been scammed**.
2. **Report:** "I type what happened and attach the two emails." Press **Start Golden Hour** and let the steps run.
3. **Status board:** "Every action shows who is responsible. Blue is done by the AI. Red is waiting for me: one payment is paused, and only I can stop it." Click **Stop this payment**.
4. **Timeline:** "The AI rebuilt what happened: the fake email at 09:48, the new payee at 10:05, my approval of S$150,000 at 10:18."
5. **Fraud desk:** "A DBS officer checks the misuse signals and confirms the recalls." Click **Confirm all waiting**, then **Fast-forward to the replies**.
6. **Recalls:** "Lion City Bank froze S$141,600, but S$36,750 had moved on. The AI re-ranked: chase the money that moved first. Frozen money is safe, so it goes last." Drag the slider: "Waiting costs money."
7. **Prevent:** "What went wrong: the payee was added and paid 13 minutes later with no call-back. Turn on the call-back check."
8. **Dispute scenario:** "If I try to claw back a genuine supplier payment, Golden Hour says no and sends me to the dispute path."
9. **Governance:** show "Who decides what", the kill switch and the audit trail.

## Assumptions and limits

- Synthetic data and fictional companies only. A real pilot needs the bank's own recall history and a shadow run with the fraud team.
- The recovery curve is an assumption shaped by public cases, not real recovery rates. Recovery is never guaranteed.
- Whether money is still in a receiving account is usually known only after the receiving bank replies. Only accounts at the same bank can be checked straight away. The replies in the demo are made up.
- When several payments went to one account, the frozen and moved amounts are split across them in proportion.
- The **Fast-forward** button moves the demo clock so the replies arrive during a short presentation.
- Golden Hour can only see payments made through this bank. The SME must add payments from other banks.
- Token cost (about 15,000 tokens per case at S$0.02 per 1,000 tokens) is an assumption.
- Receiving-bank details are shared only with the fraud team and the police (PDPA and banking secrecy).

## Sources

- [SPF Annual Scam and Cybercrime Brief 2025](https://www.police.gov.sg/-/media/SPF/Advisories/Scams/Annual-Scam-and-Cybercrime-Brief-2025.pdf): 81.8% of reported scams involved self-effected transfers
- [SPF Mid-Year Scam and Cybercrime Brief 2026](https://www.police.gov.sg/-/media/SPF/Media-Room/Statistics/Mid-Year-Scam-and-Cybercrime-Brief-2026/Mid-Year-Scam-and-Cybercrime-Brief-2026.pdf): 80.8% in the first half of 2026
- [Scam cases in Singapore fall 27.6 per cent (The Online Citizen, 25 February 2026)](https://theonlinecitizen.com/2026/02/25/scam-cases-in-singapore-fall-27-6-per-cent-in-first-recorded-decrease): S$140.5 million recovered by the Anti-Scam Command in 2025
- [SPF: Singapore and Hong Kong police recover over $670,000 in a scam involving digital impersonation (7 April 2025)](https://www.police.gov.sg/media-hub/news/2025/04/20250407_singapore_and_hong_kong_police_force_recover_over_$670000_in_a_scam)
- [Mothership: finance director transfers S$670,000 to scammers who used deepfakes (April 2025)](https://mothership.sg/2025/04/finance-director-scammed-deepfake/): funds traced within three days of realising the scam
- [SPF: USD 12.8 million recovered from business email compromise scam (29 October 2026)](https://www.police.gov.sg/media-hub/news/2026/10/20261029_usd_12_8_million_recovered_from_business_email_compromise_scam_through_strong)
