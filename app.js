require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;
const supabaseReady = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
const supabase = supabaseReady
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    })
  : null;
const adminClient = supabaseReady && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    })
  : null;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set in production.');
}
app.use(express.json({ limit: '20kb' }));
app.use('/api', (req, res, next) => {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ error: 'API changes must use application/json.' });
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  name: 'comboni.sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 8 }
}));

const countries = [
  'Brazil', 'Central African Republic', 'Chad', 'Congo', 'DR Congo',
  'Democratic Republic of the Congo', 'Ecuador', 'Egypt', 'Eritrea', 'Ethiopia', 'Kenya', 'Lebanon', 'Malawi',
  'Mozambique', 'Not in source', 'Peru', 'South Africa', 'South Sudan',
  'Sudan', 'Togo', 'Uganda', 'Zambia'
];

const sampleOpportunities = [
  { id: 'opp-01', title: 'Girls’ Learning & Leadership Initiative', organization: 'Comboni Missionaries · Kenya', country: 'Kenya', category: 'Education', type: 'Grant', amount: '$48,000', deadline: '2027-01-18', description: 'Expand safe, inclusive learning and mentorship for girls in underserved communities.', tags: ['Education', 'Youth'], icon: '✳', color: 'lilac' },
  { id: 'opp-02', title: 'Community Water & Resilience Fund', organization: 'Comboni Development Office · South Sudan', country: 'South Sudan', category: 'Development', type: 'Project', amount: '$75,000', deadline: '2027-02-02', description: 'Support locally led access to clean water and climate-resilient livelihoods.', tags: ['Climate', 'Community'], icon: '◉', color: 'mint' },
  { id: 'opp-03', title: 'Pastoral Care in Displacement Settings', organization: 'Comboni Missionaries · DR Congo', country: 'DR Congo', category: 'Pastoral', type: 'Partnership', amount: 'Up to $32,000', deadline: '2027-01-29', description: 'Partner with experienced teams providing compassionate, community-rooted pastoral care.', tags: ['Pastoral', 'Partnership'], icon: '✧', color: 'peach' },
  { id: 'opp-04', title: 'Women’s Cooperative Growth Programme', organization: 'Comboni Social Services · Uganda', country: 'Uganda', category: 'Development', type: 'Grant', amount: '$25,000', deadline: '2027-02-14', description: 'Help women-led cooperatives build sustainable income and stronger local markets.', tags: ['Women', 'Enterprise'], icon: '⌘', color: 'blue' },
  { id: 'opp-05', title: 'Emergency Family Food Security', organization: 'Comboni Missionaries · Chad', country: 'Chad', category: 'Emergency', type: 'Emergency', amount: '$60,000', deadline: '2026-12-10', description: 'Deliver urgent food assistance and practical nutrition support to displaced families.', tags: ['Emergency', 'Food security'], icon: '＋', color: 'peach' },
  { id: 'opp-06', title: 'Young Community Innovators Fellowship', organization: 'Comboni Network · Brazil', country: 'Brazil', category: 'Education', type: 'Fellowship', amount: '$12,000', deadline: '2027-03-10', description: 'A practical fellowship for young leaders creating lasting change in their communities.', tags: ['Fellowship', 'Youth'], icon: '✦', color: 'lilac' },
  { id: 'opp-07', title: 'Community Health & Family Support', organization: 'Comboni Missionaries · Malawi', country: 'Malawi', category: 'Charity', type: 'Grant', amount: '$18,000', deadline: '2027-04-12', description: 'Support locally led care, family wellbeing and practical assistance for vulnerable households.', tags: ['Charity', 'Community'], icon: '♡', color: 'peach' }
];

function hasText(...values) {
  return values.every((value) => typeof value === 'string' && value.trim().length > 0);
}

function requireSupabase(req, res, next) {
  if (!supabaseReady) return res.status(503).json({ error: 'Supabase is not configured. Add the required environment variables and try again.' });
  next();
}

