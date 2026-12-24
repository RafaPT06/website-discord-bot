# Meowz CSS architecture

`main.css` is the only shared root stylesheet served to the browser. It is
generated from the ordered source modules in `styles/main/` at the repository
root. Edit those source files, not this generated bundle.

## Shared bundle sources

- `styles/main/foundation/` — global tokens, base elements and layout.
- `styles/main/components/` — navbar, command controls, modal, footer and loading states.
- `styles/main/dashboard/` — early server management, settings, designer, preview and simulation styles.
- `styles/main/responsive/` — early viewport rules.
- `styles/main/legacy/` — interleaved historical cascade corrections, kept in their original order until they can be independently verified and consolidated.

`styles/main/manifest.json` specifies the exact concatenation order. Every
source module must be listed exactly once. Run `npm run build:css` after
editing a bundled module and commit it together with `public/css/main.css`.
`npm run check:css` (also part of the audit) rejects missing, duplicate,
unlisted or stale source files. The source folder is outside `public/` so
the generated bundle is served without additional requests or runtime compilation.

The initial source migration is byte-for-byte identical to the existing public
stylesheet. Later rules can override earlier ones, so do not sort the manifest
or regroup historical patches without checking cascade and viewport behavior.

## Independently served CSS folders

- `components/` — reusable controls, dialogs, previews, status UI and owner controls.
- `dashboard/` — authenticated/demo dashboard layout and dashboard-only overrides.
- `pages/` — page-specific styles such as Changelog and Settings.
- `responsive/desktop.css` — desktop application-shell rules (`min-width: 981px`).
- `responsive/tablet.css` — tablet-only additions (`721px–980px`).
- `responsive/mobile.css` — phone-only additions (`max-width: 720px`).
- `responsive/shared.css` — responsive rules shared by multiple pages or breakpoints.

## Rules for new CSS

1. Keep shared tokens and global elements in `styles/main/foundation/`.
2. Prefer the existing component source for reusable UI. Use `public/css/components/` for independently loaded components.
3. Put page-specific UI in `public/css/pages/` or `public/css/dashboard/`.
4. Put viewport-only overrides in the matching `public/css/responsive/` file, or in the ordered bundled source when it applies there.
5. Do not create another root-level CSS file.
6. Run `npm run build:css` after edits to bundled sources, then `npm run audit:css` before committing.

The current files were moved without rewriting selectors so the refactor does not change desktop, tablet, mobile, authenticated or demo behavior.

## Cascade cleanup

Repeated selectors can be intentional: a base rule, a breakpoint override and a
later state-specific correction may all be necessary. The CSS audit flags
repetition for review, not as evidence that an earlier rule is safe to remove.
For a conservative cleanup, remove an earlier declaration only when a later
declaration has the exact same selector, conditional scope, property, value
and priority. An earlier rule may be removed entirely only when all of its
declarations are redundant. Keep differently valued declarations, shorthand
or longhand interactions, fallback values and distinct conditional scopes.
Preserve the order of the remaining declarations across the source manifest;
do not reorder modules. Verify the generated bundle and check the public
pages and both dashboard modes at desktop, tablet and mobile widths.
