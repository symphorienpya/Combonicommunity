require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { createClient } = require('@supabase/supabase-js');
const ExcelJS = require('exceljs');
const multer = require('multer');
const path = require('path');
const { Readable } = require('stream');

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

const RECORD_FIELDS = [
  'id', 'record_type', 'name', 'church_status', 'organisation_type', 'headquarters',
  'primary_category', 'also_funds', 'comboni_projects', 'case_relevant', 'ist_relevant',
  'fit', 'description', 'projects_funded', 'grant_amounts', 'funding_priorities',
  'requirements_eligibility', 'application_procedure', 'deadlines_cycle', 'next_deadline',
  'contacts', 'website', 'most_relevant_for', 'notes_tips', 'source', 'where_it_appears',
  'countries_funded', 'sectors', 'status', 'tags_check'
];
const RECORD_TEXT_FIELDS = RECORD_FIELDS.filter((field) => ![
  'comboni_projects', 'case_relevant', 'ist_relevant', 'countries_funded', 'sectors'
].includes(field));
const CATEGORIES = ['Pastoral', 'Development', 'Charity', 'Emergency'];
const RECORD_TYPES = ['Funder', 'Fellowship / Award', 'Search platform'];
const CHURCH_STATUSES = ['Church / faith-based', 'Non-church'];
const FITS = ['High', 'Medium', 'Low'];
const RECORD_STATUSES = ['Active', 'To verify', 'Closed'];
const SECTORS = [
  'education', 'health', 'water & sanitation', 'agriculture & food security',
  'livelihoods & entrepreneurship', 'youth & children', 'women & gender',
  'peace/justice/human rights', 'emergency & humanitarian', 'pastoral & formation',
  'environment & climate', 'digital & innovation', 'infrastructure & construction',
  'research & networks', 'funding search tools'
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set in production.');
}
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  name: 'comboni.sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function respondUnauthenticated(req, res) {
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  return res.redirect('/login');
}

function requireSupabase(req, res, next) {
  if (!supabaseReady) {
    return res.status(503).json({ error: 'Supabase is not configured. Contact the administrator.' });
  }
  next();
}

function requireUser(req, res, next) {
  if (!req.session.user || !req.session.accessToken || !req.session.refreshToken) {
    return respondUnauthenticated(req, res);
  }
  if (!supabaseReady) return res.status(503).send('Supabase is not configured.');

  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  client.auth.setSession({
    access_token: req.session.accessToken,
    refresh_token: req.session.refreshToken
  }).then(async ({ data, error }) => {
    if (error || !data.session) {
      return req.session.destroy(() => respondUnauthenticated(req, res));
    }

    const { data: profile, error: profileError } = await client.from('profiles')
      .select('id,email,full_name,role,is_active')
      .eq('id', req.session.user.id)
      .maybeSingle();
    if (profileError) {
      console.error('Unable to verify member account:', profileError.message);
      return res.status(503).send('We could not verify your account. Please try again.');
    }
    if (!profile || !profile.is_active || !['admin', 'member'].includes(profile.role)) {
      return req.session.destroy(() => {
        res.clearCookie('comboni.sid');
        res.status(403).send('This account is inactive or is not authorized to use this platform.');
      });
    }

    req.session.accessToken = data.session.access_token;
    req.session.refreshToken = data.session.refresh_token;
    req.session.user = profile;
    req.db = client;
    next();
  }).catch((error) => {
    console.error('Unable to restore authenticated session:', error.message);
    res.status(500).send('Unable to verify your session. Please try again.');
  });
}

function requireRole(...roles) {
  return (req, res, next) => requireUser(req, res, () => {
    if (!roles.includes(req.session.user.role)) {
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({ error: 'You do not have permission to do that.' });
      }
      return res.status(403).render('error', {
        user: req.session.user,
        message: 'You do not have permission to view this page.'
      });
    }
    next();
  });
}

function db(req) {
  return req.db || supabase;
}

function splitList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.split(/[;|,]/).map((item) => item.trim()).filter(Boolean);
}

