# Owner dashboard and release review

Sign in at `/admin` on the deployed domain. Use the existing owner email and the same Atlas database. The public design and initial section order are preserved. Publishing settings changes the website on the next page load. Refresh an already open page to see them.

## What the owner can manage

| Dashboard area | Available actions and limits |
| --- | --- |
| Website settings | Edit studio name, descriptor, biography, logo, displayed address, travel note, map link, public email, Instagram handle and public WhatsApp shortcut. Clear the map field to remove the link. The original environment value supplies the initial default. |
| Appearance and search | Choose the supplied fonts, edit palette colours, page title and search description. Fixed component styles, arbitrary fonts and new templates require code. |
| Homepage | Edit headline, accent, introduction, buttons and links. Choose and reorder up to ten published looks for the hero. Toggle each of the ten additional AI-generated editorial portraits individually. The slideshow advances every three seconds and starts paused for reduced motion. With no selection the site uses featured or other published looks. The sample fallback can be disabled. Clear a button label to hide it. |
| Sections and navigation | Change headings, descriptions, visibility and homepage group order. Add, remove and reorder navigation and footer links, including HTTPS social links. Edit copyright and fallback contact text. Header, hero and footer stay in place. Packages, booking and payments move together. Client guide sections move together. |
| Beauty menus | Rename, reorder or hide the three categories. Edit introductions, inclusions and images. Add, change, reorder, hide or remove services, descriptions, photos and price ranges. Publish the menus together. The three category identifiers stay fixed. |
| Services | Add, edit, order and activate packages with descriptions, inclusions, duration, price and deposit percentage. Delete unused packages. Disable a package with inquiry or booking history. |
| Site content | Manage travel allowance, per-km charges, package guest price and early-call rules. Range-based beauty services use the midpoint per guest and leave appointment timing to consultation. Edit FAQs, kit brands, hygiene and preparation steps. Remove individual entries or hide the section. Keep the pricing rules document. |
| Portfolio | Create, edit, order, feature, publish, withdraw or remove looks. Manage covers, comparison pairs, reels, tags, products, lighting and duration. Renaming a slug updates the selected hero and comparison. Previously shared external URLs using the old slug may stop working. Unlink reviews before deleting their look. |
| Client transformations | Add one before and one to three after photos per client. Replace photos, reorder after photos and clients, edit captions, hide or delete cards. The homepage group has its own visibility and copy controls. |
| Credentials | Add certificates, diplomas, artist photos and achievements. Edit descriptions, organisation, year, image, alternative text, example status and order. Save drafts, publish, withdraw or remove. |
| Seasonal offers | Create, edit, enable, disable or delete date ranges and discounts. Dates are inclusive in studio local time. The strongest eligible discount wins. Previously agreed amounts remain recorded. |
| Client reviews | Add, edit, order, publish, withdraw or delete. Link a finished look and a booking. Verification requires a confirmed or completed booking. Edit the invitation and WhatsApp review message in Website settings. |
| Inquiries | Read client details, timing, notes, estimates and available moodboards. Mark quoted, decline, archive or reopen eligible inquiries. Adjust timing and convert eligible inquiries into bookings. Converted records are protected. |
| Bookings and portal | Review details, update trial notes and schedule, confirm through inquiry conversion, rotate a private portal link, cancel eligible bookings or complete past confirmed appointments. Rotation invalidates the previous link. Rescheduling a confirmed booking requires cancellation and rebooking. |
| Availability | Create and remove manual date blocks. Review booked and imported busy slots, run Google sync and inspect conflicts. Change external events in Google Calendar. A remaining overlapping block still reserves its slot. |
| Payments | Inspect recorded amounts, status, payment date and available order, payment or refund references under each booking. Financial history is read-only. There is no manual cash ledger. Cancellation preserves history and does not itself guarantee a refund. |

Publishing an item and showing its parent section are separate settings. Hiding a display section does not necessarily deactivate its services or make public media private. Disable individual offerings or withdraw items when needed. Fixed system labels, validation messages and entirely new page types still require code changes.

## Access and account recovery

The admin APIs check the signed-in session against the configured owner. Public registration is disabled. The owner can use **Change password** with the current password or **Forgot password?** on the login screen. Recovery uses a single-use link valid for one hour, sent through Gmail or Resend to the configured owner. Changing the password signs out other sessions. Resetting it revokes existing sessions. Keep the mailbox secure. If email is unavailable, the server operator can issue a setup link using the documented owner setup command.

## Storage and deletion

Atlas stores records, settings and file references. Production public uploads use signed direct Cloudinary uploads. Optional private moodboards and contracts need Cloudflare R2. Public edits require no writable hosting disk. Supplied example images and fonts remain packaged static assets. The Atlas check found 15 Cloudinary references, two bundled references and zero development-only upload paths. These are reference counts, not unique files.

Public catalog reads are scoped to a request, avoiding stale copies on separate servers. Relevant mutations also invalidate Next.js tags. Keep the public HTML and API routes dynamic if adding a reverse proxy. Image replacements use new identifiers.

Replacing or removing a photo detaches the reference. To reclaim space, open **Portfolio → Unused Cloudinary uploads** after saving. The owner must confirm permanent removal. Only newly tracked uploads at least two hours old qualify. Saved references, including drafts and shared uses, block removal. Old untracked files remain in Cloudinary. Check external uses and unsaved drafts yourself. CDN copies can take time to expire. Interrupted cleanup can require operator review.

There is no dashboard command to permanently delete inquiries, bookings or payments. Archive or cancel as applicable. Maintain separate Atlas and Cloudinary backups before major edits.

## Verification and launch limits

- Production build and TypeScript passed. All 88 automated tests passed against an isolated replica set with no skips. Coverage includes owner access, validation, publication, concurrent booking, calendar conflicts, pricing, offers, protected history, portal access, media safeguards and password recovery.
- Browser checks covered all 12 dashboard areas at 320 and 1280 pixels. Representative edits included package, offer, review, credential, portfolio and transformation creation, editing and removal, calendar blocking and unblocking, map, theme, section order, menus, FAQs, password change and sign-out. Public reads reflected saved changes. These were simulated browser sizes. Every possible control combination and physical device was not tested.
- With temporary production origin and proxy settings, the built app returned HTTP 200 for Atlas readiness, homepage, login, availability, offers, transformations and robots. Tests used isolated records and simulated provider calls for destructive operations. No live client record, owner password or Cloudinary asset was changed.
- Before launch, replace or hide sample and test entries, confirm photo permissions and verify the location pin. Configure the real HTTPS origin, trusted proxy header, database access, secrets and scheduled jobs. Keep the existing owner account and database. Do not upload the local environment file or seed over existing content.
- Verify email recovery, Cloudinary upload and removal using a disposable image, calendar sync and a controlled inquiry on the deployed domain. Verify R2 or payment processing separately if enabled. Online payments remain disabled for this inquiry-only setup. Number-only WhatsApp requires the client to send the prepared message. Automatic delivery needs Meta configuration. The public chat number and private alert recipient are separate.
- Hosting settings still control the owner identity, private notification destination, secrets, provider accounts and schedules. See LAUNCH.md and README.md. Deployment and live third-party delivery were outside this verification.
