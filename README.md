# KairoDev

A scroll-driven flight and discovery-call website built with Next.js App Router, TypeScript, React Three Fiber, Drei, GSAP, Lenis, Tailwind CSS, Framer Motion, and React Hook Form.

## Run locally

Requires Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Copy `.env.example` to `.env.local` and restart the development server after changing its values. The flight experience can run before any external services are configured.

```sh
npm run lint
npm run typecheck
npm run build
```

## Configure inquiries and admin

1. Apply [supabase/schema.sql](supabase/schema.sql) in the Supabase SQL editor on a new project. It creates private tables, booking slot constraints and a database-backed request limiter. It initially seeds 10:00–17:00 Tunisia time on weekdays.
2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a high-entropy `RATE_LIMIT_SECRET`. For example, generate the latter with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
3. For admin access, create a Supabase Auth user, set `SUPABASE_ANON_KEY`, and add the user's UUID to `ADMIN_USER_IDS`. Sign in at `/admin`. You can view and export leads, change lead status, edit weekly hours, block dates, verify pending Calendar events, and retry confirmation email.
4. Set `NEXT_PUBLIC_SITE_URL` to the HTTPS production origin. Set the optional public email and WhatsApp variables only after verifying them. Instagram is defined in [lib/site.ts](lib/site.ts).

Supabase credentials and provider keys belong in server-side environment variables. RLS blocks direct visitor access to inquiries. Rate-limit records contain HMAC-derived network identifiers. For ongoing maintenance, periodically remove rows from `rate_limits` whose `created_at` is more than two days old.

## Enable live appointment booking

- Enable Google Calendar API on the OAuth project. Obtain an offline refresh token for the booking host, using an OAuth client you control and a scope that permits reading free/busy and writing calendar events, such as `https://www.googleapis.com/auth/calendar`. Place the OAuth client credentials and refresh token in the corresponding environment variables.
- Set `GOOGLE_CALENDAR_ID` to the calendar for appointments. The authorized host must have write access and Google Meet conferencing enabled. Put optional read-access calendar IDs in `GOOGLE_BUSY_CALENDARS` to exclude their busy time.
- Verify a sending domain in Resend and set `RESEND_API_KEY` and `MAIL_FROM` such as `KairoDev <bookings@your-verified-domain>`. Google Calendar issues the invite and Resend sends the branded confirmation.
- Deploy the Next.js app to Vercel using the repository root, and add the same environment variables to the intended deployment environment. Test on a staging calendar and through Resend before directing public traffic to the form.

Availability uses a rolling 29-day window and two-hour lead time. The server intersects working hours with date blocks, reserved appointments and live Google Calendar free/busy, then checks for new calendar conflicts before creating the event. Supabase prevents simultaneous website requests from reserving the same start time. Google Calendar does not support an atomic free/busy check and insert, so avoid writing overlapping events by hand while a new booking is being confirmed.

Without calendar or mail configuration, the site accepts project inquiries once Supabase is connected. Without Supabase, it shows that online submissions are unavailable and links to Instagram. A submitted appointment is confirmed only after the event and its Meet URL are saved. If Google is still generating the link, the visitor can retry the same request. Admin can verify a pending appointment against Google Calendar. Retain pending rows with uncertain provider state until you have checked the calendar event before releasing the held slot.

Currency ranges and delivery options are editable in [lib/brief.ts](lib/brief.ts). The form captures UTM values received on the landing page in the submitted brief.

## Verification

Playwright covered 390 × 844, 430 × 932, 768 × 1024, 1440 × 900 and 1920 × 1080. Local screenshots are in `qa/`. Checks included forward and reverse scroll, preloader, WebGL and reduced-motion fallback, inquiry, all booking steps, availability conflicts, validation, admin access and CSV export.

Booking and admin checks used local PostgreSQL and provider fixtures for Supabase Auth, Google Calendar and Resend. Live calendar and email verification requires deployment credentials. Browser emulation does not establish performance on physical phones or inside Instagram.

## Art and rendering

- **Gulfstream G650ER** by [Luca Martina](https://sketchfab.com/3d-models/gulfstream-g650er-b88fa0194c2b49ef8560337ab96d7579), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The simplified, relit, Meshopt-compressed derivative is distributed via the [flight reference site](https://book.genzwebdeveloper.com/). Attribution is also included on the site.
- The distant cloud backdrop was generated for KairoDev. Foreground cloud banks, reflections, fog, camera motion and aircraft movement are composed live in WebGL. The reduced-motion and non-WebGL experience uses a poster rendered from the same model.
- Geist, Geist Mono and Instrument Serif are self-hosted through Fontsource.

