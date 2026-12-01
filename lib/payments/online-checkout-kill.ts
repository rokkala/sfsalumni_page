/**
 * Vercel env kill — set ONLINE_CHECKOUT_ENABLED=false to take Cashfree Pay online
 * down without deleting code. Bank / UPI offline paths stay available.
 */
export function onlineCheckoutKilledByEnv(): boolean {
  const v = String(process.env.ONLINE_CHECKOUT_ENABLED ?? '')
    .trim()
    .toLowerCase();
  return v === '0' || v === 'false' || v === 'off' || v === 'no';
}

/** Pure gate used by memberOnlineCheckoutAvailable and checks. */
export function memberOnlineCheckoutOffered(input: {
  killedByEnv: boolean;
  dbEnabled: boolean;
  cashfreeConfigured: boolean;
}): boolean {
  if (input.killedByEnv) return false;
  return input.dbEnabled && input.cashfreeConfigured;
}
