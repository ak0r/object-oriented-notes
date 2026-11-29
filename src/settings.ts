import { App, ButtonComponent, Notice, PluginSettingTab, Setting, setIcon } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote, Classification } from './types';
import { FolderSuggest } from './folderSuggest';
import { TemplateSuggest } from './templateSuggest';
import { renderColorSwatches, applyStoredColor } from './colorPalette';
import { createMissingTypeNotes, createTypeOrSubtypeNote } from './noteCreate';
import { CreateTypeModal } from './createModal';

const CHANGELOG: { version: string; summary: string }[] = [
	{
		version: '0.2.0',
		summary:
			'Settings tab reorganized into sections. Fixed the icon picker showing no icons until you typed something. Version and author are now plain text, not disabled fields. Smaller color swatches.',
	},
	{
		version: '0.1.0',
		summary:
			'First version: the @ trigger (link, create a note, or create a type/subtype), an icon picker, a fixed color palette, the types & subtypes list with an Edit button, and "Create missing type notes".',
	},
];

function classificationLabel(c: Classification): string {
	if (c === 'declared') return 'declared';
	if (c === 'evidence') return 'from links';
	return 'folder only';
}

export class OONSettingTab extends PluginSettingTab {
	plugin: OONPlugin;
	private typesListEl: HTMLElement | null = null;
	private unsubscribe: (() => void) | null = null;

	constructor(app: App, plugin: OONPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		this.unsubscribe?.();
		this.unsubscribe = this.plugin.index.onChange(() => this.refreshTypesList());

		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('oon-settings');

		this.renderTypesSection(containerEl);
		this.renderGeneralSection(containerEl);
		this.renderClassificationSection(containerEl);
		this.renderFoldersSection(containerEl);
		this.renderAppearanceSection(containerEl);
		this.renderAdvancedSection(containerEl);
		this.renderInfoSection(containerEl);
	}

	hide(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.typesListEl = null;
	}

	// ---- Shared chrome -----------------------------------------------

	/**
	 * One card per section, headed by the Obsidian-native heading row
	 * (Setting().setHeading()) — never a custom top-level heading, and
	 * never one that repeats the plugin's own name.
	 */
	private section(containerEl: HTMLElement, icon: string, title: string, desc?: string): HTMLElement {
		const section = containerEl.createDiv({ cls: 'oon-settings-section' });
		const heading = new Setting(section).setName(title).setHeading();
		if (desc) heading.setDesc(desc);
		const iconEl = document.createElement('span');
		iconEl.addClass('oon-section-heading-icon');
		setIcon(iconEl, icon);
		heading.nameEl.prepend(iconEl);
		return section;
	}

	/** Plain label/value display — never a disabled input, which looks like a dead form field. */
	private infoRow(container: HTMLElement, label: string, value: string): void {
		const row = container.createDiv({ cls: 'oon-info-row' });
		row.createSpan({ cls: 'oon-info-row-label', text: label });
		row.createSpan({ cls: 'oon-info-row-value', text: value });
	}

	// ---- Types & subtypes ----------------------------------------------

	private renderTypesSection(containerEl: HTMLElement): void {
		const section = this.section(containerEl, 'shapes', 'Types & subtypes', 'Everything OON currently recognizes from your types/subtypes links.');
		this.typesListEl = section.createDiv();
		this.refreshTypesList();
	}

	private refreshTypesList(): void {
		if (!this.typesListEl) return;
		this.typesListEl.empty();
		this.renderTypesListBody(this.typesListEl);
	}

	private renderTypesListBody(container: HTMLElement): void {
		const types = this.plugin.index.getAllTypes();
		const subtypes = this.plugin.index.getAllSubtypes();
		const missing = this.plugin.index.missingTypeTargets();
		container.createEl('p', {
			cls: 'oon-types-status',
			text:
				`${types.length} type(s), ${subtypes.length} subtype(s) found` +
				(missing.length ? `, ${missing.length} missing` : '') +
				'.',
		});

		const buttonsRow = container.createDiv({ cls: 'oon-types-buttons' });
		new ButtonComponent(buttonsRow)
			.setButtonText('New type')
			.setCta()
			.onClick(() => new CreateTypeModal(this.plugin, '', () => new Notice('OON: created')).open());
		new ButtonComponent(buttonsRow).setButtonText('Create missing type notes').onClick(async () => {
			if (this.plugin.index.missingTypeTargets().length === 0) {
				new Notice('OON: no missing type notes');
				return;
			}
			const created = await createMissingTypeNotes(this.plugin);
			new Notice(`OON: created ${created} missing type note(s)`);
		});

		const list = container.createDiv({ cls: 'oon-types-list' });
		for (const type of types) {
			this.renderTypeRow(list, type, false);
			for (const sub of subtypes.filter((s) => s.parentName === type.name)) {
				this.renderTypeRow(list, sub, true);
			}
		}
		for (const sub of subtypes.filter((s) => !types.some((t) => t.name === s.parentName))) {
			this.renderTypeRow(list, sub, false);
		}
		for (const name of missing) {
			const row = list.createDiv({ cls: 'oon-type-row' });
			row.createSpan({ cls: 'oon-type-row-name', text: name });
			row.createSpan({ cls: 'oon-type-row-label', text: 'missing note' });
			new ButtonComponent(row).setButtonText('Create').onClick(async () => {
				try {
					await createTypeOrSubtypeNote(this.plugin, { name, kind: 'type' });
					this.plugin.index.rebuild();
				} catch (e) {
					new Notice(`OON: could not create — ${(e as Error).message}`);
				}
			});
		}
	}

