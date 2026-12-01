import { App, AbstractInputSuggest, TFile } from 'obsidian';

/** Attaches vault-wide note autocomplete to a plain text input (Settings tab). */
export class NoteSuggest extends AbstractInputSuggest<TFile> {
	constructor(app: App, private inputEl: HTMLInputElement) {
		super(app, inputEl);
	}

	getSuggestions(query: string): TFile[] {
		const q = query.toLowerCase();
		return this.app.vault
			.getMarkdownFiles()
			.filter((f) => f.basename.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
			.slice(0, 20);
	}

	renderSuggestion(file: TFile, el: HTMLElement): void {
		el.setText(file.path);
	}

	selectSuggestion(file: TFile): void {
		this.inputEl.value = file.basename;
		this.inputEl.dispatchEvent(new Event('input'));
		this.close();
	}
}
