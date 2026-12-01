'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import MemberGate from '@/components/member-gate';
import PortalShell from '@/components/portal-shell';
import SearchableSelect from '@/components/searchable-select';
import { COUNTRY_CALLING_CODES, phoneInputHint } from '@/lib/phone';
import { SECTIONS } from '@/lib/registration/registration-fields';
import { BATCH_OPTIONS, COUNTRY_OPTIONS } from '@/lib/registration/types';

const INPUT =
  'w-full px-4 py-3.5 rounded-lg border border-outline-variant text-body-sm bg-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-50';
const LABEL = 'text-label-md text-primary mb-2 uppercase tracking-wider block';

type ProfileForm = {
  email: string;
  full_name: string;
  last_name: string;
  batch: string;
  section: string;
  phone_isd: string;
  phone_national: string;
  city: string;
  country: string;
  profession: string;
  profile_visibility: boolean;
};

const EMPTY: ProfileForm = {
  email: '',
  full_name: '',
  last_name: '',
  batch: '',
  section: '',
  phone_isd: '+91',
  phone_national: '',
  city: '',
  country: '',
  profession: '',
  profile_visibility: true,
};

export default function EditProfilePage() {
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/account/profile', { cache: 'no-store' });
        const payload = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setError(payload.error || 'Could not load profile');
          return;
        }
        const p = payload.profile || {};
        setForm({
          email: String(p.email || ''),
          full_name: String(p.full_name || ''),
          last_name: String(p.last_name || ''),
          batch: p.batch != null ? String(p.batch) : '',
          section: String(p.section || ''),
          phone_isd: String(p.phone_isd || '+91'),
          phone_national: String(p.phone_national || ''),
          city: String(p.city || ''),
          country: String(p.country || ''),
          profession: String(p.profession || ''),
          profile_visibility: p.profile_visibility !== false,
        });
      } catch {
        if (active) setError('Could not load profile');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function setField<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setOk('');
    try {
      const res = await fetch('/api/account/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          full_name: form.full_name,
          last_name: form.last_name,
          batch: form.batch ? Number(form.batch) : null,
          section: form.section,
          phone_isd: form.phone_isd,
          phone_national: form.phone_national,
          city: form.city,
          country: form.country,
          profession: form.profession,
          profile_visibility: form.profile_visibility,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || 'Could not update profile');
        return;
      }
      if (payload.profile) {
        const p = payload.profile;
        setForm({
          email: String(p.email || form.email),
          full_name: String(p.full_name || ''),
          last_name: String(p.last_name || ''),
          batch: p.batch != null ? String(p.batch) : '',
          section: String(p.section || ''),
          phone_isd: String(p.phone_isd || '+91'),
          phone_national: String(p.phone_national || ''),
          city: String(p.city || ''),
          country: String(p.country || ''),
          profession: String(p.profession || ''),
          profile_visibility: p.profile_visibility !== false,
        });
      }
      setOk('Profile updated.');
    } catch {
      setError('Could not update profile');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PortalShell title="Edit profile" intro="Update your alumni details. Email stays locked.">
      <MemberGate>
        {loading ? (
          <p className="text-body-sm text-on-surface-variant">Loading…</p>
        ) : (
          <form
            onSubmit={onSubmit}
            className="max-w-lg rounded-2xl border border-outline-variant bg-surface-paper p-6 space-y-4"
            noValidate
          >
            <div>
              <label className={LABEL} htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={form.email}
                readOnly
                disabled
                className={INPUT}
                autoComplete="email"
              />
              <p className="mt-1 text-label-sm text-on-surface-variant">Login email cannot be changed here.</p>
            </div>

            <div>
              <label className={LABEL} htmlFor="full_name">
                Full name
              </label>
              <input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setField('full_name', e.target.value)}
                required
                disabled={busy}
                className={INPUT}
                autoComplete="name"
              />
            </div>

            <div>
              <label className={LABEL} htmlFor="last_name">
                Last name
              </label>
              <input
                id="last_name"
                value={form.last_name}
                onChange={(e) => setField('last_name', e.target.value)}
                disabled={busy}
                className={INPUT}
                autoComplete="family-name"
              />
            </div>

            <div>
              <span className={LABEL}>Batch year</span>
              <SearchableSelect
                options={BATCH_OPTIONS}
                value={form.batch}
                onChange={(v) => setField('batch', v)}
                placeholder="Type to search batch year…"
                emptyLabel="No matching batch year"
                disabled={busy}
              />
            </div>

            <div>
              <label className={LABEL} htmlFor="section">
                Section
              </label>
              <select
                id="section"
                value={form.section}
                onChange={(e) => setField('section', e.target.value)}
                required
                disabled={busy}
                className={INPUT}
              >
                <option value="">Select section</option>
                {SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className={LABEL}>Phone</span>
              <div className="flex gap-2">
                <select
                  aria-label="Country calling code"
                  value={form.phone_isd}
                  onChange={(e) => setField('phone_isd', e.target.value)}
                  disabled={busy}
                  className={`${INPUT} max-w-[10.5rem]`}
                >
                  {COUNTRY_CALLING_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Phone number"
                  value={form.phone_national}
                  onChange={(e) => setField('phone_national', e.target.value)}
                  required
                  disabled={busy}
                  className={INPUT}
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder={phoneInputHint(form.phone_isd)}
                />
              </div>
            </div>

            <div>
              <label className={LABEL} htmlFor="city">
                City
              </label>
              <input
                id="city"
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
                required
                disabled={busy}
                className={INPUT}
                autoComplete="address-level2"
              />
            </div>

            <div>
              <span className={LABEL}>Country</span>
              <SearchableSelect
                options={COUNTRY_OPTIONS}
                value={form.country}
                onChange={(v) => setField('country', v)}
                placeholder="Type to search country…"
                emptyLabel="No matching country"
                disabled={busy}
              />
            </div>

            <div>
              <label className={LABEL} htmlFor="profession">
                Profession
              </label>
              <input
                id="profession"
                value={form.profession}
                onChange={(e) => setField('profession', e.target.value)}
                disabled={busy}
                className={INPUT}
                maxLength={120}
                autoComplete="organization-title"
              />
            </div>

            <label className="flex items-start gap-3 text-body-sm text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={form.profile_visibility}
                onChange={(e) => setField('profile_visibility', e.target.checked)}
                disabled={busy}
                className="mt-1 w-4 h-4 accent-primary"
              />
              <span>Show my profile in the alumni directory</span>
            </label>

            {error && (
              <p className="p-3 rounded-lg bg-error-container text-error text-body-sm" role="alert">
                {error}
              </p>
            )}
            {ok && (
              <p className="p-3 rounded-lg bg-secondary-container text-on-secondary-fixed text-body-sm">
                {ok}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-lg bg-primary text-on-primary text-label-md font-bold uppercase tracking-wider disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        )}
        <Link href="/member" className="inline-block mt-4 text-primary font-bold underline underline-offset-2">
          Back to home
        </Link>
      </MemberGate>
    </PortalShell>
  );
}
