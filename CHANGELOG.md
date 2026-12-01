# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Object panel: a new "Objects" sidebar view (ribbon icon, "Open object panel" command) with two sections — "This note is referenced in" (every note that links to the active note) and "This note has references to" (every note it links out to) — each grouped into one flat, alphabetically sorted level of type/subtype groups instead of a flat backlinks list. Shows how each pair links ("via <property>", left blank for a plain mention), groups untyped notes into one expandable line per section, and is fully read-only. New settings: "Show untyped notes", "Group by subtype", "Show how notes link".

### Fixed

- Link icons/colors (and the Object panel) could stay stuck empty for a long time on a cold vault open — the index rebuild used a resetting debounce that a long burst of metadata-resolution events could starve indefinitely, and an already-open note's Live Preview/Reading view had nothing telling it to redraw once the index did catch up. Rebuilds now throttle instead of debounce, and every open view redraws when classification data changes.
- Object panel: a group header and its body were created in the wrong DOM order, making a group's contents render above its own clickable header instead of below it. Its expand/collapse chevron pointed the wrong way in both states. A link straight to a type/subtype note itself (e.g. a homepage linking to its "Notes" hub) showed up as a confusing duplicate — once as the group header, once as an identically-named row inside it; the header's own name is now the clickable/hoverable target for that link instead.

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
