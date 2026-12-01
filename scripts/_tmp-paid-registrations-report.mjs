/**
 * One-off reconciliation report for event registrations.
 * Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
 *
 * Buckets:
 * - paid_reconciled: confirmed (committee verified or fully paid) with approved remittance or online settle
 * - paid_not_reconciled: has pending remittance proof (or partial with proof) not yet approved
 * - payment_pending: unpaid / partial / awaiting verification without a settled confirmation
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'fs';

function loadEnv(path) {
  try {
    return Object.fromEntries(
      readFileSync(path, 'utf8')
        .split('\n')
        .filter((l) => l && !l.startsWith('#') && l.includes('='))
        .map((l) => {
          const i = l.indexOf('=');
          return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
        })
    );
  } catch {
    return {};
  }
}

const fileEnv = { ...loadEnv('.env.local'), ...loadEnv('.env') };
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || fileEnv.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || fileEnv.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key || key === '[SENSITIVE]') {
  console.error(
    JSON.stringify({
      ok: false,
      error: 'Missing SUPABASE_SERVICE_ROLE_KEY',
      hasUrl: Boolean(url),
      keyLen: (key || '').length,
    })
  );
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false } });

const METHOD_LABEL = {
  neft_rtgs: 'NEFT/RTGS',
  upi: 'UPI',
  cash_cheque: 'Cash/Cheque',
  class_representative: 'Class representative',
  foreign: 'Foreign',
};

const SELECT = [
  'id',
  'event_id',
  'phone_number',
  'number_of_guests',
  'total_cost_paise',
  'amount_paid_paise',
  'payment_status',
  'registration_code',
  'core_committee_manually_verified',
  'bank_reference',
  'razorpay_order_id',
  'created_at',
  'donation:donations!event_registrations_donation_id_fkey(id,amount_paise,payment_status)',
  'event_catalog(title)',
  'alumni_accounts(full_name,email,batch)',
].join(',');

function one(v) {
  if (!v) return null;
  return Array.isArray(v) ? v[0] || null : v;
}
function nn(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function computeLedger(input) {
  const feeBilled = nn(input.total_cost_paise);
  const feeRecorded = nn(input.amount_paid_paise);
  const feeDue = Math.max(0, feeBilled - feeRecorded);
  const donationStatus = input.donation?.payment_status ?? null;
  const donationAmount = nn(input.donation?.amount_paise);
  const donationBilled = donationStatus && donationStatus !== 'failed' ? donationAmount : 0;
  const donationDue = donationBilled > 0 && donationStatus !== 'paid' ? donationAmount : 0;
  const billed = feeBilled + donationBilled;
  const onlineDue = feeDue + donationDue;
  const cancelled = input.payment_status === 'cancelled';
  const committeeVerified = input.core_committee_manually_verified === true;
  const paidOnline = input.payment_status === 'paid' && onlineDue === 0;
  const confirmed = !cancelled && (committeeVerified || paidOnline || billed === 0);
  const duePaise = confirmed ? 0 : onlineDue;
  let state;
  if (cancelled) state = 'cancelled';
  else if (confirmed) state = 'confirmed';
  else if (duePaise > 0 && String(input.bank_reference || '').trim()) state = 'awaiting_verification';
  else if (feeRecorded > 0 || donationStatus === 'paid') state = 'partial';
  else state = 'unpaid';
  return {
    billedPaise: billed,
    settledPaise: confirmed ? billed : Math.max(0, billed - duePaise),
    duePaise,
    committeeVerified,
    confirmed,
    state,
    feeRecorded,
  };
}

function paymentNumberFromProof(p) {
  if (!p) return null;
  const utr = String(p.utr || '').trim();
  if (utr) return utr;
  const meta = p.remittance_meta;
  if (meta && typeof meta === 'object') {
    if (meta.reference) return String(meta.reference).trim() || null;
    if (meta.challan_number) return `Challan ${meta.challan_number}`;
  }
  return null;
}

let regs = [];
let from = 0;
const page = 1000;
while (true) {
  const { data, error } = await sb
    .from('event_registrations')
    .select(SELECT)
    .order('created_at', { ascending: false })
    .range(from, from + page - 1);
  if (error) {
    console.error(JSON.stringify({ ok: false, error: error.message }));
    process.exit(1);
  }
  regs = regs.concat(data || []);
  if (!data || data.length < page) break;
  from += page;
}

const regIds = regs.map((r) => r.id);
const proofs = [];
for (let i = 0; i < regIds.length; i += 200) {
  const chunk = regIds.slice(i, i + 200);
  if (!chunk.length) break;
  const { data, error } = await sb
    .from('offline_payment_proofs')
    .select(
      'id,registration_id,utr,status,amount_paise,remittance_method,payment_date,remittance_meta,created_at,admin_note'
    )
    .in('registration_id', chunk)
    .order('created_at', { ascending: false });
  if (error) {
    console.error(JSON.stringify({ ok: false, error: error.message }));
    process.exit(1);
  }
  proofs.push(...(data || []));
}

const proofsByReg = new Map();
for (const p of proofs) {
  const id = p.registration_id;
  if (!id) continue;
  if (!proofsByReg.has(id)) proofsByReg.set(id, []);
  proofsByReg.get(id).push(p);
}

function pickProof(list) {
  if (!list?.length) return null;
  return (
    list.find((p) => p.status === 'approved') ||
    list.find((p) => p.status === 'pending') ||
    list[0]
  );
}

const rows = [];
for (const r of regs) {
  if (r.payment_status === 'cancelled') continue;
  const account = one(r.alumni_accounts);
  const event = one(r.event_catalog);
  const donation = one(r.donation);
  const L = computeLedger({
    payment_status: r.payment_status,
    total_cost_paise: r.total_cost_paise,
    amount_paid_paise: r.amount_paid_paise,
    core_committee_manually_verified: r.core_committee_manually_verified,
    bank_reference: r.bank_reference,
    donation,
  });
  const plist = proofsByReg.get(r.id) || [];
  const proof = pickProof(plist);
  const hasApproved = plist.some((p) => p.status === 'approved');
  const hasPending = plist.some((p) => p.status === 'pending');
  const method = proof?.remittance_method
    ? METHOD_LABEL[proof.remittance_method] || proof.remittance_method
    : r.razorpay_order_id
      ? 'Online (Cashfree/Razorpay)'
      : null;
  const paymentNumber =
    paymentNumberFromProof(proof) ||
    (String(r.bank_reference || '').trim() || null) ||
    (r.razorpay_order_id ? String(r.razorpay_order_id) : null);

  let bucket;
  if (L.confirmed && (hasApproved || L.committeeVerified || r.payment_status === 'paid')) {
    // Reconciled = committee settled or gateway paid with no open remittance pending
    if (hasPending && !hasApproved && !L.committeeVerified && r.payment_status !== 'paid') {
      bucket = 'paid_not_reconciled';
    } else if (hasPending && !L.committeeVerified && !hasApproved) {
      bucket = 'paid_not_reconciled';
    } else {
      bucket = 'paid_reconciled';
    }
  } else if (hasPending || L.state === 'awaiting_verification') {
    bucket = 'paid_not_reconciled';
  } else if (L.confirmed && L.billedPaise === 0) {
    bucket = 'paid_reconciled'; // free / zero due
  } else {
    bucket = 'payment_pending';
  }

  // Refine: member submitted proof but not approved yet → not reconciled
  if (hasPending && !hasApproved && !L.committeeVerified) {
    bucket = L.feeRecorded > 0 || L.state === 'awaiting_verification' || L.confirmed
      ? 'paid_not_reconciled'
      : 'paid_not_reconciled';
  }
  // Fully paid online / committee verified without pending proof → reconciled
  if (
    (r.payment_status === 'paid' || L.committeeVerified) &&
    !hasPending &&
    L.confirmed
  ) {
    bucket = 'paid_reconciled';
  }
  // No money movement and no proof → pending
  if (
    !L.confirmed &&
    !hasPending &&
    L.state !== 'awaiting_verification' &&
    L.feeRecorded === 0 &&
    !(donation && donation.payment_status === 'paid')
  ) {
    bucket = 'payment_pending';
  }

  rows.push({
    bucket,
    name: account?.full_name || '—',
    email: account?.email || '—',
    batch: account?.batch ?? null,
    phone: r.phone_number,
    event: event?.title || 'Event',
    registration_number: r.registration_code || null,
    payment_method: method,
    payment_number: paymentNumber,
    proof_status: proof?.status || null,
    payment_status: r.payment_status,
    ledger_state: L.state,
    committee_verified: L.committeeVerified,
    billed_inr: L.billedPaise / 100,
    settled_inr: L.settledPaise / 100,
    due_inr: L.duePaise / 100,
    payment_date: proof?.payment_date || null,
    created_at: r.created_at,
    registration_id: r.id,
  });
}

const byBucket = {
  paid_reconciled: rows.filter((r) => r.bucket === 'paid_reconciled'),
  paid_not_reconciled: rows.filter((r) => r.bucket === 'paid_not_reconciled'),
  payment_pending: rows.filter((r) => r.bucket === 'payment_pending'),
};

function sortRows(list) {
  return list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

const out = {
  ok: true,
  generated_at: new Date().toISOString(),
  counts: {
    paid_reconciled: byBucket.paid_reconciled.length,
    paid_not_reconciled: byBucket.paid_not_reconciled.length,
    payment_pending: byBucket.payment_pending.length,
    total: rows.length,
  },
  totals_inr: {
    paid_reconciled_settled: Math.round(
      byBucket.paid_reconciled.reduce((s, r) => s + r.settled_inr, 0) * 100
    ) / 100,
    paid_not_reconciled_billed: Math.round(
      byBucket.paid_not_reconciled.reduce((s, r) => s + r.billed_inr, 0) * 100
    ) / 100,
    payment_pending_due: Math.round(
      byBucket.payment_pending.reduce((s, r) => s + r.due_inr, 0) * 100
    ) / 100,
  },
  paid_reconciled: sortRows(byBucket.paid_reconciled),
  paid_not_reconciled: sortRows(byBucket.paid_not_reconciled),
  payment_pending: sortRows(byBucket.payment_pending),
};

const outPath = '/tmp/payment-reconciliation-report.json';
writeFileSync(outPath, JSON.stringify(out, null, 2));

// CSV for spreadsheet use
const csvHeader = [
  'Status',
  'Name',
  'Email',
  'Batch',
  'Phone',
  'Event',
  'Registration number',
  'Payment method (UPI/NEFT/RTGS)',
  'Payment number',
  'Proof status',
  'Billed INR',
  'Settled INR',
  'Due INR',
  'Payment date',
  'Created at',
].join(',');

function csvEsc(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const statusLabel = {
  paid_reconciled: 'Paid reconciled',
  paid_not_reconciled: 'Paid not reconciled',
  payment_pending: 'Payment pending',
};

const csvLines = [csvHeader];
for (const bucket of ['paid_reconciled', 'paid_not_reconciled', 'payment_pending']) {
  for (const r of out[bucket]) {
    csvLines.push(
      [
        statusLabel[bucket],
        r.name,
        r.email,
        r.batch,
        r.phone,
        r.event,
        r.registration_number,
        r.payment_method,
        r.payment_number,
        r.proof_status,
        r.billed_inr,
        r.settled_inr,
        r.due_inr,
        r.payment_date,
        r.created_at,
      ]
        .map(csvEsc)
        .join(',')
    );
  }
}
const csvPath = '/tmp/payment-reconciliation-report.csv';
writeFileSync(csvPath, csvLines.join('\n'));

console.log(
  JSON.stringify({
    ok: true,
    outPath,
    csvPath,
    counts: out.counts,
    totals_inr: out.totals_inr,
  })
);
