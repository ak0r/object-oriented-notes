import { App, CachedMetadata, TFile } from 'obsidian';

/**
 * Obsidian types a note's frontmatter as `[key: string]: any` — this is the
 * one place every reader narrows that to `unknown`, so nothing downstream
 * ever has to carry an `any` through its own types.
 */
export function frontmatterOf(cache: CachedMetadata | null | undefined): Record<string, unknown> {
	// No cast needed: the declared return type alone is what narrows the
	// `any`-typed frontmatter for every caller — an explicit `as` here
	// would be flagged as unnecessary, since `any` is already assignable
	// to anything without one.
	return cache?.frontmatter ?? {};
}

/**
 * Resolves the target files of a frontmatter list-of-links property.
 * Handles both real `[[wikilinks]]` (via the metadata cache's
 * frontmatterLinks index) and a bare string value, which Obsidian itself
 * never auto-links but which OON still resolves as a link to a note of
 * that name (see REQUIREMENTS.md edge cases).
 */
export function getPropertyTargets(app: App, file: TFile, property: string): TFile[] {
	if (!property) return [];
	const cache = app.metadataCache.getFileCache(file);
	const results = new Set<TFile>();

	const fmLinks = cache?.frontmatterLinks ?? [];
	for (const l of fmLinks) {
		if (l.key === property || l.key.startsWith(property + '.')) {
			const dest = app.metadataCache.getFirstLinkpathDest(l.link, file.path);
			if (dest) results.add(dest);
		}
	}

	const fm = frontmatterOf(cache);
	const raw: unknown = fm[property];
	const rawArr: unknown[] = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
	for (const v of rawArr) {
		if (typeof v !== 'string') continue;
		if (/^\[\[.+\]\]$/.test(v.trim())) continue; // already handled via frontmatterLinks
		const trimmed = v.trim();
		if (!trimmed) continue;
		const dest = app.metadataCache.getFirstLinkpathDest(trimmed, file.path) ?? resolvePlainTextTarget(app, trimmed);
		if (dest) results.add(dest);
	}

	return Array.from(results);
}

/**
 * Plain-string fallback (Must): `type: city` resolves to the note "Cities"
 * the same way a `[[link]]` would — case-insensitive, with the same
 * singular/plural matching as stage 1 — when Obsidian's own exact-path
 * link resolution finds nothing.
 */
function resolvePlainTextTarget(app: App, value: string): TFile | null {
	const nq = normalizeMatch(value);
	if (!nq) return null;
	const variants = matchVariants(value);
	for (const f of app.vault.getMarkdownFiles()) {
		const nf = normalizeMatch(f.basename);
		if (nf === nq || variants.includes(nf)) return f;
	}
	return null;
}

export function getPropertyNames(app: App, file: TFile, property: string): string[] {
	return getPropertyTargets(app, file, property).map((f) => f.basename);
}

export function getSinglePropertyTarget(app: App, file: TFile, property: string): TFile | null {
	return getPropertyTargets(app, file, property)[0] ?? null;
}

// Small built-in list for irregular plurals (FR-2). Not exhaustive by design.
const IRREGULAR_PLURALS: Record<string, string> = {
	person: 'people',
	child: 'children',
	city: 'cities',
	story: 'stories',
	country: 'countries',
	company: 'companies',
};

export function normalizeMatch(s: string): string {
	return s.toLowerCase().replace(/[\s_-]+/g, '');
}

export function matchVariants(s: string): string[] {
	const base = s.toLowerCase().trim();
	if (!base) return [];
	const variants = new Set<string>([base]);
	if (IRREGULAR_PLURALS[base]) variants.add(IRREGULAR_PLURALS[base]);
	for (const [sing, plur] of Object.entries(IRREGULAR_PLURALS)) {
		if (plur === base) variants.add(sing);
	}
	if (base.endsWith('y')) variants.add(base.slice(0, -1) + 'ies');
	if (base.endsWith('s')) {
		variants.add(base.slice(0, -1));
	} else {
		variants.add(base + 's');
		variants.add(base + 'es');
	}
	return Array.from(variants).map(normalizeMatch);
}

/** 3 = exact/plural match, 2 = prefix match, 1 = fuzzy (contains), 0 = no match. */
export function matchScore(query: string, target: string): number {
	const nq = normalizeMatch(query);
	if (nq.length === 0) return 1;
	const nt = normalizeMatch(target);
	if (nt === nq) return 3;
	if (matchVariants(query).includes(nt)) return 3;
	if (nt.startsWith(nq)) return 2;
	if (nt.includes(nq)) return 1;
	return 0;
}
