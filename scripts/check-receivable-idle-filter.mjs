/**
 * Idle unpaid receivable lines stay off the ledger.
 * Run: node --experimental-strip-types scripts/check-receivable-idle-filter.mjs
 */
import { isIdleUnpaidReceivableLine } from '../lib/admin/receivable-idle.ts';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const base = {
  payment_status: 'pending',
  settled_paise: 0,
  proof_id: null,
  bank_reference: null,
  cashfree_order_id: null,
};

assert(isIdleUnpaidReceivableLine(base) === true, 'pure unpaid is idle');
assert(isIdleUnpaidReceivableLine({ ...base, payment_status: 'paid' }) === false, 'paid kept');
assert(isIdleUnpaidReceivableLine({ ...base, payment_status: 'partial' }) === false, 'partial kept');
assert(isIdleUnpaidReceivableLine({ ...base, settled_paise: 100 }) === false, 'settled kept');
assert(isIdleUnpaidReceivableLine({ ...base, proof_id: 'p1' }) === false, 'proof kept');
assert(isIdleUnpaidReceivableLine({ ...base, bank_reference: 'UTR1' }) === false, 'bank ref kept');
assert(
  isIdleUnpaidReceivableLine({ ...base, cashfree_order_id: 'order_1' }) === false,
  'cashfree kept'
);

console.log('PASS receivable idle filter');
