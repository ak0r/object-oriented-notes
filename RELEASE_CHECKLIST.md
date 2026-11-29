# Release checklist — v0.2.0

Status as of this pass. Items marked **manual** need a human (and, for the mobile items, a real device) — nothing in this repo can execute them.

## Hygiene

- [x] README: what it does, install steps, quick start, settings reference, mobile support note, Permissions and privacy section.
- [ ] README: screenshot/GIF — **manual**, needs a real running vault to capture.
- [x] LICENSE: MIT. `package.json` `license` field matches.
- [x] CONTRIBUTING.md.
- [x] Issue templates (bug report, feature request) and a PR template under `.github/`.
- [x] CHANGELOG.md, starting with 0.2.0.
- [x] `manifest.json`: id/name/description/author/authorUrl/isDesktopOnly checked against the current docs (see notes below).
- [x] `versions.json` kept in sync via `scripts/version-bump.mjs`, wired to `npm version`.

## Code against the plugin guidelines

- [x] `this.app` everywhere; no global `app`/`window.app` (grepped — the only bare `app.*` hits are a locally destructured `const { app } = plugin`, not the global).
- [x] Every listener via `registerEvent`; the one `setTimeout` is tracked and cleared in `onunload`.
- [x] No `innerHTML`/`outerHTML`/`insertAdjacentHTML` anywhere (grepped, zero hits).
- [x] No inline styles. Color application goes through CSS classes for the 8 palette names; the one hand-typed-hex escape hatch sets a CSS custom property, never a literal `color`/`background` value. Visibility toggles use an `.oon-hidden` class. Row indent uses a class.
- [x] Settings headings via `new Setting().setHeading()`; the plugin-name header banner was removed (it was a real violation of "no top-level heading with the plugin name" — this changes the settings tab's look from the earlier custom design).
- [x] No default hotkeys on any command.
- [x] `normalizePath` used for every constructed vault path.
- [x] Writes go through `vault.create` (new files only) or `app.fileManager.processFrontMatter` (the one documented edit path) — never `vault.modify`.
- [x] No `console.log` (grepped, zero hits); no `console.error` either, currently, since nothing yet warrants one.
- [x] No Node/Electron imports, no regex lookbehind (grepped, zero hits both).
- [x] Command IDs no longer redundantly prefixed with the plugin id (Obsidian prefixes automatically).

## Reproducible release

- [x] `package-lock.json` present, will be committed.
- [x] `.nvmrc` pins Node 24; `esbuild` pinned to an exact version (`0.19.11`); `obsidian` devDependency pinned to `1.14.4` (was `"latest"`).
- [x] Minification disabled for production builds — plain, readable `main.js`.
- [x] No sourcemap in production builds.
- [x] No dates/timestamps in the banner.
- [x] Verified locally: two consecutive clean builds produce a byte-identical `main.js`.
- [x] `.github/workflows/release.yml` written: tag-triggered, runs lint/test/build, re-verifies reproducibility, attests `main.js`/`styles.css` provenance, publishes a release with exactly those three files plus `manifest.json`. **Not an Obsidian requirement** — Obsidian's own process only needs the release itself with those assets; this workflow is extra discipline on top, and it's untested since there's no pushed repo yet.
- [ ] Workflow actually exercised end-to-end — **manual**, needs a real GitHub repo + a pushed tag.

## Permissions

- [x] Network: grepped for `fetch`, `XMLHttpRequest`, `requestUrl`, `WebSocket` — zero hits.
- [x] Clipboard: grepped for `clipboard` — zero hits.
- [x] Vault enumeration documented in README; reads go through `metadataCache` where possible, `getMarkdownFiles()` only for the index itself.
- [x] Vault writes documented exactly in README's Permissions and privacy section.

## Dependencies

- [x] Zero runtime dependencies (`package.json` has no `dependencies` key at all).
- [x] `npm audit`: one moderate advisory, in `esbuild` (dev-only, build-tool, about its *dev server*, which this project never runs — only its build API). No high/critical issues.

## Pre-release checks

- [x] `npm run build` passes (type-check + build).
- [ ] Manual smoke test on desktop covering `REQUIREMENTS.md`'s acceptance criteria — **manual**.
- [ ] Manual smoke test on a mobile device — **manual**.
- [ ] Fresh-vault test (no `types` property, no type notes) — **manual**.
- [x] Release asset list is exactly three files, enforced by the workflow's own `gh release create` call.
- [ ] `gh attestation verify main.js --repo <owner>/<repo>` — **manual**, only possible after a real tagged release exists.

## Submission — corrected from the original plan

There is **no PR to `community-plugins.json` to prepare**. That process has been replaced: Obsidian's current flow (confirmed from `docs.obsidian.md/Plugins/Releasing/Submit+your+plugin`) is:

1. Push this repo to GitHub, with `manifest.json` committed at the default branch's HEAD.
2. Create a GitHub release tagged exactly `0.2.0` (no `v` prefix), with `main.js`, `manifest.json`, `styles.css` attached.
3. Go to [community.obsidian.md](https://community.obsidian.md), sign in with your Obsidian account, link your GitHub account (this is how they verify you own the repo), and use "Add your plugin."
4. Obsidian's own automated review then runs against the submission and will show what, if anything, needs fixing.

Steps 1–3 need your GitHub/Obsidian accounts — I can't do them for you.

## Notes on manifest.json fields (checked against the real current docs)

- `id: "object-oriented-notes"` — lowercase + hyphens, doesn't end in "plugin", doesn't contain "obsidian". Compliant.
- `name` — **changed** from `"OON: Object-Oriented Notes"` to `"Object-Oriented Notes (OON)"`. The colon isn't allowed punctuation (only hyphen, `+`, and parentheses are); true global-uniqueness of the name can only be confirmed by the directory itself at submission time.
- `description` — ends with a period, well under the 250-character limit, doesn't start with "This is a plugin." Unchanged, already compliant.
- `fundingUrl` — correctly absent (only add it if you start accepting donations).
- `isDesktopOnly: false` — correct; no Node/Electron API usage anywhere.
- `minAppVersion: "1.5.0"` — **unverified, flagged for you**: I could not find a reliable source pinning the exact Obsidian version each API this plugin uses (`AbstractInputSuggest`, `getIconIds`, `frontmatterLinks`, `Setting.controlEl`, `fileManager.processFrontMatter`) was introduced. The official guidance's own fallback is "if you don't know, use the latest stable build number" — I don't have a verified current stable version number to put here, so I left it at my original estimate. Please verify this yourself, or just set it to whatever your own Obsidian is running.
