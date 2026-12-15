# Ritu’s Glam on Netlify

## From GitHub to a first production release

1. Review the Git changes and include new source files, the lockfile, `netlify.toml`, `netlify/functions/`, and the move of the old proxy guard into the server-side owner checks. Push the reviewed changes to **main** when ready. The GitHub repository root must contain `package.json`, `app/`, `lib/`, `public/`, and `netlify.toml` together.
2. In Netlify choose **Add new project → Import an existing project → GitHub**. Choose the correct repository and `main` as the production branch. Keep automatic publishing enabled if future pushes should go live after successful builds. The Git connection and branch selection are Netlify account settings.
3. Choose `ritusglam` as the project name if available. Confirm the assigned HTTPS URL before setting the origins below.
4. Leave the [Base and Package directory fields](https://docs.netlify.com/build/configure-builds/overview/) blank in the UI. The repository config sets base to `.`. Remove stale overrides like `/opt/build`, drive letters, or parent workspace paths. Confirm build command **npm run build:netlify**, publish directory **.next**, functions directory **netlify/functions**, and Node **24**. Avoid static SPA rewrites or a second legacy Next.js plugin.
5. Follow [Netlify’s import instructions](https://docs.netlify.com/build/environment-variables/get-started/) under **Project configuration → Environment variables → Add a variable → Import from a .env file**. Transfer the selected entries from your private local file. Review optional groups, context and exclusions below. If the initial wizard only shows individual inputs, use the same values there. Complete configuration before allowing production traffic.
6. Resolve external service requirements, check the queue and use **Deploy** when you approve the release. Verify that the log includes the SSR handler and three scheduled functions. Complete the release checks below before taking bookings.

## Project settings

Use the repository folder containing `package.json`, `package-lock.json` and `netlify.toml` as the base directory. Include the complete working tree, especially new source files used by the current site. Never include `.env.local`, generated Next.js output, Netlify state or dependencies.

The checked-in configuration uses Node 24, `npm run build:netlify`, the `.next` publish directory and Netlify’s [managed Next.js adapter](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/). SSR, authentication, booking, callbacks and API routes need this adapter. A static export or a drag-and-drop upload of the build folder cannot run them. Netlify manages startup. Leave `STUDIO_STANDALONE_BUILD` unset. Check the build and function runtime logs for Node 24. If an older site overrides the Functions runtime, use the [runtime setting](https://docs.netlify.com/build/functions/configuration/) `AWS_LAMBDA_JS_RUNTIME=nodejs24.x` in the UI.

The Netlify command uses Next.js Webpack to avoid local Windows symlink failures during adapter packaging. Normal `npm run build` and `npm run dev` retain Turbopack. Both build paths support server rendering. The shared owner guard checks for a Better Auth cookie, verifies the session and checks the owner email at the server. Login and setup remain public.

## Environment variables

Use Netlify’s [environment settings](https://docs.netlify.com/build/functions/environment-variables/) and keep production values scoped to the production context. Make server settings available to Functions. Make public and build-time values available to Builds as well. Only `NEXT_PUBLIC_*` values are intended to be public. Never paste secrets into the repository, public variables, URLs or screenshots.

| Setting | Production value |
| --- | --- |
| `STUDIO_MODE` | `production` |
| `APP_URL`, `BETTER_AUTH_URL` | The identical primary HTTPS origin, with no path, query or fragment. Update both when switching to a custom domain. |
| `STUDIO_TIMEZONE` | `Asia/Kolkata` |
| `TRUSTED_IP_HEADER` | Netlify’s [connecting IP header](https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665) is `x-nf-client-connection-ip`. Verify the SSR request actually receives one authoritative address from Netlify. Missing or invalid values share a quota. |
| `MONGODB_URI`, `MONGODB_DB` | The intended Atlas replica set and database with the existing owner and published content. Verify restricted network access from the function region. Do not run seed or owner provisioning against the existing database. |
| `ADMIN_EMAIL`, `BETTER_AUTH_SECRET`, `PORTAL_DELIVERY_SECRET`, `CRON_SECRET` | Keep the configured owner email and existing secrets. Each secret must be distinct and at least 32 characters. Omit `ADMIN_INITIAL_PASSWORD` and `TEST_MONGODB_URI`. |
| `CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Match both cloud names. Test signed direct upload, publish, replacement and cleanup using a disposable folder. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_CALENDAR_ID` | Preserve PEM line breaks or escaped newlines. [Share the studio calendar](https://support.google.com/calendar/answer/37082?hl=en) with the service account as **Make changes and see event details** (also called **Make changes to events**). Private events require the writer role. Leave sharing administration off. Test creation, busy-time import and cancellation on an isolated calendar. |
| `EMAIL_PROVIDER` | Use `gmail` for a dedicated studio Gmail mailbox. The default is `resend` for existing verified domains. Set this in production Functions together with the selected credentials. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Gmail only. Enter the full studio Gmail address and an app password privately, or use the existing SMTP settings in the next row. |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | For an existing Gmail SMTP setup, import these three private settings with `EMAIL_PROVIDER=gmail` and leave both `GMAIL_*` fields empty. The host must be `smtp.gmail.com`. The app uses TLS on port 465. |
| `RESEND_API_KEY`, `RESEND_FROM` | Resend only. Use a sending key and sender on a [verified domain](https://resend.com/docs/dashboard/domains/introduction). Gmail addresses cannot be verified as Resend senders. |
| `WHATSAPP_ARTIST_NUMBER` | Confirm the inquiry recipient independently of the public contact number. Use international digits. Leave the optional sender and template variables unset for manual Click-to-Chat. Review the draft and press Send in WhatsApp. |
| Other `NEXT_PUBLIC_*` settings | Configure public branding, map, Instagram and contact details before build using `.env.example` as the key list. Review any owner dashboard overrides. |
| `RAZORPAY_ENABLED`, `R2_ENABLED` | Leave both unset or set each to `false` for this launch. Omit provider credentials. Both default to off, even if old keys exist. Estimates, inquiries, manual confirmations, historical records and Cloudinary portfolio uploads remain available. |
| Instagram profile | Keep `NEXT_PUBLIC_INSTAGRAM_USERNAME=ritus_glam07`. Leave `INSTAGRAM_SYNC_ENABLED` unset or `false`. Omit `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` and `INSTAGRAM_GRAPH_VERSION` for launch. |

### Scopes and optional groups

- **Builds and Functions** need `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` and the existing public values for `NEXT_PUBLIC_ARTIST_NAME`, `NEXT_PUBLIC_CITY`, `NEXT_PUBLIC_COUNTRY`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_INSTAGRAM_USERNAME` and `NEXT_PUBLIC_STUDIO_MAP_URL`. Set the non-secret mode, URLs and timezone for both scopes as well. Review owner overrides. Public defaults are bundled at build time.
- **Production Functions** need all the private server values from the table. If granular scope controls are unavailable, restrict production variables to trusted production builds and functions. Ensure previews have no access to customer data or provider secrets. Rebuild to apply changed variables.
- **Skip** `ADMIN_INITIAL_PASSWORD`, `TEST_MONGODB_URI`, `STUDIO_STANDALONE_BUILD`, `NETLIFY_DEV`, `NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE` and `PORT`. The host supplies `SITE_ID` and `URL`. Never commit a private environment file.
- **Private storage** can be reactivated independently. Set `R2_ENABLED=true` with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. Use a private bucket and allow signed browser PUT and GET requests from the approved HTTPS origin. Redeploy and verify a test moodboard and contract. Disabling storage stops new links and uploads. Existing signed URLs last until expiry.
- **Online payments** can be reactivated independently. Test in isolation first. Set `RAZORPAY_ENABLED=true` with `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. Configure `/api/webhooks/razorpay` on the canonical HTTPS site for `payment.captured` and `payment.failed`. Use live keys in production. Redeploy and enable the Payments section in the dashboard for eligible packages. Individual beauty menu services remain inquiry-only. Before turning payments off again, reconcile pending checkouts, webhooks and refunds. Disabled gateways reject callbacks and pause queued refunds until reactivated.
- **Instagram** links to the profile in the footer independently of feed sync. The owner can edit the username in Website settings. To activate the feed later, authorize the professional account and set `INSTAGRAM_SYNC_ENABLED=true`, `INSTAGRAM_ACCESS_TOKEN` and `INSTAGRAM_ACCOUNT_ID` in production Functions. Optionally set `INSTAGRAM_GRAPH_VERSION`. Redeploy, verify the first successful sync, then show the Instagram section in Website settings. The scheduled function skips forwarding the job while sync is off. Google uses a service account. There is no Google or Instagram OAuth callback in this app.
- **Free WhatsApp drafts** need the intended `WHATSAPP_ARTIST_NUMBER`. Leave `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` and `WHATSAPP_GRAPH_VERSION` unset. These belong to the optional automatic sender. The public phone in the dashboard is independent of the inquiry recipient.

### Gmail setup without a custom domain

If your local file already uses `SMTP_HOST=smtp.gmail.com`, `SMTP_USER` and `SMTP_PASSWORD`, keep those names in Netlify production Functions as well. Keep `EMAIL_PROVIDER=gmail`. Use that complete set in place of the two `GMAIL_*` fields in step 2. Values from different credential pairs are never combined.

1. Use a dedicated studio mailbox. Enable [Google 2-Step Verification](https://myaccount.google.com/security) and create an [app password](https://myaccount.google.com/apppasswords) for the studio. Some account types restrict this option. See [Google’s guidance](https://support.google.com/accounts/answer/185833?hl=en).
2. Set `EMAIL_PROVIDER=gmail`, `GMAIL_USER` and `GMAIL_APP_PASSWORD` in the private local environment and the Netlify production Functions environment. The app uses the authenticated Gmail address as the sender. Google’s four groups of four characters can be entered together or with spaces. Never enter a regular Google password or put credentials in a public variable. Omit Resend credentials on Netlify for this option. The sender and `ADMIN_EMAIL` serve separate purposes.
3. Run `npm run check:bookings` locally after saving the private settings. It checks Calendar access, the manual WhatsApp destination suffix and [SMTP sign-in](https://nodemailer.com/smtp). No email or Calendar event is created. A local check cannot establish connectivity from Netlify. The production configuration check also requires the actual HTTPS origins.
4. Verify the host can reach Gmail on TLS port 465 and use a controlled mailbox for one reset after deployment. Monitor quota and provider blocks. A Google account password change can revoke the app password. Rotate it in both environments if needed.
5. The chosen provider handles existing reset, booking and refund email paths. Changing providers does not add new notifications to manual confirmations. The app never falls back to a second sender after an uncertain response. Gmail SMTP can accept a message before a connection drops. Check Sent and the job history before retrying. The same job uses a stable Message-ID, which alone cannot guarantee duplicate suppression.

### URLs, Atlas and owner access

If assigned, use `APP_URL=https://ritusglam.netlify.app` and `BETTER_AUTH_URL=https://ritusglam.netlify.app`. In hosted SSR, blank or HTTP loopback origins fall back to the trusted Netlify site URL. Set both explicitly for schedules. When moving to `https://www.ritusglam.com`, configure DNS and the primary domain, verify TLS, change both values, update allowed storage origins and payment webhooks, then rebuild. Redirect aliases to the primary host. Sign in again on the new domain. No code change is needed.

Retain the original Atlas SRV connection string and database name. Keep credentials URI-encoded, TLS verified and the replica set running. Check read, write, collection, index and transaction permissions. In Atlas **Network Access** allow the actual deployment’s outbound IPs or approved egress range. A laptop IP or the website’s DNS record does not grant serverless access. If outbound addresses vary, confirm a compliant egress option with Netlify before launch. Do not open the database to the entire internet as a workaround. See [Atlas access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/) and [serverless connection guidance](https://www.mongodb.com/docs/atlas/manage-connections-aws-lambda/).

Sign in at `/admin/login` with the existing owner’s email and password. Do not create another administrator. The existing password recovery flow sends a private `/admin/setup` link through the selected mail provider. Confirm delivery with a controlled mailbox. Never run `seed`, `admin:create` or `owner:setup` in the build command.

Use separate preview settings. For a read-only sample preview choose `STUDIO_MODE=preview` and omit private provider and database credentials. For transactional QA use an isolated replica, synthetic identities and sandbox providers. The app rejects Razorpay test keys in production mode. Use development mode only for private sandbox tests.

## Jobs and duplicate prevention

The three [scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/) run on the published site in UTC. The outbox is scheduled every minute, Calendar at minute 5 every hour, and Instagram at minute 15 every six hours. That is 44,040 scheduled triggers per 30 days, plus the authenticated API requests when enabled. Review plan usage and function timeouts before enabling. Guarded functions can still be invoked by the platform.

1. Initially omit `NETLIFY_SCHEDULER_SITE_ID`. This stops the scheduled wrappers from forwarding requests. It does not disable normal interactive bookings or an existing external scheduler.
2. Reconcile outstanding jobs with the studio owner, especially past bookings. Verify calendar write permissions, provider settings and delivery destinations before allowing processing. Keep one active scheduler and one payment webhook destination across all hosts. Retire overlapping Vercel or external schedules before cutover.
3. After approval, set `NETLIFY_SCHEDULER_SITE_ID` in production Functions to the primary Netlify **Project ID** (site ID). Leave this variable unset on every other deployment. Netlify supplies `SITE_ID` and `URL`. The primary URL must match `APP_URL` exactly after URL normalization. Apply the environment change through the normal build process.
4. Inspect function logs, pending-job age and failed jobs. The wrapper stops waiting after 25 seconds. A timeout does not establish that the server failed. Check the database and provider before any manual retry. Netlify [execution limits](https://docs.netlify.com/build/functions/configuration/) include 30 seconds for a scheduled function and 60 seconds for synchronous functions.

## Release gates

- Run `npm ci`, `npm run typecheck`, `npm test`, `npm run check:production -- --config-only` and `npm run build` with suitable isolated settings. Tests that require a replica skip unless `TEST_MONGODB_URI` is set to an isolated test replica. Do not use a customer database for tests.
- Confirm the managed server package, images and all three functions build in Netlify. After explicit release approval verify `/api/health/ready` returns HTTP 200 with `mode` equal to `production`. This checks the database, indexes, transaction support and pricing rules. Provider delivery needs separate evidence.
- Verify DNS, TLS, host redirects, canonical links, session cookie security, login, reset and logout on the intended domain. The current owner flow uses email and password. There is no social OAuth callback to configure.
- Use a controlled test site for the inquiry, WhatsApp draft, confirmation, cancellation, free-slot restoration, media, email and calendar round trip. Keep real recipients and payment accounts out of tests. Check duplicate prevention and the next scheduled run before admitting live bookings.



## Common problems

| Symptom | Action |
| --- | --- |
| Secret scan flags `SMTP_HOST`, `MONGODB_DB`, `EMAIL_PROVIDER` or `STUDIO_TIMEZONE` | These are ordinary settings. Keep the database name separate from the Atlas connection string. The production block in `netlify.toml` excludes only these four names from exact-value matching. Deploy the commit containing that file. If retrying an older commit, set `SECRETS_SCAN_OMIT_KEYS` to `SMTP_HOST,MONGODB_DB,EMAIL_PROVIDER,STUDIO_TIMEZONE` in the project's production build environment. Keep the scan enabled. Investigate any other match before publishing. |
| Base directory does not exist | Clear old Base and Package overrides. Check `main` has the package and TOML at the root. Retry with a clean build cache. |
| Missing configuration | Check field names from the runtime log, production context and Functions scope. Preserve Google PEM newlines. Check both primary URLs. |
| HTTP 503 or MongoDB selection timeout | Check SRV DNS, TLS, Atlas network rules, cluster health, database name and permissions. Verify indexes and pricing. After restoring connectivity retry `/api/health/ready`. A failed connection can recover on a later request. |
| Login fails or redirects | Check the HTTPS origin, secure cookies, configured email and original database. Do not recreate the account to work around a wrong database selection. |
| Broken API or image | Check the managed Next adapter, publish folder and Cloudinary names. Clear stale static rewrites and rebuild. |
| Calendar permission error | Verify the writer role and exact calendar ID. Review queued work before activating a single scheduler. |
| Instagram 401 or reset mail missing | Reauthorize Instagram or switch sync off and omit both credentials. Check Gmail sign-in or Resend domain verification and test a controlled inbox. A Resend sending-only key may not list domains. |

The [credit-based Free plan](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) has a hard monthly cap. Check the actual plan and monitor deploys, bandwidth, requests, images, function compute and scheduled invocations. Free capacity depends on usage. Never add blanket CDN caching for availability, client information, authentication or the owner area.
