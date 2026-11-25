# Slip checker & payment pipeline — adversarial audit, 2026-11-25

Read-only audit of the money path plus one code change. No deploy, no push, no provider
calls, no production data touched. Everything below is either **read from the code**, **run as a
test**, or explicitly marked as unverified.

Suite used: `tests/receiver-policy`, `slip-flow`, `payment-redteam`, `payment-recovery`,
`slip-recheck`, `slip-verify-tx-retry`, `slip2go-receiver`, `slip-provider-code-coverage`,
`client-feedback-fixes` — **163 + 112 tests green**, `tsc --noEmit` clean.

## What I tried to break, and what held

| Attack / failure mode | Where it is stopped | Verdict |
|---|---|---|
| Same bank transfer pays two orders | `PaymentAttempt.slipVerifiedRef @unique`; a P2002 rolls the whole confirmation back and answers 422 | **holds** |
| Two writers confirm the same order (customer retry, sweep, admin button) | `claimOrderForConfirmation` is a conditional `updateMany` on `status in (pending_payment, expired)`; losers get `ALREADY_CLAIMED` | **holds** |
| A slip paid to someone else's account | `checkReceiverMatch` (visible digits must fit) **plus** `receiverIsProven` (full account equality or holder-name equality); a bare mask is never enough | **holds** |
| Provider says "paid" but names no receiver | `RECEIVER_MISSING` when fewer than 4 digits — fail closed, admin queue | **holds** |
| Hex/exponent/separator amounts (`"0x19"`, `"1e1"`) | `parseSlipAmount` accepts only `^\d+(\.\d+)?$` | **holds** |
| `NaN` order total making the amount compare pass | the check is written positively (`!(|Δ| <= 0.005)`), so non-finite fails | **holds** |
| Free verification credits | per-IP 10/10 min, capability token before the provider call, recheck budget carried across retries (`rechecks`), CAS so timer + sweep cannot both pay | **holds** |
| Wallet double-spend / double-credit | conditional decrement (`walletBalanceThb gte total`) inside one Serializable transaction; top-up approval is a conditional `status: 'pending' → completed` flip | **holds** |
| Re-check loop spending forever after a failed write | every branch stamps `rechecks: nextCount` before re-arming; the timer is re-armed only when the stamp succeeded | **holds** |

## The defect found — and fixed

`SLIP_DUPLICATE` (Slip2Go `200501`, SlipOK `1012`) and our own unique-index violation
(`SLIP_ALREADY_USED`) answered with **one sentence**: *"สลิปนี้ถูกใช้ยืนยันคำสั่งซื้อไปแล้ว — เปิดหน้า
คำสั่งซื้อเพื่อดูโค้ดที่ได้รับ"*.

Those are not the same fact:

- the unique-index violation **proves** an order in this database holds that bank reference;
- the provider's duplicate answer proves only that **the provider** has read that transfer before.

And the second case is reachable with an *unpaid* order: a check that succeeded at the provider
and then failed to be recorded here — the attempt row could not be created (`NO_PENDING_ATTEMPT`),
or the confirmation rolled back into `reconciliation_failed`. The customer was then told to open
their order "to see the code", on a page with no code, with money already sent.

