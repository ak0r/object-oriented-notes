# Release checklist — v0.3.0

Status as of this pass. Items marked **manual** need a human (and, for the mobile items, a real device) — nothing in this repo can execute them.

## Hygiene

- [x] README: what it does, install steps, quick start, settings reference, mobile support note, Permissions and privacy section. Re-verified against current code and corrected several places that still described the retired shared `Type.md`/`Subtype.md` marker scheme, a separate `parent` property, split type/subtype templates, and an undocumented `<Type>.md` template fallback that doesn't exist in code. Added the missing "Show all type icons"/"Ignored notes" settings rows and the "Edit type" command.
- [ ] README: screenshot/GIF — **manual**, needs a real running vault to capture.
- [x] LICENSE: MIT. `package.json` `license` field matches.
- [x] CONTRIBUTING.md. Updated this session to recommend `npm run deploy` over a symlink.
- [x] Issue templates (bug report, feature request) and a PR template under `.github/`.
- [x] CHANGELOG.md, Keep a Changelog format (keepachangelog.com): preamble, `[Unreleased]` header kept empty for future work, `[0.3.0] - 2026-12-01` added with Added/Changed/Removed/Fixed sections.
- [x] `manifest.json`: version bumped to `0.3.0`; id/name/description/author/authorUrl/isDesktopOnly unchanged from the 0.2.0 pass (see notes below).
- [x] `versions.json` kept in sync via `scripts/version-bump.mjs` (now has `0.3.0: 1.5.0`).

## Code against the plugin guidelines

- [x] `this.app` everywhere; no global `app`/`window.app`. Re-grepped — every bare `app.*` hit is an explicit `app: App` parameter or a locally destructured `const { app } = plugin`, never the global.
- [x] Every `app.workspace`/`vault`/`metadataCache` listener via `registerEvent` (3 in `main.ts`, unchanged). One nuance found and deliberately kept as plain `addEventListener`, not `registerDomEvent`: the Types & subtypes list's per-row click/keydown handlers in `settings.ts`, because that list is rebuilt on every index change while Settings is open — a `registerDomEvent` there would accumulate in the plugin's own Component registry forever instead of being freed with the detached row. Commented in place.
- [x] The two `setTimeout` calls: `main.ts`'s 300 ms rebuild debounce is tracked and cleared in `onunload` (and before each reschedule); `createModal.ts`'s zero-delay one-shot (deferring a name-field focus until next tick) needs no tracking — it's a self-contained closure that fires before the modal could plausibly close.
- [x] No `innerHTML`/`outerHTML`/`insertAdjacentHTML` anywhere (grepped, zero hits).
- [x] No inline styles. Color application goes through CSS classes for the 8 palette names; the one hand-typed-hex escape hatch sets a CSS custom property, never a literal `color`/`background` value. Visibility toggles use an `.oon-hidden` class.
- [x] Settings headings via `new Setting().setHeading()`, now rendered above their card rather than inside it; section icons removed this session. No top-level heading repeats the plugin's own name.
- [x] No default hotkeys on any of the 6 commands (`insert-typed-link`, `create-type`, `create-subtype`, `rebuild-index`, `create-missing-type-notes`, `edit-type` — the last one added this session).
- [x] `normalizePath` used for every constructed vault path (7 call sites).
- [x] Writes go through `vault.create` (new files only) or `app.fileManager.processFrontMatter` (the one documented edit path) — never `vault.modify` (grepped, zero hits).
- [x] `console.log`: zero hits. `console.error`: one hit, new this session — `iconPicker.ts`'s `getIconIds()` failure path. Reviewed and kept: it's a genuine caught-error log, not debug output left behind.
- [x] No Node/Electron imports, no regex lookbehind (grepped, zero hits both).
- [x] Command IDs not redundantly prefixed with the plugin id.

## Reproducible release

