# Ritu Glam launch checklist

Deploy this folder as a Next.js server with Node.js 22.14 or newer. Keep the existing Atlas database to retain owner edits. Skip the seed and owner setup scripts for that database.

## Hosting settings

Transfer the required values from your local environment into your host's encrypted environment settings. Keep the local file private. Set all `NEXT_PUBLIC_*` values before building, including the Cloudinary cloud name and studio map URL.

| Variable | Deployment value |
| --- | --- |
| `STUDIO_MODE` | `production` |
| `APP_URL` | Your public HTTPS origin, without a path |
| `BETTER_AUTH_URL` | The same origin as `APP_URL` |
| `TRUSTED_IP_HEADER` | The single client IP header your hosting proxy overwrites on every request |

Omit `ADMIN_INITIAL_PASSWORD` from the host. Keep the existing owner email, database name, session secrets and portal delivery secret. Grant Atlas network access to the deployment environment. Copy the Google private key without a trailing comma.

Leave Razorpay settings empty for inquiry-only bookings. With just the artist's WhatsApp number configured, the client taps Send in WhatsApp after saving an inquiry. Automatic alerts require a configured Meta sender and approved template. Private uploads require all four R2 values.

## Verify before public launch

1. Run `npm ci`, `npm run check:production` and `npm run build` with deployment settings. For a self-hosted Node server, start with `npm start`. A managed Next.js host handles startup.
2. Configure the outbox and calendar schedules described in README.md. Check the host supports the schedules in vercel.json, or use an authenticated external scheduler.
3. Open `/api/health/ready` on the deployed domain. Expect HTTP 200 with mode `production`. This checks configuration and database readiness. External delivery needs a separate test.
4. Sign in as the owner. Replace or unpublish sample photos, test captions and example qualifications. Check client photo permissions, contact information, services, prices and the map pin.
5. Send a test inquiry from a phone. Check it appears in the dashboard and complete the WhatsApp handoff. Verify email and calendar delivery with a controlled test booking before accepting real bookings.
