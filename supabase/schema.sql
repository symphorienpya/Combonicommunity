create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  organization text,
  country text,
  role text not null default 'member',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists is_active boolean not null default true;
update public.profiles p
set email = coalesce(u.email, '')
from auth.users u
where p.id = u.id and p.email = '';
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles
set role = 'member', is_active = false
where role in ('user', 'donor');
alter table public.profiles alter column role set default 'member';
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'member'));

create table if not exists public.records (
  id text primary key,
  record_type text not null check (record_type in ('Funder', 'Fellowship / Award', 'Search platform')),
  name text not null,
  church_status text not null check (church_status in ('Church / faith-based', 'Non-church')),
  organisation_type text,
  headquarters text,
  primary_category text not null check (primary_category in ('Pastoral', 'Development', 'Charity', 'Emergency')),
  also_funds text,
  comboni_projects boolean not null default false,
  case_relevant boolean not null default false,
  ist_relevant boolean not null default false,
  fit text check (fit in ('High', 'Medium', 'Low')),
  description text,
  projects_funded text,
  grant_amounts text,
  funding_priorities text,
  requirements_eligibility text,
  application_procedure text,
  deadlines_cycle text,
  next_deadline date,
  contacts text,
  website text,
  most_relevant_for text,
  notes_tips text,
  source text,
  where_it_appears text,
  countries_funded text[] not null default '{}',
  sectors text[] not null default '{}',
  status text not null default 'Active' check (status in ('Active', 'To verify', 'Closed')),
  tags_check text not null default 'Auto-filled - verify',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.records add column if not exists organisation_type text;
alter table public.records add column if not exists headquarters text;
alter table public.records add column if not exists also_funds text;
alter table public.records add column if not exists comboni_projects boolean not null default false;
alter table public.records add column if not exists case_relevant boolean not null default false;
alter table public.records add column if not exists ist_relevant boolean not null default false;
alter table public.records add column if not exists fit text;
alter table public.records add column if not exists projects_funded text;
alter table public.records add column if not exists grant_amounts text;
alter table public.records add column if not exists funding_priorities text;
alter table public.records add column if not exists requirements_eligibility text;
alter table public.records add column if not exists application_procedure text;
alter table public.records add column if not exists deadlines_cycle text;
alter table public.records add column if not exists next_deadline date;
alter table public.records add column if not exists contacts text;
alter table public.records add column if not exists website text;
alter table public.records add column if not exists most_relevant_for text;
alter table public.records add column if not exists notes_tips text;
alter table public.records add column if not exists source text;
alter table public.records add column if not exists where_it_appears text;
alter table public.records add column if not exists countries_funded text[] not null default '{}';
alter table public.records add column if not exists sectors text[] not null default '{}';
alter table public.records add column if not exists status text not null default 'To verify';
alter table public.records add column if not exists tags_check text not null default 'Auto-filled - verify';
alter table public.records add column if not exists updated_at timestamptz not null default now();
alter table public.records add column if not exists updated_by uuid references public.profiles(id) on delete set null;

create table if not exists public.project_ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  country text not null,
  community_or_province text,
  sector text not null,
  budget_usd numeric check (budget_usd is null or budget_usd >= 0),
  funding_secured_usd numeric not null default 0 check (funding_secured_usd >= 0),
  beneficiaries integer check (beneficiaries is null or beneficiaries >= 0),
  stage text not null default 'Idea' check (stage in ('Idea', 'Concept', 'Under evaluation', 'Funded', 'Active', 'Completed')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_donors (
  project_id uuid not null references public.project_ideas(id) on delete cascade,
  donor_id text not null references public.records(id) on delete cascade,
  role text not null check (role in ('Suggested', 'Approached', 'Committed')),
  amount_usd numeric check (amount_usd is null or amount_usd >= 0),
  primary key (project_id, donor_id)
);

create table if not exists public.favourites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  record_id text not null references public.records(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, record_id)
);

create table if not exists public.private_notes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  record_id text not null references public.records(id) on delete cascade,
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, record_id)
);

