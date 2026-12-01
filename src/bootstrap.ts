import { normalizePath } from 'obsidian';
import type OONPlugin from './main';
import { resolveTemplatesFolder } from './templatesFolder';
import { builtinNoteTemplate } from './noteCreate';

/**
 * Writes a real, editable `type template.md` file on first load instead of
 * only ever using the built-in shape in memory, so a new user actually has
 * something to see, open, and customize. One file for both types and
 * subtypes — see `builtinNoteTemplate`. Idempotent: never overwrites a file
 * that already exists, and only points the setting at it if it was blank.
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

	const templatePath = normalizePath(`${folder ? folder + '/' : ''}type template.md`);

	if (!app.vault.getAbstractFileByPath(templatePath)) {
		try {
			await app.vault.create(templatePath, builtinNoteTemplate(settings));
		} catch {
			// Race with another process; ignore.
		}
	}

	if (!settings.noteTemplate) {
		settings.noteTemplate = templatePath;
		await plugin.saveSettings();
	}
}
