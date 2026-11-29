import { normalizePath } from 'obsidian';
import type OONPlugin from './main';
import { resolveTemplatesFolder } from './templatesFolder';
import { BUILTIN_TYPE_TEMPLATE, BUILTIN_SUBTYPE_TEMPLATE } from './noteCreate';

/**
 * Writes real, editable `type template.md` / `subtype template.md` files
 * on first load instead of only ever using the built-in shape in memory,
 * so a new user actually has something to see, open, and customize.
 * Idempotent: never overwrites a file that already exists, and only
 * points the corresponding setting at it if that setting was blank.
 */
export async function ensureBuiltinTemplates(plugin: OONPlugin): Promise<void> {
	const { app, settings } = plugin;
	const folder = resolveTemplatesFolder(app, settings);

	if (folder && !app.vault.getAbstractFileByPath(folder)) {
		try {
			await app.vault.createFolder(folder);
		} catch {
			// Created by something else between the check and here.
		}
	}

	const typePath = normalizePath(`${folder ? folder + '/' : ''}type template.md`);
	const subtypePath = normalizePath(`${folder ? folder + '/' : ''}subtype template.md`);

	if (!app.vault.getAbstractFileByPath(typePath)) {
		try {
			await app.vault.create(typePath, BUILTIN_TYPE_TEMPLATE);
		} catch {
			// Race with another process; ignore.
		}
	}
	if (!app.vault.getAbstractFileByPath(subtypePath)) {
		try {
			await app.vault.create(subtypePath, BUILTIN_SUBTYPE_TEMPLATE);
		} catch {
			// Race with another process; ignore.
		}
	}

	let changed = false;
	if (!settings.typeNoteTemplate) {
		settings.typeNoteTemplate = typePath;
		changed = true;
	}
	if (!settings.subtypeNoteTemplate) {
		settings.subtypeNoteTemplate = subtypePath;
		changed = true;
	}
	if (changed) await plugin.saveSettings();
}
