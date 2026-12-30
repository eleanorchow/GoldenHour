"""
Golden Hour: train the two small models used by the prototype.

1. Scam type classifier
   Reads the SME's own words (and pasted scam messages) and names the scam type.
   Bag of words (single words and word pairs) + multinomial logistic regression.

2. Recovery chance model
   Estimates the chance that a recall still gets the money back, from the time
   since payment, where the money went and the amount.
   Logistic regression.

All data is SYNTHETIC. The recovery curve is an assumption shaped by public
cases (money moves on within hours or days), not real bank recovery rates.

The script also runs a simple pilot simulation (manual response vs Golden Hour)
and writes everything to:
    model/weights.json        readable copy
    js/model-weights.js       loaded by the web page

Run:
    pip install numpy scikit-learn
    python model/train_model.py
"""

import json
import math
import os
import random

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

SEED = 7
random.seed(SEED)
rng = np.random.default_rng(SEED)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# ---------------------------------------------------------------------------
# 1. Scam type classifier
# ---------------------------------------------------------------------------

CLASSES = [
    "supplier_bank_change",
    "boss_impersonation",
    "fake_buyer_refund",
    "official_impersonation",
    "not_scam_dispute",
]

LABELS = {
    "supplier_bank_change": "Fake supplier bank change (business email compromise)",
    "boss_impersonation": "Fake boss or executive (message, call or deepfake video)",
    "fake_buyer_refund": "Fake buyer overpayment or refund",
    "official_impersonation": "Fake government or bank official",
    "not_scam_dispute": "Looks like a commercial dispute, not a scam",
}

FRAGMENTS = {
    "supplier_bank_change": [
        "our supplier emailed to say their bank account has changed",
        "the supplier sent new bank details for the invoice",
        "email said please update your records with our new account",
        "we paid the invoice to the new account in the email",
        "the real supplier called and said they never received payment",
        "the email address was slightly different from the usual one",
        "they said their old bank account is under audit",
        "revised payment instructions with a new beneficiary account",
        "the vendor asked us to pay the outstanding invoices to a different bank",
        "supplier says they did not send that email",
        "an authorisation letter with their company stamp came with the new bank details",
        "the domain of the email had one letter changed",
        "invoice was the same but the bank account was new",
        "our usual supplier asked to pay usd invoices to a hong kong account",
        "accounts team changed the payee bank details after the email",
    ],
    "boss_impersonation": [
        "someone pretending to be our director messaged on whatsapp",
        "the ceo asked for an urgent confidential transfer",
        "my boss told me to pay a new company quickly and keep it secret",
        "we had a video call with the cfo but it was a deepfake",
        "the director said he was in a meeting and could not talk just pay",
        "a message from the managing director asked me to transfer for an acquisition",
        "the boss whatsapp number was new and the profile photo was his",
        "on the zoom call the executives looked real and told us to transfer",
        "the chairman asked for a payment to a lawyer for a secret deal",
        "our real director says he never sent the message",
        "urgent instruction from the ceo to pay before end of day",
        "the voice on the call sounded exactly like our managing director",
    ],
    "fake_buyer_refund": [
        "a buyer said they overpaid and asked for a refund of the difference",
        "the customer sent a payment slip but no money arrived",
        "they asked us to refund the extra amount to another account",
        "new customer placed a big order and paid too much by mistake",
        "the payment screenshot from the buyer was fake",
        "buyer wants the overpayment returned urgently to a third party",
        "we refunded the buyer but their original payment was reversed",
        "the customer cheque bounced after we sent the refund",
        "a new overseas buyer asked us to pay a shipping agent first",
        "the order was fake and the deposit was never received",
    ],
    "official_impersonation": [
        "a caller said he was from the police and our account was used for money laundering",
        "someone claiming to be from the bank said to move funds to a safe account",
        "the caller said he was from mas and our company was under investigation",
        "they said they were from iras and we owed tax penalties",
        "a call from someone saying they were the bank fraud team asked for the otp",
        "told to transfer company money to a government holding account",
        "the officer said our director would be arrested unless we paid",
        "they sent a fake warrant and asked us to transfer to clear our name",
        "caller from customs said our shipment was held and we must pay a fine",
        "the person said they were from the anti scam centre and needed us to transfer",
    ],
    "not_scam_dispute": [
        "the supplier delivered the goods but the quality was bad",
        "we paid the contractor but they did not finish the work",
        "the supplier is late and we want our money back",
        "we have used this vendor for years and now we disagree on the price",
        "the goods arrived damaged and the supplier refuses a refund",
        "we changed our mind and want to cancel the payment",
        "the contractor overcharged us compared to the quotation",
        "we paid twice by mistake to our regular supplier",
        "the supplier stopped replying after a disagreement on the contract",
        "we are unhappy with the service and want to stop paying them",
        "the delivery was short and we want to recover part of the payment",
    ],
}

