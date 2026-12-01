import { TFile } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote } from './types';
import { getPropertyTargets } from './linkUtils';

export interface LinkStyle {
	icon: string;
	color: string;
	/** Hover tooltip text (Must): every type and subtype the note has, e.g. "Cities · Places, Trips". */
	label: string;
	/** Up to 3 icons, no color — used only when "Show all type icons" is on. */
	icons: string[];
}

function styleLabel(note: ClassifiedNote): string {
	return note.kind === 'subtype' && note.parentName ? `${note.name} · ${note.parentName}` : note.name;
}

/**
 * Icon and color with several types on one note (Must). Builds one ordered
 * candidate list: each type is replaced in place by its own matching
 * subtype (rule a — a subtype beats its own parent), and any subtype left
 * over (unrelated to every type on the note) is appended after (rule b —
 * first listed wins, type before subtype only when unrelated). The caller
 * then takes the first candidate that resolves to a style at all, skipping
 * bare ones (rule c), and reads its icon and color together, never mixed
 * with another candidate's.
 */
function primaryStyleCandidates(typeList: ClassifiedNote[], subtypeList: ClassifiedNote[]): ClassifiedNote[] {
	const result: ClassifiedNote[] = [];
	const consumed = new Set<number>();
	for (const t of typeList) {
		const idx = subtypeList.findIndex((s, i) => !consumed.has(i) && s.parentName === t.name);
		if (idx >= 0) {
			result.push(subtypeList[idx]);
			consumed.add(idx);
		} else {
			result.push(t);
		}
	}
	for (let i = 0; i < subtypeList.length; i++) {
		if (!consumed.has(i)) result.push(subtypeList[i]);
	}
	return result;
}

function fromSelf(plugin: OONPlugin, self: ClassifiedNote): LinkStyle | null {
	const icon = plugin.index.resolveSetting(self, 'icon');
	const color = plugin.index.resolveSetting(self, 'color');
	if (!icon && !color) return null;
	return { icon, color, label: styleLabel(self), icons: icon ? [icon] : [] };
}

/**
 * The ordered, deduplicated candidate list behind both `computeLinkStyle`
 * (link icon/color) and `primaryClassifiedNote` (Object panel grouping) —
 * a note's own self-link when it is itself a type/subtype note, otherwise
 * every type/subtype it links to, merged via `primaryStyleCandidates`
 * (rule a/b: a subtype beats its parent, else first value listed wins).
 */
function styleCandidates(plugin: OONPlugin, file: TFile): { candidates: ClassifiedNote[]; isSelf: boolean } {
	const { settings, index } = plugin;

	const self = index.getAllTypes().find((n) => n.file.path === file.path) ?? index.getAllSubtypes().find((n) => n.file.path === file.path);
	if (self) return { candidates: [self], isSelf: true };

	const typeTargets = getPropertyTargets(plugin.app, file, settings.typeProperty);
	const subtypeTargets = settings.subtypeProperty ? getPropertyTargets(plugin.app, file, settings.subtypeProperty) : [];

	const typeList = typeTargets
		.map((f) => index.getAllTypes().find((n) => n.file.path === f.path))
		.filter((n): n is ClassifiedNote => !!n);
	const subtypeList = subtypeTargets
		.map((f) => index.getAllSubtypes().find((n) => n.file.path === f.path))
		.filter((n): n is ClassifiedNote => !!n);

	if (typeList.length === 0 && subtypeList.length === 0) return { candidates: [], isSelf: false };
	return { candidates: primaryStyleCandidates(typeList, subtypeList), isSelf: false };
}

/** Used by both the Reading-view post processor and the Live Preview extension (FR-12/FR-13). */
export function computeLinkStyle(plugin: OONPlugin, file: TFile): LinkStyle | null {
	const { index } = plugin;
	const { candidates, isSelf } = styleCandidates(plugin, file);
	if (candidates.length === 0) return null;

	// Links to a type or subtype note itself use that note's own style (Must) —
	// never its own self-declaring link (e.g. Places.md's own `types: [[Places]]`).
	if (isSelf) return fromSelf(plugin, candidates[0]);

	const hasStyle = (n: ClassifiedNote) => !!(index.resolveSetting(n, 'icon') || index.resolveSetting(n, 'color'));
	const primary = candidates.find(hasStyle) ?? null;

	const icon = primary ? index.resolveSetting(primary, 'icon') : '';
	const color = primary ? index.resolveSetting(primary, 'color') : '';

	const icons: string[] = [];
	for (const c of candidates) {
		const ic = index.resolveSetting(c, 'icon');
		if (ic && !icons.includes(ic)) icons.push(ic);
		if (icons.length >= 3) break;
	}

	if (!icon && !color && icons.length === 0) return null;
	return { icon, color, label: candidates.map(styleLabel).join(', '), icons };
}

/**
 * The type/subtype note a file is primarily "of" (Object panel FR-30),
 * reusing the same rule as link styling: a subtype beats its own parent,
 * else the first value listed wins, preferring one with its own icon/color
 * when there's a choice — but unlike link styling, this never returns null
 * just because nothing in the list has a style; it falls back to the first
 * candidate so a note keeps its real group even with no icon/color set.
 */
export function primaryClassifiedNote(plugin: OONPlugin, file: TFile): ClassifiedNote | null {
	const { index } = plugin;
	const { candidates } = styleCandidates(plugin, file);
	if (candidates.length === 0) return null;
	const hasStyle = (n: ClassifiedNote) => !!(index.resolveSetting(n, 'icon') || index.resolveSetting(n, 'color'));
	return candidates.find(hasStyle) ?? candidates[0];
}
