import { Plugin, TFile, Notice } from 'obsidian';
import { OONSettings, DEFAULT_SETTINGS } from './types';
import { TypeIndex } from './typeIndex';
import { OONSettingTab } from './settings';
import { OONSuggest } from './suggest';
import { CreateTypeModal } from './createModal';
import { registerReadingViewIcons, buildLivePreviewExtension } from './decorations';
import { getPropertyTargets } from './linkUtils';
import { createMissingTypeNotes } from './noteCreate';
import { ensureBuiltinTemplates } from './bootstrap';

export default class OONPlugin extends Plugin {
	settings!: OONSettings;
	index!: TypeIndex;
	private rebuildTimer: number | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.index = new TypeIndex(this.app, this.settings);
		this.app.workspace.onLayoutReady(async () => {
			await ensureBuiltinTemplates(this);
			this.index.rebuild();
		});

		this.registerEvent(this.app.metadataCache.on('resolved', () => this.scheduleRebuild()));
		this.registerEvent(this.app.vault.on('delete', () => this.scheduleRebuild()));
		this.registerEvent(this.app.vault.on('rename', () => this.scheduleRebuild()));

		this.registerEditorSuggest(new OONSuggest(this));
		this.addSettingTab(new OONSettingTab(this.app, this));
		registerReadingViewIcons(this);
		this.registerEditorExtension(buildLivePreviewExtension(this));

		this.addCommand({
			id: 'insert-typed-link',
			name: 'Insert typed link',
			editorCallback: (editor) => {
				const cursor = editor.getCursor();
				const trigger = this.settings.triggerSymbol;
				editor.replaceRange(trigger, cursor, cursor);
				editor.setCursor({ line: cursor.line, ch: cursor.ch + trigger.length });
			},
		});

		this.addCommand({
			id: 'create-type',
			name: 'Create type',
			callback: () => new CreateTypeModal(this, '', () => new Notice('OON: created')).open(),
		});

		this.addCommand({
			id: 'create-subtype',
			name: 'Create subtype',
			callback: () => new CreateTypeModal(this, '', () => new Notice('OON: created')).open(),
		});

		this.addCommand({
			id: 'rebuild-index',
			name: 'Rebuild type index',
			callback: () => {
				this.index.rebuild();
				new Notice('OON: type index rebuilt');
			},
		});

		this.addCommand({
			id: 'create-missing-type-notes',
			name: 'Create missing type notes',
			callback: async () => {
				if (this.index.missingTypeTargets().length === 0) {
					new Notice('OON: no missing type notes');
					return;
				}
				const created = await createMissingTypeNotes(this);
				new Notice(`OON: created ${created} missing type note(s)`);
			},
		});

		this.addCommand({
			id: 'edit-type',
			name: 'Edit type',
			callback: () => {
				const file = this.app.workspace.getActiveFile();
				if (!file) {
					new Notice('OON: no active note');
					return;
				}
				const note = this.index.getAllTypeAndSubtypeNotes().find((n) => n.file.path === file.path);
				if (!note) {
					new Notice('OON: this note is not a type or subtype');
					return;
				}
				new CreateTypeModal(this, '', () => new Notice('OON: saved'), note).open();
			},
		});
	}

	onunload(): void {
		if (this.rebuildTimer) window.clearTimeout(this.rebuildTimer);
	}

	private scheduleRebuild(): void {
		if (this.rebuildTimer) window.clearTimeout(this.rebuildTimer);
		this.rebuildTimer = window.setTimeout(() => this.index.rebuild(), 300);
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Used by both the Reading-view post processor and the Live Preview extension (FR-12/FR-13). */
	getLinkDecoration(file: TFile): { icon: string; color: string } | null {
		const subtypeTargets = getPropertyTargets(this.app, file, this.settings.subtypeProperty);
		const typeTargets = getPropertyTargets(this.app, file, this.settings.typeProperty);
		let icon = '';
		let color = '';

		for (const st of subtypeTargets) {
			const note = this.index.getAllSubtypes().find((n) => n.file.path === st.path);
			if (note) {
				icon = this.index.resolveSetting(note, 'icon') || icon;
				color = this.index.resolveSetting(note, 'color') || color;
			}
			if (icon || color) break;
		}
		if (!icon && !color) {
			for (const t of typeTargets) {
				const note = this.index.getAllTypes().find((n) => n.file.path === t.path);
				if (note) {
					icon = this.index.resolveSetting(note, 'icon') || icon;
					color = this.index.resolveSetting(note, 'color') || color;
				}
				if (icon || color) break;
			}
		}

		icon = icon || this.settings.defaultIcon;
		color = color || this.settings.defaultColor;
		if (!icon && !color) return null;
		return { icon, color };
	}
}