	private renderTypeRow(container: HTMLElement, note: ClassifiedNote, indent: boolean): void {
		const row = container.createDiv({ cls: 'oon-type-row' });
		row.toggleClass('oon-type-row-indent', indent);

		// Resolved, not raw: a subtype with no icon/color of its own shows its parent type's.
		const resolvedIcon = this.plugin.index.resolveSetting(note, 'icon');
		const resolvedColor = this.plugin.index.resolveSetting(note, 'color');

		const iconEl = row.createSpan({ cls: 'oon-type-row-icon' });
		if (resolvedIcon) setIcon(iconEl, resolvedIcon);

		const swatch = row.createSpan({ cls: 'oon-type-row-swatch' });
		applyStoredColor(swatch, resolvedColor);
		swatch.toggleClass('is-empty', !resolvedColor);

		row.createSpan({ cls: 'oon-type-row-name', text: note.name });
		row.createSpan({ cls: 'oon-type-row-count', text: `${note.memberCount} note${note.memberCount === 1 ? '' : 's'}` });
		row.createSpan({ cls: 'oon-type-row-label', text: classificationLabel(note.classification) });

		new ButtonComponent(row).setButtonText('Edit').onClick(() => {
			new CreateTypeModal(this.plugin, '', () => new Notice('OON: saved'), note).open();
		});
	}

	// ---- General ---------------------------------------------------------

