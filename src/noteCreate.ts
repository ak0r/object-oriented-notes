import { TFile, normalizePath, parseYaml, stringifyYaml, moment } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote } from './types';

const LINK_RE = /^\[\[(.+?)\]\]$/;
function linkTargetName(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	const m = v.trim().match(LINK_RE);
	return m ? m[1] : v.trim();
}

export const BUILTIN_TYPE_TEMPLATE =
	'---\ntypes:\n  - "[[Type]]"\naliases: []\nicon:\ncolor:\nfolder:\ntemplate:\nsubtypes: []\ncreated: {{date}}\n---\n![[{{title}}.base]]\n';
export const BUILTIN_SUBTYPE_TEMPLATE =
	'---\ntypes:\n  - "[[Subtype]]"\nparent:\naliases: []\nicon:\ncolor:\nfolder:\ntemplate:\ncreated: {{date}}\n---\n![[{{title}}.base]]\n';

function applyPlaceholders(text: string, title: string): string {
	return text.replace(/\{\{date\}\}/g, moment().format('YYYY-MM-DD')).replace(/\{\{title\}\}/g, title);
}

function splitFrontmatter(content: string): { fm: Record<string, unknown>; body: string } {
	const match = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
	if (!match) return { fm: {}, body: content };
	let fm: Record<string, unknown> = {};
	try {
		fm = (parseYaml(match[1]) as Record<string, unknown>) ?? {};
	} catch {
		fm = {};
	}
	return { fm, body: match[2] ?? '' };
}

function assembleFrontmatter(fm: Record<string, unknown>, body: string): string {
	const cleaned: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(fm)) {
		if (v === null || v === undefined || v === '') continue;
		if (Array.isArray(v) && v.length === 0) continue;
		cleaned[k] = v;
	}
	const yaml = Object.keys(cleaned).length ? stringifyYaml(cleaned) : '';
	return `---\n${yaml}---\n${body}`;
}

export interface CreateTypeOpts {
	name: string;
	kind: 'type' | 'subtype';
	parentName?: string;
	aliases?: string[];
	icon?: string;
	color?: string;
	folder?: string;
	template?: string;
	subtypes?: string[];
}

/** "Creating a type or subtype" (Must): writes the type/subtype note and its .base file. */
export async function createTypeOrSubtypeNote(plugin: OONPlugin, opts: CreateTypeOpts): Promise<TFile> {
	const { app, settings } = plugin;
	const typesFolder = settings.typesFolder.replace(/\/$/, '');
	const basesFolder = (settings.basesFolder || settings.typesFolder).replace(/\/$/, '');

	const templatePath = opts.kind === 'type' ? settings.typeNoteTemplate : settings.subtypeNoteTemplate;
	let raw = opts.kind === 'type' ? BUILTIN_TYPE_TEMPLATE : BUILTIN_SUBTYPE_TEMPLATE;
	if (templatePath) {
		const tf = app.vault.getAbstractFileByPath(templatePath);
		if (tf instanceof TFile) raw = await app.vault.read(tf);
	}
	raw = applyPlaceholders(raw, opts.name);
	const { fm, body } = splitFrontmatter(raw);

	if (opts.aliases?.length) fm.aliases = opts.aliases;
	else delete fm.aliases;
	if (opts.icon) fm.icon = opts.icon;
	else delete fm.icon;
	if (opts.color) fm.color = opts.color;
	else delete fm.color;
	if (opts.folder) fm.folder = opts.folder;
	else delete fm.folder;
	if (opts.template) fm.template = opts.template;
	else delete fm.template;

	if (opts.kind === 'type') {
		if (opts.subtypes?.length) fm.subtypes = opts.subtypes.map((s) => `[[${s}]]`);
		else delete fm.subtypes;
		delete fm.parent;
	} else {
		if (opts.parentName) fm.parent = `[[${opts.parentName}]]`;
		else delete fm.parent;
		delete fm.subtypes;
	}

	const notePath = normalizePath(`${typesFolder ? typesFolder + '/' : ''}${opts.name}.md`);
	const bodyResolved = body.replace(/\{\{title\}\}/g, opts.name);
	const noteFile = await app.vault.create(notePath, assembleFrontmatter(fm, bodyResolved));

	const filterProp = opts.kind === 'type' ? settings.typeProperty : settings.subtypeProperty;
	const baseContent = `filters:\n  and:\n    - ${filterProp}.contains(link("${opts.name}"))\nviews:\n  - type: table\n    name: Table\n`;
	const basePath = normalizePath(`${basesFolder ? basesFolder + '/' : ''}${opts.name}.base`);
	try {
		await app.vault.create(basePath, baseContent);
	} catch {
		// Core Bases plugin may be off, or a file already exists at that path.
	}

	return noteFile;
}

