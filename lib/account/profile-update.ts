import { isKnownCountry } from '../countries.ts';
import { phoneValidationError, toE164 } from '../phone.ts';
import {
  formatLocation,
  isValidBatch,
  isValidSection,
  type PackedProfile,
} from '../registration/registration-fields.ts';

const NAME_VALID = /^[\p{L} ]+$/u;

export type AlumniProfilePatch = {
  full_name: string;
  last_name: string;
  batch: number;
  section: string;
  phone_number: string;
  current_location: string;
  profession: string;
  profile_visibility: boolean;
};

export type BuildAlumniProfilePatchResult =
  | { ok: true; patch: AlumniProfilePatch; pack: Pick<PackedProfile, 'section' | 'lastName'> }
  | { ok: false; error: string };

function cleanName(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[^\p{L} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Validate self-service profile body into an alumni_accounts update patch. */
export function buildAlumniProfilePatch(body: Record<string, unknown>): BuildAlumniProfilePatchResult {
  const full_name = cleanName(body.full_name);
  if (!full_name || !NAME_VALID.test(full_name)) {
    return { ok: false, error: 'Enter a valid full name (letters and spaces only)' };
  }

  const last_name = cleanName(body.last_name);
  if (last_name && !NAME_VALID.test(last_name)) {
    return { ok: false, error: 'Enter a valid last name (letters and spaces only)' };
  }

  const batchRaw = body.batch != null && body.batch !== '' ? Number(body.batch) : NaN;
  if (!isValidBatch(batchRaw)) {
    return { ok: false, error: 'Choose a valid batch year' };
  }

  const section = String(body.section || '').trim();
  if (!isValidSection(section)) {
    return { ok: false, error: 'Choose a valid section' };
  }

  const phone_isd = String(body.phone_isd || '').trim();
  const phone_national = String(body.phone_national || '').trim();
  const phoneErr = phoneValidationError(phone_isd, phone_national);
  if (phoneErr) return { ok: false, error: phoneErr };
  const phone_number = toE164(phone_isd, phone_national);
  if (!phone_number) return { ok: false, error: 'Enter a valid phone number' };

  const city = String(body.city || '').trim();
  const country = String(body.country || '').trim();
  if (!city || !country) {
    return { ok: false, error: 'Enter both city and country for your location' };
  }
  if (!isKnownCountry(country)) {
    return { ok: false, error: 'Choose a country from the list' };
  }
  const current_location = formatLocation(city, country);
  if (!current_location) {
    return { ok: false, error: 'Enter both city and country for your location' };
  }

  const profession = String(body.profession || '')
    .trim()
    .slice(0, 120);

  const visibilityRaw = body.profile_visibility;
  const profile_visibility =
    visibilityRaw === true ||
    visibilityRaw === 'true' ||
    visibilityRaw === 1 ||
    visibilityRaw === '1';

  return {
    ok: true,
    patch: {
      full_name,
      last_name,
      batch: batchRaw,
      section,
      phone_number,
      current_location,
      profession,
      profile_visibility,
    },
    pack: { section, lastName: last_name },
  };
}