function requireUser(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  if (req.session.user.must_change_password && req.path !== '/api/auth/change-password') {
    return res.status(403).json({ error: 'Change your temporary password before continuing.' });
  }
  if (!supabaseReady || !req.session.accessToken || !req.session.refreshToken) {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  client.auth.setSession({
    access_token: req.session.accessToken,
    refresh_token: req.session.refreshToken
  }).then(({ data, error }) => {
    if (error || !data.session) {
      return req.session.destroy(() => res.status(401).json({ error: 'Your session has expired. Please sign in again.' }));
    }
    req.session.accessToken = data.session.access_token;
    req.session.refreshToken = data.session.refresh_token;
    req.db = client;
    next();
  }).catch((error) => {
    console.error('Unable to restore authenticated session:', error.message);
    res.status(500).json({ error: 'Unable to verify your session. Please try again.' });
  });
}

function requireRole(...roles) {
  return (req, res, next) => {
    requireUser(req, res, () => {
      if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'You do not have permission to do that.' });
      next();
    });
  };
}

function requireDashboardRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.redirect('/login');
    if (req.session.user.must_change_password) return res.redirect('/login?password=change');
    if (!roles.includes(req.session.user.role)) return res.redirect('/dashboard');
    res.set('Cache-Control', 'no-store');
    next();
  };
}

function dashboardPath(role) {
  return {
    admin: '/dashboard/admin',
    donor: '/dashboard/donor',
    user: '/dashboard/user'
  }[role] || '/';
}

function database(req) {
  return req.db || supabase;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function getRecordType(type) {
  const normalizedType = typeof type === 'string' ? type.toLowerCase() : '';
  if (normalizedType.includes('fellowship') || normalizedType.includes('award')) return 'fellowship';
  if (normalizedType.includes('search platform')) return 'platform';
  return 'funder';
}

function withRecordType(opportunity) {
  return { ...opportunity, recordType: getRecordType(opportunity.type) };
}

function getOpportunityCounts(opportunities) {
  const counts = {
    all: opportunities.length,
    funder: 0,
    fellowship: 0,
    platform: 0,
    pastoral: 0,
    development: 0,
    charity: 0,
    emergency: 0
  };
  opportunities.forEach((opportunity) => {
    counts[opportunity.recordType] += 1;
    const category = String(opportunity.category || '').toLowerCase();
    if (Object.hasOwn(counts, category)) counts[category] += 1;
  });
  return counts;
}

async function loadOpportunities() {
  if (!supabaseReady) return sampleOpportunities.map(withRecordType);
  const { data, error } = await supabase.from('opportunities')
    .select('id,title,organization,country,category,type,amount,deadline,description,tags')
    .eq('status', 'published')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(`Unable to load published opportunities: ${error.message}`);
  }
  return (data || []).map(withRecordType);
}

app.get('/', async (req, res) => {
  if (req.query.login === '1') return res.redirect('/login');
  if (req.query.password === 'change') return res.redirect('/login?password=change');
  try {
    const opportunities = await loadOpportunities();
    res.render('index', {
      opportunities,
      opportunityCounts: getOpportunityCounts(opportunities),
      countries,
      user: req.session.user || null,
      supabaseConfigured: supabaseReady
    });
  } catch (error) {
    console.error(error.message);
    res.status(503).render('error', { message: 'We could not load the latest opportunities. Please try again in a moment.' });
  }
});

app.get('/login', (req, res) => {
  if (req.session.user && !req.session.user.must_change_password) {
    return res.redirect(dashboardPath(req.session.user.role));
  }
  res.set('Cache-Control', 'no-store');
  res.render('login', {
    user: req.session.user || null,
    supabaseConfigured: supabaseReady,
    forcePasswordChange: Boolean(req.session.user && req.session.user.must_change_password)
  });
});

app.get('/register', (req, res) => {
  if (req.session.user) {
    return res.redirect(req.session.user.must_change_password ? '/login?password=change' : dashboardPath(req.session.user.role));
  }
  res.render('register', { supabaseConfigured: supabaseReady });
});

app.get('/dashboard', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  if (req.session.user.must_change_password) return res.redirect('/login?password=change');
  res.redirect(dashboardPath(req.session.user.role));
});

