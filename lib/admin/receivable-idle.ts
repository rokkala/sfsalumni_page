/** Never-started unpaid: no settle, proof, bank ref, or Cashfree — not a receivable yet. */
export function isIdleUnpaidReceivableLine(line: {
  payment_status: string;
  settled_paise: number;
  proof_id: string | null;
  bank_reference: string | null;
  cashfree_order_id: string | null;
}): boolean {
  if (line.payment_status === 'paid' || line.payment_status === 'partial') return false;
  if (line.settled_paise > 0) return false;
  if (line.proof_id) return false;
  if (line.bank_reference) return false;
  if (line.cashfree_order_id) return false;
  return true;
}
