/** Visibility for registration pay CTAs (Save is separate). */

export type RegistrationPayActionInput = {
  onlineCheckoutEnabled: boolean;
  hasSavedReg: boolean;
  hasBankAccount: boolean;
  hasUpi: boolean;
  amountDuePaise: number;
  pendingProof: boolean;
  formDirty: boolean;
  /** @deprecated Prefer pendingProof for pay gating — preview QR also sets "verification". */
  verificationPending: boolean;
  saving: boolean;
  payingOnline: boolean;
  payPreparing: boolean;
};

export type RegistrationPayActionFlags = {
  showPayOnline: boolean;
  showPayUpi: boolean;
  showOfflinePay: boolean;
  payOnlineDisabled: boolean;
  offlinePayDisabled: boolean;
};

/**
 * Gate pay CTAs on amount due / pending proof — not on passState alone.
 * A preview registration code sets verificationPending without a proof; members
 * must still see UPI / alternative (and Pay online when enabled) after save.
 */
export function registrationPayActionFlags(
  input: RegistrationPayActionInput
): RegistrationPayActionFlags {
  // Proof on file + clean form → open modal to view it. Else pay when money is due
  // (allow incremental pay when proof is pending but the form changed).
  const due =
    (input.pendingProof && !input.formDirty) ||
    (input.amountDuePaise > 0 && (!input.pendingProof || input.formDirty));

  const showOfflinePay =
    input.hasBankAccount && input.hasSavedReg && !input.saving && due;

  const showPayUpi =
    showOfflinePay &&
    input.hasUpi &&
    (input.amountDuePaise > 0 || !input.pendingProof);

  const showPayOnline =
    input.onlineCheckoutEnabled &&
    input.hasSavedReg &&
    !input.saving &&
    input.amountDuePaise > 0 &&
    (!input.pendingProof || input.formDirty);

  return {
    showPayOnline,
    showPayUpi,
    showOfflinePay,
    payOnlineDisabled: input.payingOnline || input.payPreparing,
    offlinePayDisabled: input.payingOnline || input.payPreparing,
  };
}
