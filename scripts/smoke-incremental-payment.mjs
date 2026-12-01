/**
 * Signed-in smoke: registration API + incremental due math (+1 guest).
 *
 *   WALKTHROUGH_ALUMNI_USER=… WALKTHROUGH_ALUMNI_PASS=… \
 *   node scripts/smoke-incremental-payment.mjs
 *
 * Optional:
 *   SMOKE_BASE=https://www.sfsalumnis.com
 *   SMOKE_EVENT_ID=<uuid>   (default: first venue pass)
 *   SMOKE_EXPECT_INCREMENTAL=1  fail if account cannot simulate in-flight fee
 */
import { spawnSync } from 'child_process';
import { writeFileSync, unlinkSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EVENT_FEE_PER_PERSON_PAISE, getEventCostBreakdown } from '../lib/registration/registration.ts';

const BASE = (process.env.SMOKE_BASE || 'https://www.sfsalumnis.com').replace(/\/$/, '');
const user = String(process.env.WALKTHROUGH_ALUMNI_USER || process.env.SMOKE_ALUMNI_USER || '').trim();
const pass = String(process.env.WALKTHROUGH_ALUMNI_PASS || process.env.SMOKE_ALUMNI_PASS || '').trim();
const expectIncremental = process.env.SMOKE_EXPECT_INCREMENTAL === '1';
const cookieJar = path.join(path.dirname(fileURLToPath(import.meta.url)), '.incremental-payment-smoke-cookies.txt');

function curl(args) {
  const r = spawnSync('curl', ['-sS', ...args], { encoding: 'utf8', maxBuffer: 4_000_000 });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || 'curl failed');
  return r.stdout;
}

function curlJson(url, jar = []) {
  return JSON.parse(curl([...jar, url]));
}

function savedFeeInFlight(reg) {
  const feeTotal = Math.max(0, Number(reg.total_cost_paise) || 0);
  const feeDue = Math.max(0, Number(reg.fee_due_paise) || 0);
  const totalDue = Math.max(0, Number(reg.total_due_paise) || 0);
  const status = String(reg.payment_status || '');
  const passState = String(reg.pass_state || '');
  const pendingProof = reg.pending_offline_proof;
  return (
    Boolean(pendingProof) ||
    passState === 'pending_verification' ||
    Math.max(0, Number(reg.amount_paid_paise) || 0) > 0 ||
    (feeTotal > 0 && feeDue === 0 && totalDue === 0 && status !== 'paid')
  );
}

function proofAmountPaise(reg) {
  const raw = reg.pending_offline_proof;
  const p = raw && typeof raw === 'object' ? Math.max(0, Number(raw.amount_paise) || 0) : 0;
  if (p > 0) return p;
  if (!savedFeeInFlight(reg)) return 0;
  const donationPending =
    reg.donation_payment_status !== 'paid' && reg.donation_payment_status !== 'failed';
  const donation = donationPending ? Math.max(0, Number(reg.intended_donation_paise) || 0) : 0;
  return Math.max(0, Number(reg.total_cost_paise) || 0) + donation;
}

function previewDueAfterOneGuest(reg, batch) {
  const savedGuests = Math.max(0, Math.floor(Number(reg.number_of_guests) || 0));
  const attending = reg.attending === true;
  const lunch = reg.lunch !== false;
  const savedFee = Math.max(0, Number(reg.total_cost_paise) || 0);
  const savedPaid = Math.max(0, Number(reg.amount_paid_paise) || 0);
  const proof = proofAmountPaise(reg);
  const inFlight = savedFeeInFlight(reg);

  const previewFee = getEventCostBreakdown({
    attending,
    alumnusEats: attending && lunch,
    batch: batch ?? null,
    guestCount: Math.min(9, savedGuests + 1),
    guestsEating: Math.min(9, savedGuests + 1),
  }).totalCost;

  let covered = savedPaid;
  if (inFlight) {
    if (proof > 0) {
      const donation = Math.max(0, Number(reg.intended_donation_paise) || 0);
      const donationPending =
        reg.donation_payment_status !== 'paid' && reg.donation_payment_status !== 'failed';
      const feePart = donationPending && donation > 0 ? Math.max(0, proof - donation) : proof;
      covered = Math.max(covered, feePart);
    } else if (savedPaid > 0) {
      covered = Math.max(covered, savedPaid);
    } else {
      covered = Math.max(covered, savedFee);
    }
  }

  return Math.max(0, previewFee - covered);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

if (!user || !pass) {
  console.error('Set WALKTHROUGH_ALUMNI_USER and WALKTHROUGH_ALUMNI_PASS (or SMOKE_ALUMNI_*).');
  process.exit(1);
}

const unit = spawnSync(
  'node',
  ['--experimental-strip-types', 'scripts/check-incremental-preview.mjs'],
  { cwd: path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), encoding: 'utf8' }
);
if (unit.status !== 0) {
  console.error(unit.stdout || unit.stderr);
  process.exit(unit.status || 1);
}
console.log(unit.stdout.trim());