GENERIC = [
    "please help", "we paid", "i think we have been scammed", "the money is gone",
    "this morning", "yesterday afternoon", "what should we do", "very worried",
    "we transferred", "through fast", "by telegraphic transfer", "from our company account",
    "my finance staff", "i approved it", "two payments", "one payment", "last week",
    "around noon", "just found out", "the amount is large",
]


def make_text(cls):
    parts = random.sample(FRAGMENTS[cls], k=random.randint(1, 3))
    parts += random.sample(GENERIC, k=random.randint(1, 3))
    random.shuffle(parts)
    return ". ".join(parts)


texts, labels = [], []
for cls in CLASSES:
    for _ in range(600):
        texts.append(make_text(cls))
        labels.append(cls)

# Some mixed and hard examples (a dispute described with scam words, etc.)
for _ in range(150):
    texts.append(make_text("not_scam_dispute") + ". i think it is a scam")
    labels.append("not_scam_dispute")
for _ in range(150):
    texts.append(make_text("supplier_bank_change") + ". the director approved it")
    labels.append("supplier_bank_change")

X_train, X_test, y_train, y_test = train_test_split(
    texts, labels, test_size=0.25, random_state=SEED, stratify=labels)

vec = CountVectorizer(lowercase=True, ngram_range=(1, 2), min_df=3,
                      token_pattern=r"(?u)\b\w\w+\b", max_features=700)
Xtr = vec.fit_transform(X_train)
Xte = vec.transform(X_test)

clf = LogisticRegression(max_iter=3000, C=2.0)
clf.fit(Xtr, y_train)
text_acc = float((clf.predict(Xte) == np.array(y_test)).mean())

vocab = vec.get_feature_names_out().tolist()
coef = {c: [round(float(v), 4) for v in clf.coef_[i]] for i, c in enumerate(clf.classes_)}
intercept = {c: round(float(clf.intercept_[i]), 4) for i, c in enumerate(clf.classes_)}

# ---------------------------------------------------------------------------
# 2. Recovery chance model
# ---------------------------------------------------------------------------
# Assumed true curve (synthetic): the chance falls fast in the first hours,
# money sent to an account at the same bank is easiest to freeze, overseas
# transfers are hardest.

RAILS = ["same_bank", "local_other_bank", "overseas"]
RAIL_EFFECT = {"same_bank": 1.4, "local_other_bank": 0.0, "overseas": -1.2}


def true_logit(hours, rail, amount):
    return 2.3 - 0.95 * math.log1p(hours) + RAIL_EFFECT[rail] + 0.15 * math.log10(amount / 1000.0)


def features(hours, rail, amount):
    return [math.log1p(hours), 1.0 if rail == "same_bank" else 0.0,
            1.0 if rail == "overseas" else 0.0, math.log10(amount / 1000.0)]


rows, ys = [], []
for _ in range(20000):
    hours = float(rng.lognormal(mean=math.log(6), sigma=1.4))
    hours = min(hours, 24 * 30)
    rail = RAILS[rng.choice(3, p=[0.25, 0.5, 0.25])]
    amount = float(rng.lognormal(mean=math.log(15000), sigma=1.0))
    p = 1 / (1 + math.exp(-true_logit(hours, rail, amount)))
    rows.append(features(hours, rail, amount))
    ys.append(int(rng.random() < p))

R = np.array(rows)
Y = np.array(ys)
Rtr, Rte, Ytr, Yte = train_test_split(R, Y, test_size=0.25, random_state=SEED)
rec = LogisticRegression(max_iter=2000)
rec.fit(Rtr, Ytr)
rec_acc = float((rec.predict(Rte) == Yte).mean())
rec_w = dict(zip(["log1p_hours", "same_bank", "overseas", "log10_amount_k"],
                 [round(float(v), 4) for v in rec.coef_[0]]))
rec_b = round(float(rec.intercept_[0]), 4)


def model_p(hours, rail, amount):
    x = features(hours, rail, amount)
    z = rec_b + sum(w * v for w, v in zip(rec.coef_[0], x))
    return 1 / (1 + math.exp(-z))


