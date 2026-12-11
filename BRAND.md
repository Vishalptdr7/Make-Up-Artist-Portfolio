# Ritu's Glam identity

The original RG symbol combines a sweeping champagne R with a rose G. The lettering is outlined, including the small geometric GLAM inscription. All eight standalone SVGs have transparent backgrounds and require no fonts. Use the light files on pale surfaces and dark files on deep surfaces. The favicon and home-screen icons use a solid backing for legibility.

## Owner controls

Open Website settings, then Studio identity & contact. Upload and publish a logo to override the built-in artwork. Select Use built-in RG logo and publish to restore it. The artist name and descriptor remain editable byline information. The size slider is constrained by the available space in each placement.

The upload selected before this redesign remains in storage and its saved reference was left untouched. StudioLogo treats that one previous public ID as retired. Upload the original file again to show it. New uploads take precedence. The built-in lettering, favicon and app icons remain Ritu's Glam. Custom homepage SEO titles are preserved.

## Source files

- components/brand/BrandLogo.tsx renders horizontal, stacked, compact, monogram and favicon-sized artwork, with auto, light and dark colour options.
- components/brand/art.ts contains the vector paths. StudioLogo.tsx applies owner settings. brand.css controls colour, scale and breakpoints.
- components/masthead.tsx supplies the header and footer. The compact mark appears through 700px and the isolated RG through 350px.
- app/admin/page.tsx, app/admin/login/page.tsx, components/admin/workspace.tsx and components/admin/website-editor.tsx integrate the sidebar, loading indicator, login and owner preview.
- app/portal/[token]/page.tsx covers valid and unavailable private links.
- app/layout.tsx and app/(public)/page.tsx supply brand metadata. app/icon.svg, app/apple-icon.png and public/brand/site.webmanifest provide browser and app icons.
- public/brand contains the standalone SVGs and PNG app icons. Run node --import tsx scripts/export-brand.ts from the project directory to regenerate artwork from the paths.

## Verification

The production build, TypeScript and all 88 existing tests passed. Browser checks covered both themes and nine widths from 320 to 1920 pixels. The header logo held its position and dimensions during sampled page loads at 320, 390, 768 and 1440 pixels. Footer, owner sidebar, login and portal links, icon responses and an isolated owner upload, publish, reload and restore were checked. No live database records were edited.

The project has no configured lint script. A separate ESLint and JSX accessibility run passed for changed page and component files. The full scan retained four existing findings involving two video previews without caption tracks and two keyboard interaction rules on the credentials carousel. No application dependencies or backend logic changed. No deployment or trademark clearance was performed.