/** FR-6: creates a new instance note from the matched type's/subtype's template. */
export async function createInstanceNote(plugin: OONPlugin, note: ClassifiedNote, name: string): Promise<TFile> {
	const { app, settings, index } = plugin;
	let templatePath = index.resolveSetting(note, 'template');
	if (!templatePath && settings.templatesFolder) {
		templatePath = normalizePath(`${settings.templatesFolder}/${note.name} template.md`);
	}

	let raw = '---\n---\n';
	if (templatePath) {
		const tf = app.vault.getAbstractFileByPath(templatePath);
		if (tf instanceof TFile) raw = await app.vault.read(tf);
	}
	raw = applyPlaceholders(raw, name);
	const { fm, body } = splitFrontmatter(raw);

	const typeProp = settings.typeProperty;
	const subtypeProp = settings.subtypeProperty;
	const addLink = (prop: string, linkName: string) => {
		const existing = fm[prop];
		const arr: string[] = Array.isArray(existing) ? (existing as string[]) : existing ? [String(existing)] : [];
		if (!arr.some((v) => typeof v === 'string' && v.includes(linkName))) {
			fm[prop] = [...arr, `[[${linkName}]]`];
		}
	};

	if (note.kind === 'type') {
		addLink(typeProp, note.name);
	} else {
		addLink(subtypeProp, note.name);
		if (note.parentName) addLink(typeProp, note.parentName);
	}

	const folder = index.resolveSetting(note, 'folder') || settings.defaultNoteFolder;
	const path = normalizePath(`${folder ? folder + '/' : ''}${name}.md`);
	return app.vault.create(path, assembleFrontmatter(fm, body));
}

export interface EditTypeOpts {
	aliases?: string[];
	icon?: string;
	color?: string;
	folder?: string;
	template?: string;
	subtypes?: string[]; // type only
	parentName?: string; // subtype only
}

/**
 * Narrow exception to "OON only creates new notes" (Must): edits only the
 * type/subtype note being saved from the edit dialog, and only its
 * icon/color/aliases/folder/template/parent-or-subtypes properties, via
 * processFrontMatter so the rest of the note is untouched. If the note
 * isn't already self-declared, this same save adds the matching `types`
 * declaration so it classifies itself from then on.
 */
export async function editTypeOrSubtypeNote(plugin: OONPlugin, existing: ClassifiedNote, opts: EditTypeOpts): Promise<void> {
	const { app, settings } = plugin;
	await app.fileManager.processFrontMatter(existing.file, (fm: Record<string, unknown>) => {
		if (existing.classification !== 'declared') {
			const marker = existing.kind === 'type' ? 'Type' : 'Subtype';
			const raw = fm[settings.typeProperty];
			const arr: unknown[] = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
			if (!arr.some((v) => linkTargetName(v) === marker)) {
				fm[settings.typeProperty] = [...arr, `[[${marker}]]`];
			}
		}

		const setOrDelete = (key: string, value: unknown) => {
			const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
			if (empty) delete fm[key];
			else fm[key] = value;
		};

		setOrDelete('aliases', opts.aliases);
		setOrDelete('icon', opts.icon);
		setOrDelete('color', opts.color);
		setOrDelete('folder', opts.folder);
		setOrDelete('template', opts.template);

		if (existing.kind === 'type') {
			setOrDelete('subtypes', opts.subtypes?.length ? opts.subtypes.map((s) => `[[${s}]]`) : undefined);
		} else {
			setOrDelete('parent', opts.parentName ? `[[${opts.parentName}]]` : undefined);
		}
	});
}

/** FR-14: creates a note for every type link target that currently resolves to nothing. Returns how many were created. */
export async function createMissingTypeNotes(plugin: OONPlugin): Promise<number> {
	const missing = plugin.index.missingTypeTargets();
	let created = 0;
	for (const name of missing) {
		try {
			await createTypeOrSubtypeNote(plugin, { name, kind: 'type' });
			created++;
		} catch {
			// Name collision or invalid path; skip it.
		}
	}
	plugin.index.rebuild();
	return created;
}
