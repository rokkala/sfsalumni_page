import { buildAlumniProfilePatch } from '../lib/account/profile-update.ts';

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL', msg);
    process.exit(1);
  }
}

const base = {
  full_name: 'Ada Lovelace',
  last_name: 'Lovelace',
  batch: 1995,
  section: 'A',
  phone_isd: '+91',
  phone_national: '9876543210',
  city: 'Hyderabad',
  country: 'India',
  profession: 'Engineer',
  profile_visibility: true,
};

{
  const r = buildAlumniProfilePatch(base);
  assert(r.ok === true, 'valid payload ok');
  assert(r.patch.full_name === 'Ada Lovelace', 'full_name');
  assert(r.patch.last_name === 'Lovelace', 'last_name');
  assert(r.patch.batch === 1995, 'batch');
  assert(r.patch.section === 'A', 'section');
  assert(r.patch.phone_number === '+919876543210', 'phone e164');
  assert(r.patch.current_location === 'Hyderabad, India', 'location');
  assert(r.patch.profession === 'Engineer', 'profession');
  assert(r.patch.profile_visibility === true, 'visibility');
  assert(r.pack?.section === 'A' && r.pack?.lastName === 'Lovelace', 'bio pack');
}

{
  const r = buildAlumniProfilePatch({ ...base, full_name: '' });
  assert(r.ok === false && /name/i.test(r.error), 'empty name rejected');
}

{
  const r = buildAlumniProfilePatch({ ...base, batch: 1800 });
  assert(r.ok === false && /batch/i.test(r.error), 'bad batch rejected');
}

{
  const r = buildAlumniProfilePatch({ ...base, section: 'Z' });
  assert(r.ok === false && /section/i.test(r.error), 'bad section rejected');
}

{
  const r = buildAlumniProfilePatch({ ...base, phone_national: '123' });
  assert(r.ok === false && /phone/i.test(r.error), 'bad phone rejected');
}

{
  const r = buildAlumniProfilePatch({ ...base, city: 'Hyderabad', country: '' });
  assert(r.ok === false && /location|country|city/i.test(r.error), 'partial location rejected');
}

{
  const r = buildAlumniProfilePatch({ ...base, profile_visibility: false });
  assert(r.ok === true && r.patch.profile_visibility === false, 'hide from directory');
}

console.log('PASS account profile self-check');