function parseBoolean(value, field) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false' || value === '' || value === undefined || value === null) return false;
  throw new Error(`${field} must be true or false.`);
}

function normalizeDate(value) {
  if (value === '' || value === null || value === undefined) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
  }
  const excelDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (excelDate) {
    const date = new Date(Date.UTC(Number(excelDate[3]), Number(excelDate[1]) - 1, Number(excelDate[2])));
    if (date.getUTCFullYear() === Number(excelDate[3])
        && date.getUTCMonth() === Number(excelDate[1]) - 1
        && date.getUTCDate() === Number(excelDate[2])) {
      return date.toISOString().slice(0, 10);
    }
  }
  return null;
}

function recordFromInput(input, actorId, idOverride) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Provide a funding record to save.');
  }
  const id = String(idOverride || input.id || '').trim();
  const name = String(input.name || '').trim();
  const recordType = String(input.record_type || '').trim();
  const churchStatus = String(input.church_status || '').trim();
  const category = String(input.primary_category || '').trim();
  const status = String(input.status || 'Active').trim();
  const fit = String(input.fit || '').trim();
  const deadline = normalizeDate(input.next_deadline);
  if (!id || id.length > 100) throw new Error('Each record needs an ID of at most 100 characters.');
  if (!name) throw new Error(`Record ${id} is missing a name.`);
  if (!RECORD_TYPES.includes(recordType)) throw new Error(`Record ${id} has an invalid record_type.`);
  if (!CHURCH_STATUSES.includes(churchStatus)) throw new Error(`Record ${id} has an invalid church_status.`);
  if (!CATEGORIES.includes(category)) throw new Error(`Record ${id} has an invalid primary_category.`);
  if (fit && !FITS.includes(fit)) throw new Error(`Record ${id} has an invalid fit.`);
  if (!RECORD_STATUSES.includes(status)) throw new Error(`Record ${id} has an invalid status.`);
  if (input.next_deadline && !deadline) throw new Error(`Record ${id} has an invalid next_deadline.`);

  const website = String(input.website || '').trim();
  if (website) {
    let url;
    try { url = new URL(website); } catch { throw new Error(`Record ${id} has an invalid website URL.`); }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error(`Record ${id} website must use HTTP or HTTPS.`);
    }
  }

  const record = {
    id,
    name,
    record_type: recordType,
    church_status: churchStatus,
    primary_category: category,
    comboni_projects: parseBoolean(input.comboni_projects, 'comboni_projects'),
    case_relevant: parseBoolean(input.case_relevant, 'case_relevant'),
    ist_relevant: parseBoolean(input.ist_relevant, 'ist_relevant'),
    fit: fit || null,
    status,
    tags_check: String(input.tags_check === undefined ? 'Auto-filled - verify' : input.tags_check).trim(),
    countries_funded: splitList(input.countries_funded),
    sectors: splitList(input.sectors),
    next_deadline: deadline,
    website: website || null,
    updated_at: new Date().toISOString(),
    updated_by: actorId
  };
  RECORD_TEXT_FIELDS.forEach((field) => {
    if (!['id', 'name', 'record_type', 'church_status', 'primary_category', 'fit', 'status', 'tags_check', 'next_deadline', 'website'].includes(field)) {
      record[field] = String(input[field] || '').trim() || null;
    }
  });
  return record;
}

async function loadRecords(req) {
  const results = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db(req).from('records')
      .select('*')
      .order('name', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Unable to load funding records: ${error.message}`);
    results.push(...(data || []));
    if (!data || data.length < pageSize) return results;
  }
}

async function loadAuthUsers() {
  if (!adminClient) return [];
  const users = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Unable to load invitation status: ${error.message}`);
    users.push(...(data.users || []));
    if (!data.users || data.users.length < 1000) return users;
  }
}

