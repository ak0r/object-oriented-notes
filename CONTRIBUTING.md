# Contributing

Thanks for considering a contribution. This is a small plugin with no runtime dependencies beyond the Obsidian API, kept deliberately simple — please keep that in mind before adding a new dependency or abstraction.

## Dev setup

```
git clone <this repo>
cd object-oriented-notes
npm install
```

Node version: see `.nvmrc` (use `nvm use` if you have nvm). No other local setup is required — OON builds with esbuild and has no native dependencies.

## Build

```
npm run dev     # esbuild watcher — rebuilds main.js on save
npm run build   # type-check (tsc --noEmit) + production build
```

To test against a real vault, deploy the built files into `<vault>/.obsidian/plugins/object-oriented-notes` and enable the plugin from Obsidian's Community plugins settings. See the README's "From source" section for the exact steps — `npm run deploy` copies `main.js`/`manifest.json`/`styles.css` there.

## Tests

There is currently no automated test suite — verification is `npm run build` (type-check) plus a manual run against `REQUIREMENTS.md`'s acceptance criteria on both desktop and mobile. If you add a non-trivial piece of logic (especially to `src/typeIndex.ts`'s classification rules or `src/linkUtils.ts`'s matching), please describe how you tested it in the PR.

## Release steps (maintainer)

1. Update `CHANGELOG.md` with the new version's changes.
2. Bump the version: `npm version <patch|minor|major>` runs `scripts/version-bump.mjs` automatically, which syncs `manifest.json` and `versions.json` to the new `package.json` version.
3. `npm run build`, confirm the build is clean.
4. Commit, tag the commit with the exact version number (no `v` prefix, matching `manifest.json`), and push, including tags.
5. Create a GitHub release for that tag, with `main.js`, `manifest.json`, and `styles.css` attached as binary assets — nothing else.
6. Once the release is public, the plugin can be submitted or updated via [community.obsidian.md](https://community.obsidian.md) per Obsidian's own [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin) guide.

## Issues and pull requests

- Search existing issues before opening a new one.
- For a bug report, include your Obsidian version, OS/platform (including whether it's mobile), and the exact `types`/`subtypes` frontmatter shape that triggered it if relevant.
- For a PR: keep it focused on one change, explain the "why" in the description, and make sure `npm run build` passes before opening it.
- Please read [Obsidian's developer policies](https://docs.obsidian.md/community-directory/developer-policies) before proposing anything that adds network access, telemetry, or a new dependency — these need a clear, disclosed reason.
