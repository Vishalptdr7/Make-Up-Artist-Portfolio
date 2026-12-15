# Makeup Atelier

A gallery-led bridal makeup portfolio with studio pricing, availability, INR deposit checkout, a private client portal and an administrator workspace. The application runs as one Next.js 16 App Router service with React 19, TypeScript, Turbopack, Tailwind CSS v4 and MongoDB.

For Netlify production, start with [DEPLOYMENT.md](DEPLOYMENT.md). It covers the root directory, managed Next.js build, owner login, database access and release checks.

## Run the portfolio

Use Node.js 22.14 or newer. From the directory containing `package.json`, install the locked dependencies and start the development server.

```sh
npm ci
npm run dev
```

Open [the local portfolio](http://localhost:3000). In local development, an empty `MONGODB_URI` selects the sample catalog. Browsing, filters, look details, the comparison slider, the estimate and the skin-prep checklist work in this mode. Live availability, saving inquiries, payments, private uploads and administrator access require the corresponding services below.

The example identity is Anaya Rao in Mumbai, India. Set the artist, city, country, WhatsApp number with country code, and Instagram handle in `.env.local`. The supplied portraits and comparison pair are illustrative editorial assets. The sample MP4 animates a still portrait with two simulated lighting treatments. Replace these with the artist's client-approved photographs, transformation pairs and video. Website settings let the owner choose up to ten published hero looks and toggle ten additional AI-generated portraits. The seed inserts example reviews as unpublished and unverified. Publish authentic reviews after linking their finished looks and confirming their bookings.

## Connect the database and studio

### Runtime modes and readiness

Set `STUDIO_MODE` explicitly on deployments. With no override, `next start` and other `NODE_ENV=production` processes require production settings. During `next dev`, a configured MongoDB URI selects development and an empty URI selects preview. A production build can compile without deployment secrets.

| Mode | Available behavior |
| --- | --- |
| `preview` | Public sample catalog and interactive booking estimates. Leave MongoDB and private provider credentials unset. |
| `development` | A connected replica set stores content and free inquiries. Leave all Razorpay settings blank for inquiry-only use. To exercise payment flows, set `RAZORPAY_ENABLED=true` and supply a complete test-mode Razorpay configuration, application origin and portal delivery secret. |
| `production` | Uses the live catalog and accepts inquiries. Checkout requires a configured live Razorpay account and a payment-enabled offering. Startup validates settings. Production database access requires a successful readiness probe. |

Production requires a transaction-capable MongoDB deployment, the administrator email, matching HTTPS origins for `APP_URL` and `BETTER_AUTH_URL`, and three distinct secrets of at least 32 characters for admin sessions, portal delivery and cron. Set `TRUSTED_IP_HEADER` to the single-IP header your ingress overwrites. Configure Gmail or Resend, Google Calendar, both matching Cloudinary cloud-name settings and keys, and the artist's WhatsApp recipient number.

For an existing studio, use the same Atlas database and sole owner email to retain the live catalog and login. Keep local development settings on your computer. Configure the host separately, set `STUDIO_MODE=production`, omit `ADMIN_INITIAL_PASSWORD` and supply the public `NEXT_PUBLIC_*` values before the build. The initial map link comes from `NEXT_PUBLIC_STUDIO_MAP_URL`. In Website settings, publish the studio map link to override it without rebuilding. Clear the field and publish to disable the link.

| Optional feature | Production settings |
| --- | --- |
| Online payments | Disabled by default. To activate, set `RAZORPAY_ENABLED=true`, supply all live keys and the webhook signing secret, and enable the Payments section for eligible packages. |
| Private moodboards and contracts | Disabled by default. Set `R2_ENABLED=true` with all four credentials and bucket settings to enable private storage. |
| Automatic WhatsApp alerts | With only `WHATSAPP_ARTIST_NUMBER`, the client must send the prepared message. Configure the complete Meta sender group for automatic delivery. |
| Instagram feed | Keep only the public username for the footer link. Sync is off by default. Set `INSTAGRAM_SYNC_ENABLED=true` with both account ID and access token to activate it later. |

Run `npm run check:production -- --config-only` to check settings without contacting the database or providers. Run the check in the target environment or a clean checkout without local overrides. The command loads missing settings from `.env.local` when present.

Run `npm run check:production` with the target environment before switching traffic. This command validates runtime settings, opens the actual MongoDB connection, initializes required indexes, verifies their unique, sparse and TTL options, and rolls back a test write inside a transaction. It prints field names or a failing database check when configuration needs attention. Provider account access and delivery require their staging checks below.

Point the host's readiness check at `GET /api/health/ready`. A ready instance returns HTTP 200 with `{"status":"ready","mode":"production"}` in production. A failed check returns HTTP 503 with `{"status":"unavailable"}`. Responses disable HTTP caching. Concurrent checks share one database probe per process and reuse its result for up to 60 seconds on the same connection, or two seconds after a failed probe. Preview readiness covers the sample site only.

### Studio setup

1. For a fresh checkout, copy `.env.example` to `.env.local` and enter your local settings. Preserve existing local values if you already have this file. Keep it private and supply deployment settings through the hosting provider.
2. Connect a transaction-capable MongoDB replica set. Use an Atlas database user with read/write and index-creation access to `MONGODB_DB`. Allow the host's egress address or private endpoint in Atlas. A local development URI can use `mongodb://127.0.0.1:27017/?replicaSet=rs0` when that replica set is already initialized. [Atlas connectivity](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
3. Set `APP_URL` and `BETTER_AUTH_URL` to the same origin. Generate separate values for `BETTER_AUTH_SECRET`, `PORTAL_DELIVERY_SECRET` and `CRON_SECRET`. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` once per value. Keep the portal delivery secret stable while confirmation emails are pending.
4. For a new sample database only, run `npm run seed`. It initializes indexes and inserts sample looks, four packages, pricing, FAQs, kit details, hygiene guidance, skin preparation and unpublished reviews in a transaction. Repeated runs preserve edits on existing records.
5. Set `ADMIN_EMAIL` on the host to the owner's login. For first-time setup on the trusted server, run `npm run owner:setup` and privately give the owner the link. It expires in one hour and lets the owner choose a password once. To write the link to a new private file outside the project, use `npm run owner:setup -- --out <private-path.md>`. The same command can issue a fresh link for recovery. Using it does not send an email. The original `npm run admin:create` workflow also supports a password set through a temporary `ADMIN_INITIAL_PASSWORD`. [Better Auth password resets](https://better-auth.com/docs/authentication/email-password)

6. Add the provider settings below. Review the sample services, deposit percentages, content and pricing rules in the dashboard before accepting bookings.

### Edit the portfolio as the owner

Use **Change password** in the dashboard to enter your current password and choose a new one. Other devices are signed out. If you forget the password, choose **Forgot password?** on the sign-in screen. The configured provider sends a single-use link to the configured owner's mailbox. It expires after one hour. Completing a reset signs out all devices. Set the [mail provider](DEPLOYMENT.md#gmail-setup-without-a-custom-domain) and the correct public HTTPS `BETTER_AUTH_URL`. If email delivery is unavailable, use the private server setup command above. Changing the public contact email in the dashboard leaves the owner login unchanged.

Sign in at `/admin` with the configured owner email. **Website settings** controls the artist name, wordmark and logo, location, bio, public contact details, homepage headline and buttons, featured photographs, navigation, section text and visibility, comparison look, footer, colours, fonts and search preview. Add a photograph in **Portfolio** and publish it to make it available for the homepage. Select **Publish website** to apply settings. A second browser tab with older settings will be asked to reload before it can replace a newer revision.

In **Portfolio**, add a look, choose **Publish look**, and use the confirmation link to open its public detail view. **Save draft** keeps it private for later editing. **Save changes** updates an existing published look, and **Unpublish look** returns it to draft. You can also replace photos, before/after pairs and reels, edit tags and products, and change the display order. The homepage gallery and separate package cards are hidden by default. The owner can restore either under **Website settings → Homepage sections**. Visitors can select a package directly in the booking estimate. The other workspace sections manage services, prices, FAQs, preparation and hygiene guides, testimonials, inquiries, bookings, schedules and calendar blocks. Site changes persist in MongoDB and take effect without a build.

In **Credentials**, choose **New credential** to add a certificate, makeup course diploma, achievement or photograph with another artist. Upload an image, enter a title and image description, and choose **Publish credential**. Published items appear in a swipeable carousel, sorted by **Display order** (lowest first). The carousel advances every three seconds while visible and loops back to the first slide. Visitors can pause, play, browse with the arrows, or open any image full-size. Hovering over a slide, focusing it with the keyboard, touching it or opening the image viewer pauses rotation. Visitors who prefer reduced motion can start playback manually. You can edit the year, issuer or collaborator, and caption, save drafts, unpublish, or remove items. Open **Website settings → Homepage sections → Artist credentials** to change the carousel heading and visibility. The seed includes two sample documents and an AI-generated studio photograph, each labeled as an example. To install just these three examples in an existing studio, run `npm run seed -- --credentials-only`.

Open **Beauty menus** to edit the Makeup, Skin and Hair sections above Credentials. The starting menu uses the 15 services, INR ranges and three photographs from the studio flyer. Choose a category to edit its title, introduction, inclusions or cover image. Each service has a name, speciality, minimum and maximum price, visibility setting and optional photo. Reorder services within a category, then choose **Publish menus** to update the public page and the **Your event → Service package** selector. Open **Website settings → Homepage sections → Beauty services** to change the overall heading or hide the presentation section.

Selecting a menu service shows its price range and the estimated total after any guests, travel and active discount. An inquiry records the selected service and both ends of that estimate. The owner confirms the appointment duration and agreed service price when converting the inquiry to a booking. The **Services** editor sets prices, duration and deposit terms for the separate fixed-price booking packages.

The owner login is fixed server-side. Changing the public contact email, Instagram handle or WhatsApp shortcut in Website settings preserves the login and the private inquiry-notification destination. Admin pages, content writes and media uploads require the configured owner's session. Visitors can browse and submit inquiries. Client portal tokens authorize booking-specific actions.

In development, a studio without Cloudinary credentials can upload gallery photos and MP4/WebM reels to its local MongoDB replica set. Uploaded photos are converted to WebP. Production storage uses signed Cloudinary uploads. Upload any locally staged assets to Cloudinary and select those public assets when moving the portfolio to production.

### Seasonal booking offers

In **Seasonal offers**, choose **New offer**, enter an occasion name, start date, end date and whole-number discount percentage, then enable and save it. A Diwali or Holi campaign can be scheduled ahead of time. Both dates count in the studio time zone. Eligibility follows the date the client submits the inquiry or starts checkout, even when their appointment takes place later. When enabled offers overlap, clients receive the largest eligible percentage once.

The public booking section shows the active offer and its dates. The quote applies the percentage to the package and extras together, then calculates the deposit on the discounted total. The saved inquiry or booking keeps a copy of the offer and amounts. Editing, disabling or removing the campaign affects new quotes. A new installation starts with an empty offer list.

With a 100% offer the client can explicitly confirm a complimentary booking. The studio reserves the slot and records a zero balance without creating a payment order.

## Provider configuration

The public booking section includes the itemized estimate, deposit and balance. The standalone Payments section and its navigation links are hidden by default. The owner can manage its visibility under **Website settings → Homepage sections → Payments**.

With a connected database and configured Razorpay account, clients enter event details, obtain a 15-minute hold, review the final server-calculated deposit and balance, and then open Razorpay Checkout. They can choose UPI, card or netbanking as a preference. Razorpay shows the methods available to the merchant and the customer's device. Returning clients use their confirmation link to pay a private booking's balance. The checkout callback is authenticated separately from the webhook that records capture. Test keys display a test-mode notice. Inquiries remain available when the studio has connected its database but has not enabled payments.

**Public media.** Configure a Cloudinary product environment and give both cloud-name settings the same value. The authenticated signer uses the API key and secret to sign a random public ID, allowed formats, timestamp and overwrite policy. The browser uploads to Cloudinary's image or video endpoint. Delivery URLs apply automatic format, quality and width transformations. Keep the API secret on the server. [Cloudinary upload signatures](https://cloudinary.com/documentation/authentication_signatures)

**Private media.** Create a private Cloudflare R2 bucket and issue bucket-scoped object read/write credentials. The server reads, copies and deletes staged objects. Configure a lifecycle rule to expire abandoned objects under `staging/` after one day. Set a CORS policy with the actual website origin. Include the local development origin only in your development bucket. [Cloudflare R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/)

```json
[
  {
    "AllowedOrigins": ["https://studio.example.com"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

The browser receives a five-minute signed PUT for an exact size and MIME type. Completion checks size, metadata and file signature, then promotes the inspected object to a new private key. Each form accepts up to three JPEG, PNG or WebP files of up to 5 MiB each. The admin contract uploader accepts one PDF up to 5 MiB. Authenticated moodboard previews and token-authorized contract downloads use 90-second signed GET URLs.

**Payments.** Configure matching Razorpay key ID and secret, enable automatic capture, and enable UPI, card and netbanking methods available to the merchant. Register the public HTTPS endpoint `/api/webhooks/razorpay` for `payment.captured` and `payment.failed`. Put its signing secret in `RAZORPAY_WEBHOOK_SECRET`. Set up the endpoint and keys separately in test and live mode. Razorpay Checkout receives the public key ID from the server. [Razorpay webhook validation and testing](https://razorpay.com/docs/webhooks/validate-test/)

**Email.** For a dedicated Gmail sender see [Gmail setup](DEPLOYMENT.md#gmail-setup-without-a-custom-domain). For Resend, verify the studio's sending domain, set `RESEND_FROM` to a sender on that domain and provide a sending API key. Confirmation emails contain the portal link. After an automatic refund is processed, the client receives its reference. [Resend sender domains](https://resend.com/docs/dashboard/domains/introduction)

**Google Calendar.** Enable the Calendar API in the service account's Google Cloud project. Share the studio calendar with its service-account email using permission to make changes to events. Configure the calendar ID, service-account email and PEM private key. The implementation uses the Calendar events scope. Confirmed bookings export with a stable event ID and private booking code. Sync imports opaque external events, expands recurring events and honors all-day end dates and studio-local noon. The admin calendar can trigger a sync immediately. [Google Calendar sharing](https://developers.google.com/workspace/calendar/api/concepts/sharing)

**Instagram and public WhatsApp shortcut.** To enable feed sync, set `INSTAGRAM_SYNC_ENABLED=true` and provide an Instagram Login access token with `instagram_business_basic` for the artist's professional account, its Instagram ID and a Graph API version supported by that account. The cron caches media for the optional Instagram section. Renew the token before expiry. Set `NEXT_PUBLIC_WHATSAPP_NUMBER` to show the public click-to-chat shortcut. The inquiry recipient is set separately below. [Instagram API with Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)

### Send inquiries to the artist on WhatsApp

Set `WHATSAPP_ARTIST_NUMBER` on the server to the artist’s confirmed number including country code. With only this setting, **Send inquiry** saves the lead and opens a receipt with **Message the artist on WhatsApp**. The client reviews the prefilled message and taps **Send** in WhatsApp. The receipt works on mobile and WhatsApp Web. Keep any existing recipient setting when merging the rest of `.env.example` into `.env.local`.

For automatic alerts, connect a registered WhatsApp Business Platform sender. Confirm the artist has agreed to receive inquiry alerts at the destination number. Configure a system-user access token with `whatsapp_business_messaging` access to the sender in `WHATSAPP_ACCESS_TOKEN`, its sending phone number **ID** in `WHATSAPP_PHONE_NUMBER_ID`, and a supported API version in `WHATSAPP_GRAPH_VERSION`. Use an artist recipient distinct from the sending business number. Keep the token in the host's secret settings. [Meta Cloud API guide](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api) · [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy)

Submit a text template for approval in WhatsApp Manager using **positional** variables and a body component. Set `WHATSAPP_TEMPLATE_NAME` and `WHATSAPP_TEMPLATE_LANGUAGE` to its approved name and language code. The text below matches the nine fields the app sends, in order. [Meta text template example](https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text)

> You have a new makeup inquiry. Reference {{1}}. Client {{2}}, phone {{3}}, requested {{4}} for {{5}}. Session {{6}}, ready by {{7}}. Venue {{8}}. Estimated total {{9}}. Open the studio dashboard to follow up.

With all six settings active, submitting a free inquiry saves the record and a single artist notification in the same database transaction. The server attempts delivery immediately after returning the receipt. Schedule `/api/cron/outbox` every minute to retry pending alerts. Operators can see **Queued for the artist**, **Awaiting retry**, or **Accepted by WhatsApp** in **Admin → Inquiries**. Acceptance records Meta’s message ID. Handset delivery and read receipts are outside this integration. A lost provider acknowledgment can result in another alert with the same inquiry reference.

The artist receives the client’s name and phone, service, date, time, venue, estimate and reference. Skin notes and private moodboards stay in the dashboard. The client can retry an unchanged form after losing their connection with the same submission key. Automatic sending applies to the free inquiry action. For a release check, run `npm run check:production` with the complete sender configuration. In staging, submit a test inquiry and confirm that the artist’s opted-in test handset actually receives it.

## Booking and payment behavior

- All amounts are integer paise. The server reads the active service and current pricing rules for each inquiry, hold and manual conversion. The estimate includes the base price, extra guests, distance beyond included kilometres and the supplement for an early call. Call time is ready-by time less the package duration. The deposit is rounded once to the nearest paise.
- Dates are studio-local `YYYY-MM-DD` strings. Morning ends at noon and evening begins at noon. A service spanning noon needs a full-day slot. Overnight or conflicting requests can be submitted as free inquiries. Staff can agree a revised time with the client before conversion. The booking horizon is 365 days.
- Starting deposit checkout reserves the appointment for 15 minutes. A MongoDB transaction creates its inquiry, booking and block together. A second unique multikey index gives a full-day block both half-day claims. Overlapping requests receive HTTP 409. The calendar and acquisition queries ignore expired holds immediately, independent of the TTL monitor.
- Each unchanged checkout can retry with the same `Idempotency-Key`. A leased order operation and a deterministic Razorpay receipt recover an interrupted provider response. The hold returns its deposit in `amount`, the full price in `totalAmountMinor` and the post-deposit balance in `balanceDueMinor`. Verified capture makes the slot permanent, confirms the booking and queues email and calendar delivery in the same transaction.
- A capture after expiration, loss of the hold, or a newly imported Google conflict queues a full refund. It leaves any replacement reservation intact. The outbox retries provider calls with backoff and checks refund processing before sending notice. Inspect outstanding `Outbox` records, `attempts` and `lastError` if jobs stop progressing. A failed provider refund needs reconciliation in Razorpay.
- A manual inquiry conversion confirms the appointment with the full total outstanding. The admin can share the private portal link and rotate it to revoke the old one. Automatic confirmations store the SHA-256 token hash on the booking and an encrypted delivery copy in the outbox until email succeeds. The portal can create one payable balance order for the amount due.
- In **Admin → Bookings**, open a pending or confirmed appointment and choose **Cancel booking**. Confirming the action releases its date claim and revokes the private portal. Calendar removal is queued for the outbox. Payment history keeps the Razorpay order, captured payment and refund references for reconciliation. Review payments captured before cancellation under the studio's signed agreement. Payments captured against an order after cancellation enter the automatic refund workflow.
- After the appointment date has passed in the studio's time zone, choose **Mark completed** on its confirmed booking. The client keeps portal access and can pay any outstanding balance.
- Google sync keeps an external-busy snapshot alongside the block records. Removing an overlapping local block leaves the external appointment busy. A reported sync conflict on a confirmed appointment needs the artist's attention.

### Checkout verification

After Razorpay Checkout returns, send its three fields as JSON to `POST /api/payments/verify`. The endpoint authenticates the response using the stored order ID, the returned payment ID and HMAC-SHA256 with `RAZORPAY_KEY_SECRET`. Unknown orders and invalid signatures receive the same HTTP 401 response. The webhook remains responsible for confirming capture and updating the booking. [Razorpay Standard Checkout verification](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/)

```json
{
  "razorpay_order_id": "order_9A33XWu170gUtm",
  "razorpay_payment_id": "pay_29QQoUBi66xm2f",
  "razorpay_signature": "<signature returned by Checkout>"
}
```

A valid proof receives `status`, `paymentType` (`deposit` or `balance`), `amountMinor` in paise, `currency` (`INR`) and `bookingCode`. The browser can resubmit the same proof to check progress. The endpoint sets `Cache-Control: private, no-store` and allows 120 checks per IP per ten minutes.

| Status | Meaning |
| --- | --- |
| `awaiting_capture` | Checkout is authentic and the studio is waiting for the matching capture or failure event. |
| `captured` | The signed webhook recorded capture for this payment attempt. |
| `refund_pending` | The recorded capture requires an automatic refund. |
| `refunded` | The refund processor has recorded the completed refund. |
| `failed` | The studio received a failure event for this payment ID. Another attempt on the same order has its own status. |

## Docker deployment

**Production with Atlas.** Use a Linux container host with Docker BuildKit. From the project root, export the public `NEXT_PUBLIC_*` values shown in `.env.example` into the build shell. The image embeds these public settings, fonts and portfolio assets. Supply Atlas and provider credentials at runtime through the host's secret store.

```sh
docker build --target runtime --build-arg NEXT_PUBLIC_ARTIST_NAME --build-arg NEXT_PUBLIC_CITY --build-arg NEXT_PUBLIC_COUNTRY --build-arg NEXT_PUBLIC_WHATSAPP_NUMBER --build-arg NEXT_PUBLIC_INSTAGRAM_USERNAME --build-arg NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME --build-arg NEXT_PUBLIC_STUDIO_MAP_URL -t makeup-atelier:release .
docker build --target tools -t makeup-atelier:tools .
```

The runtime image starts `node server.js` as the unprivileged Node user and defaults to `STUDIO_MODE=production`. Its health check calls `/api/health/ready`. For a single host behind an HTTPS reverse proxy, the following commands use a private, Docker-format runtime environment file. Supply the production settings described above and leave the bootstrap password out of this file. Export `ADMIN_INITIAL_PASSWORD` in the shell just for the administrator-creation command.

```sh
docker run --rm --env-file .env.runtime makeup-atelier:tools npm run seed
docker run --rm --env-file .env.runtime -e ADMIN_INITIAL_PASSWORD makeup-atelier:tools npm run admin:create
docker run -d --init --restart unless-stopped --name makeup-atelier --env-file .env.runtime -p 127.0.0.1:3000:3000 makeup-atelier:release
```

Seed a new database once and review its sample content before opening the site. The tools image also supports `npm run check:production`. Rebuild the runtime image after changing public branding. Configure the scheduler and trusted ingress described below on the hosting platform. [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

**Local stack with Compose.** Configure `.env.local` as above, set `ADMIN_EMAIL`, use independently generated secrets for the studio, and temporarily set `ADMIN_INITIAL_PASSWORD`. Local provider testing uses sandbox or test credentials. Use Docker Compose v2 with Linux containers.

```sh
docker compose --env-file .env.local run --build --rm tools npm run seed
docker compose --env-file .env.local run --rm tools npm run admin:create
docker compose --env-file .env.local up --build -d app
docker compose --env-file .env.local ps
```

The first command starts MongoDB, initializes `rs0` and waits for a writable primary before seeding `atelier_local`. Remove the initial password from `.env.local` after provisioning. Open [the local studio](http://localhost:3000). Compose uses `STUDIO_MODE=development`, publishes the app on loopback and keeps its unauthenticated development database on an internal network. A named volume preserves data across `docker compose --env-file .env.local down` and subsequent starts. Production deployments use the Atlas connection above.

## Deploy and schedule

Deploy to a Node.js host with HTTPS, MongoDB connectivity and a scheduler. The available Sites Worker runtime lacks the raw TCP access used by the MongoDB driver. A Node.js deployment runs the full monolith. Set the public variables before the production build and server-only secrets in the runtime environment. [Next.js deployment](https://nextjs.org/docs/app/getting-started/deploying)

```sh
npm ci
npm run typecheck
npm run build
npm start
```

Use an ingress that overwrites a single-valued client-IP header on every request. Set `TRUSTED_IP_HEADER` to that header for per-IP quotas. With the setting empty, requests share a conservative per-route bucket. Keep private portal paths and signed URLs out of access logs and analytics because they carry access credentials.

For Netlify, use the [deployment guide](DEPLOYMENT.md) and its single-site scheduler. The included `vercel.json` declares the three schedules for Vercel deployments on plans supporting minute-level cron. Set `CRON_SECRET` in the production environment. For another Node.js host without a scheduler, schedule authenticated GET requests to the endpoints below using the server-side header `Authorization: Bearer <CRON_SECRET>`. [Vercel cron configuration](https://vercel.com/docs/cron-jobs)

| Endpoint | Suggested interval | Work |
| --- | --- | --- |
| `/api/cron/outbox` | Every minute | Expire unpaid bookings and retry pending artist WhatsApp alerts, confirmations, calendar updates and refunds |
| `/api/cron/calendar-sync` | Hourly | Refresh external busy intervals for the coming year |
| `/api/cron/instagram-sync` | Every six hours | Refresh the public Instagram cache |

In staging, verify a free inquiry reaches the owner dashboard, then check the selected WhatsApp delivery mode. Test only the optional providers you enable. For payments, complete a Razorpay test-mode deposit and balance payment through a publicly reachable webhook. Verify the confirmation email, mirrored calendar event, signed R2 upload and download, Cloudinary media delivery and Instagram synchronization with the intended accounts. Use production credentials and the HTTPS production origin when promoting the release.

## Verification

The release includes an HTTP regression for the payment lifecycle. After `npm run build`, set `TEST_MONGODB_URI` to a disposable replica set and run `npm run test:payments:http`. It starts the built server on loopback, seeds an isolated database, and exercises deposit checkout, conflicting holds, callback authentication, signed webhook delivery and replay, the confirmation email's portal link, and the final balance payment. The server's external HTTP calls use local provider doubles for this test. No real payment details or external accounts are used.

`npm test` runs Node's test runner through `tsx`. Database integration suites run when `TEST_MONGODB_URI` is exported in the test process. They create and drop uniquely named test databases. Point the variable at an isolated replica set whose user can manage those test databases.

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017/?replicaSet=rs0'
npm test
npm run typecheck
```

The delivery was tested against a local MongoDB replica set. The suite covers simultaneous full-day and half-day claims, strict interval coverage, pricing, webhook signatures and replay, lost order responses, expired holds, balance capture, portal rotation, Google conflicts, admin sign-in, inquiry conversion and private upload signing. Provider HTTP responses in these automated payment and calendar scenarios are simulated. The upload tests exercise signature generation and validation locally. Live provider delivery is a separate staging check.

## Project structure

```text
atelier/
  app/
    (public)/page.tsx
    admin/layout.tsx
    admin/page.tsx
    admin/login/page.tsx
    portal/[token]/page.tsx
    api/
      admin/choices/route.ts
      admin/media-sign/route.ts
      admin/workspace/[section]/route.ts
      auth/[...all]/route.ts
      availability/route.ts
      health/ready/route.ts
      bookings/hold/route.ts
      offers/active/route.ts
      payments/verify/route.ts
      inquiries/route.ts
      uploads/moodboard/route.ts
      uploads/moodboard/complete/route.ts
      portal/[token]/balance/route.ts
      portal/[token]/contract/route.ts
      webhooks/razorpay/route.ts
      cron/calendar-sync/route.ts
      cron/instagram-sync/route.ts
      cron/outbox/route.ts
    error.tsx  globals.css  icon.svg  layout.tsx  robots.ts  studio.css
  components/
    admin/forms.tsx  admin/login.tsx  admin/workspace.tsx
    ui/button.tsx  ui/dialog.tsx
    payment-section.tsx  payment-status.tsx  payments.css
    seasonal-offer.tsx
    booking-api.ts  booking-studio.tsx  client-guide.tsx  cover-story.tsx
    lookbook.tsx  masthead.tsx  moodboard-upload.tsx  portal-balance.tsx
    razorpay-checkout.ts  studio-calendar.tsx  studio.css
  lib/
    admin/data.ts  admin/http.ts  admin/validators.ts
    auth.ts  brand.ts  utils.ts
    booking/admin.ts  booking/checkout.ts  booking/http.ts  booking/locks.ts
    booking/payment-config.ts  booking/confirmation.ts
    booking/orders.ts  booking/outbox.ts  booking/portal.ts
    booking/validation.ts  booking/webhook.ts
    catalog/media.ts  catalog/offers.ts  catalog/read.ts  catalog/sample.ts  catalog/types.ts
    db/connect.ts  db/models.ts
    integrations/calendar.ts  integrations/notifications.ts
    integrations/r2.ts  integrations/razorpay.ts  integrations/whatsapp.ts
    booking/inquiry-messaging.ts
    pricing/calculate.ts  pricing/offers.ts
    runtime/config.ts  runtime/readiness.ts
  public/
    films/rose-study.mp4
    images/after.webp  images/before.webp
    images/bridal-hero.webp  images/bridal-mobile.webp
    images/look-1.webp  images/look-2.webp  images/look-3.webp
    images/look-4.webp  images/look-5.webp  images/look-6.webp
  scripts/check-production.ts  scripts/create-admin.ts  scripts/seed.ts
  scripts/test-payment-http.mjs
  tests/
    booking-domain.test.ts  booking-replica.test.ts  checkout-client.test.ts  readiness.test.ts
    seasonal-offers-replica.test.ts  offer-pricing-replica.test.ts
    fixtures/payment-providers.cjs
    studio-replica.test.ts  studio.test.ts  inquiry-whatsapp-replica.test.ts  whatsapp-provider.test.ts
  .env.example  .gitignore  AGENTS.md  README.md
  instrumentation.ts  next-env.d.ts  next.config.ts  package.json  package-lock.json
  components.json  postcss.config.mjs  netlify.toml  tsconfig.json  vercel.json
  .dockerignore  Dockerfile  compose.yaml
```

`lib/db/models.ts` defines the studio collections, including seasonal offers and credentials, and the support records for order leases, booking sequences, rate limits, calendar snapshots and the transactional outbox. Better Auth manages its own authentication collections in the same database. The catalog cache uses the `portfolio` tag. Offer eligibility is read separately on each new quote using the current studio date.

<details>
<summary>Sample image provenance and generation prompts</summary>

The built-in ImageGen tool generated the images from the following prompts. The six portfolio squares and two comparison frames were cropped from their respective sheets. The desktop and mobile hero files use different crops of the same original. The sample portfolio text and product lists are illustrative styling briefs.

**Hero** · `public/images/bridal-hero.webp` and `public/images/bridal-mobile.webp`

Create a single ultra-wide 2.5:1 luxury bridal beauty editorial photograph for an Indian makeup artist portfolio hero. Carefully art-direct for a website with white typography over the LEFT 42 percent, so that space must be EMPTY dark matte espresso/chocolate background with no accessories and no gradient banding. On the RIGHT 55 percent an exquisite adult Indian bride with glistening medium bronze skin, soft anatomically natural features, eyes softly lowered, three quarter face turned to left, delicate rose-brown lip, brushed sculpted eyebrows and champagne shimmer eyelids illuminated by dramatic amber late-afternoon light. Hair pulled back into a sleek low bun adorned with off-white jasmine, gold kundan jhumka earrings, tiny red bindi, textured opulent deep oxblood Indian sari with antique gold border draped across her far shoulder. Her face is the hero, close in and luminous. Subject's face centered at x73%, y42%, top of head within frame, shoulders in frame. Low-key studio moody brown like an expensive Indian bridal magazine cover. Natural real fine skin pores, refined and intimate, slight film grain, 85mm luxury fashion photography, sensual chiaroscuro. Right edge is also deep warm brown. No typography or lettering, graphics, logos, borders or watermarks.

**Portfolio** · `public/images/look-1.webp` through `public/images/look-6.webp`

Produce one editorial beauty contact sheet, EXACTLY a 3-column by 2-row grid of six different photographs. All six panels same size, aligned edge-to-edge, no gutters or lines of any kind, no text. Overall 3:2 landscape aspect ratio, individual image cells square, each a close portrait capturing head, shoulders. Indian luxury magazine photography. Top left: adult Indian bride wearing ornate red and antique gold bridal sari and maang tikka, textured copper lids, direct gaze, face turned slightly left, warm beige backdrop. Top middle: adult Indian woman in contemporary pastel rose satin, tousled black wavy hair swept to side, glossy rose-nude soft glam, delicate gold earrings, muted dusty rose daylight backdrop. Top right: deep-skinned Indian fashion model with slicked-back hair wearing a sculptural metallic gold earring, barely visible burgundy silk dress, glamorous bronze graphic eyeliner, sultry direct eye contact, ochre paper backdrop. Bottom left: elegant woman with lighter olive Indian complexion, sparkling sage green embroidered lehenga, loose updo, a single statement gold earring, terracotta skin and peach lips, softly blurred warm stone. Bottom middle: deep brown Indian woman, rich red lip, muted wine garment, dark chocolate studio background. Bottom right: medium toned Indian bride in pale ivory veil and jasmine blossoms, pleased serene smile, wine and antique gold accessories. Highly varied poses and different real-looking subjects, genuine skin pores, sophisticated natural light, high production professional editorial beauty photographs. Fill the entirety of each panel; these will be cropped into 6 individual image assets for a professional makeup atelier website. No graphics, no lettering, no logos.

**Comparison** · `public/images/before.webp` and `public/images/after.webp`

Make a 2:1 horizontal diptych, two equal SQUARE closeup beauty studio photos of precisely the same adult Indian woman in precisely the SAME POSE, lens, lighting and identical crop at eye level, head straight-on, looking at camera, hair off face behind ears, center part. This is a makeup artist's illustrative before-and-after. Keep all features, brows, eyes, nose, ears exactly aligned between both frames. Frame one at left: natural bare skin, light freckles, soft pigmentation and texture, natural lips, no makeup. Frame two at right: sophisticated rose-gold soft glam with glossy nude lips, satin skin, sculpted bronze eyes, defined lash line, artfully groomed brows. Cream stone background in both, cream sleeveless top, relaxed expression, 85mm photo with editorial soft afternoon sidelight, photos extend edge to edge, no gap and no border at center, NO words labels numbers logos or graphic overlays.

</details>
#   M a k e - U p - A r t i s t - P o r t f o l i o  
 