import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  isSupabaseConfigured
} from './supabase-config.js';

export { isSupabaseConfigured };

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

export function isEmoryEmail(email) {
  return /^[^@\s]+@emory\.edu$/i.test(String(email || '').trim());
}

// Sign-in and password resets take any email: invited alumni may use a non-Emory address.
// The database decides who is allowed in.
function isEmail(email) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || '').trim());
}

export function configurationError() {
  return 'Account setup is not connected yet. Add the Supabase project URL and anonymous key in js/supabase-config.js.';
}

export async function signUp({ email, password, firstName, lastName, graduationYear }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!isSupabaseConfigured || !supabase) throw new Error(configurationError());
  if (!isEmoryEmail(normalizedEmail)) throw new Error('Use your @emory.edu email address.');
  if (String(password || '').length < 10) throw new Error('Use a password with at least 10 characters.');

  const emailRedirectTo = new URL('profile.html', window.location.href).href;
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo,
      data: {
        first_name: String(firstName || '').trim(),
        last_name: String(lastName || '').trim(),
        graduation_year: graduationYear ? Number(graduationYear) : null
      }
    }
  });

  if (error) {
    if (/email rate limit exceeded/i.test(error.message || '')) {
      throw new Error('The verification email limit was reached. Please wait about an hour and try again, or ask an administrator to finish configuring the production email sender.');
    }
    throw error;
  }
  return data;
}

export async function signIn(email, password) {
  if (!isSupabaseConfigured || !supabase) throw new Error(configurationError());

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!isEmail(normalizedEmail)) throw new Error('Enter a valid email address.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password
  });

  if (error) throw error;
  if (!data.user?.email_confirmed_at) {
    await supabase.auth.signOut();
    throw new Error('Verify your email before signing in.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('approval_status')
    .eq('id', data.user.id)
    .single();

  if (profileError) {
    await supabase.auth.signOut();
    throw profileError;
  }

  if (profile.approval_status !== 'approved') {
    await supabase.auth.signOut();
    const message = profile.approval_status === 'rejected'
      ? 'This account request was not approved. Contact an administrator if you believe this is an error.'
      : 'Your email is verified. An administrator must approve your account before you can enter.';
    throw new Error(message);
  }

  return data;
}

export async function sendPasswordReset(email) {
  if (!isSupabaseConfigured || !supabase) throw new Error(configurationError());

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!isEmail(normalizedEmail)) throw new Error('Enter a valid email address.');

  const redirectTo = new URL('reset-password.html', window.location.href).href;
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
  if (error) throw error;
}

export async function signOut() {
  // Forget the Question Bank copy saved on this device (matters on shared computers).
  try { localStorage.removeItem('avine-qb-cache-v1'); } catch (ignore) {}
  if (supabase) await supabase.auth.signOut();
  window.location.replace('index.html');
}

// The checks below are asked many times per page; each is done once per page load and reused.
let verifiedUserPromise = null;
let approvedUserPromise = null;
let membershipsPromise = null;

export function getVerifiedUser() {
  if (!verifiedUserPromise) verifiedUserPromise = loadVerifiedUser();
  return verifiedUserPromise;
}

async function loadVerifiedUser() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  if (!data.user.email_confirmed_at) return null;
  return data.user;
}

export function requireApprovedUser() {
  if (!approvedUserPromise) approvedUserPromise = loadApprovedUser();
  return approvedUserPromise;
}

async function loadApprovedUser() {
  const user = await getVerifiedUser();
  if (!user) {
    const destination = isSupabaseConfigured ? 'index.html' : 'index.html?setup=1';
    window.location.replace(destination);
    return null;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('approval_status')
    .eq('id', user.id)
    .single();

  if (error || profile?.approval_status !== 'approved') {
    await supabase.auth.signOut();
    window.location.replace('index.html?approval=pending');
    return null;
  }

  return user;
}

export async function getMyProfile() {
  const user = await requireApprovedUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, first_name, last_name, graduation_year, major, bio, avatar_url')
    .eq('id', user.id)
    .single();

  if (error) throw error;
  return data;
}

export async function updateMyProfile(values) {
  const user = await requireApprovedUser();
  if (!user) return null;

  const allowed = {
    first_name: String(values.first_name || '').trim(),
    last_name: String(values.last_name || '').trim(),
    graduation_year: values.graduation_year ? Number(values.graduation_year) : null,
    major: String(values.major || '').trim() || null,
    bio: String(values.bio || '').trim() || null,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('profiles')
    .update(allowed)
    .eq('id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export function getMyMemberships() {
  if (!membershipsPromise) {
    membershipsPromise = loadMemberships().catch((error) => { membershipsPromise = null; throw error; });
  }
  return membershipsPromise;
}

async function loadMemberships() {
  const user = await requireApprovedUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('semester_memberships')
    .select('role, inactive, semesters(name, starts_on, ends_on, is_active)')
    .eq('user_id', user.id);

  if (error) throw error;
  return data || [];
}

// Fills a Semester picker: each semester once, oldest first, the current one marked and chosen
// (or keeps what was chosen before, e.g. after a refresh).
export function fillSemesterSelect(select, rows) {
  const seen = new Set();
  const list = (rows || [])
    .filter(item => item.semesters && !seen.has(item.semester_id) && seen.add(item.semester_id))
    .sort((a, b) => String(a.semesters.starts_on || '').localeCompare(String(b.semesters.starts_on || '')));
  const previous = select.value;
  select.replaceChildren(...list.map(item => {
    const option = document.createElement('option');
    option.value = item.semester_id;
    option.textContent = item.semesters.name + (item.semesters.is_active ? ' (current)' : '');
    return option;
  }));
  const current = list.find(item => item.semesters.is_active) || list[list.length - 1];
  if (previous && list.some(item => item.semester_id === previous)) select.value = previous;
  else if (current) select.value = current.semester_id;
  return list;
}