curve_hours = [0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 18, 24, 36, 48]
curve = {r: [round(model_p(h, r, 20000) * 100, 1) for h in curve_hours] for r in RAILS}

# ---------------------------------------------------------------------------
# 3. Pilot simulation: manual response vs Golden Hour (synthetic)
# ---------------------------------------------------------------------------
# Assumptions (minutes):
#   discovery delay after the first scam payment: lognormal, median 180
#   manual: SME finds the hotline, explains, lists payments: median 95
#           and misses 25% of linked payments (for example the second account)
#           a pending payment gets approved before anyone stops it 35% of the time
#   Golden Hour: recall pack ready in median 2, fraud officer confirms in median 12
#           misses 5% of linked payments; pending payment approved first 3% of the time

N = 2000


def simulate(mode):
    lost = recovered = 0.0
    first_action = []
    pending_total = pending_stopped = 0
    for _ in range(N):
        discovery = float(rng.lognormal(math.log(180), 1.0))
        if mode == "manual":
            response = float(rng.lognormal(math.log(95), 0.6))
            miss, pend_leak = 0.25, 0.35
        else:
            response = float(rng.lognormal(math.log(2), 0.4)) + float(rng.lognormal(math.log(12), 0.5))
            miss, pend_leak = 0.05, 0.03
        first_action.append(response)
        n_pay = int(rng.integers(1, 4))
        for k in range(n_pay):
            amount = float(rng.lognormal(math.log(15000), 0.9))
            rail = RAILS[rng.choice(3, p=[0.25, 0.5, 0.25])]
            age_min = discovery + response + k * float(rng.uniform(0, 60))
            lost += amount
            if rng.random() < miss:
                continue
            p = 1 / (1 + math.exp(-true_logit(age_min / 60.0, rail, amount)))
            if rng.random() < p:
                recovered += amount
        if rng.random() < 0.4:  # incident has a payment still waiting for approval
            pending_total += 1
            if rng.random() >= pend_leak:
                pending_stopped += 1
            else:
                lost += float(rng.lognormal(math.log(15000), 0.9))
    return {
        "lost": round(lost),
        "recovered": round(recovered),
        "recovered_pct": round(recovered / lost * 100, 1),
        "median_minutes_to_first_action": round(float(np.median(first_action)), 1),
        "pending_stopped_pct": round(pending_stopped / max(pending_total, 1) * 100, 1),
    }


pilot = {"incidents": N, "manual": simulate("manual"), "golden_hour": simulate("golden_hour")}

# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

out = {
    "note": "Synthetic training data only. Not real bank recovery rates.",
    "scam_classifier": {
        "classes": list(clf.classes_),
        "labels": LABELS,
        "vocab": vocab,
        "coef": coef,
        "intercept": intercept,
        "token_pattern": "\\b\\w\\w+\\b",
        "ngram_range": [1, 2],
        "test_accuracy": round(text_acc, 3),
        "train_size": len(X_train),
    },
    "recovery_model": {
        "features": list(rec_w.keys()),
        "weights": rec_w,
        "bias": rec_b,
        "test_accuracy": round(rec_acc, 3),
        "curve_hours": curve_hours,
        "curve_pct_at_20k": curve,
    },
    "pilot": pilot,
}

with open(os.path.join(HERE, "weights.json"), "w") as f:
    json.dump(out, f, indent=1)
with open(os.path.join(ROOT, "js", "model-weights.js"), "w") as f:
    f.write("// Generated by model/train_model.py. Do not edit by hand.\n")
    f.write("window.GH_MODEL = " + json.dumps(out) + ";\n")

print(f"Scam type classifier: {len(vocab)} features, test accuracy {text_acc:.1%}")
print(f"Recovery model: test accuracy {rec_acc:.1%}, weights {rec_w}, bias {rec_b}")
print("Recovery chance for S$20,000 (%), by hours since payment:")
print("  hours      ", curve_hours)
for r in RAILS:
    print(f"  {r:<16}", curve[r])
print("\nPilot simulation (synthetic, 2,000 incidents):")
print(f"  {'':<34}{'Manual':>12}{'Golden Hour':>14}")
for key, lab in [("median_minutes_to_first_action", "Median minutes to first action"),
                 ("recovered_pct", "Money recovered (%)"),
                 ("pending_stopped_pct", "Pending payments stopped (%)")]:
    print(f"  {lab:<34}{pilot['manual'][key]:>12}{pilot['golden_hour'][key]:>14}")
