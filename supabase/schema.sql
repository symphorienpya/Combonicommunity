create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  organization text,
  country text,
  role text not null default 'user' check (role in ('admin', 'donor', 'user')),
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid references public.profiles(id) on delete set null,
  title text not null,
  organization text not null,
  country text not null,
  category text not null check (category in ('Education', 'Development', 'Pastoral', 'Emergency')),
  type text not null,
  amount text,
  deadline date,
  description text not null,
  tags text[] not null default '{}',
  status text not null default 'published' check (status in ('draft', 'published', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.opportunities
  drop constraint if exists opportunities_category_check;
alter table public.opportunities
  add constraint opportunities_category_check
  check (category in ('Education', 'Development', 'Pastoral', 'Charity', 'Emergency'));

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  message text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, applicant_id)
);

create table if not exists public.opportunity_interest (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  interested_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (opportunity_id, interested_user_id)
);

create index if not exists opportunities_published_created_idx
  on public.opportunities (created_at desc) where status = 'published';
create index if not exists opportunities_donor_idx on public.opportunities (donor_id);
create index if not exists applications_applicant_created_idx on public.applications (applicant_id, created_at desc);
create index if not exists applications_opportunity_idx on public.applications (opportunity_id, created_at desc);
create index if not exists opportunity_interest_opportunity_idx on public.opportunity_interest (opportunity_id, created_at desc);

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid())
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

create or replace function public.can_view_applicant_profile(target_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_id = (select auth.uid())
    or public.is_platform_admin()
    or exists (
      select 1
      from public.applications a
      join public.opportunities o on o.id = a.opportunity_id
      where a.applicant_id = target_id
        and o.donor_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.opportunity_interest oi
      join public.opportunities o on o.id = oi.opportunity_id
      where oi.interested_user_id = target_id
        and o.donor_id = (select auth.uid())
    )
$$;

create or replace function public.owns_opportunity(target_opportunity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.opportunities
    where id = target_opportunity_id and donor_id = (select auth.uid())
  )
$$;

create or replace function public.is_published_opportunity(target_opportunity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.opportunities
    where id = target_opportunity_id and status = 'published'
  )
$$;

create or replace function public.is_applicant_for_opportunity(target_opportunity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.applications
    where opportunity_id = target_opportunity_id and applicant_id = (select auth.uid())
  )
$$;

create or replace function public.is_interested_in_opportunity(target_opportunity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.opportunity_interest
    where opportunity_id = target_opportunity_id and interested_user_id = (select auth.uid())
  )
$$;

create or replace function public.create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, country, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'country',
    'user'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_comboni on auth.users;
create trigger on_auth_user_created_comboni
  after insert on auth.users
  for each row execute procedure public.create_user_profile();

alter table public.profiles enable row level security;
alter table public.opportunities enable row level security;
alter table public.applications enable row level security;
alter table public.opportunity_interest enable row level security;

drop policy if exists "Profiles visible to account owner, admins and relevant donors" on public.profiles;
create policy "Profiles visible to account owner, admins and relevant donors"
  on public.profiles for select to authenticated
  using (public.can_view_applicant_profile(id));
drop policy if exists "Users can update their own basic profile" on public.profiles;
create policy "Users can update their own basic profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant update (full_name, organization, country) on public.profiles to authenticated;

drop policy if exists "Published opportunities are public" on public.opportunities;
create policy "Published opportunities are public"
  on public.opportunities for select to anon, authenticated
  using (status = 'published');
drop policy if exists "Applicants and interested members can follow opportunities" on public.opportunities;
create policy "Applicants and interested members can follow opportunities"
  on public.opportunities for select to authenticated
  using (
    public.is_applicant_for_opportunity(id)
    or public.is_interested_in_opportunity(id)
  );
drop policy if exists "Donors see their own unpublished opportunities" on public.opportunities;
create policy "Donors see their own unpublished opportunities"
  on public.opportunities for select to authenticated
  using (donor_id = (select auth.uid()) or public.is_platform_admin());
drop policy if exists "Donors and admins can publish opportunities" on public.opportunities;
create policy "Donors and admins can publish opportunities"
  on public.opportunities for insert to authenticated
  with check (
    (public.current_profile_role() = 'donor' and donor_id = (select auth.uid()))
    or (public.is_platform_admin() and (donor_id is null or donor_id = (select auth.uid())))
  );
drop policy if exists "Donors can update their own opportunities" on public.opportunities;
create policy "Donors can update their own opportunities"
  on public.opportunities for update to authenticated
  using ((donor_id = (select auth.uid()) and public.current_profile_role() = 'donor') or public.is_platform_admin())
  with check ((donor_id = (select auth.uid()) and public.current_profile_role() = 'donor') or public.is_platform_admin());
drop policy if exists "Donors can remove their own opportunities" on public.opportunities;
create policy "Donors can remove their own opportunities"
  on public.opportunities for delete to authenticated
  using ((donor_id = (select auth.uid()) and public.current_profile_role() = 'donor') or public.is_platform_admin());
grant select on public.opportunities to anon, authenticated;
grant insert, update, delete on public.opportunities to authenticated;

drop policy if exists "Applicants can see their applications" on public.applications;
create policy "Applicants can see their applications"
  on public.applications for select to authenticated
  using (applicant_id = (select auth.uid()));
drop policy if exists "Donors and admins can see opportunity applications" on public.applications;
create policy "Donors and admins can see opportunity applications"
  on public.applications for select to authenticated
  using (
    public.is_platform_admin()
    or public.owns_opportunity(opportunity_id)
  );
drop policy if exists "Community users can apply to published opportunities" on public.applications;
create policy "Community users can apply to published opportunities"
  on public.applications for insert to authenticated
  with check (
    applicant_id = (select auth.uid())
    and public.current_profile_role() = 'user'
    and status = 'pending'
    and public.is_published_opportunity(opportunity_id)
  );
drop policy if exists "Admins can review applications" on public.applications;
create policy "Admins can review applications"
  on public.applications for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());