	private renderGeneralSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'sliders-horizontal', 'General', 'How typing @ behaves.');
		const save = this.saver();

		new Setting(section)
			.setName('Trigger symbol')
			.setDesc('One symbol for all types')
			.addText((t) => t.setValue(s.triggerSymbol).onChange(async (v) => { s.triggerSymbol = v || '@'; await save(); }));

		new Setting(section)
			.setName('Note separator')
			.setDesc('Splits type from note query, e.g. @people/ami')
			.addText((t) => t.setValue(s.noteSeparator).onChange(async (v) => { s.noteSeparator = v || '/'; await save(); }));

		new Setting(section)
			.setName('Max results')
			.setDesc('Rows shown in the note list')
			.addText((t) => t.setValue(String(s.maxResults)).onChange(async (v) => { s.maxResults = Number(v) || 10; await save(); }));

		new Setting(section)
			.setName('Include trigger in link text')
			.setDesc('On gives [[Note|@Note]]')
			.addToggle((t) => t.setValue(s.includeTriggerInLinkText).onChange(async (v) => { s.includeTriggerInLinkText = v; await save(); }));
	}

	// ---- Classification ----------------------------------------------------

	private renderClassificationSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'link', 'Classification', "Which frontmatter properties OON reads, and how it decides a note is a type.");
		const save = this.saver();

		new Setting(section)
			.setName('Type property')
			.setDesc("Frontmatter property that lists a note's types, e.g. types.")
			.addText((t) => t.setValue(s.typeProperty).onChange(async (v) => { s.typeProperty = v || 'types'; await save(); }));

		new Setting(section)
			.setName('Subtype property')
			.setDesc("Frontmatter property that lists a note's subtypes, e.g. subtypes.")
			.addText((t) => t.setValue(s.subtypeProperty).onChange(async (v) => { s.subtypeProperty = v || 'subtypes'; await save(); }));

		new Setting(section)
			.setName('Strict mode')
			.setDesc('Only type notes are offered as types')
			.addToggle((t) => t.setValue(s.strictMode).onChange(async (v) => { s.strictMode = v; await save(); }));
	}

	// ---- Folders & templates -----------------------------------------------

	private renderFoldersSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'folder-cog', 'Folders & templates', 'Where OON creates new type notes, .base files, and notes.');
		const save = this.saver();

		new Setting(section)
			.setName('Types folder')
			.setDesc("Where type notes live and are created. Blank = Obsidian's new-note location.")
			.addText((t) => {
				t.setValue(s.typesFolder).onChange(async (v) => { s.typesFolder = v.trim(); await save(); });
				new FolderSuggest(this.app, t.inputEl);
			});

		new Setting(section)
			.setName('Bases folder')
			.setDesc("Where a new type's .base file is created. Blank = same as Types folder.")
			.addText((t) => {
				t.setValue(s.basesFolder).onChange(async (v) => { s.basesFolder = v.trim(); await save(); });
				new FolderSuggest(this.app, t.inputEl);
			});

		new Setting(section)
			.setName('Default note folder')
			.setDesc("Where new notes are created. A type's folder overrides it.")
			.addText((t) => {
				t.setValue(s.defaultNoteFolder).onChange(async (v) => { s.defaultNoteFolder = v.trim(); await save(); });
				new FolderSuggest(this.app, t.inputEl);
			});

		new Setting(section)
			.setName('Templates folder')
			.setDesc("Where note templates are looked up. A type's template overrides it.")
			.addText((t) => {
				t.setValue(s.templatesFolder).onChange(async (v) => { s.templatesFolder = v.trim(); await save(); });
				new FolderSuggest(this.app, t.inputEl);
			});

		new Setting(section)
			.setName('Type note template')
			.setDesc('Used by the create-type dialog. Blank = built-in shape.')
			.addText((t) => {
				t.setValue(s.typeNoteTemplate).onChange(async (v) => { s.typeNoteTemplate = v.trim(); await save(); });
				new TemplateSuggest(this.app, t.inputEl, s);
			});

		new Setting(section)
			.setName('Subtype note template')
			.setDesc('Used when creating a subtype. Blank = built-in shape.')
			.addText((t) => {
				t.setValue(s.subtypeNoteTemplate).onChange(async (v) => { s.subtypeNoteTemplate = v.trim(); await save(); });
				new TemplateSuggest(this.app, t.inputEl, s);
			});
	}

	// ---- Appearance --------------------------------------------------------

	private renderAppearanceSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'palette', 'Appearance', 'Icons and colors shown next to links.');
		const save = this.saver();

		new Setting(section)
			.setName('Show type icons')
			.setDesc('Turns the icon and color decoration on links on or off.')
			.addToggle((t) => t.setValue(s.showTypeIcons).onChange(async (v) => { s.showTypeIcons = v; await save(); }));

		new Setting(section)
			.setName('Default icon')
			.setDesc('Used when a type or subtype has no icon of its own.')
			.addText((t) => t.setValue(s.defaultIcon).onChange(async (v) => { s.defaultIcon = v.trim(); await save(); }));

		const defaultColorSetting = new Setting(section)
			.setName('Default link color')
			.setDesc('Used when a type or subtype has no color of its own.');
		renderColorSwatches(defaultColorSetting.controlEl, s.defaultColor, async (v) => { s.defaultColor = v; await save(); });
	}

	// ---- Advanced ------------------------------------------------------------

	private renderAdvancedSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'plug-zap', 'Advanced', 'For conflicts with other plugins.');
		const save = this.saver();

		new Setting(section)
			.setName('Compatibility mode')
			.setDesc("For other plugins that also suggest as you type, such as Tasks. Doesn't fix a clash with the Objects plugin — disable one of the two.")
			.addToggle((t) => t.setValue(s.compatibilityMode).onChange(async (v) => { s.compatibilityMode = v; await save(); }));
	}

	// ---- Information / changelog ----------------------------------------------

	private renderInfoSection(containerEl: HTMLElement): void {
		const section = this.section(containerEl, 'info', 'Information', 'Version and what changed.');
		const m = this.plugin.manifest;

		const rows = section.createDiv({ cls: 'oon-info-rows' });
		this.infoRow(rows, 'Description', m.description);
		this.infoRow(rows, 'Version', m.version);
		if (m.author) this.infoRow(rows, 'Author', m.author);
		if (m.authorUrl) this.infoRow(rows, 'Author link', m.authorUrl);

		const details = section.createEl('details', { cls: 'oon-changelog' });
		details.createEl('summary', { text: 'Changelog' });
		const list = details.createEl('ul');
		for (const entry of CHANGELOG) {
			const li = list.createEl('li');
			li.createEl('strong', { text: `${entry.version} — ` });
			li.createSpan({ text: entry.summary });
		}
	}

	// ---- Helpers -----------------------------------------------------------

	private saver(): () => Promise<void> {
		return async () => {
			await this.plugin.saveSettings();
			this.plugin.index.rebuild();
		};
	}
}
