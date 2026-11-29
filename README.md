# Object-Oriented Notes (OON)

Type `@<type>` anywhere in a note to link to, create, or classify notes — driven entirely by `types`/`subtypes` properties you already have in your vault. OON adds no new properties, no required folder structure, and no note format of its own: disable it and every link it ever inserted keeps working as a normal `[[wikilink]]`.

<!-- TODO before publishing: add a screenshot or short GIF here showing the @ suggester in use (e.g. typing @people/ami and picking a note). This needs to be captured from a real running vault — nothing in this repo can generate one. -->

Works on desktop and mobile — nothing in OON is desktop-only (no Node or Electron APIs).

## Why

Most vaults already classify notes with a `types` (and sometimes `subtypes`) frontmatter property pointing at other notes — e.g. `types: ["[[People]]"]`. OON turns that existing classification into a fast, typed linker: press `@`, pick a type (or subtype), then pick or create the note you want, without leaving the keyboard.

## Features

- **One trigger, every type.** `@` opens a suggester; it never needs a different symbol per type.
- **Two-stage suggestion.** Type `@people` to narrow to the People type, then `@people/ami` to filter notes of that type by name or alias.
- **Subtypes are first-class.** If some of your types are further split (e.g. People → Family, Colleague), those subtypes show up in the same suggester, labelled with their parent type.
- **Create on the fly.** If nothing matches, OON offers to create a new note from that type's template, or to insert a plain unresolved link with no file created.
- **Create new types and subtypes inline**, without leaving the editor — a short dialog lets you name one, pick Type or Subtype (and its parent), and set optional icon/colour/folder/template overrides.
- **Works in any vault, with no setup.** OON detects types from your existing `types` links; everything else (icons, custom folders, templates) is optional refinement.
- **Type icons and colours.** A link to a note of a given type can show that type's icon and colour, in both Live Preview and Reading view.
- **Plain Markdown, no lock-in.** Every link OON inserts is a standard `[[wikilink]]`. Uninstalling the plugin changes nothing about your notes.

## Installation

### Manual

1. Download `main.js`, `manifest.json`, and `styles.css` from a release (or build from source — see below).
2. Create a folder named `object-oriented-notes` inside your vault's `.obsidian/plugins/` folder and place those three files in it.
3. In Obsidian: Settings → Community plugins → reload, then enable "Object-Oriented Notes (OON)".

### From source

```
npm install
npm run build
```

This produces `main.js` next to `manifest.json`. Symlink or copy the plugin's folder into `<vault>/.obsidian/plugins/object-oriented-notes`, then enable it as above. During development, `npm run dev` runs an esbuild watcher that rebuilds `main.js` on every save.

## Quick start

1. **Link a note**: type `@people/ami` and pick a note — inserts `[[Amit]]`.
2. **Nothing matches?** Type the rest of a name that doesn't exist yet and you get two choices: **Create note** (makes a new note from that type's template and links it) or **Link only** (inserts a plain unresolved `[[link]]`, no file created).
3. **No such type yet?** Type `@tool` where "tool" isn't a type or subtype, and the suggester offers to create it — pick Type or Subtype in the dialog that opens.
4. **Type and subtype templates**: every type/subtype note is itself created from a template (`type template.md` / `subtype template.md` — OON writes a default copy of each on first load if you haven't set your own in Settings → Folders & templates). These decide the icon, color, folder, and note-template defaults a type or subtype starts with.

## How it works

### Classifying notes

OON treats a note as a **type** or a **subtype** using one ordered set of rules — the first that matches wins:

1. **Declared subtype** — the note's own `types` property includes a link to a note named `Type` and the subtype has a `parent` property naming its type. (OON's own "Create type or subtype" dialog writes notes this way, so anything you create through it is recognized immediately, in any folder.)
2. **Declared type** — the note's own `types` property includes a link to a note named `Type`.
3. **Evidence** — some other note's `types` property links to it (making it a type), or, failing that, some other note's `subtypes` property links to it (making it a subtype).
4. **Bootstrap** — it sits in the configured Types folder and nothing links to it yet. It's treated as a type until the first note links it through `subtypes`, at which point it becomes a subtype.

This means OON works immediately on a vault that already has `types`/`subtypes` links with no type notes at all (rule 3), and also recognizes notes that declare themselves explicitly (rules 1–2), without requiring any particular folder layout.

### The `@` trigger

- Typing `@` at the start of a line or after whitespace/punctuation opens the suggester. It never triggers mid-word (so `name@example.com` is left alone), and not inside code blocks, inline code, frontmatter, or a URL.
- **Stage 1** (`@peop…`) lists matching types and subtypes, ranked by match quality, with a note count for each. Matching ignores case and common singular/plural forms. If nothing matches, the last row offers to create a new type or subtype with that name.
- **Stage 2** (`@people/ami`) lists notes belonging to that type (or subtype), filtered by what you type after the separator, matching against both the file name and any aliases. If nothing matches, you're offered "Create note" (from that type's template) or "Link only" (a plain unresolved link, no file created).
- Escape closes the suggester and leaves your typed text untouched.

### Creating a type or subtype

