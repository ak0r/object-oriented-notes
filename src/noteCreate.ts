import { TFile, normalizePath, parseYaml, stringifyYaml, moment } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote, OONSettings } from './types';

const LINK_RE = /^\[\[(.+?)\]\]$/;
function linkTargetName(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	const m = v.trim().match(LINK_RE);
	return m ? m[1] : v.trim();
}

/**
 * One built-in shape (Must) for every type and subtype note — there's no
 * separate subtype shape any more. A type note self-declares by linking its
 * own name in its Type property; a subtype note links itself in its Subtype
 * property and its parent in its Type property. This raw text is only ever
 * the skeleton written to disk as an editable example: the actual
 * self-link/parent-link values are always set in code (see
 * `applyClassification` below), never trusted from the template's own text.
 */
export function builtinNoteTemplate(settings: OONSettings): string {
	const typeProp = settings.typeProperty || 'types';
	const subtypeLine = settings.subtypeProperty ? `${settings.subtypeProperty}: []\n` : '';
	return `---\n${typeProp}:\n  - "[[Type]]"\n${subtypeLine}icon:\ncolor:\nfolder:\ntemplate:\ncreated: {{date}}\n---\n![[{{title}}.base]]\n`;
}

/**
 * Self-reference (Must): writes the note's own classification directly,
 * replacing whatever the template text happened to contain. A type links
 * only itself; a subtype links its parent in the Type property and itself
 * in the Subtype property. No `parent` property is written any more.
 */
function applyClassification(fm: Record<string, unknown>, settings: OONSettings, name: string, kind: 'type' | 'subtype', parentName?: string): void {
	delete fm.parent;
	if (kind === 'type') {
		fm[settings.typeProperty] = [`[[${name}]]`];
		if (settings.subtypeProperty) delete fm[settings.subtypeProperty];
	} else {
		fm[settings.typeProperty] = parentName ? [`[[${parentName}]]`] : [];
		if (settings.subtypeProperty) fm[settings.subtypeProperty] = [`[[${name}]]`];
	}
}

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
}

/** "Creating a type or subtype" (Must): writes the type/subtype note and its .base file. */
export async function createTypeOrSubtypeNote(plugin: OONPlugin, opts: CreateTypeOpts): Promise<TFile> {
	const { app, settings } = plugin;
	const typesFolder = settings.typesFolder.replace(/\/$/, '');
	const basesFolder = (settings.basesFolder || settings.typesFolder).replace(/\/$/, '');

	const templatePath = settings.noteTemplate;
	let raw = builtinNoteTemplate(settings);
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

	applyClassification(fm, settings, opts.name, opts.kind, opts.parentName);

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
	parentName?: string; // subtype only
}

/**
 * Narrow exception to "OON only creates new notes" (Must): edits only the
 * type/subtype note being saved from the edit dialog, and only its
 * icon/color/aliases/folder/template/self-classification properties, via
 * processFrontMatter so the rest of the note is untouched. Always
 * (re)writes the self-reference — own name for a type, own name plus
 * parent for a subtype — so a note not yet self-declared becomes so from
 * this save on.
 */
export async function editTypeOrSubtypeNote(plugin: OONPlugin, existing: ClassifiedNote, opts: EditTypeOpts): Promise<void> {
	const { app, settings } = plugin;
	await app.fileManager.processFrontMatter(existing.file, (fm: Record<string, unknown>) => {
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

		// Self-reference (Must), non-destructively: ensure the self-link (and,
		// for a subtype, the parent link) without disturbing any other, unrelated
		// entries the property might already carry. No `parent` property is kept.
		const ensureLink = (prop: string, name: string) => {
			const raw = fm[prop];
			const arr: unknown[] = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
			if (!arr.some((v) => linkTargetName(v) === name)) fm[prop] = [...arr, `[[${name}]]`];
		};
		const removeLink = (prop: string, name: string) => {
			const raw = fm[prop];
			if (!Array.isArray(raw)) return;
			const filtered = raw.filter((v) => linkTargetName(v) !== name);
			if (filtered.length) fm[prop] = filtered;
			else delete fm[prop];
		};

		delete fm.parent;
		if (existing.kind === 'type') {
			ensureLink(settings.typeProperty, existing.name);
		} else {
			if (settings.subtypeProperty) ensureLink(settings.subtypeProperty, existing.name);
			if (existing.parentName && existing.parentName !== opts.parentName) removeLink(settings.typeProperty, existing.parentName);
			if (opts.parentName) ensureLink(settings.typeProperty, opts.parentName);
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
