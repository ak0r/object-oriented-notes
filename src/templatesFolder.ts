import { App } from 'obsidian';
import { OONSettings } from './types';

/**
 * Resolves the effective templates folder: the plugin's own setting if
 * set, else the core Templates plugin's configured folder (best-effort,
 * since that plugin exposes no public typed API for it), else none.
 */
export function resolveTemplatesFolder(app: App, settings: OONSettings): string {
	if (settings.templatesFolder) return settings.templatesFolder.replace(/\/$/, '');
	try {
		const internalPlugins = (app as unknown as {
			internalPlugins?: { getPluginById?: (id: string) => { instance?: { options?: { folder?: string } } } | null };
		}).internalPlugins;
		const folder = internalPlugins?.getPluginById?.('templates')?.instance?.options?.folder;
		if (typeof folder === 'string' && folder) return folder.replace(/\/$/, '');
	} catch {
		// Undocumented internal API; fall through to no folder.
	}
	return '';
}

export function isInFolder(path: string, folder: string): boolean {
	if (!folder) return false;
	return path === folder || path.startsWith(folder + '/');
}