grant select, insert on public.applications to authenticated;
grant update (status, updated_at) on public.applications to authenticated;

drop policy if exists "Users can express interest in published opportunities" on public.opportunity_interest;
create policy "Users can express interest in published opportunities"
  on public.opportunity_interest for insert to authenticated
  with check (
    interested_user_id = (select auth.uid())
    and public.current_profile_role() = 'user'
    and public.is_published_opportunity(opportunity_id)
  );
drop policy if exists "Users and opportunity owners can see interest" on public.opportunity_interest;
create policy "Users and opportunity owners can see interest"
  on public.opportunity_interest for select to authenticated
  using (
    interested_user_id = (select auth.uid())
    or public.is_platform_admin()
    or public.owns_opportunity(opportunity_id)
  );
grant select, insert on public.opportunity_interest to authenticated;

revoke all on function public.current_profile_role() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.can_view_applicant_profile(uuid) from public, anon;
revoke all on function public.owns_opportunity(uuid) from public, anon;
revoke all on function public.is_published_opportunity(uuid) from public, anon;
revoke all on function public.is_applicant_for_opportunity(uuid) from public, anon;
revoke all on function public.is_interested_in_opportunity(uuid) from public, anon;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.can_view_applicant_profile(uuid) to authenticated;
grant execute on function public.owns_opportunity(uuid) to authenticated;
grant execute on function public.is_published_opportunity(uuid) to authenticated;
grant execute on function public.is_applicant_for_opportunity(uuid) to authenticated;
grant execute on function public.is_interested_in_opportunity(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'opportunities'
     ) then
    alter publication supabase_realtime add table public.opportunities;
  end if;
end;
$$;

-- Promote the intended first administrator from the Supabase SQL editor:
-- update public.profiles set role = 'admin' where id = 'AUTH_USER_UUID';
