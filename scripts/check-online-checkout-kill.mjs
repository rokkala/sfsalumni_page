/**
 * Env kill ONLINE_CHECKOUT_ENABLED=false takes Cashfree down for members
 * even when the DB toggle says on. Bank / UPI CTAs are unaffected.
 *
 * Run: node --experimental-strip-types scripts/check-online-checkout-kill.mjs
 */
import {
  memberOnlineCheckoutOffered,
  onlineCheckoutKilledByEnv,
} from '../lib/payments/online-checkout-kill.ts';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const prev = process.env.ONLINE_CHECKOUT_ENABLED;

try {
  delete process.env.ONLINE_CHECKOUT_ENABLED;
  assert(!onlineCheckoutKilledByEnv(), 'unset env → not killed');
  assert(
    memberOnlineCheckoutOffered({
      killedByEnv: false,
      dbEnabled: true,
      cashfreeConfigured: true,
    }),
    'DB on + keys → offered'
  );

  process.env.ONLINE_CHECKOUT_ENABLED = 'false';
  assert(onlineCheckoutKilledByEnv(), 'false → killed');
  assert(
    !memberOnlineCheckoutOffered({
      killedByEnv: true,
      dbEnabled: true,
      cashfreeConfigured: true,
    }),
    'killed → members cannot use Pay online even if DB on'
  );

  process.env.ONLINE_CHECKOUT_ENABLED = '0';
  assert(onlineCheckoutKilledByEnv(), '0 → killed');

  process.env.ONLINE_CHECKOUT_ENABLED = 'off';
  assert(onlineCheckoutKilledByEnv(), 'off → killed');

  process.env.ONLINE_CHECKOUT_ENABLED = 'no';
  assert(onlineCheckoutKilledByEnv(), 'no → killed');

  process.env.ONLINE_CHECKOUT_ENABLED = 'true';
  assert(!onlineCheckoutKilledByEnv(), 'true → not killed');

  assert(
    !memberOnlineCheckoutOffered({
      killedByEnv: false,
      dbEnabled: false,
      cashfreeConfigured: true,
    }),
    'DB off → not offered'
  );
  assert(
    !memberOnlineCheckoutOffered({
      killedByEnv: false,
      dbEnabled: true,
      cashfreeConfigured: false,
    }),
    'no Cashfree keys → not offered'
  );
} finally {
  if (prev === undefined) delete process.env.ONLINE_CHECKOUT_ENABLED;
  else process.env.ONLINE_CHECKOUT_ENABLED = prev;
}

console.log('check-online-checkout-kill: ok');
