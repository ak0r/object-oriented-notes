# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.4] - 2026-12-02

### Fixed

- `package-lock.json` still said `0.5.2` after the version was bumped to `0.5.3` in `package.json` — `scripts/version-bump.mjs` only ever touched `manifest.json`/`versions.json`, never the lockfile, so a plain `npm install` to pick up the new version number was a separate, easy-to-forget step. A strict, from-scratch `npm ci` (as a review sandbox would run) fails outright on that kind of package.json/package-lock.json mismatch.

## [0.5.3] - 2026-12-02

### Changed

- Raised `minAppVersion` to `1.13.0` (from `1.5.0`) — covers the Promise-returning `workspace.revealLeaf()` the Object panel awaits (needs 1.7.2+), with headroom for the declarative settings API (`getSettingDefinitions()`, 1.13.0+) if that migration happens later.
- Renamed the plugin from "Object-Oriented Notes (OON)" to "Typed Links" — Obsidian's review kept flagging the name as containing "parts of the name 'Obsidian'" no matter what variation of the old name was tried, so this drops "Object" entirely. `id` stays `object-oriented-notes`, unchanged — only the display name moved. The README's prose now says "Typed Links" throughout instead of "OON" to match; internal code (class names, `Notice` prefixes) and the repo/folder name are unchanged.
- Moved `moment` from `devDependencies` to `dependencies` — it's never bundled into `main.js` either way, but this rules out a review environment that only installs non-dev dependencies.

### Fixed

- The Object panel's leaf was detached in `onunload`, which reset it to its default sidebar location on every reload — even after being moved elsewhere in the user's own workspace layout.
- `workspace.revealLeaf()` wasn't awaited when opening the Object panel.
- Removed an unnecessary type assertion in `frontmatterOf()` — the function's own return type annotation already does the narrowing.
- A `Promise`-returning callback was passed where `renderColorSwatches()` expects a `void` one (the default link color setting).
- `tsconfig.json`'s `lib` array stopped at `ES2016`, so `Object.entries` had no typed signature at all and fell through as `any`, cascading into `detect.ts`, `noteCreate.ts`, and `linkUtils.ts`. Raised to `ES2018`.
- Removed an empty `authorUrl` from `manifest.json` — an empty string isn't really "a URL to the author's website."

## [0.5.1] - 2026-12-01

### Changed

- Addressed Obsidian's automated community-plugin review findings: replaced the `builtin-modules` devDependency with Node's own `node:module`, swapped `document.createElement` for Obsidian's `createSpan()` helper, and removed a leftover TODO placeholder from the README.

### Fixed

- A cluster of unsafe-`any` type-safety warnings traced back to two root causes — Obsidian types a note's frontmatter as `[key: string]: any`, and `moment` wasn't declared as an explicit dependency so its types could fail to resolve in a clean install. Added a shared helper that narrows frontmatter to `unknown` at one place (fixing a latent bug in alias-list handling it uncovered along the way), declared `moment` explicitly, and fixed an unsafe assignment in `loadSettings()`.
- `OONSuggest.selectSuggestion` returned a `Promise` where Obsidian's `EditorSuggest` base class declares a synchronous `void` method; it's synchronous now, with its one async branch fired off on its own instead of awaited by the method itself.

## [0.5.0] - 2026-12-01

### Added

- Object panel: a new "Objects" sidebar view (ribbon icon, "Open object panel" command) with two sections — "This note is referenced in" (every note that links to the active note) and "This note has references to" (every note it links out to) — each grouped into one flat, alphabetically sorted level of type/subtype groups instead of a flat backlinks list. Shows how each pair links ("via <property>", left blank for a plain mention), groups untyped notes into one expandable line per section, and is fully read-only. New settings: "Show untyped notes", "Group by subtype", "Show how notes link".

### Fixed

- Link icons/colors (and the Object panel) could stay stuck empty for a long time on a cold vault open — the index rebuild used a resetting debounce that a long burst of metadata-resolution events could starve indefinitely, and an already-open note's Live Preview/Reading view had nothing telling it to redraw once the index did catch up. Rebuilds now throttle instead of debounce, and every open view redraws when classification data changes.
- Object panel: a group's header and body briefly rendered in the wrong order, and its expand/collapse arrow pointed the wrong way in both states. A link straight to a type/subtype note itself (e.g. a homepage linking to its "Notes" hub) no longer shows as a duplicate row — the group header's own name is the clickable/hoverable target for that link.

## [0.4.0] - 2026-12-01

### Added

- An "Ignored folders" setting: every note inside a folder (and its subfolders) is excluded from classification and suggestions, same as Ignored notes.

### Changed

- Ignored notes is now a native picker — type to autocomplete a real vault note (or press Enter on an exact name), which adds it to a removable list below. No more hand-typed, freeform multi-line text.
- Adding a folder to Ignored folders that overlaps the configured Types folder now shows a warning, since it would stop every type/subtype note inside it from self-declaring.

### Fixed

- An ignored note or folder could still get reclassified via evidence from another note that links to it, instead of being fully excluded. Ignoring a note/folder now removes it from classification no matter which note points at it.
- A self-declaring type/subtype note counted as a "member" of itself (and, for a subtype, of its own parent type) — e.g. browsing a type's notes, or its reported note count, wrongly included the type/subtype note itself. Self-declaration no longer contributes to membership anywhere.

## [0.3.0] - 2026-12-01

### Added

- An "Ignored notes" settings list to exclude specific notes from classification.

### Changed

- Type/subtype notes now self-declare by linking their own name in their `types`/`subtypes` property — no more shared `Type.md`/`Subtype.md` marker notes. One note template for both.
- Classification settings moved to the top of the settings tab.
- Types & subtypes list redesigned: each type/subtype is a single tappable row (no separate Edit button), classification ("declared"/"from links"/"folder only") is a tooltip instead of a visible badge, "New type" moved into the section heading, and the list is now sorted alphabetically.
- Settings tab redesigned: section titles now sit above their card instead of inside it, section icons removed, "Information" renamed to "About", and the changelog is now a "View recent updates" popup instead of an inline list.
- Strict mode now actually does something: on, the `@` picker only offers self-declared type/subtype notes, hiding ones OON only inferred from links or from a folder. Its description is clearer about the difference.

### Removed

- The unused "Subtypes" picker from the create/edit dialog.

### Fixed

- Color swatches not showing a color on some Obsidian builds/themes, and showing as full-width pills instead of small circles on some mobile themes.

## [0.2.0] - 2026-11-29

### Changed

- Settings tab reorganized into clearly labeled sections (Types & subtypes, General, Classification, Folders & templates, Appearance, Advanced, Information).
- Version and author in the Information section are plain text, not disabled input fields.
- Smaller, tidier color swatches that no longer wrap unevenly.
- Author updated to Amit K.

### Fixed

- The icon picker showing no icons until you typed something — it now shows a default browsable set immediately.

## [0.1.0] - 2026-11-29

First release.

### Added

- The `@` trigger: link an existing note, create a new note from a type/subtype's template, insert an unresolved link, or create a new type/subtype inline.
- A searchable icon picker and a fixed 8-color palette (plus "None") for type/subtype notes.
- The Types & subtypes list in Settings, with an Edit button per row.
- "Create missing type notes" to repair `types` links that point at a note that doesn't exist yet.
