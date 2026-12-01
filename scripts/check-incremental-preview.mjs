/**
 * User scenario: saved fee covered (proof pending), add one guest → due ₹1000 only.
 * Run: node --experimental-strip-types scripts/check-incremental-preview.mjs
 */
import { EVENT_FEE_PER_PERSON_PAISE, getEventCostBreakdown } from '../lib/registration/registration.ts';
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function donationDueWithPendingVerification(input) {
  const status = input.paymentStatus ?? null;
  if (status === 'paid' || status === 'failed') return 0;
  const savedIntent = Math.max(0, Math.floor(Number(input.intendedPaise) || 0));
  const previewIntent =
    input.previewIntentPaise == null
      ? savedIntent
      : Math.max(0, Math.floor(Number(input.previewIntentPaise) || 0));
  if (!input.pendingVerification) return previewIntent;
  return Math.max(0, previewIntent - savedIntent);
}

function feePortionFromPendingProofAmount(input) {
  const proof = Math.max(0, Math.floor(Number(input.proofAmountPaise) || 0));
  if (proof < 1) return 0;
  const donationPending =
    input.donationPaymentStatus !== 'paid' &&
    input.donationPaymentStatus !== 'failed' &&
    input.donationIntendedPaise > 0;
  const feePart = donationPending
    ? Math.max(0, proof - input.donationIntendedPaise)
    : proof;
  return Math.max(0, feePart);
}

function savedFeeTreatedAsCovered(saved) {
  return (
    saved.feeTotalPaise > 0 &&
    saved.feeDuePaise === 0 &&
    saved.paymentStatus !== 'paid' &&
    (saved.passState === 'pending_verification' || saved.totalDuePaise === 0)
  );
}

function shouldCredit(saved, creditFlag) {
  if (creditFlag) return true;
  if (saved.passState === 'pending_verification') return true;
  if (saved.paymentStatus === 'partial') return true;
  if (saved.feePaidPaise > 0) return true;
  return savedFeeTreatedAsCovered(saved);
}

function creditedFeePaid(saved, previewFeeTotal, proofAmount, creditFlag) {
  const paidRecorded = Math.max(0, saved.feePaidPaise);
  const savedTotal = Math.max(0, saved.feeTotalPaise);
  if (!shouldCredit(saved, creditFlag)) return paidRecorded;

  const proofFee = feePortionFromPendingProofAmount({
    proofAmountPaise: proofAmount,
    feeTotalPaise: savedTotal,
    donationIntendedPaise: saved.donationIntendedPaise,
    donationPaymentStatus: saved.donationPaymentStatus,
  });
  let covered = paidRecorded;
  if (proofAmount > 0) covered = Math.max(covered, proofFee);
  else if (paidRecorded > 0) covered = Math.max(covered, paidRecorded);
  else covered = Math.max(covered, savedTotal);
  return covered;
}

const savedAlone = getEventCostBreakdown({
  attending: true,
  alumnusEats: true,
  batch: 2010,
  guestCount: 0,
  guestsEating: 0,
}).totalCost;

const saved = {
  feeTotalPaise: savedAlone,
  feePaidPaise: 0,
  feeDuePaise: 0,
  totalDuePaise: 0,
  paymentStatus: 'pending',
  passState: 'payment_required',
  donationIntendedPaise: 0,
  donationPaymentStatus: null,
};

assert(savedFeeTreatedAsCovered(saved), 'self only, zero due → fee in flight');

const previewOneGuest = getEventCostBreakdown({
  attending: true,
  alumnusEats: true,
  batch: 2010,
  guestCount: 1,
  guestsEating: 1,
}).totalCost;

const proofOnePerson = EVENT_FEE_PER_PERSON_PAISE;
const feePaid = creditedFeePaid(saved, previewOneGuest, proofOnePerson, true);
const totalDue = Math.max(0, previewOneGuest - feePaid);
assert(totalDue === EVENT_FEE_PER_PERSON_PAISE, `add guest: due ${totalDue} want ${EVENT_FEE_PER_PERSON_PAISE}`);

const donationDue = donationDueWithPendingVerification({
  intendedPaise: 0,
  paymentStatus: null,
  pendingVerification: true,
  previewIntentPaise: 0,
});
assert(donationDue === 0, 'donation incremental');
assert(totalDue + donationDue === EVENT_FEE_PER_PERSON_PAISE, 'summary due matches increment');

const savedUnpaid = {
  ...saved,
  feeDuePaise: savedAlone,
  totalDuePaise: savedAlone,
};
assert(!savedFeeTreatedAsCovered(savedUnpaid), 'unpaid saved row');
const noCredit = creditedFeePaid(savedUnpaid, previewOneGuest, 0, false);
const dueFull = Math.max(0, previewOneGuest - noCredit);
assert(dueFull === previewOneGuest, 'without credit, full preview fee is due');

console.log('OK incremental preview (1 guest add after proof for self)');