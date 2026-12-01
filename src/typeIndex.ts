import { App, TFile } from 'obsidian';
import { OONSettings, ClassifiedNote, NoteKind, Classification, isFlatMode } from './types';
import { getPropertyTargets, getSinglePropertyTarget, normalizeMatch, matchVariants, frontmatterOf } from './linkUtils';
import { resolveTemplatesFolder, isInFolder } from './templatesFolder';

/**
 * Builds and holds the classification of every type and subtype note in
 * the vault, per "Classifying type and subtype notes" in REQUIREMENTS.md:
 * declared subtype > declared type > backlink evidence > Types-folder
 * bootstrap. Rebuilt on vault/metadata-cache changes (see main.ts).
 */
export class TypeIndex {
	app: App;
	settings: OONSettings;
	types: Map<string, ClassifiedNote> = new Map();
	subtypes: Map<string, ClassifiedNote> = new Map();
	private typeMembers: Map<string, Set<TFile>> = new Map();
	private subtypeMembers: Map<string, Set<TFile>> = new Map();
	private listeners: Set<() => void> = new Set();

	constructor(app: App, settings: OONSettings) {
		this.app = app;
		this.settings = settings;
	}

	/** Notifies `cb` after every rebuild; returns an unsubscribe function. */
	onChange(cb: () => void): () => void {
		this.listeners.add(cb);
		return () => this.listeners.delete(cb);
	}

	rebuild(): void {
		this.types.clear();
		this.subtypes.clear();
		this.typeMembers.clear();
		this.subtypeMembers.clear();

		const flat = isFlatMode(this.settings);
		const templatesFolder = resolveTemplatesFolder(this.app, this.settings);
		const ignored = new Set(this.settings.ignoredNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
		const ignoredFolders = this.settings.ignoredFolders.map((f) => f.trim()).filter(Boolean);
		const files = this.app.vault
			.getMarkdownFiles()
			.filter(
				(f) =>
					!isInFolder(f.path, templatesFolder) &&
					!ignored.has(f.basename.toLowerCase()) &&
					!ignoredFolders.some((folder) => isInFolder(f.path, folder))
			);
		const selfType = new Set<string>();
		const selfSubtypeParent = new Map<string, TFile | null>();

		for (const file of files) {
			const typeTargets = getPropertyTargets(this.app, file, this.settings.typeProperty);
			const subtypeTargets = flat ? [] : getPropertyTargets(this.app, file, this.settings.subtypeProperty);

			// A type note declares itself by linking its own name in its Type
			// property; a subtype note links itself in its Subtype property and
			// its parent in its Type property (Must — self-reference, no shared
			// root marker note). An explicit `parent` property, if present, still
			// overrides the parent read straight off the Type property.
			const isSelfType = typeTargets.some((t) => t.path === file.path);
			const isSelfSubtype = !flat && subtypeTargets.some((s) => s.path === file.path);

			// A self-declaring note is a classification note, not an instance —
			// it never counts as a member of anything it also links to (e.g. a
			// subtype linking its own parent type), including itself.
			if (!isSelfType && !isSelfSubtype) {
				for (const t of typeTargets) {
					if (!this.typeMembers.has(t.path)) this.typeMembers.set(t.path, new Set());
					this.typeMembers.get(t.path)!.add(file);
				}
				for (const s of subtypeTargets) {
					if (!this.subtypeMembers.has(s.path)) this.subtypeMembers.set(s.path, new Set());
					this.subtypeMembers.get(s.path)!.add(file);
				}
			}

			if (isSelfType) selfType.add(file.path);
			if (isSelfSubtype) {
				const explicitParent = getSinglePropertyTarget(this.app, file, 'parent');
				const typeParent = typeTargets.find((t) => t.path !== file.path) ?? null;
				selfSubtypeParent.set(file.path, explicitParent ?? typeParent);
			}
		}

		const folderPath = this.settings.typesFolder.replace(/\/$/, '');
		const typesFolderFiles = this.settings.typesFolder ? files.filter((f) => f.parent?.path === folderPath) : [];

		const candidatePaths = new Set<string>([
			...this.typeMembers.keys(),
			...this.subtypeMembers.keys(),
			...selfType,
			...selfSubtypeParent.keys(),
			...typesFolderFiles.map((f) => f.path),
		]);

		for (const path of candidatePaths) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) continue;
			// A note can reach candidatePaths purely as a link TARGET from some
			// other, non-ignored note (evidence/bootstrap) — the `files` filter
			// above only keeps it from being scanned as a SOURCE. Re-check the
			// same ignore rules here so an ignored note can never be classified
			// by any path, not just self-declaration.
			if (ignored.has(file.basename.toLowerCase()) || ignoredFolders.some((folder) => isInFolder(file.path, folder))) continue;

			let kind: NoteKind | null = null;
			let parentFile: TFile | null = null;
			let classification: Classification = 'evidence';

			if (selfSubtypeParent.has(path)) {
				kind = 'subtype';
				parentFile = selfSubtypeParent.get(path) ?? null;
				classification = 'declared';
			} else if (selfType.has(path)) {
				kind = 'type';
				classification = 'declared';
			} else if (this.typeMembers.has(path)) {
				kind = 'type';
				classification = 'evidence';
			} else if (this.subtypeMembers.has(path)) {
				kind = 'subtype';
				classification = 'evidence';
			} else if (typesFolderFiles.some((f) => f.path === path)) {
				kind = 'type';
				classification = 'bootstrap';
			}
			if (!kind) continue;

			const cache = this.app.metadataCache.getFileCache(file);
			const fm = frontmatterOf(cache);
			const aliases: string[] = Array.isArray(fm.aliases)
				? fm.aliases.filter((a): a is string => typeof a === 'string')
				: typeof fm.aliases === 'string'
					? [fm.aliases]
					: [];
			const icon: string = typeof fm.icon === 'string' ? fm.icon : '';
			const color: string = typeof fm.color === 'string' ? fm.color : '';
			const folder: string = typeof fm.folder === 'string' ? fm.folder : '';
			const template: string = typeof fm.template === 'string' ? fm.template : '';

			if (kind === 'type') {
				const memberCount = this.typeMembers.get(path)?.size ?? 0;
				this.types.set(path, {
					file,
					kind,
					name: file.basename,
					aliases,
					icon,
					color,
					folder,
					template,
					memberCount,
					classification,
				});
			} else {
				const memberCount = this.subtypeMembers.get(path)?.size ?? 0;
				const parentName = parentFile?.basename ?? this.inferParent(path);
				this.subtypes.set(path, {
					file,
					kind,
					name: file.basename,
					aliases,
					icon,
					color,
					folder,
					template,
					parentName,
					memberCount,
					classification,
				});
			}
		}

