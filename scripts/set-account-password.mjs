/**
 * Set password_hash for one alumni_accounts row (server-only).
 * Usage:
 *   SET_ACCOUNT_PASSWORD='…' node scripts/set-account-password.mjs user@example.com
 * Requires NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local
 */
import { readFileSync, existsSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv() {
  const envPath = path.join(root, '.env.local');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    if (!process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

loadEnv();

const email = String(process.argv[2] || '').trim().toLowerCase();
const plain = String(process.env.SET_ACCOUNT_PASSWORD || '').trim();

if (!email || !plain) {
  console.error('Usage: SET_ACCOUNT_PASSWORD=… node scripts/set-account-password.mjs <email>');
  process.exit(1);
}
if (plain.length < 8) {
  console.error('Password must be at least 8 characters');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });
const password_hash = await bcrypt.hash(plain, 10);

const { data, error } = await admin
  .from('alumni_accounts')
  .update({ password_hash })
  .eq('email', email)
  .select('id,email,full_name,role')
  .maybeSingle();

if (error) {
  console.error('Update failed:', error.message);
  process.exit(1);
}
if (!data) {
  console.error('No account for email:', email);
  process.exit(1);
}

console.log(`Password updated for ${data.full_name} (${data.email}, role=${data.role})`);