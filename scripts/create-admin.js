require('dotenv').config();

const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const ADMIN_FULL_NAME = process.env.ADMIN_FULL_NAME || 'Platform Administrator';
const required = { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD };
const placeholderPattern = /your-project|your-supabase|^your-|replace-with|<[^>]+>/i;

const missing = Object.entries(required)
  .filter(([name, value]) => !value || (name !== 'ADMIN_EMAIL' && placeholderPattern.test(value)))
  .map(([name]) => name);

if (missing.length) {
  console.error(`Set real values for ${missing.join(', ')} in .env, then run this command again.`);
  process.exit(1);
}

async function findUserByEmail(client, email) {
  let page = 1;
  while (true) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = (data.users || []).find((item) => item.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (!data.users || data.users.length < 1000) return null;
    page += 1;
  }
}

async function main() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  let user = await findUserByEmail(client, ADMIN_EMAIL);
  if (!user) {
    const { data, error } = await client.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: ADMIN_FULL_NAME },
      app_metadata: { comboni_bootstrap_admin: true }
    });
    if (error) throw error;
    user = data.user;
    console.log(`Created administrator ${ADMIN_EMAIL}.`);
  } else {
    const { data, error } = await client.auth.admin.updateUserById(user.id, {
      password: ADMIN_PASSWORD,
      user_metadata: { full_name: ADMIN_FULL_NAME }
    });
    if (error) throw error;
    user = data.user;
    console.log(`Updated administrator credentials for ${ADMIN_EMAIL}.`);
  }
  const { error: profileError } = await client.from('profiles').upsert({
    id: user.id, email: ADMIN_EMAIL, full_name: ADMIN_FULL_NAME, role: 'admin', is_active: true
  });
  if (profileError) throw profileError;
  console.log('Administrator account is active and ready to sign in.');
}

main().catch((error) => {
  const details = [error.code, error.status, error.details, error.hint].filter(Boolean).join(' | ');
  console.error(`Could not create administrator: ${error.message}${details ? ` (${details})` : ''}`);
  if (error.message === 'Database error creating new user') {
    console.error('Check that supabase/schema.sql was applied successfully, including the auth user profile trigger.');
  }
  process.exit(1);
});