- [x] `package-lock.json` present, will be committed.
- [x] `.nvmrc` pins Node 24; `esbuild` pinned to an exact version (`0.19.11`); `obsidian` devDependency pinned to `1.14.4`.
- [x] Minification disabled for production builds — plain, readable `main.js`.
- [x] No sourcemap in production builds.
- [x] No dates/timestamps in the banner.
- [x] Re-verified this pass: two consecutive clean builds produce a byte-identical `main.js`.
- [x] `.github/workflows/release.yml` present, unchanged this session. **Not an Obsidian requirement** — extra discipline on top; still untested since there's no pushed repo yet.
- [ ] Workflow actually exercised end-to-end — **manual**, needs a real GitHub repo + a pushed tag.

## Permissions

- [x] Network: re-grepped for `fetch`, `XMLHttpRequest`, `requestUrl`, `WebSocket` — zero hits.
- [x] Clipboard: re-grepped for `clipboard` — zero hits.
- [x] Vault enumeration documented in README; reads go through `metadataCache` where possible, `getMarkdownFiles()` only for the index itself.
- [x] Vault writes documented exactly in README's Permissions and privacy section — corrected this pass to match the current self-reference scheme (no `parent` property written, single merged note template, non-destructive edit path).

## Dependencies

- [x] Zero runtime dependencies (`package.json` has no `dependencies` key at all).
- [x] `npm audit`: still one moderate advisory, in `esbuild` (dev-only, build-tool, about its *dev server*, which this project never runs — only its build API). No high/critical issues. Unchanged from the 0.2.0 pass.

## Pre-release checks

- [x] `npm run build` passes (type-check + build).
- [ ] Manual smoke test on desktop covering `REQUIREMENTS.md`'s acceptance criteria, including the new Strict mode (FR-25) and self-reference (FR-23) blocks — **manual**.
- [ ] Manual smoke test on a mobile device, including the Types & subtypes list's row layout and the color-swatch fix — **manual**.
- [ ] Fresh-vault test (no `types` property, no type notes) — **manual**.
- [x] Release asset list is exactly three files, enforced by the workflow's own `gh release create` call.
- [ ] `gh attestation verify main.js --repo <owner>/<repo>` — **manual**, only possible after a real tagged release exists.

## Submission — unchanged from the 0.2.0 pass

There is still **no PR to `community-plugins.json` to prepare**. Obsidian's current flow (confirmed from `docs.obsidian.md/Plugins/Releasing/Submit+your+plugin`):

1. Push this repo to GitHub, with `manifest.json` committed at the default branch's HEAD.
2. Create a GitHub release tagged exactly `0.3.0` (no `v` prefix), with `main.js`, `manifest.json`, `styles.css` attached.
3. Go to [community.obsidian.md](https://community.obsidian.md), sign in with your Obsidian account, link your GitHub account (this is how they verify you own the repo), and use "Add your plugin."
4. Obsidian's own automated review then runs against the submission and will show what, if anything, needs fixing.

Steps 1–3 need your GitHub/Obsidian accounts — I can't do them for you.

## Notes on manifest.json fields (unchanged from the 0.2.0 pass, re-checked)

- `id: "object-oriented-notes"` — lowercase + hyphens, doesn't end in "plugin", doesn't contain "obsidian". Compliant.
- `name: "Typed Links"` — Obsidian's review flagged `"Object-Oriented Notes (OON)"` as containing "parts of the name 'Obsidian'"; renaming to `"Object Oriented Notes"` (dropping the hyphen and the suffix) triggered the identical error plus a new "doesn't match the existing plugin name" warning, so the trigger wasn't the hyphen, the parentheses, or the "(OON)" suffix. This name drops "Object" entirely too, as a further test. `id` is deliberately left as `object-oriented-notes` — changing it would require migrating the vault's `.obsidian/plugins/` folder and existing settings, and the `id` itself was never what was flagged. True global-uniqueness of the name can only be confirmed by the directory itself at submission time.
- `description` — ends with a period, well under the 250-character limit, doesn't start with "This is a plugin." Compliant.
- `fundingUrl` — correctly absent (only add it if you start accepting donations).
- `isDesktopOnly: false` — correct; no Node/Electron API usage anywhere.
- `minAppVersion: "1.5.0"` — still **unverified, flagged for you**, same caveat as the 0.2.0 pass: I could not find a reliable source pinning the exact Obsidian version each API this plugin uses was introduced. Please verify this yourself, or set it to whatever your own Obsidian is running.
