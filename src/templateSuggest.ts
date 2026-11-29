import { App, AbstractInputSuggest, TFile } from 'obsidian';
import { OONSettings } from './types';
import { resolveTemplatesFolder, isInFolder } from './templatesFolder';

/**
 * Template-file autocomplete for a text input. If the Templates folder
 * setting (or the core Templates plugin's folder) is set, suggestions are
 * scoped to that folder; otherwise every markdown note in the vault is a
 * candidate.
 */
export class TemplateSuggest extends AbstractInputSuggest<TFile> {
	constructor(app: App, private inputEl: HTMLInputElement, private settings: OONSettings) {
		super(app, inputEl);
	}

	getSuggestions(query: string): TFile[] {
		const q = query.toLowerCase();
		const folder = resolveTemplatesFolder(this.app, this.settings);
		const files = this.app.vault.getMarkdownFiles().filter((f) => (folder ? isInFolder(f.path, folder) : true));
		return files.filter((f) => f.path.toLowerCase().includes(q)).slice(0, 20);
	}

	renderSuggestion(file: TFile, el: HTMLElement): void {
		el.setText(file.path);
	}

	selectSuggestion(file: TFile): void {
		this.inputEl.value = file.path;
		this.inputEl.dispatchEvent(new Event('input'));
		this.close();
	}
}