try {
  writeFileSync(cookieJar, '');
  const loginBody = JSON.stringify({ username: user, password: pass });
  const login = spawnSync(
    'curl',
    [
      '-sS',
      '-c',
      cookieJar,
      '-b',
      cookieJar,
      '-H',
      'Content-Type: application/json',
      '-d',
      loginBody,
      '-w',
      '\n%{http_code}',
      `${BASE}/api/auth/login`,
    ],
    { encoding: 'utf8' }
  );
  const loginLines = login.stdout.trimEnd().split('\n');
  const loginCode = Number(loginLines.pop());
  if (loginCode !== 200) {
    console.error('Login failed HTTP', loginCode, loginLines.join('\n'));
    process.exit(1);
  }

  const jar = ['-b', cookieJar, '-c', cookieJar];
  const me = curlJson(`${BASE}/api/auth/me`, jar);
  console.log('BASE:', BASE);
  console.log('Login:', me.email || me.id);

  const eventIdEnv = String(process.env.SMOKE_EVENT_ID || '').trim();
  let eventId = eventIdEnv;
  if (!eventId) {
    const passes = curlJson(`${BASE}/api/registration/venue-passes`, jar);
    const list = Array.isArray(passes.passes) ? passes.passes : [];
    if (!list.length) {
      console.error('No venue passes / open registration for this account.');
      process.exit(1);
    }
    eventId = String(list[0].eventId);
  }

  const payload = curlJson(
    `${BASE}/api/registration/event?eventId=${encodeURIComponent(eventId)}`,
    jar
  );
  const reg = payload.registration;
  if (!reg) {
    console.error('No registration on event', eventId);
    process.exit(1);
  }

  const serverDue = Math.max(0, Number(reg.total_due_paise) || 0);
  const previewIncrement = previewDueAfterOneGuest(reg, me.batch);
  const inFlight = savedFeeInFlight(reg);
  const guests = Number(reg.number_of_guests) || 0;

  console.log('eventId:', eventId);
  console.log('saved guests:', guests, 'fee total paise:', reg.total_cost_paise);
  console.log('fee due paise:', reg.fee_due_paise, 'total due paise:', serverDue);
  console.log('pass_state:', reg.pass_state, 'pending_proof:', Boolean(reg.pending_offline_proof));
  console.log('in-flight fee:', inFlight);
  console.log('preview due if +1 guest (paise):', previewIncrement);

  if (inFlight) {
    assert(
      previewIncrement === EVENT_FEE_PER_PERSON_PAISE,
      `expected +1 guest due ${EVENT_FEE_PER_PERSON_PAISE}, got ${previewIncrement}`
    );
    console.log('OK incremental due (+1 guest) with payment in flight');
  } else if (expectIncremental) {
    throw new Error(
      'SMOKE_EXPECT_INCREMENTAL=1 but this account has no in-flight fee (proof/partial/pending pass).'
    );
  } else {
    console.log('SKIP live incremental assertion (no payment in flight on this account).');
    if (guests >= 9) {
      console.log('SKIP: already at max guests.');
    } else {
      const unpaidPreview = previewDueAfterOneGuest(
        { ...reg, amount_paid_paise: 0, pending_offline_proof: null, pass_state: 'payment_required' },
        me.batch
      );
      console.log('control unpaid +1 guest due paise:', unpaidPreview);
    }
  }

  console.log('OK smoke incremental payment (API)');
} finally {
  try {
    unlinkSync(cookieJar);
  } catch {
    /* ok */
  }
}