# Donors and Funding Opportunity

A private funding directory for Comboni Missionaries, built with Express, EJS and Supabase. Members can find funders, fellowships and search platforms; the administrator alone creates member access, maintains records and sends invitations.

## Phase 1 setup

1. Install Node.js 18 or newer and run `npm install`.
2. Copy `.env.example` to `.env`. Set the Supabase project URL, anon key, service-role key, a long random `SESSION_SECRET`, and `APP_URL` to the app's public base URL.
3. Run `supabase/schema.sql` in the Supabase SQL Editor.
4. Invite your administrator account in Supabase Auth, then run the promotion statement at the end of `supabase/schema.sql` with your email address.
5. In Supabase Auth settings, disable public sign-ups and configure invitation email delivery and the allowed redirect URL (`APP_URL` + `/login`). The app has no public account-creation route; Auth users without an invitation are inactive, and only the administrator can invite or reactivate members.
6. Start the server with `npm start` and open `http://localhost:3000`.
7. Sign in as administrator, invite members from `/admin`, and upload CSV or XLSX records in the import panel.

The database schema creates `records`, `project_ideas`, `project_donors`, `favourites` and `private_notes`. Phases 1 and 2 implement invitation-only access, the funding directory, record details, administrator record management and CSV/XLSX import/export, plus the member home page, favourites, private notes and deadline calendar. Project ideas and dashboards are planned for later phases.

## Import format

The first sheet of an XLSX workbook or a CSV file is accepted (maximum 10 MB, 5,000 data rows and 200 columns). Import supports column mapping and previews up to 10 rows. Existing IDs are updated; new IDs are inserted. Required fields are `id`, `name`, `record_type`, `church_status` and `primary_category`. List fields such as `countries_funded` and `sectors` may use commas, semicolons or `|` between values. Boolean fields accept `true` or `false`. Unreviewed rows default to `tags_check = "Auto-filled - verify"`.

Record contacts and other donor details are accessible only to authenticated, active members. Supabase row-level security also limits record changes to administrators. The service-role key is used only by the server for invitations and bulk imports; never expose it to browser code.

## Deployment

The included Express in-memory session store is suitable for local development only. Use a persistent production session store, HTTPS, a strong `SESSION_SECRET`, and an appropriately restricted Supabase service-role key before deployment. `APP_URL` must match an allowed Supabase Auth redirect URL.
