import { Plugin, TFile, Notice } from 'obsidian';
import { OONSettings, DEFAULT_SETTINGS, isFlatMode } from './types';
import { TypeIndex } from './typeIndex';
import { OONSettingTab } from './settings';
import { OONSuggest } from './suggest';
import { CreateTypeModal } from './createModal';
import { registerReadingViewIcons, buildLivePreviewExtension, refreshOpenViews } from './decorations';
import { computeLinkStyle, LinkStyle } from './linkStyle';
import { createMissingTypeNotes } from './noteCreate';
import { ensureBuiltinTemplates } from './bootstrap';
import { detectClassificationProperties, countNotesWithProperty } from './detect';
import { ObjectPanelView, OBJECT_PANEL_VIEW_TYPE } from './objectPanel';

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
		this.registerEvent(this.app.vault.on('create', () => this.scheduleRebuild()));
		this.registerEvent(this.app.vault.on('delete', () => this.scheduleRebuild()));
		this.registerEvent(this.app.vault.on('rename', () => this.scheduleRebuild()));
		// Classification data can change out from under an already-open note
		// (e.g. a cold vault still resolving metadata when it was opened) —
		// nothing else would tell its Live Preview/Reading view to redraw.
		this.index.onChange(() => refreshOpenViews(this));

		this.registerEditorSuggest(new OONSuggest(this));
		this.addSettingTab(new OONSettingTab(this.app, this));
		registerReadingViewIcons(this);
		this.registerEditorExtension(buildLivePreviewExtension(this));

		this.registerView(OBJECT_PANEL_VIEW_TYPE, (leaf) => new ObjectPanelView(leaf, this));
		this.registerHoverLinkSource(OBJECT_PANEL_VIEW_TYPE, { display: 'Object panel', defaultMod: true });
		this.addRibbonIcon('boxes', 'Open object panel', () => this.activateObjectPanel());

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
			id: 'open-object-panel',
			name: 'Open object panel',
			callback: () => this.activateObjectPanel(),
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
		// Deliberately does not detach the Object panel's leaf: doing so would
		// reset it to its default location next load, even after the user
		// moved it elsewhere in their own workspace layout.
		if (this.rebuildTimer) window.clearTimeout(this.rebuildTimer);
	}

	/** Opens the Object panel (FR-27), reusing an existing leaf of that type if one is already open. */
	async activateObjectPanel(): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(OBJECT_PANEL_VIEW_TYPE)[0];
		if (existing) {
			await workspace.revealLeaf(existing);
			return;
		}
		const leaf = workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
		await leaf.setViewState({ type: OBJECT_PANEL_VIEW_TYPE, active: true });
		await workspace.revealLeaf(leaf);
	}

	/**
	 * Throttles rebuilds to at most one every 300ms — deliberately not a
	 * resetting debounce: a cold vault can fire 'resolved' continuously for
	 * a while as it resolves everything, and a reset-on-every-event timer
	 * would never get a quiet gap to fire in, leaving the index (and
	 * anything that reads it, including link icons and the Object panel)
	 * stuck empty for however long that burst lasts.
	 */
	private scheduleRebuild(): void {
		if (this.rebuildTimer) return;
		this.rebuildTimer = window.setTimeout(() => {
			this.rebuildTimer = null;
			this.index.rebuild();
		}, 300);
	}

	async loadSettings(): Promise<void> {
		const data = (await this.loadData()) as Partial<OONSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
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