async function loadFavouriteIds(req) {
  const { data, error } = await db(req).from('favourites')
    .select('record_id')
    .eq('user_id', req.session.user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Unable to load favourites: ${error.message}`);
  return new Set((data || []).map((item) => item.record_id));
}

function filterRecords(records, query) {
  const q = String(query.q || '').trim().toLowerCase();
  const fitOrder = { High: 0, Medium: 1, Low: 2 };
  const filtered = records.filter((record) => {
    if (q && ![
      record.id, record.name, record.description, record.organisation_type,
      record.headquarters, record.funding_priorities, record.requirements_eligibility,
      ...(record.countries_funded || []), ...(record.sectors || [])
    ].some((value) => String(value || '').toLowerCase().includes(q))) return false;
    if (query.record_type && record.record_type !== query.record_type) return false;
    if (query.primary_category && record.primary_category !== query.primary_category) return false;
    if (query.church_status && record.church_status !== query.church_status) return false;
    if (query.country && !(record.countries_funded || []).includes(query.country)) return false;
    if (query.sector && !(record.sectors || []).includes(query.sector)) return false;
    if (query.fit && record.fit !== query.fit) return false;
    if (query.status && record.status !== query.status) return false;
    if (['true', 'false'].includes(query.comboni_projects)
        && record.comboni_projects !== (query.comboni_projects === 'true')) return false;
    if (['true', 'false'].includes(query.case_relevant)
        && record.case_relevant !== (query.case_relevant === 'true')) return false;
    if (['true', 'false'].includes(query.ist_relevant)
        && record.ist_relevant !== (query.ist_relevant === 'true')) return false;
    return true;
  });
  if (query.sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  else if (query.sort === 'deadline') filtered.sort((a, b) => {
    if (!a.next_deadline) return b.next_deadline ? 1 : a.name.localeCompare(b.name);
    if (!b.next_deadline) return -1;
    return a.next_deadline.localeCompare(b.next_deadline) || a.name.localeCompare(b.name);
  });
  else if (query.sort === 'fit') filtered.sort((a, b) =>
    (fitOrder[a.fit] ?? 3) - (fitOrder[b.fit] ?? 3) || a.name.localeCompare(b.name));
  return filtered;
}

async function parseWorkbook(buffer, extension) {
  const workbook = new ExcelJS.Workbook();
  if (extension === '.csv') {
    await workbook.csv.read(Readable.from([buffer]));
  } else {
    await workbook.xlsx.load(buffer);
  }
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error('The uploaded file does not contain a worksheet.');
  if (worksheet.columnCount > 200) throw new Error('Import files may contain at most 200 columns.');
  const matrix = [];
  let exceedsRowLimit = false;
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    if (matrix.length >= 5001) {
      exceedsRowLimit = true;
      return;
    }
    matrix.push(Array.from({ length: worksheet.columnCount }, (_, index) => {
      const value = row.getCell(index + 1).value;
      if (value instanceof Date || typeof value !== 'object' || value === null) return value ?? '';
      if ('result' in value) return value.result ?? '';
      if ('text' in value) return value.text;
      return '';
    }));
  });
  if (exceedsRowLimit) throw new Error('Import files may contain at most 5,000 data rows.');
  if (!matrix.length) throw new Error('The uploaded file is empty.');
  const headers = matrix[0].map((header) => String(header || '').trim());
  if (!headers.some(Boolean)) throw new Error('The first row must contain column headers.');
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
    throw new Error('Column headers must be non-empty and unique.');
  }
  const rows = matrix.slice(1).filter((row) => row.some((value) => String(value ?? '').trim() !== ''));
  if (rows.length > 5000) throw new Error('Import files may contain at most 5,000 data rows.');
  return { headers, rows };
}

function mapImportRows(headers, rows, mapping, actorId) {
  const selected = mapping && typeof mapping === 'object' ? mapping : {};
  const normalizedMapping = {};
  RECORD_FIELDS.forEach((field) => {
    const header = selected[field] || (headers.includes(field) ? field : '');
    if (header && !headers.includes(header)) throw new Error(`Unknown source column selected for ${field}.`);
    normalizedMapping[field] = header;
  });
  if (!normalizedMapping.id) throw new Error('Map the id field to a source column before importing.');

  const ids = new Set();
  return rows.map((row, index) => {
    const values = {};
    RECORD_FIELDS.forEach((field) => {
      const source = normalizedMapping[field];
      if (source) values[field] = row[headers.indexOf(source)];
    });
    if (!normalizedMapping.tags_check || !String(values.tags_check || '').trim()) {
      values.tags_check = 'Auto-filled - verify';
    }
    const record = recordFromInput(values, actorId);
    if (ids.has(record.id)) throw new Error(`The import contains duplicate ID ${record.id}.`);
    ids.add(record.id);
    return record;
  });
}

function csvEscape(value) {
  let text = Array.isArray(value) ? value.join('|') : String(value ?? '');
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

app.get('/', requireUser, asyncRoute(async (req, res) => {
  const [records, favouriteIds] = await Promise.all([
    loadRecords(req),
    loadFavouriteIds(req)
  ]);
  const todayKey = new Date().toISOString().slice(0, 10);
  const deadlineLimit = new Date(`${todayKey}T00:00:00Z`);
  deadlineLimit.setUTCDate(deadlineLimit.getUTCDate() + 60);
  const deadlineLimitKey = deadlineLimit.toISOString().slice(0, 10);
  const upcomingDeadlines = records
    .filter((record) => record.status !== 'Closed'
      && record.next_deadline && record.next_deadline >= todayKey && record.next_deadline <= deadlineLimitKey)
    .sort((a, b) => a.next_deadline.localeCompare(b.next_deadline))
    .slice(0, 6);
  const recentRecords = [...records]
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .slice(0, 6);
  const categoryCounts = Object.fromEntries(CATEGORIES.map((category) => [
    category,
    records.filter((record) => record.primary_category === category).length
  ]));
  const homeStats = {
    records: records.length,
    funders: records.filter((record) => record.record_type === 'Funder').length,
    highFit: records.filter((record) => record.fit === 'High').length,
    favouriteCount: favouriteIds.size
  };
  res.set('Cache-Control', 'no-store');
  res.render('home', {
    user: req.session.user,
    homeStats,
    favouriteIds,
    categoryCounts,
    recentRecords,
    upcomingDeadlines
  });
}));
app.get('/register', (req, res) => res.redirect('/login?invite=1'));

app.get('/login', (req, res) => {
  if (req.session.user && !req.session.user.must_change_password) return res.redirect('/');
  res.set('Cache-Control', 'no-store');
  res.render('login', {
    user: req.session.user || null,
    supabaseConfigured: supabaseReady,
    forcePasswordChange: Boolean(req.session.user && req.session.user.must_change_password)
  });
});

app.get('/funding', requireUser, asyncRoute(async (req, res) => {
  const [allRecords, favouriteIds] = await Promise.all([
    loadRecords(req),
    loadFavouriteIds(req)
  ]);
  const records = filterRecords(allRecords, req.query);
  const countries = [...new Set(allRecords.flatMap((record) => record.countries_funded || []))].sort();
  const sectors = [...new Set(allRecords.flatMap((record) => record.sectors || []))].sort();
  res.set('Cache-Control', 'no-store');
  res.render('index', {
    user: req.session.user,
    records,
    totalRecords: allRecords.length,
    favouriteIds,
    filters: req.query,
    categories: CATEGORIES,
    recordTypes: RECORD_TYPES,
    churchStatuses: CHURCH_STATUSES,
    fits: FITS,
    statuses: RECORD_STATUSES,
    countries,
    sectors
  });
}));

app.get('/favourites', requireUser, asyncRoute(async (req, res) => {
  const [records, favouriteIds] = await Promise.all([
    loadRecords(req),
    loadFavouriteIds(req)
  ]);
  const recordsById = new Map(records.map((record) => [record.id, record]));
  const favourites = [...favouriteIds]
    .map((id) => recordsById.get(id))
    .filter(Boolean);
  res.set('Cache-Control', 'no-store');
  res.render('favourites', { user: req.session.user, records: favourites });
}));

app.get('/deadlines', requireUser, asyncRoute(async (req, res) => {
  const records = await loadRecords(req);
  const todayKey = new Date().toISOString().slice(0, 10);
  const deadlines = records
    .filter((record) => record.status !== 'Closed' && record.next_deadline && record.next_deadline >= todayKey)
    .sort((a, b) => a.next_deadline.localeCompare(b.next_deadline));
  const fellowships = records.filter((record) => record.record_type === 'Fellowship / Award')
    .sort((a, b) => a.name.localeCompare(b.name));
  const calendarEvents = deadlines.map((record) => ({
    id: record.id,
    name: record.name,
    record_type: record.record_type,
    primary_category: record.primary_category,
    next_deadline: record.next_deadline
  }));
  res.set('Cache-Control', 'no-store');
  res.render('deadlines', {
    user: req.session.user,
    deadlines,
    fellowships,
    calendarEvents: safeJson(calendarEvents)
  });
}));

app.get('/records/:id', requireUser, asyncRoute(async (req, res) => {
  const { data: record, error } = await db(req).from('records')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) throw new Error(`Unable to load funding record: ${error.message}`);
  if (!record) return res.status(404).render('error', { user: req.session.user, message: 'That funding record was not found.' });
  const { data: similar, error: similarError } = await db(req).from('records')
    .select('id,name,record_type,primary_category,fit,headquarters,countries_funded,sectors')
    .eq('primary_category', record.primary_category)
    .neq('id', record.id)
    .limit(5);
  if (similarError) throw new Error(`Unable to load related records: ${similarError.message}`);
  const related = (similar || []).sort((a, b) =>
    Number((b.sectors || []).some((sector) => (record.sectors || []).includes(sector)))
    - Number((a.sectors || []).some((sector) => (record.sectors || []).includes(sector))));
  const [favouriteResult, noteResult] = await Promise.all([
    db(req).from('favourites').select('record_id')
      .eq('user_id', req.session.user.id).eq('record_id', record.id).maybeSingle(),
    db(req).from('private_notes').select('note')
      .eq('user_id', req.session.user.id).eq('record_id', record.id).maybeSingle()
  ]);
  if (favouriteResult.error) throw new Error(`Unable to load favourite state: ${favouriteResult.error.message}`);
  if (noteResult.error) throw new Error(`Unable to load private note: ${noteResult.error.message}`);
  res.set('Cache-Control', 'no-store');
  res.render('record', {
    user: req.session.user,
    record,
    similar: related,
    isFavourite: Boolean(favouriteResult.data),
    privateNote: noteResult.data?.note || ''
  });
}));

app.get('/admin', requireRole('admin'), asyncRoute(async (req, res) => {
  const [records, profilesResult, authUsers] = await Promise.all([
    loadRecords(req),
    db(req).from('profiles').select('id,email,full_name,role,is_active,created_at').order('created_at', { ascending: false }),
    loadAuthUsers()
  ]);
  if (profilesResult.error) throw new Error(`Unable to load member list: ${profilesResult.error.message}`);
  const authUsersById = new Map(authUsers.map((authUser) => [authUser.id, authUser]));
  const members = (profilesResult.data || []).map((member) => {
    const authUser = authUsersById.get(member.id);
    return {
      ...member,
      invitation_pending: Boolean(authUser && authUser.invited_at && !authUser.last_sign_in_at)
    };
  });
  res.set('Cache-Control', 'no-store');
  res.render('admin', {
    user: req.session.user,
    records,
    members,
    recordFields: RECORD_FIELDS,
    sectors: SECTORS,
    categories: CATEGORIES,
    recordTypes: RECORD_TYPES,
    churchStatuses: CHURCH_STATUSES,
    fits: FITS,
    statuses: RECORD_STATUSES,
    jsonRecords: safeJson(records)
  });
}));

app.get('/admin/records/export.csv', requireRole('admin'), asyncRoute(async (req, res) => {
  const records = await loadRecords(req);
  const lines = [
    RECORD_FIELDS.map(csvEscape).join(','),
    ...records.map((record) => RECORD_FIELDS.map((field) => csvEscape(record[field])).join(','))
  ];
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="comboni-records.csv"',
    'Cache-Control': 'no-store'
  });
  res.send(`\uFEFF${lines.join('\r\n')}`);
}));

app.post('/api/auth/login', requireSupabase, asyncRoute(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const { data: profile, error: profileError } = await client.from('profiles')
    .select('id,email,full_name,role,is_active')
    .eq('id', data.user.id)
    .maybeSingle();
  if (profileError) {
    console.error('Unable to load account profile:', profileError.message);
    return res.status(503).json({ error: 'Your account could not be verified. Please try again.' });
  }
  if (!profile || !profile.is_active || !['admin', 'member'].includes(profile.role)) {
    await client.auth.signOut();
    return res.status(403).json({ error: 'Your account is not active or is not authorized to use this platform.' });
  }
  req.session.regenerate((sessionError) => {
    if (sessionError) {
      console.error('Unable to rotate session after sign-in:', sessionError.message);
      return res.status(500).json({ error: 'Unable to start your session. Please try again.' });
    }
    req.session.user = profile;
    req.session.accessToken = data.session.access_token;
    req.session.refreshToken = data.session.refresh_token;
    req.session.save((saveError) => {
      if (saveError) {
        console.error('Unable to save signed-in session:', saveError.message);
        return res.status(500).json({ error: 'Unable to save your session. Please try again.' });
      }
      res.json({ user: profile, redirect: profile.role === 'admin' ? '/admin' : '/' });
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

app.post('/api/records/:id/favourite', requireRole('member', 'admin'), asyncRoute(async (req, res) => {
  const { error } = await db(req).from('favourites').upsert({
    user_id: req.session.user.id,
    record_id: req.params.id
  }, { onConflict: 'user_id,record_id', ignoreDuplicates: true });
  if (error) return res.status(400).json({ error: error.message });
  res.json({ favourited: true });
}));

app.delete('/api/records/:id/favourite', requireRole('member', 'admin'), asyncRoute(async (req, res) => {
  const { error } = await db(req).from('favourites').delete()
    .eq('user_id', req.session.user.id)
    .eq('record_id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ favourited: false });
}));

app.put('/api/records/:id/note', requireRole('member', 'admin'), asyncRoute(async (req, res) => {
  const note = req.body && req.body.note;
  if (typeof note !== 'string' || note.length > 5000) {
    return res.status(400).json({ error: 'Notes must be text with at most 5,000 characters.' });
  }
  if (!note.trim()) {
    const { error } = await db(req).from('private_notes').delete()
      .eq('user_id', req.session.user.id)
      .eq('record_id', req.params.id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ note: '' });
  }
  const { data, error } = await db(req).from('private_notes').upsert({
    user_id: req.session.user.id,
    record_id: req.params.id,
    note,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id,record_id' }).select('note').single();
  if (error) return res.status(400).json({ error: error.message });
  res.json({ note: data.note });
}));

app.post('/api/admin/records/preview', requireRole('admin'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose a CSV or Excel file.' });
    const extension = path.extname(req.file.originalname).toLowerCase();
    if (!['.csv', '.xlsx'].includes(extension)) {
      return res.status(400).json({ error: 'Upload a CSV or XLSX file.' });
    }
    const { headers, rows } = await parseWorkbook(req.file.buffer, extension);
    res.json({
      headers,
      rows: rows.slice(0, 10).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))),
      rowCount: rows.length,
      fields: RECORD_FIELDS
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/records/import', requireRole('admin'), upload.single('file'), asyncRoute(async (req, res) => {
  if (!adminClient) return res.status(503).json({ error: 'Set SUPABASE_SERVICE_ROLE_KEY to enable imports.' });
  if (!req.file) return res.status(400).json({ error: 'Choose a CSV or Excel file.' });
  const extension = path.extname(req.file.originalname).toLowerCase();
  if (!['.csv', '.xlsx'].includes(extension)) {
    return res.status(400).json({ error: 'Upload a CSV or XLSX file.' });
  }
  let mapping;
  try {
    mapping = JSON.parse(req.body.mapping || '{}');
  } catch {
    return res.status(400).json({ error: 'The column mapping is invalid.' });
  }
  const { headers, rows } = await parseWorkbook(req.file.buffer, extension);
  let records;
  try {
    records = mapImportRows(headers, rows, mapping, req.session.user.id);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (!records.length) return res.status(400).json({ error: 'The file does not contain any data rows.' });
  const { error } = await adminClient.from('records').upsert(records, { onConflict: 'id' });
  if (error) return res.status(400).json({ error: `Import failed: ${error.message}` });
  res.json({ imported: records.length, message: `${records.length} records imported or updated.` });
}));

app.post('/api/admin/records', requireRole('admin'), asyncRoute(async (req, res) => {
  const { record, error: validationError } = (() => {
    try { return { record: recordFromInput(req.body, req.session.user.id) }; }
    catch (error) { return { error: error.message }; }
  })();
  if (validationError) return res.status(400).json({ error: validationError });
  const { data, error } = await db(req).from('records').insert(record).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ record: data });
}));

app.put('/api/admin/records/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const { record, error: validationError } = (() => {
    try { return { record: recordFromInput(req.body, req.session.user.id, req.params.id) }; }
    catch (error) { return { error: error.message }; }
  })();
  if (validationError) return res.status(400).json({ error: validationError });
  const { data, error } = await db(req).from('records')
    .update(record)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.json({ record: data });
}));

app.delete('/api/admin/records/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const { error } = await db(req).from('records').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ deleted: req.params.id });
}));

app.post('/api/admin/members/invite', requireRole('admin'), asyncRoute(async (req, res) => {
  if (!adminClient) return res.status(503).json({ error: 'Set SUPABASE_SERVICE_ROLE_KEY to invite members.' });
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  const inviteOptions = { data: { role: 'member' } };
  if (process.env.APP_URL) inviteOptions.redirectTo = new URL('/login', process.env.APP_URL).toString();
  const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email, inviteOptions);
  if (error) return res.status(400).json({ error: error.message });
  const { error: profileError } = await adminClient.from('profiles').upsert({
    id: data.user.id,
    email,
    role: 'member',
    is_active: true
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (profileError) {
    console.error('Invitation sent but member profile setup failed:', profileError.message);
    return res.status(500).json({ error: 'The invitation was sent, but the member profile could not be initialized.' });
  }
  res.status(201).json({ message: `Invitation sent to ${email}.` });
}));

app.patch('/api/admin/members/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const isActive = req.body && req.body.is_active;
  if (typeof isActive !== 'boolean') return res.status(400).json({ error: 'Choose an active or inactive state.' });
  if (req.params.id === req.session.user.id && !isActive) {
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  }
  if (!adminClient) return res.status(503).json({ error: 'Set SUPABASE_SERVICE_ROLE_KEY to manage members.' });
  const { data, error } = await adminClient.from('profiles').update({ is_active: isActive })
    .eq('id', req.params.id).eq('role', 'member').select('id,email,is_active').maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Member not found.' });
  res.json({ member: data });
}));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Unhandled request error:', error.message);
  const isInvalidJson = error.type === 'entity.parse.failed';
  const isTooLarge = error.code === 'LIMIT_FILE_SIZE' || error.type === 'entity.too.large';
  const status = isInvalidJson ? 400 : isTooLarge ? 413 : 500;
  if (req.path.startsWith('/api/')) {
    const message = isInvalidJson
      ? 'Request body must be valid JSON.'
      : error.code === 'LIMIT_FILE_SIZE'
      ? 'The upload exceeds the 10 MB limit.'
      : isTooLarge
        ? 'Request body exceeds the allowed size.'
      : 'An unexpected server error occurred.';
    return res.status(status).json({ error: message });
  }
  res.status(status).render('error', {
    user: req.session?.user || null,
    message: 'An unexpected error occurred. Please try again.'
  });
});

app.listen(port, () => {
  console.log(`Donors and Funding Opportunity listening on http://localhost:${port}`);
  if (!supabaseReady) console.warn('Supabase is not configured; sign-in and funding records are unavailable.');
});