create index if not exists records_type_category_idx on public.records (record_type, primary_category);
create index if not exists records_deadline_idx on public.records (next_deadline) where next_deadline is not null;
create index if not exists records_status_idx on public.records (status);
create index if not exists project_ideas_owner_created_idx on public.project_ideas (created_by, created_at desc);
create index if not exists project_ideas_country_sector_idx on public.project_ideas (country, sector);

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid()) and is_active
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_profile_role() = 'admin', false)
$$;

create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active
  )
$$;

create or replace function public.create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.invited_at is null then
    raise exception 'This platform is invitation-only.';
  end if;

  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'member',
    true
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_comboni on auth.users;
create trigger on_auth_user_created_comboni
  after insert on auth.users
  for each row execute procedure public.create_user_profile();

alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.project_ideas enable row level security;
alter table public.project_donors enable row level security;
alter table public.favourites enable row level security;
alter table public.private_notes enable row level security;

drop policy if exists "Active members can view profiles" on public.profiles;
create policy "Active members can view profiles"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_platform_admin());
drop policy if exists "Users can update their own basic profile" on public.profiles;
drop policy if exists "Members can read funding records" on public.records;
create policy "Members can read funding records"
  on public.records for select to authenticated
  using (public.is_active_member());
drop policy if exists "Admins manage funding records" on public.records;
create policy "Admins manage funding records"
  on public.records for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

drop policy if exists "Members see their projects and admins see all" on public.project_ideas;
create policy "Members see their projects and admins see all"
  on public.project_ideas for select to authenticated
  using (created_by = (select auth.uid()) or public.is_platform_admin());
drop policy if exists "Members create their own projects" on public.project_ideas;
create policy "Members create their own projects"
  on public.project_ideas for insert to authenticated
  with check (created_by = (select auth.uid()) and public.current_profile_role() = 'member');
drop policy if exists "Members edit their projects and admins edit all" on public.project_ideas;
create policy "Members edit their projects and admins edit all"
  on public.project_ideas for update to authenticated
  using (created_by = (select auth.uid()) or public.is_platform_admin())
  with check (created_by = (select auth.uid()) or public.is_platform_admin());
drop policy if exists "Members delete their projects and admins delete all" on public.project_ideas;
create policy "Members delete their projects and admins delete all"
  on public.project_ideas for delete to authenticated
  using (created_by = (select auth.uid()) or public.is_platform_admin());

drop policy if exists "Project owners and admins manage project donors" on public.project_donors;
create policy "Project owners and admins manage project donors"
  on public.project_donors for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.project_ideas p
      where p.id = project_id and p.created_by = (select auth.uid())
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.project_ideas p
      where p.id = project_id and p.created_by = (select auth.uid())
    )
  );

drop policy if exists "Members manage their own favourites" on public.favourites;
create policy "Members manage their own favourites"
  on public.favourites for all to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()) and public.is_active_member());
drop policy if exists "Members manage their own private notes" on public.private_notes;
create policy "Members manage their own private notes"
  on public.private_notes for all to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()) and public.is_active_member());

revoke all on public.profiles from public, anon, authenticated;
revoke update (id, email, full_name, organization, country, role, is_active, created_at)
  on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.records to authenticated;
grant select, insert, update, delete on public.project_ideas to authenticated;
grant select, insert, update, delete on public.project_donors to authenticated;
grant select, insert, update, delete on public.favourites to authenticated;
grant select, insert, update, delete on public.private_notes to authenticated;

revoke all on function public.current_profile_role() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.is_active_member() from public, anon;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_active_member() to authenticated;

do $$
begin
  if to_regclass('public.opportunities') is not null then
    execute 'drop policy if exists "Published opportunities are public" on public.opportunities';
    execute 'revoke select on public.opportunities from anon';
  end if;
end;
$$;

-- Invite the first administrator in Supabase Auth, then promote and activate it:
-- update public.profiles set role = 'admin', is_active = true where lower(email) = lower('YOUR_EMAIL');
