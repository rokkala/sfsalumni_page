import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/request';
import { buildAlumniProfilePatch } from '@/lib/account/profile-update';
import { splitE164 } from '@/lib/phone';
import {
  mergeProfilePack,
  parseLocation,
  readPackedProfile,
} from '@/lib/registration/registration-fields';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

type ProfileRow = {
  email: string;
  full_name: string;
  last_name: string | null;
  phone_number: string | null;
  batch: number | null;
  section: string | null;
  current_location: string | null;
  profession: string | null;
  profile_visibility: boolean | null;
  bio: string | null;
};

async function loadProfileRow(accountId: string): Promise<ProfileRow | null> {
  const admin = createAdminClient();
  const selects = [
    'email,full_name,last_name,phone_number,batch,section,current_location,profession,profile_visibility,bio',
    'email,full_name,phone_number,batch,current_location,profession,profile_visibility,bio',
    'email,full_name,phone_number,batch,current_location,bio',
  ];
  for (const select of selects) {
    const { data, error } = await admin
      .from('alumni_accounts')
      .select(select)
      .eq('id', accountId)
      .maybeSingle();
    if (!error && data) return data as unknown as ProfileRow;
  }
  return null;
}

function profileResponse(row: ProfileRow) {
  const packed = readPackedProfile(row.bio);
  const lastName =
    row.last_name != null && String(row.last_name).trim()
      ? String(row.last_name).trim()
      : packed?.lastName || '';
  const section =
    row.section != null && String(row.section).trim()
      ? String(row.section).trim()
      : packed?.section || '';
  const phone = splitE164(String(row.phone_number || ''));
  const location = parseLocation(String(row.current_location || ''));
  return {
    email: String(row.email || ''),
    full_name: String(row.full_name || ''),
    last_name: lastName,
    batch: typeof row.batch === 'number' ? row.batch : row.batch != null ? Number(row.batch) || null : null,
    section,
    phone_isd: phone.isd || '+91',
    phone_national: phone.national || '',
    city: location.city,
    country: location.country,
    profession: row.profession != null ? String(row.profession) : '',
    profile_visibility: row.profile_visibility !== false,
  };
}

/** Signed-in alumni: read own editable profile fields. */
export async function GET() {
  try {
    const me = await getCurrentAccount();
    if (!me) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

    const row = await loadProfileRow(me.id);
    if (!row) return NextResponse.json({ error: 'Could not load profile' }, { status: 500 });

    return NextResponse.json({ profile: profileResponse(row) });
  } catch (err) {
    console.error('account profile GET', err);
    return NextResponse.json({ error: 'Could not load profile' }, { status: 500 });
  }
}

/** Signed-in alumni: update own profile (email locked). */
export async function PATCH(request: Request) {
  try {
    const me = await getCurrentAccount();
    if (!me) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const built = buildAlumniProfilePatch(body);
    if (!built.ok) return NextResponse.json({ error: built.error }, { status: 400 });

    const admin = createAdminClient();
    const { error: updErr } = await admin
      .from('alumni_accounts')
      .update(built.patch)
      .eq('id', me.id);

    if (updErr) {
      // ponytail: some environments lack last_name/section columns — retry core + bio pack.
      console.error('account profile PATCH columns', updErr.message);
      const { last_name: _ln, section: _sec, ...core } = built.patch;
      const { data: currentBio } = await admin
        .from('alumni_accounts')
        .select('bio')
        .eq('id', me.id)
        .maybeSingle();
      const { error: coreErr } = await admin
        .from('alumni_accounts')
        .update({
          ...core,
          bio: mergeProfilePack(currentBio?.bio, built.pack),
        })
        .eq('id', me.id);
      if (coreErr) {
        console.error('account profile PATCH core', coreErr);
        return NextResponse.json({ error: 'Could not update profile' }, { status: 500 });
      }
    } else {
      const { data: currentBio } = await admin
        .from('alumni_accounts')
        .select('bio')
        .eq('id', me.id)
        .maybeSingle();
      const { error: packErr } = await admin
        .from('alumni_accounts')
        .update({ bio: mergeProfilePack(currentBio?.bio, built.pack) })
        .eq('id', me.id);
      if (packErr) console.error('account profile bio pack', packErr);
    }

    const row = await loadProfileRow(me.id);
    if (!row) return NextResponse.json({ ok: true });

    return NextResponse.json({ ok: true, profile: profileResponse(row) });
  } catch (err) {
    console.error('account profile PATCH', err);
    return NextResponse.json({ error: 'Could not update profile' }, { status: 500 });
  }
}
