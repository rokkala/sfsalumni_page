/**
 * Registration pay CTAs must stay visible when online checkout is off,
 * and Pay online must stay visible (loading) while Cashfree is opening.
 */
import { registrationPayActionFlags } from '../lib/registration/pay-actions.ts';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const base = {
  onlineCheckoutEnabled: true,
  hasSavedReg: true,
  hasBankAccount: true,
  hasUpi: true,
  amountDuePaise: 100_000,
  pendingProof: false,
  formDirty: false,
  verificationPending: false,
  saving: false,
  payingOnline: false,
  payPreparing: false,
};

let f = registrationPayActionFlags(base);
assert(f.showPayOnline && f.showPayUpi && f.showOfflinePay, 'all three when online on');
assert(!f.payOnlineDisabled && !f.offlinePayDisabled, 'enabled when idle');

f = registrationPayActionFlags({ ...base, onlineCheckoutEnabled: false });
assert(!f.showPayOnline, 'hide Pay online when checkout off');
assert(f.showPayUpi && f.showOfflinePay, 'UPI + alternative stay when Pay online removed');

f = registrationPayActionFlags({ ...base, payingOnline: true });
assert(f.showPayOnline, 'Pay online stays visible while opening checkout');
assert(f.payOnlineDisabled, 'Pay online disabled while opening');
assert(f.showPayUpi && f.showOfflinePay, 'offline CTAs stay visible while paying online');
assert(f.offlinePayDisabled, 'offline CTAs disabled while paying online');

f = registrationPayActionFlags({ ...base, hasBankAccount: false, onlineCheckoutEnabled: false });
assert(!f.showPayUpi && !f.showOfflinePay && !f.showPayOnline, 'no bank, online off → no pay CTAs');

// Preview QR / registration code sets verificationPending without a proof — must still pay.
f = registrationPayActionFlags({
  ...base,
  onlineCheckoutEnabled: false,
  verificationPending: true,
  pendingProof: false,
  formDirty: false,
  amountDuePaise: 100_000,
});
assert(
  f.showPayUpi && f.showOfflinePay,
  'after save with preview code + amount due, UPI/Alt must show'
);

// Actual pending proof + clean form: show offline to view proof, not a fresh online charge.
f = registrationPayActionFlags({
  ...base,
  verificationPending: true,
  pendingProof: true,
  formDirty: false,
  amountDuePaise: 0,
});
assert(f.showOfflinePay && !f.showPayOnline, 'view pending proof when clean');
assert(!f.showPayUpi || f.showOfflinePay, 'offline row stays for view proof');

f = registrationPayActionFlags({
  ...base,
  verificationPending: true,
  pendingProof: true,
  formDirty: true,
  amountDuePaise: 100_000,
});
assert(
  f.showPayOnline && f.showOfflinePay,
  'pending proof + dirty form + due → can pay the increment'
);

console.log('check-registration-pay-actions: ok');