app.get('/dashboard/admin', requireDashboardRole('admin'), (req, res) => {
  res.render('admin-dashboard', { user: req.session.user });
});

app.get('/dashboard/donor', requireDashboardRole('donor'), (req, res) => {
  res.render('donor-dashboard', { user: req.session.user });
});

app.get('/dashboard/donner', (req, res) => res.redirect('/dashboard/donor'));

app.get('/dashboard/user', requireDashboardRole('user'), (req, res) => {
  res.render('user-dashboard', { user: req.session.user });
});

app.get('/api/opportunities', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json({ opportunities: await loadOpportunities() });
  } catch (error) {
    console.error(error.message);
    res.status(503).json({ error: 'We could not load the latest opportunities. Please try again.' });
  }
});

const opportunityStreamClients = new Set();
let opportunityRealtimeChannel = null;
let opportunityRealtimeStatus = supabaseReady ? 'connecting' : 'demo';

function sendOpportunityStreamEvent(eventName, payload) {
  const message = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  opportunityStreamClients.forEach((client) => {
    if (client.destroyed || client.writableEnded) {
      opportunityStreamClients.delete(client);
      return;
    }
    client.write(message);
  });
}

function connectOpportunityRealtime() {
  if (!supabaseReady || opportunityRealtimeChannel) return;
  opportunityRealtimeChannel = supabase.channel('public-opportunities-sidebar')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'opportunities' }, async () => {
      try {
        sendOpportunityStreamEvent('opportunities', { opportunities: await loadOpportunities() });
      } catch (error) {
        console.error('Unable to broadcast updated opportunities:', error.message);
        sendOpportunityStreamEvent('status', { state: 'error' });
      }
    })
    .subscribe((status, error) => {
      if (status === 'SUBSCRIBED') {
        opportunityRealtimeStatus = 'live';
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        opportunityRealtimeStatus = 'reconnecting';
        console.error('Opportunity realtime subscription status:', status, error?.message || '');
      }
      sendOpportunityStreamEvent('status', { state: opportunityRealtimeStatus });
    });
}

app.get('/api/opportunities/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  res.write(`event: status\ndata: ${JSON.stringify({ state: opportunityRealtimeStatus })}\n\n`);
  opportunityStreamClients.add(res);
  connectOpportunityRealtime();

  const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), 25000);
  req.on('close', () => {
    clearInterval(keepAlive);
    opportunityStreamClients.delete(res);
  });
});

app.post('/api/auth/signup', requireSupabase, asyncRoute(async (req, res) => {
  const { email, password, fullName, country } = req.body;
  if (!hasText(email, password, fullName, country) || !countries.includes(country)) {
    return res.status(400).json({ error: 'Enter your name, email and password, and choose a listed country.' });
  }
  if (password.length < 8) return res.status(400).json({ error: 'Your password must be at least 8 characters.' });
  const signupClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data, error } = await signupClient.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, country, role: 'user' } }
  });
  if (error) return res.status(400).json({ error: error.message });
  res.json({
    message: data.session
      ? 'Your account is ready. You can sign in now.'
      : 'Your account is ready. Check your email to confirm your address.',
    needsConfirmation: !data.session
  });
}));

app.post('/api/auth/login', requireSupabase, asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  if (!hasText(email, password)) return res.status(400).json({ error: 'Enter your email and password.' });
  const loginClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data, error } = await loginClient.auth.signInWithPassword({ email, password });
  if (error) return res.status(401).json({ error: error.message });
  const { data: profile, error: profileError } = await loginClient.from('profiles')
    .select('id,full_name,organization,role,country,must_change_password')
    .eq('id', data.user.id)
    .single();
  if (profileError) {
    console.error('Unable to load account profile:', profileError.message);
    return res.status(500).json({ error: 'Your account profile could not be loaded. Please try again.' });
  }
  req.session.regenerate((sessionError) => {
    if (sessionError) {
      console.error('Unable to rotate session after sign-in:', sessionError.message);
      return res.status(500).json({ error: 'Unable to start your session. Please try again.' });
    }
    req.session.user = { id: data.user.id, email: data.user.email, ...profile };
    req.session.accessToken = data.session.access_token;
    req.session.refreshToken = data.session.refresh_token;
    req.session.save((saveError) => {
      if (saveError) {
        console.error('Unable to save signed-in session:', saveError.message);
        return res.status(500).json({ error: 'Unable to save your session. Please try again.' });
      }
      res.json({ user: req.session.user, redirect: dashboardPath(req.session.user.role) });
    });
  });
}));

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ error: 'Unable to sign out. Please try again.' });
    res.clearCookie('comboni.sid');
    res.json({ message: 'Signed out.' });
  });
});

