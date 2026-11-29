import { App, TFile } from 'obsidian';
import { OONSettings, ClassifiedNote, NoteKind, Classification } from './types';
import { getPropertyTargets, getPropertyNames, getSinglePropertyTarget, normalizeMatch, matchVariants } from './linkUtils';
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

		const templatesFolder = resolveTemplatesFolder(this.app, this.settings);
		const files = this.app.vault.getMarkdownFiles().filter((f) => !isInFolder(f.path, templatesFolder));
		const selfType = new Set<string>();
		const selfSubtypeParent = new Map<string, TFile | null>();

		for (const file of files) {
			const typeTargets = getPropertyTargets(this.app, file, this.settings.typeProperty);
			const subtypeTargets = getPropertyTargets(this.app, file, this.settings.subtypeProperty);

			for (const t of typeTargets) {
				if (!this.typeMembers.has(t.path)) this.typeMembers.set(t.path, new Set());
				this.typeMembers.get(t.path)!.add(file);
				if (t.basename === 'Type') selfType.add(file.path);
				if (t.basename === 'Subtype') {
					selfSubtypeParent.set(file.path, getSinglePropertyTarget(this.app, file, 'parent'));
				}
			}
			for (const s of subtypeTargets) {
				if (!this.subtypeMembers.has(s.path)) this.subtypeMembers.set(s.path, new Set());
				this.subtypeMembers.get(s.path)!.add(file);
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
			const fm = cache?.frontmatter ?? {};
			const aliases: string[] = Array.isArray(fm.aliases) ? fm.aliases : fm.aliases ? [fm.aliases] : [];
			const icon: string = typeof fm.icon === 'string' ? fm.icon : '';
			const color: string = typeof fm.color === 'string' ? fm.color : '';
			const folder: string = typeof fm.folder === 'string' ? fm.folder : '';
			const template: string = typeof fm.template === 'string' ? fm.template : '';

			if (kind === 'type') {
				const memberCount = this.typeMembers.get(path)?.size ?? 0;
				const subtypeNames = getPropertyNames(this.app, file, this.settings.subtypeProperty);
				this.types.set(path, {
					file,
					kind,
					name: file.basename,
					aliases,
					icon,
					color,
					folder,
					template,
					subtypeNames,
					memberCount,
					classification,
				});
			} else {
				const memberCount = this.subtypeMembers.get(path)?.size ?? 0;
				let parentName = parentFile?.basename;
				if (!parentName) {
					for (const note of this.types.values()) {
						if (note.subtypeNames.includes(file.basename)) {
							parentName = note.name;
							break;
						}
					}
				}
				if (!parentName) {
					const members = this.subtypeMembers.get(path);
					if (members && members.size > 0) {
						const anyMember = Array.from(members)[0];
						const types = getPropertyTargets(this.app, anyMember, this.settings.typeProperty);
						parentName = types[0]?.basename;
					}
				}
				this.subtypes.set(path, {
					file,
					kind,
					name: file.basename,
					aliases,
					icon,
					color,
					folder,
					template,
					subtypeNames: [],
					parentName,
					memberCount,
					classification,
				});
			}
		}

		this.listeners.forEach((cb) => cb());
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