**Change (this branch):** two sentences, one per certainty.
`SLIP_SEEN_BUT_UNCONFIRMED_MESSAGE` now answers the provider-only case
(*"ผู้ให้บริการตรวจสลิปแจ้งว่าสลิปนี้เคยถูกตรวจไปแล้ว แต่ระบบยังไม่พบว่าคำสั่งซื้อนี้ได้รับการยืนยัน —
ส่งเรื่องให้แอดมินตรวจสอบให้แล้ว ไม่ต้องโอนซ้ำ"*), the confident sentence stays on the DB-proven
path, and the admin label becomes *"สลิปนี้เคยถูกตรวจแล้ว"* instead of asserting a confirmation.
`tests/slip-flow.test.ts` pins both directions: the provider case must **not** say
"เปิดหน้าคำสั่งซื้อ", the DB case must **not** say "ไม่ต้องโอนซ้ำ".

## Residual risks (ranked, not fixed here)

1. **A payment verified upstream but never recorded is only recoverable by a human.** The slip is
   stored and the admin is pinged, so nothing is lost — but there is no automatic re-attempt of the
   confirmation after a `NO_PENDING_ATTEMPT`. A durable "verified-but-unrecorded" queue would close it.
2. **Manual confirmation records no bank reference.** That is deliberate (the admin has the slip in
   hand), but it means the unique `slipVerifiedRef` guard does not apply to hand-confirmed orders: the
   same transfer could be confirmed twice by an operator. Worth a "paste the bank ref" field.
3. **`getClientIp` takes the rightmost `X-Forwarded-For`.** Correct for nginx `proxy_add_x_forwarded_for`
   as documented; wrong (all traffic in one bucket) if a CDN is ever put in front without changing the
   header rule. Not verified against the live proxy headers.
4. **The fast re-check timer lives in the process.** A restart loses it; the 10-minute sweep is the
   backstop, and the sweep only looks 20 minutes back. A slip published later than that is manual —
   this is exactly why the sweep wired into the housekeeping cron mattered.
5. **`pendingAttemptFor` dedupes on `paymentMethod: 'promptpay'`.** Correct today (checkout labels
   every order that way, manual transfer included); a future flow creating a pending attempt under a
   different method would silently create a twin and a second re-check budget.
6. **The admin JWT can trigger the recheck sweep**, batch ≤ 100 per call, no per-admin cap. Each call
   spends real credits.
7. **Not run:** the real-database race spec (`tests/db/slip-attempt-race.test.ts`, needs `npm run test:db`),
   the live provider, and the live proxy. Nothing here is evidence about production behaviour.

## Scope note

One route file, one label map and one spec were touched. No migration, no dependency, no
configuration, no deployment, and nothing pushed.

## Second pass (2026-11-25, same day): what the sentence promises, and whose order the ref is

Two more defects in the correction above. Both came from asking two questions the first pass did not:
*does the sentence's promise have a durable backing?* and *is the order we point at the caller's?*

### R-1 — "ส่งเรื่องให้แอดมินตรวจสอบให้แล้ว" had nothing durable behind it

**Severity:** High for trust, no money effect. **Reachable today.**

The provider-only duplicate answered with a sentence asserting the matter was already submitted for
review. The actions behind it were:

- `void notifyPaymentPending(...)` — fire-and-forget in `route.ts`, and `sendDiscordEmbed`
  (`src/lib/notify.ts:55-82`) **returns silently when no webhook is configured** (`:58-59`) and
  **swallows every failure** (`:79-81`). With Discord unset, no notification is sent at all and the
  caller cannot tell.
- `paymentAttempt.update({ failureReason })` guarded by `if (attempt)`, inside a `try { … } catch {}`
  that swallows both the guard and the write. If `pendingAttemptFor` threw, nothing is recorded.

So the customer could be told a human had the case while the database held no such record and no
notification had been attempted. The `NO_PENDING_ATTEMPT` branch made the same claim on the same ping.

**Fix.** Write the record first and let the answer describe what happened:

- `recordPaymentReconciliation({ trigger: 'slip_seen_unconfirmed', … })` is **awaited** before the
  response, and the sentence is chosen from its result — a `null` (the write failed) selects copy that
  says the record could not be written and asks the customer to contact the admin. Both variants keep
  "ไม่ต้องโอนซ้ำ".
- The `NO_PENDING_ATTEMPT` branch (bank verified the transfer, no attempt to settle it) does the same
  with `trigger: 'slip_verified_unrecorded'` — the money-proven case is the one where silence is worst.
- New `ReconciliationTrigger` members + admin labels, so the row is readable in
  `/management/reconciliation` rather than showing a raw code.

### R-2 — the DB-proven duplicate pointed the customer at an order that may not be theirs

**Severity:** Medium (misleading; no disclosure). **Reachable.**

`PaymentAttempt.slipVerifiedRef` is `@unique` table-wide (`prisma/schema.prisma:540`), so the ref the
unique index refused may belong to **another order of another customer**. The confident sentence told
the reader to open "the order page" for "the code you received" — on *their* order there is no code.
The route never checked who held the ref. Nothing leaked (the body carries no order identifier), but the
instruction was false and could read as a promise of goods.

**Fix.** One scoped lookup — `findUnique({ where: { slipVerifiedRef }, select: { orderId: true } })` —
reduced to a boolean, then two sentences: the unchanged confident one when the ref is this order's, and
a sentence that neither promises codes nor names/identifies the other order otherwise. A lookup failure
takes the weaker sentence: never promise on a check we could not perform.

### Still open after this pass

1. **Both duplicate paths leave the order `pending_payment`**, so `expireUnpaidOrders` flips it to
   `expired` after the payment window. The reconciliation row survives and shows in the queue, but the
   order reads "abandoned". Parking it instead would let anyone hold stock with a stranger's slip, so
   this is a recorded trade-off, not an oversight.
2. **`confirmVerifiedSlip` still treats any `Unique constraint` message as `duplicate_slip`** (S-2 in the
   first report). Unproven and conservative in the safe direction (it refuses to confirm); not narrowed
   here because narrowing it would route a real duplicate into the confirm/park path.
3. **Test hygiene:** `vi.clearAllMocks()` keeps `*Once` queues, so a leaked once-answer can silently
   answer a later case. The new cases reset the provider mock themselves; the file as a whole is still
   exposed to this.

### Evidence for this pass

- `npx vitest run tests/slip-flow.test.ts` → **49 passed** (4 new cases: record-then-claim wording,
  record-failure wording, other-order ref, verified-but-unrecorded).
- `npx vitest run` on the receiver/redteam/recovery/provider-coverage specs → **94 passed**.
- `npx tsc --noEmit` → clean.
- Not run: real MariaDB (needs `npm run test:db`), the live provider, the live proxy. Nothing here is
  evidence about production behaviour.