The "Create type or subtype" dialog (opened from the suggester, or via the "Create type"/"Create subtype" commands) lets you set a name, choose Type or Subtype (and a parent, for a subtype), and optionally set aliases, icon, colour, folder, note template, and — for a type — its expected subtypes. On save it writes:

- the type/subtype note itself, to the configured Types folder;
- a matching `.base` file (if the core Bases plugin is enabled), to the configured Bases folder, pre-filtered to notes of that type/subtype.

Creating a subtype never modifies its parent type's note — the relationship lives only on the subtype's own `parent` property.

### Icons and colours

A link to a note of a given type can be decorated with that type's icon and colour (set via the `icon`/`color` properties on the type or subtype note, or the plugin-wide defaults in Settings), in both Live Preview and Reading view. This is display-only: the underlying file always keeps a plain `[[wikilink]]`.

## Settings reference

| Setting | Default | Description |
| --- | --- | --- |
| Trigger symbol | `@` | One symbol for every type — never one per type. |
| Type property | `types` | The frontmatter property that lists a note's types. |
| Subtype property | `subtypes` | The frontmatter property that lists a note's subtypes. |
| Note separator | `/` | Splits the type from the note query, e.g. `@people/ami`. |
| Types folder | *(blank)* | Where type/subtype notes live and are created. Blank uses Obsidian's default new-note location. Notes already sitting here count toward the bootstrap classification rule. |
| Bases folder | *(blank)* | Where a new type's `.base` file is created. Blank uses the same folder as Types folder. |
| Default note folder | *(blank)* | Where new instance notes are created. A type's own `folder` property overrides this. |
| Templates folder | *(blank)* | Where note templates are looked up (`<Type>.md` or `<type> template.md`). Blank uses the core Templates plugin's configured folder. Notes inside this folder are never themselves offered as types, subtypes, or linkable notes. |
| Default icon | *(none)* | Lucide icon name used when a type/subtype has none of its own. |
| Default link colour | *(theme)* | Used when a type/subtype has none of its own. |
| Show type icons | On | Toggles the Live Preview/Reading view icon decoration. |
| Strict mode | Off | When on, only notes OON can positively classify as type notes are offered as types. |
| Max results | 10 | Rows shown in each stage of the suggester. |
| Include trigger in link text | Off | When on, a plain-text link keeps the trigger as its visible alias, e.g. `[[Note\|@Note]]`. |
| Type note template | *(blank)* | Template used by the create-type dialog. OON creates a default copy of this on first load if none is set. |
| Subtype note template | *(blank)* | Template used when creating a subtype. Same default-creation behaviour as above. |
| Compatibility mode | Off | For conflicts with other suggesters bound to the same trigger character (e.g. the Tasks plugin). Does not resolve a clash with another plugin also bound to `@` — disable the other plugin, or change OON's trigger symbol. |

## Commands

- **Insert typed link** — inserts the trigger symbol at the cursor (useful for a hotkey).
- **Create type** / **Create subtype** — opens the create dialog, with Subtype preselected for the latter.
- **Rebuild type index** — forces a full rescan; OON otherwise rebuilds automatically (debounced) on vault and metadata changes.
- **Create missing type notes** — for any type a note links to via `types` whose type note doesn't exist yet, creates it (and its `.base` file) after one confirmation.

## Permissions and privacy

- **Network**: none. OON makes no network requests of any kind — no telemetry, no analytics, no remote calls.
- **Clipboard**: none. OON never reads or writes the system clipboard.
- **Vault enumeration**: OON scans every note's frontmatter once to build its type/subtype index (so it knows what `@people` means and which notes belong to it). This is read via `metadataCache` (already-parsed frontmatter), not by re-reading file contents; full-vault enumeration (`getMarkdownFiles()`) is used only to build that index, and only for markdown notes — it never reads file content outside what the index needs.
- **Vault writes**: OON writes to your vault only when you ask it to, and only these:
  - a new note from **Create note** in the suggester;
  - a new type/subtype note and its matching `.base` file, from the create-type dialog or "Create missing type notes";
  - on first load, a default `type template.md` / `subtype template.md` in your Templates folder, if neither already exists;
  - the `icon`, `color`, `aliases`, `folder`, `template`, and `parent`/`subtypes` properties of the one type/subtype note you explicitly save in the **edit dialog** — nothing else on that note, and no other note is ever touched.

## Out of scope (v1)

- No property schemas, required fields, or validation per type.
- No custom views or dashboards — OON creates a plain `.base` file for a new type and leaves view design to Bases.
- OON never edits an existing note's properties; it only creates new notes.
- No icons written into note text — the icon/colour decoration is display-only.

## Development

```
npm install
npm run dev     # esbuild watcher
npm run build   # type-check + production build
```

Project layout: `src/main.ts` wires everything together; `src/typeIndex.ts` holds the classification logic; `src/suggest.ts` is the `@` suggester; `src/createModal.ts` is the create-type/subtype dialog; `src/noteCreate.ts` and `src/bootstrap.ts` handle note/template creation; `src/decorations.ts` handles the icon/colour link styling.

## License

MIT — see [LICENSE](LICENSE).