		this.listeners.forEach((cb) => cb());
	}

	/**
	 * Parent inference (Must), used only when the subtype note has no
	 * `parent` property: the type that appears on every note carrying this
	 * subtype, else the most common one if it covers at least 80% of those
	 * notes, else no parent at all.
	 */
	private inferParent(subtypePath: string): string | undefined {
		const members = Array.from(this.subtypeMembers.get(subtypePath) ?? []);
		if (members.length === 0) return undefined;

		const typeCounts = new Map<string, number>();
		for (const member of members) {
			const memberTypes = getPropertyTargets(this.app, member, this.settings.typeProperty);
			const uniqueNames = new Set(memberTypes.map((t) => t.basename));
			for (const name of uniqueNames) typeCounts.set(name, (typeCounts.get(name) ?? 0) + 1);
		}

		let best: string | undefined;
		let bestCount = 0;
		for (const [name, count] of typeCounts) {
			if (count > bestCount) {
				bestCount = count;
				best = name;
			}
		}
		if (best && bestCount / members.length >= 0.8) return best;
		return undefined;
	}

	getAllTypes(): ClassifiedNote[] {
		return Array.from(this.types.values());
	}

	getAllSubtypes(): ClassifiedNote[] {
		return Array.from(this.subtypes.values());
	}

	getAllTypeAndSubtypeNotes(): ClassifiedNote[] {
		return [...this.getAllTypes(), ...this.getAllSubtypes()];
	}

	/**
	 * What the `@` picker may offer for linking (Strict mode, Should): with
	 * it on, only self-declared ("declared") notes qualify — ones OON only
	 * inferred from other notes' links ("evidence") or from sitting in the
	 * Types folder ("bootstrap") are excluded until they declare themselves.
	 * Every other consumer (editing, the Types & subtypes list, duplicate-name
	 * checks) keeps using getAllTypeAndSubtypeNotes()/findExact() unfiltered.
	 */
	getLinkableTypeAndSubtypeNotes(): ClassifiedNote[] {
		const all = this.getAllTypeAndSubtypeNotes();
		return this.settings.strictMode ? all.filter((n) => n.classification === 'declared') : all;
	}

	findExact(query: string): ClassifiedNote | null {
		if (!query) return null;
		const nq = normalizeMatch(query);
		const variants = matchVariants(query);
		for (const note of this.getAllTypeAndSubtypeNotes()) {
			if (normalizeMatch(note.name) === nq || variants.includes(normalizeMatch(note.name))) return note;
			for (const alias of note.aliases) {
				if (normalizeMatch(alias) === nq) return note;
			}
		}
		return null;
	}

	membersOf(note: ClassifiedNote): TFile[] {
		const map = note.kind === 'type' ? this.typeMembers : this.subtypeMembers;
		return Array.from(map.get(note.file.path) ?? []);
	}

	/** Resolution order (Must): own property, else parent type's, else '' (built-in fallback handled by caller). */
	resolveSetting(note: ClassifiedNote, field: 'icon' | 'color' | 'folder' | 'template'): string {
		if (note[field]) return note[field];
		if (note.kind === 'subtype' && note.parentName) {
			const parent = this.getAllTypes().find((t) => t.name === note.parentName);
			if (parent && parent[field]) return parent[field];
		}
		return '';
	}

	/** FR-14: type link targets that resolve to no file anywhere in the vault. */
	missingTypeTargets(): string[] {
		const missing = new Set<string>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			const cache = this.app.metadataCache.getFileCache(file);
			for (const l of cache?.frontmatterLinks ?? []) {
				if (l.key === this.settings.typeProperty || l.key.startsWith(this.settings.typeProperty + '.')) {
					const dest = this.app.metadataCache.getFirstLinkpathDest(l.link, file.path);
					if (!dest) missing.add(l.link);
				}
			}
		}
		return Array.from(missing);
	}
}