app.post('/api/auth/change-password', requireSupabase, requireUser, asyncRoute(async (req, res) => {
  const { password } = req.body;
  if (!hasText(password) || password.length < 8) return res.status(400).json({ error: 'Choose a password with at least 8 characters.' });
  if (!adminClient) return res.status(503).json({ error: 'Password change requires the Supabase service role key. Contact the administrator.' });
  const { error } = await database(req).auth.updateUser({ password });
  if (error) return res.status(400).json({ error: error.message });
  const { error: profileError } = await adminClient.from('profiles')
    .update({ must_change_password: false })
    .eq('id', req.session.user.id);
  if (profileError) return res.status(500).json({ error: 'Password changed, but your profile could not be updated. Contact the administrator.' });
  req.session.user.must_change_password = false;
  res.json({ message: 'Password updated.', redirect: dashboardPath(req.session.user.role) });
}));

app.post('/api/opportunities', requireSupabase, requireRole('donor', 'admin'), asyncRoute(async (req, res) => {
  const { title, organization, country, category, type, amount, deadline, description } = req.body;
  if (!hasText(title, organization, country, category, type, description)
      || !countries.includes(country)
      || !['Education', 'Development', 'Pastoral', 'Charity', 'Emergency'].includes(category)
      || (amount !== undefined && amount !== null && typeof amount !== 'string')
      || (deadline !== undefined && deadline !== null && deadline !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(deadline))) {
    return res.status(400).json({ error: 'Complete all required opportunity details.' });
  }
  const { data, error } = await database(req).from('opportunities').insert({
    title: title.trim(),
    organization: organization.trim(),
    country,
    category,
    type,
    amount: amount || null,
    deadline: deadline || null,
    description: description.trim(),
    status: 'published',
    donor_id: req.session.user.role === 'donor' ? req.session.user.id : null
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ opportunity: data });
}));

app.post('/api/opportunities/:id/apply', requireSupabase, requireRole('user'), asyncRoute(async (req, res) => {
  const { message = '' } = req.body;
  const { data, error } = await database(req).from('applications').insert({
    opportunity_id: req.params.id,
    applicant_id: req.session.user.id,
    message,
    status: 'pending'
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ application: data });
}));

app.post('/api/opportunities/:id/interest', requireSupabase, requireRole('user'), asyncRoute(async (req, res) => {
  const { error } = await database(req).from('opportunity_interest').upsert({
    opportunity_id: req.params.id,
    interested_user_id: req.session.user.id
  }, { onConflict: 'opportunity_id,interested_user_id', ignoreDuplicates: true });
  if (error) return res.status(400).json({ error: error.message });
  res.json({ interested: true });
}));

app.get('/api/dashboard', requireSupabase, requireUser, asyncRoute(async (req, res) => {
  const [applicationsResult, interestsResult] = await Promise.all([
    database(req).from('applications')
      .select('id,opportunity_id,status,message,created_at,opportunities(id,title,country,deadline)')
      .eq('applicant_id', req.session.user.id)
      .order('created_at', { ascending: false }),
    database(req).from('opportunity_interest')
      .select('opportunity_id,created_at,opportunities!inner(id,title,country,deadline)')
      .eq('interested_user_id', req.session.user.id)
  ]);
  if (applicationsResult.error) return res.status(400).json({ error: applicationsResult.error.message });
  if (interestsResult.error) return res.status(400).json({ error: interestsResult.error.message });
  res.json({ applications: applicationsResult.data || [], interests: interestsResult.data || [] });
}));

