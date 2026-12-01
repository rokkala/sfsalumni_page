/**
 * Signed-in timing for /api/registration/venue-passes on deployed site.
 *
 *   WALKTHROUGH_ALUMNI_USER=… WALKTHROUGH_ALUMNI_PASS=… \
 *   node scripts/smoke-venue-pass-prod.mjs
 *
 * Optional: SMOKE_BASE=https://www.sfsalumnis.com
 */
import { writeFileSync, unlinkSync } from 'fs';
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const BASE = (process.env.SMOKE_BASE || 'https://www.sfsalumnis.com').replace(/\/$/, '');
const user = String(process.env.WALKTHROUGH_ALUMNI_USER || process.env.SMOKE_ALUMNI_USER || '').trim();
const pass = String(process.env.WALKTHROUGH_ALUMNI_PASS || process.env.SMOKE_ALUMNI_PASS || '').trim();
const cookieJar = path.join(path.dirname(fileURLToPath(import.meta.url)), '.venue-pass-smoke-cookies.txt');

function curl(args) {
  const r = spawnSync('curl', ['-sS', ...args], { encoding: 'utf8', maxBuffer: 4_000_000 });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || 'curl failed');
  return r.stdout;
}

function curlTimed(url, extra = []) {
  const out = curl([
    '-o',
    '/dev/null',
    '-w',
    '%{http_code}\t%{time_total}',
    ...extra,
    url,
  ]);
  const [code, sec] = out.trim().split('\t');
  return { code: Number(code), sec: Number(sec) };
}

function curlJson(url, extra = []) {
  const out = curl([...extra, url]);
  return JSON.parse(out);
}

if (!user || !pass) {
  console.error('Set WALKTHROUGH_ALUMNI_USER and WALKTHROUGH_ALUMNI_PASS (or SMOKE_ALUMNI_*).');
  process.exit(1);
}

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
  console.log('BASE:', BASE);
  console.log('Login: ok');

  const jar = ['-b', cookieJar, '-c', cookieJar];

  const me = curlJson(`${BASE}/api/auth/me`, jar);
  console.log('auth/me:', me.email || me.id, 'role=', me.role);

  const runs = 5;
  const times = [];
  let sample = null;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const body = curlJson(`${BASE}/api/registration/venue-passes`, jar);
    times.push(performance.now() - t0);
    if (i === 0) sample = body;
  }

  const passCount = Array.isArray(sample?.passes) ? sample.passes.length : 0;
  console.log('venue-passes: passes=', passCount, 'hideVenuePass=', Boolean(sample?.hideVenuePass));
  if (passCount > 0) {
    const first = sample.passes[0];
    console.log(
      'first pass:',
      first.eventTitle,
      'state=',
      first.registration?.pass_state,
      'code=',
      first.registration?.registration_code ? 'yes' : 'no'
    );
  }

  const authTimes = [];
  for (let i = 0; i < 3; i++) {
    const { sec } = curlTimed(`${BASE}/api/auth/me`, jar);
    authTimes.push(sec * 1000);
  }

  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  console.log(`venue-passes (signed-in JSON) ms: avg=${avg(times).toFixed(0)} min=${Math.min(...times).toFixed(0)} max=${Math.max(...times).toFixed(0)}`);
  console.log(`auth/me (cookie) ms: avg=${avg(authTimes).toFixed(0)}`);

  const { sec: parallelMe } = curlTimed(`${BASE}/api/auth/me`, jar);
  const { sec: parallelPass } = curlTimed(`${BASE}/api/registration/venue-passes`, jar);
  console.log(`sequential curl: me=${(parallelMe * 1000).toFixed(0)}ms pass=${(parallelPass * 1000).toFixed(0)}ms (prefetch overlap is client-only)`);

  const anon = curlTimed(`${BASE}/api/registration/venue-passes`);
  console.log(`venue-passes (no cookie): HTTP ${anon.code} ${(anon.sec * 1000).toFixed(0)}ms`);
} finally {
  try {
    unlinkSync(cookieJar);
  } catch {
    /* ok */
  }
}