# Ritu Glam interface release

## Scope

The redesign is implemented in the existing Next.js application. The public site uses warm paper surfaces, restrained champagne accents, larger editorial imagery, an alternating desktop service layout, clearer prices and a more distinct booking summary. Mobile layouts keep the booking action and appearance control in the header. Both existing three-second carousels are preserved.

The owner workspace has a sticky desktop sidebar, an expandable mobile section list, clearer record states, improved upload and editing surfaces, and loading placeholders. Sign-in, password screens, the client portal, dialogs, error states and the new custom 404 share the visual system. Existing dashboard sections and actions are retained. No new business workflows or statistics were added.

Light mode continues to use the owner palette. Dark mode uses dedicated charcoal surfaces and softened variations of the owner accent and gold. Existing font choices remain available. Appearance is resolved before paint and follows the stored visitor preference or the device setting. Focus indicators, selected dates and slots, keyboard access, touch targets and reduced-motion styling were addressed. Motion uses CSS and existing components. No application dependency was added.

## Changed files

- Shared styling and layout in app/layout.tsx, app/globals.css, app/studio.css and the new app/editorial.css.
- System screens in app/error.tsx and the new app/not-found.tsx.
- Public presentation in components/masthead.tsx, components/cover-story.tsx, components/beauty-menus.tsx and components/site-presentation.tsx.
- Owner presentation in components/admin/workspace.tsx and app/admin/login/page.tsx, app/admin/password/page.tsx and app/admin/setup/page.tsx.
- Private appointment presentation in app/portal/[token]/page.tsx.

A file comparison against the preceding carousel release found no changes to existing API handlers, business logic modules, database models, authentication services, dependency manifests or deployment configuration. No live customer or owner records were edited.

## Verification

- Next.js production build, route generation and TypeScript passed.
- All 88 existing tests passed using an isolated MongoDB replica set, including booking, payment, permissions, owner settings, media and notification tests.
- Browser layout checks passed at 320, 375, 390, 480, 768, 1024, 1280, 1440 and 1920 pixels in light and dark modes. There was no document-level horizontal overflow in 360 checks, covering the workspace, its 12 sections, password, portal, login, setup, invalid link, 404 and homepage. The workspace landing view also appears in the section checks. The locally configured homepage was checked separately at the same widths.
- The isolated browser run exercised owner sign-in, all section lists, mobile navigation, a valid client portal and invalid links. It created, edited and removed sample services, offers, reviews, transformations, credentials and portfolio items, including test media uploads and publication. It also created and removed a calendar block. Three initial automation failures were resolved by correcting the test date and using the actual publish buttons. No application workaround was needed.
- Theme persistence and system changes passed. Keyboard checks passed for mobile navigation dismissal, carousel Home and End, opening and closing a credential dialog, and focus restoration.
- Automated axe checks found no violations in the tested homepage, login, invalid portal and 404 states in both themes. These checks are limited to the rendered states and automated rules.
- There is no project lint script. A temporary ESLint and JSX accessibility configuration outside the app reported four existing findings. Two owner video preview elements lack caption tracks in components/admin/forms.tsx and components/admin/unused-uploads.tsx. Supply captioned source videos when speech matters. The other two findings concern keyboard listeners and tab focus on the credentials scrolling group. Its tested keyboard navigation was intentionally retained. No lint rules were added to the project or findings suppressed in source.

## Limits and launch checks

No deployment was performed. The ZIP excludes .env.local. Keep production secrets in the hosting provider settings. No live payment, third-party delivery, production upload or destructive operation against Atlas was performed. Browser upload checks used isolated development storage. Live provider credentials, callbacks and delivery still need deployment smoke tests. The suite does not cover every possible owner action, custom palette, media crop or content combination. No full manual WCAG audit, physical-device test or Lighthouse score is claimed.
