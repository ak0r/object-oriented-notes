import { App } from 'obsidian';
import { frontmatterOf } from './linkUtils';

/**
 * Detection (Should): scans frontmatter for properties whose values are
 * mostly links (or repeated short strings) shared by many notes, and
 * suggests a type/subtype property pair — or a single property — without
 * ever changing a setting itself. The caller decides whether to apply it.
 */

export interface DetectedPair {
	typeProp: string;
	subtypeProp: string;
	typeCount: number;
	subtypeCount: number;
}

export interface DetectedSingle {
	prop: string;
	count: number;
}

export type DetectionResult = { kind: 'pair'; pair: DetectedPair } | { kind: 'single'; single: DetectedSingle } | { kind: 'none' };

// Properties OON itself writes onto type/subtype notes — never classification candidates.
const IGNORED_KEYS = new Set(['icon', 'color', 'folder', 'template', 'aliases', 'created', 'parent', 'tags', 'cssclasses', 'position']);

interface PropertyStat {
	property: string;
	files: Set<string>;
	linkLikeCount: number;
	totalValueCount: number;
}

function isLinkLike(v: unknown): boolean {
	if (typeof v !== 'string') return false;
	const t = v.trim();
	if (!t) return false;
	if (/^\[\[.+\]\]$/.test(t)) return true;
	return t.length <= 40 && !/^\d+(\.\d+)?$/.test(t);
}

function collectPropertyStats(app: App): Map<string, PropertyStat> {
	const stats = new Map<string, PropertyStat>();
	for (const file of app.vault.getMarkdownFiles()) {
		const cache = app.metadataCache.getFileCache(file);
		if (!cache?.frontmatter) continue;
		const fm = frontmatterOf(cache);
		for (const [key, raw] of Object.entries(fm)) {
			if (IGNORED_KEYS.has(key)) continue;
			const values: unknown[] = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
			if (values.length === 0) continue;
			let stat = stats.get(key);
			if (!stat) {
				stat = { property: key, files: new Set(), linkLikeCount: 0, totalValueCount: 0 };
				stats.set(key, stat);
			}
			stat.files.add(file.path);
			for (const v of values) {
				stat.totalValueCount++;
				if (isLinkLike(v)) stat.linkLikeCount++;
			}
		}
	}
	return stats;
}

export function detectClassificationProperties(app: App, minFiles = 3, minLinkRatio = 0.6, minSubsetRatio = 0.8): DetectionResult {
	const stats = collectPropertyStats(app);
	const candidates = Array.from(stats.values()).filter(
		(s) => s.files.size >= minFiles && s.totalValueCount > 0 && s.linkLikeCount / s.totalValueCount >= minLinkRatio
	);
	if (candidates.length === 0) return { kind: 'none' };

	let best: { broad: PropertyStat; narrow: PropertyStat } | null = null;
	for (const broad of candidates) {
		for (const narrow of candidates) {
			if (broad === narrow || broad.files.size <= narrow.files.size) continue;
			let overlap = 0;
			for (const f of narrow.files) if (broad.files.has(f)) overlap++;
			if (overlap / narrow.files.size < minSubsetRatio) continue;
			if (!best || narrow.files.size > best.narrow.files.size) best = { broad, narrow };
		}
	}
	if (best) {
		return {
			kind: 'pair',
			pair: {
				typeProp: best.broad.property,
				subtypeProp: best.narrow.property,
				typeCount: best.broad.files.size,
				subtypeCount: best.narrow.files.size,
			},
		};
	}

	const top = [...candidates].sort((a, b) => b.files.size - a.files.size)[0];
	return { kind: 'single', single: { prop: top.property, count: top.files.size } };
}

export function countNotesWithProperty(app: App, property: string): number {
	if (!property) return 0;
	let count = 0;
	for (const file of app.vault.getMarkdownFiles()) {
		const raw = frontmatterOf(app.metadataCache.getFileCache(file))[property];
		if (raw !== undefined && raw !== null && raw !== '') count++;
	}
	return count;
}