app.get('/api/donor/applications', requireSupabase, requireRole('donor', 'admin'), asyncRoute(async (req, res) => {
  let query = database(req).from('applications')
    .select('id,status,message,created_at,profiles!applications_applicant_id_fkey(full_name,country),opportunities!inner(id,title,donor_id)')
    .order('created_at', { ascending: false });
  if (req.session.user.role === 'donor') query = query.eq('opportunities.donor_id', req.session.user.id);
  const { data, error } = await query;
  if (error) return res.status(400).json({ error: error.message });
  res.json({ applications: data || [] });
}));

app.get('/api/donor/opportunities', requireSupabase, requireRole('donor', 'admin'), asyncRoute(async (req, res) => {
  let query = database(req).from('opportunities')
    .select('id,title,country,category,status,deadline,created_at')
    .order('created_at', { ascending: false });
  if (req.session.user.role === 'donor') query = query.eq('donor_id', req.session.user.id);
  const { data, error } = await query;
  if (error) return res.status(400).json({ error: error.message });
  res.json({ opportunities: data || [] });
}));

app.get('/api/donor/interests', requireSupabase, requireRole('donor', 'admin'), asyncRoute(async (req, res) => {
  let query = database(req).from('opportunity_interest')
    .select('id,created_at,profiles!opportunity_interest_interested_user_id_fkey(full_name,country),opportunities!inner(id,title,donor_id)')
    .order('created_at', { ascending: false });
  if (req.session.user.role === 'donor') query = query.eq('opportunities.donor_id', req.session.user.id);
  const { data, error } = await query;
  if (error) return res.status(400).json({ error: error.message });
  res.json({ interests: data || [] });
}));

app.patch('/api/opportunities/:id/status', requireSupabase, requireRole('donor', 'admin'), asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!['published', 'draft', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'Choose a valid opportunity status.' });
  }
  const { data, error } = await database(req).from('opportunities')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select('id,status')
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.json({ opportunity: data });
}));

app.patch('/api/applications/:id', requireSupabase, requireRole('admin'), asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!['approved', 'declined', 'pending'].includes(status)) return res.status(400).json({ error: 'Choose a valid application status.' });
  const { data, error } = await database(req).from('applications')
    .update({ status })
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.json({ application: data });
}));

app.post('/api/admin/donors', requireSupabase, requireRole('admin'), asyncRoute(async (req, res) => {
  if (!adminClient) return res.status(503).json({ error: 'Add SUPABASE_SERVICE_ROLE_KEY to enable donor account creation.' });
  const { email, fullName, organization, country } = req.body;
  if (!hasText(email, fullName, organization, country) || !countries.includes(country)) {
    return res.status(400).json({ error: 'Complete all donor account details and choose a listed country.' });
  }
  const temporaryPassword = require('crypto').randomBytes(18).toString('base64url');
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName, organization, country, role: 'donor', must_change_password: true }
  });
  if (error) return res.status(400).json({ error: error.message });
  const { error: profileError } = await adminClient.from('profiles').upsert({
    id: data.user.id, full_name: fullName, organization, country, role: 'donor', must_change_password: true
  });
  if (profileError) {
    console.error('Donor account created but profile setup failed:', profileError.message);
    return res.status(500).json({ error: 'Donor auth account was created, but profile setup failed. Contact the administrator.' });
  }
  res.status(201).json({
    donor: { id: data.user.id, email },
    temporaryPassword,
    message: 'Share this one-time password securely. The donor must change it at first sign-in.'
  });
}));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Unhandled request error:', error.message);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  res.status(status).json({ error: status === 500 ? 'An unexpected server error occurred.' : error.message });
});

app.listen(port, () => {
  console.log(`Comboni Opportunity Platform listening on http://localhost:${port}`);
  if (!supabaseReady) console.warn('Supabase is not configured; showing sample opportunities and disabling account actions.');
});
