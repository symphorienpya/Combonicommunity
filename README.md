# Comboni Connect

A responsive funding-opportunity and community platform built with Express, EJS and Supabase.

## Run locally

1. Install Node.js 18 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set your Supabase project URL, anon key, service-role key and a long random `SESSION_SECRET`.
4. Run `supabase/schema.sql` in the Supabase SQL Editor.
5. In Supabase Auth settings, configure the site URL and email confirmation/SMTP for account verification.
6. Create an initial administrator through Supabase Auth, then promote their profile using the SQL comment at the end of `supabase/schema.sql`.
7. Start the server with `npm start` and open `http://localhost:3000`.

Without Supabase environment variables, the home page uses sample opportunities in read-only demo mode; sign-in, publishing, applications and interests require a configured Supabase project. If Supabase is configured but its schema or connection is unavailable, the platform reports an error instead of presenting sample data as live listings.

## Roles and flows

- **Admin:** create donor accounts, review and approve/decline applications, and monitor published opportunities and community interest.
- **Donor:** publish opportunities, view applicants and review expressed interest for their opportunities. Admin-created donor accounts must change their temporary password at first sign-in.
- **Community member:** sign up, express interest, apply and follow application status from their dashboard.

After sign-in, accounts are routed to their role dashboard: `/dashboard/admin`, `/dashboard/donor`, or `/dashboard/user`. The `/dashboard` route selects the correct destination automatically; `/dashboard/donner` is also accepted as an alias for the donor dashboard.

The public board groups listings by resource type and mission focus. Sidebar counts reflect records currently loaded by the platform; empty categories stay at zero until matching records are published. With Supabase configured, the sidebar receives opportunity changes through a server-sent event stream backed by Supabase Realtime, with a 30-second polling fallback. Dashboard application and interest activity refreshes every 15 seconds.

The board supports Pastoral, Development, Charity and Emergency focus areas. Re-run `supabase/schema.sql` to apply the Charity category constraint and enable the opportunities table in Supabase Realtime.

## Deployment note

The included Express in-memory session store is suitable for local development only. Use a persistent production session store, HTTPS, a strong secret, and an appropriately restricted Supabase service-role key before deployment. Never expose the service-role key to browser code.
