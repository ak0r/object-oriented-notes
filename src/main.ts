import { Plugin, TFile, Notice } from 'obsidian';
import { OONSettings, DEFAULT_SETTINGS, isFlatMode } from './types';
import { TypeIndex } from './typeIndex';
import { OONSettingTab } from './settings';
import { OONSuggest } from './suggest';
import { CreateTypeModal } from './createModal';
import { registerReadingViewIcons, buildLivePreviewExtension } from './decorations';
import { computeLinkStyle, LinkStyle } from './linkStyle';
import { createMissingTypeNotes } from './noteCreate';
import { ensureBuiltinTemplates } from './bootstrap';
import { detectClassificationProperties, countNotesWithProperty } from './detect';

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
			this.maybePromptDetection();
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
			callback: () => {
				if (isFlatMode(this.settings)) {
					new Notice('OON: subtypes are off — set a subtype property first');
					return;
				}
				new CreateTypeModal(this, '', () => new Notice('OON: created')).open();
			},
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
	getLinkDecoration(file: TFile): LinkStyle | null {
		const style = computeLinkStyle(this, file);
		const icon = style?.icon || this.settings.defaultIcon;
		const color = style?.color || this.settings.defaultColor;
		if (!icon && !color && !style?.icons.length) return null;
		return { icon, color, label: style?.label ?? '', icons: style?.icons ?? (icon ? [icon] : []) };
	}

	/**
	 * Detection (Should): on first load, if the configured type property has
	 * no notes at all, run Detect once and surface a Notice pointing at
	 * Settings — never changes a setting on its own.
	 */
	private maybePromptDetection(): void {
		if (this.settings.hasPromptedDetection) return;
		this.settings.hasPromptedDetection = true;
		void this.saveSettings();

		if (countNotesWithProperty(this.app, this.settings.typeProperty) > 0) return;
		const result = detectClassificationProperties(this.app);
		if (result.kind === 'none') return;
		new Notice('OON: found properties that may be your classification scheme — see Settings → Classification → Detect.');
	}
}
