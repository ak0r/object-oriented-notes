import { App, ButtonComponent, Modal, Notice, PluginSettingTab, Setting, setIcon } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote, Classification, isFlatMode } from './types';
import { isInFolder } from './templatesFolder';
import { FolderSuggest } from './folderSuggest';
import { TemplateSuggest } from './templateSuggest';
import { NoteSuggest } from './noteSuggest';
import { renderColorSwatches, applyStoredColor } from './colorPalette';
import { createMissingTypeNotes, createTypeOrSubtypeNote } from './noteCreate';
import { CreateTypeModal } from './createModal';
import { detectClassificationProperties, countNotesWithProperty } from './detect';

/** Mirrors CHANGELOG.md's Keep a Changelog structure (keepachangelog.com) — kept in sync by hand. */
const CHANGELOG: { version: string; date?: string; sections: { label: string; items: string[] }[] }[] = [
	{
		version: '0.5.4',
		date: '2026-12-02',
		sections: [
			{
				label: 'Fixed',
				items: [
					'package-lock.json still said 0.5.2 after the version was bumped to 0.5.3 — a strict, from-scratch install (as a review sandbox would run) fails outright on that kind of mismatch.',
				],
			},
		],
	},
	{
		version: '0.5.3',
		date: '2026-12-02',
		sections: [
			{
				label: 'Changed',
				items: [
					'Raised the minimum Obsidian version to 1.13.0 (from 1.5.0).',
					'Renamed the plugin from "Object-Oriented Notes (OON)" to "Typed Links" — the display name only; the id, repo, and internal code are unchanged.',
					'Moved moment from a dev-only dependency to a regular one.',
				],
			},
			{
				label: 'Fixed',
				items: [
					"The Object panel's leaf was detached on unload, which reset it to its default sidebar location on every reload — even after being moved elsewhere in your own workspace layout.",
					'A Promise-returning callback was passed where the default link color setting expects a plain one.',
					"A tsconfig setting left Object.entries untyped, letting it (and everything derived from it) silently fall through as any in a few places.",
					'Removed an empty authorUrl from the manifest.',
				],
			},
		],
	},
	{
		version: '0.5.1',
		date: '2026-12-01',
		sections: [
			{
				label: 'Changed',
				items: [
					'Addressed Obsidian\'s automated community-plugin review findings: replaced the "builtin-modules" devDependency with Node\'s own node:module, swapped document.createElement for Obsidian\'s createSpan() helper, and removed a leftover TODO placeholder from the README.',
				],
			},
			{
				label: 'Fixed',
				items: [
					'A cluster of unsafe-typing warnings traced back to Obsidian typing a note\'s frontmatter loosely and moment not being declared as an explicit dependency — fixed at the root, which also uncovered and fixed a latent bug in alias-list handling.',
					'OONSuggest.selectSuggestion returned a Promise where Obsidian\'s EditorSuggest base class declares a synchronous method; it\'s synchronous now.',
				],
			},
		],
	},
	{
		version: '0.5.0',
		date: '2026-12-01',
		sections: [
			{
				label: 'Added',
				items: [
					'Object panel: a new "Objects" sidebar view (ribbon icon, "Open object panel" command) with two sections — "This note is referenced in" and "This note has references to" — each grouped into one flat, alphabetically sorted level of type/subtype groups instead of a flat backlinks list. Shows how each pair links ("via <property>", left blank for a plain mention), groups untyped notes into one expandable line per section, and is fully read-only. New settings: "Show untyped notes", "Group by subtype", "Show how notes link".',
				],
			},
			{
				label: 'Fixed',
				items: [
					"Link icons/colors (and the Object panel) could stay stuck empty for a long time on a cold vault open — the index rebuild used a resetting debounce that a long burst of metadata-resolution events could starve indefinitely, and an already-open note's Live Preview/Reading view had nothing telling it to redraw once the index did catch up.",
					'Object panel: a link straight to a type/subtype note itself (e.g. a homepage linking to its "Notes" hub) no longer shows as a duplicate row — the group header\'s own name is the clickable/hoverable target for that link.',
				],
			},
		],
	},
	{
		version: '0.4.0',
		date: '2026-12-01',
		sections: [
			{ label: 'Added', items: ['An "Ignored folders" setting: every note inside a folder (and its subfolders) is excluded from classification and suggestions, same as Ignored notes.'] },
			{
				label: 'Changed',
				items: [
					'Ignored notes is now a native picker — type to autocomplete a real vault note (or press Enter on an exact name), which adds it to a removable list below. No more hand-typed, freeform multi-line text.',
					'Adding a folder to Ignored folders that overlaps the configured Types folder now shows a warning, since it would stop every type/subtype note inside it from self-declaring.',
				],
			},
			{
				label: 'Fixed',
				items: [
					'An ignored note or folder could still get reclassified via evidence from another note that links to it, instead of being fully excluded. Ignoring a note/folder now removes it from classification no matter which note points at it.',
					'A self-declaring type/subtype note counted as a "member" of itself (and, for a subtype, of its own parent type) — e.g. browsing a type\'s notes, or its reported note count, wrongly included the type/subtype note itself.',
				],
			},
		],
	},
	{
		version: '0.3.0',
		date: '2026-12-01',
		sections: [
			{ label: 'Added', items: ['An "Ignored notes" settings list to exclude specific notes from classification.'] },
			{
				label: 'Changed',
				items: [
					'Type/subtype notes now self-declare by linking their own name in their types/subtypes property — no more shared Type.md/Subtype.md marker notes. One note template for both.',
					'Classification settings moved to the top of the settings tab.',
					'Types & subtypes list redesigned: each type/subtype is a single tappable row (no separate Edit button), classification ("declared"/"from links"/"folder only") is a tooltip instead of a visible badge, "New type" moved into the section heading, and the list is now sorted alphabetically.',
					'Settings tab redesigned: section titles now sit above their card instead of inside it, section icons removed, "Information" renamed to "About", and the changelog is now a "View recent updates" popup instead of an inline list.',
					'Strict mode now actually does something: on, the @ picker only offers self-declared type/subtype notes, hiding ones OON only inferred from links or from a folder. Its description is clearer about the difference.',
				],
			},
			{ label: 'Removed', items: ['The unused "Subtypes" picker from the create/edit dialog.'] },
			{
				label: 'Fixed',
				items: ['Color swatches not showing a color on some Obsidian builds/themes, and showing as full-width pills instead of small circles on some mobile themes.'],
			},
		],
	},
	{
		version: '0.2.0',
		date: '2026-11-29',
		sections: [
			{
				label: 'Changed',
				items: [
					'Settings tab reorganized into clearly labeled sections (Types & subtypes, General, Classification, Folders & templates, Appearance, Advanced, Information).',
					'Version and author in the Information section are plain text, not disabled input fields.',
					'Smaller, tidier color swatches that no longer wrap unevenly.',
					'Author updated to Amit K.',
				],
			},
			{ label: 'Fixed', items: ['The icon picker showing no icons until you typed something — it now shows a default browsable set immediately.'] },
		],
	},
	{
		version: '0.1.0',
		date: '2026-11-29',
		sections: [
			{
				label: 'Added',
				items: [
					'The @ trigger: link an existing note, create a new note from a type/subtype\'s template, insert an unresolved link, or create a new type/subtype inline.',
					'A searchable icon picker and a fixed 8-color palette (plus "None") for type/subtype notes.',
					'The Types & subtypes list in Settings, with an Edit button per row.',
					'"Create missing type notes" to repair types links that point at a note that doesn\'t exist yet.',
				],
			},
		],
	},
];

class ChangelogModal extends Modal {
	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('oon-changelog-modal');
		contentEl.createEl('h2', { text: "What's new" });
		for (const entry of CHANGELOG) {
			const block = contentEl.createDiv({ cls: 'oon-changelog-entry' });
			block.createEl('h3', { text: entry.date ? `${entry.version} — ${entry.date}` : entry.version });
			for (const section of entry.sections) {
				block.createEl('h4', { text: section.label });
				const ul = block.createEl('ul');
				for (const item of section.items) ul.createEl('li', { text: item });
			}
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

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

		this.renderClassificationSection(containerEl);
		this.renderGeneralSection(containerEl);
		this.renderFoldersSection(containerEl);
		this.renderAppearanceSection(containerEl);
		this.renderObjectPanelSection(containerEl);
		this.renderAdvancedSection(containerEl);
		this.renderTypesSection(containerEl);
		this.renderInfoSection(containerEl);
	}

	hide(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.typesListEl = null;
	}

	// ---- Shared chrome -----------------------------------------------

	/**
	 * The heading (Obsidian-native Setting().setHeading(), never a custom
	 * top-level heading or one that repeats the plugin's own name) sits
	 * above the card, not inside it — only the setting rows are boxed.
	 */
	private section(containerEl: HTMLElement, title: string, desc?: string): HTMLElement {
		const wrap = containerEl.createDiv({ cls: 'oon-settings-section-wrap' });
		const heading = new Setting(wrap).setName(title).setHeading();
		if (desc) heading.setDesc(desc);
		return wrap.createDiv({ cls: 'oon-settings-section' });
	}

	/** Plain label/value display — never a disabled input, which looks like a dead form field. */
	private infoRow(container: HTMLElement, label: string, value: string): void {
		const row = container.createDiv({ cls: 'oon-info-row' });
		row.createSpan({ cls: 'oon-info-row-label', text: label });
		row.createSpan({ cls: 'oon-info-row-value', text: value });
	}

	// ---- Types & subtypes ----------------------------------------------

	private renderTypesSection(containerEl: HTMLElement): void {
		const wrap = containerEl.createDiv({ cls: 'oon-settings-section-wrap' });
		const heading = new Setting(wrap)
			.setName('Types & subtypes')
			.setDesc('Everything OON currently recognizes from your types/subtypes links.')
			.setHeading();
		heading.addButton((b) =>
			b
				.setButtonText('New type')
				.setCta()
				.onClick(() => new CreateTypeModal(this.plugin, '', () => new Notice('OON: created')).open())
		);

		const section = wrap.createDiv({ cls: 'oon-settings-section' });
		this.typesListEl = section.createDiv();
		this.refreshTypesList();
	}

	private refreshTypesList(): void {
		if (!this.typesListEl) return;
		this.typesListEl.empty();
		this.renderTypesListBody(this.typesListEl);
	}

	private renderTypesListBody(container: HTMLElement): void {
		const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
		const types = this.plugin.index.getAllTypes().sort(byName);
		const subtypes = this.plugin.index.getAllSubtypes().sort(byName);
		const missing = this.plugin.index.missingTypeTargets().sort((a, b) => a.localeCompare(b));
		const flat = isFlatMode(this.plugin.settings);
		container.createEl('p', {
			cls: 'oon-types-status',
			text: flat ? `${types.length} type(s) found.` : `${types.length} type(s), ${subtypes.length} subtype(s) found.`,
		});

		const list = container.createDiv({ cls: 'oon-types-list' });
		if (flat) {
			for (const type of types) this.renderTypeRow(list, type, false);
		} else {
			for (const type of types) {
				this.renderTypeRow(list, type, false);
				for (const sub of subtypes.filter((s) => s.parentName === type.name)) {
					this.renderTypeRow(list, sub, true);
				}
			}
			for (const sub of subtypes.filter((s) => !types.some((t) => t.name === s.parentName))) {
				this.renderTypeRow(list, sub, false);
			}
		}
		for (const name of missing) {
			const row = list.createDiv({ cls: 'oon-type-row' });
			row.createDiv({ cls: 'oon-type-row-main' }).createSpan({ cls: 'oon-type-row-name', text: name });
			const meta = row.createDiv({ cls: 'oon-type-row-meta' });
			meta.createSpan({ cls: 'oon-type-row-label', text: 'missing note' });
			new ButtonComponent(meta).setButtonText('Create').onClick(async () => {
				try {
					await createTypeOrSubtypeNote(this.plugin, { name, kind: 'type' });
					this.plugin.index.rebuild();
				} catch (e) {
					new Notice(`OON: could not create — ${(e as Error).message}`);
				}
			});
		}

		if (missing.length > 1) {
			new ButtonComponent(container).setButtonText(`Create all ${missing.length} missing type notes`).onClick(async () => {
				const created = await createMissingTypeNotes(this.plugin);
				new Notice(`OON: created ${created} missing type note(s)`);
			});
		}
	}

	/** The whole row opens Edit (no separate button); classification is a hover tooltip, not a visible badge — see FR-17/FR-23. */
	private renderTypeRow(container: HTMLElement, note: ClassifiedNote, indent: boolean): void {
		const resolvedIcon = this.plugin.index.resolveSetting(note, 'icon');
		const resolvedColor = this.plugin.index.resolveSetting(note, 'color');
		const countText = `${note.memberCount} note${note.memberCount === 1 ? '' : 's'}`;

		const row = container.createDiv({
			cls: 'oon-type-row',
			attr: { role: 'button', tabindex: '0', title: `${note.name} — ${countText} — ${classificationLabel(note.classification)}` },
		});
		row.toggleClass('oon-type-row-indent', indent);

		const iconEl = row.createSpan({ cls: 'oon-type-row-icon' });
		if (resolvedIcon) setIcon(iconEl, resolvedIcon);

		const swatch = row.createSpan({ cls: 'oon-type-row-swatch' });
		applyStoredColor(swatch, resolvedColor);
		swatch.toggleClass('is-empty', !resolvedColor);

		row.createSpan({ cls: 'oon-type-row-name', text: note.name });
		row.createSpan({ cls: 'oon-type-row-count', text: String(note.memberCount) });

		const chevron = row.createSpan({ cls: 'oon-type-row-chevron' });
		setIcon(chevron, 'chevron-right');

		// Plain addEventListener, deliberately: this list is rebuilt on every
		// index change while Settings is open (see onChange above), so a
		// registerDomEvent here would pile up in the plugin's own Component
		// registry forever instead of being freed with the detached row.
		const open = () => new CreateTypeModal(this.plugin, '', () => new Notice('OON: saved'), note).open();
		row.addEventListener('click', open);
		row.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				open();
			}
		});
	}

	// ---- General ---------------------------------------------------------

	private renderGeneralSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'General', 'How typing @ behaves.');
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
		const section = this.section(containerEl, 'Classification', "Which frontmatter properties OON reads, and how it decides a note is a type.");
		const save = this.saver();

		const statusEl = section.createDiv({ cls: 'oon-classification-status' });

		let subtypeTextEl: HTMLInputElement;

		new Setting(section)
			.setName('Type property')
			.setDesc('The property that says what a note is, e.g. types, categories.')
			.addText((t) => {
				t.setValue(s.typeProperty).onChange(async (v) => {
					s.typeProperty = v.trim();
					subtypeTextEl?.toggleAttribute('disabled', !s.typeProperty);
					await save();
					this.renderClassificationStatus(statusEl);
				});
			});

		new Setting(section)
			.setName('Subtype property')
			.setDesc('Optional, more specific, e.g. subtypes, type. Leave blank for no subtypes.')
			.addText((t) => {
				subtypeTextEl = t.inputEl;
				t.setValue(s.subtypeProperty).onChange(async (v) => {
					s.subtypeProperty = v.trim();
					await save();
					this.renderClassificationStatus(statusEl);
				});
				t.setDisabled(!s.typeProperty);
			});

		section.createEl('p', {
			cls: 'oon-setting-note',
			text: 'Changing either re-indexes immediately. OON never renames properties in existing notes.',
		});

		this.renderClassificationStatus(statusEl);

		new Setting(section)
			.setName('Strict mode')
			.setDesc("Off: the @ picker offers every recognized type/subtype, including ones OON only guessed from other notes' links or from sitting in the Types folder. On: only ones that self-declare — the rest stay hidden from the picker until they do.")
			.addToggle((t) => t.setValue(s.strictMode).onChange(async (v) => { s.strictMode = v; await save(); }));

		new Setting(section)
			.setName('Detect')
			.setDesc('Scan the vault for frontmatter properties that look like a classification scheme.')
			.addButton((b) => b.setButtonText('Detect').onClick(() => this.runDetect(statusEl)));

		this.renderIgnoreListSetting(section, {
			name: 'Ignored notes',
			desc: 'Pick a note to exclude it from classification and suggestions, however it would otherwise qualify.',
			placeholder: 'Search notes…',
			getList: () => s.ignoredNames,
			setList: (v) => { s.ignoredNames = v; },
			attachSuggest: (el) => new NoteSuggest(this.plugin.app, el),
		});

		this.renderIgnoreListSetting(section, {
			name: 'Ignored folders',
			desc: 'Pick a folder to exclude every note inside it (and its subfolders) from classification and suggestions.',
			placeholder: 'Search folders…',
			getList: () => s.ignoredFolders,
			setList: (v) => { s.ignoredFolders = v; },
			attachSuggest: (el) => new FolderSuggest(this.plugin.app, el),
			onAdd: (value) => {
				const typesFolder = s.typesFolder.replace(/\/$/, '');
				const overlaps = typesFolder && (value === typesFolder || isInFolder(typesFolder, value) || isInFolder(value, typesFolder));
				if (overlaps) {
					new Notice(`OON: "${value}" overlaps your Types folder (${typesFolder || '(default)'}) — every type/subtype note inside it will stop self-declaring.`);
				}
			},
		});
	}

	/**
	 * Shared add/remove list UI for Ignored notes/folders: a native-suggester
	 * text input plus "Add" button, with each current entry shown below as
	 * a removable row — never a hand-typed, freeform multi-line list.
	 */
	private renderIgnoreListSetting(
		section: HTMLElement,
		opts: {
			name: string;
			desc: string;
			placeholder: string;
			getList: () => string[];
			setList: (v: string[]) => void;
			attachSuggest: (inputEl: HTMLInputElement) => void;
			onAdd?: (value: string) => void;
		}
	): void {
		const save = this.saver();
		let inputEl!: HTMLInputElement;
		let listEl: HTMLElement;

		const refreshList = () => {
			listEl.empty();
			for (const value of opts.getList()) {
				const row = listEl.createDiv({ cls: 'oon-ignore-row' });
				row.createSpan({ cls: 'oon-ignore-row-text', text: value });
				new ButtonComponent(row).setIcon('x').setTooltip('Remove').onClick(async () => {
					opts.setList(opts.getList().filter((v) => v !== value));
					await save();
					refreshList();
				});
			}
		};

		const addValue = async () => {
			const value = inputEl.value.trim();
			if (!value) return;
			const list = opts.getList();
			if (!list.some((v) => v.toLowerCase() === value.toLowerCase())) {
				opts.setList([...list, value]);
				await save();
				opts.onAdd?.(value);
			}
			inputEl.value = '';
			refreshList();
		};

		new Setting(section)
			.setName(opts.name)
			.setDesc(opts.desc)
			.addText((t) => {
				inputEl = t.inputEl;
				t.setPlaceholder(opts.placeholder);
				opts.attachSuggest(t.inputEl);
				t.inputEl.addEventListener('keydown', (e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						void addValue();
					}
				});
			})
			.addButton((b) => b.setButtonText('Add').onClick(addValue));

		listEl = section.createDiv({ cls: 'oon-ignore-list' });
		refreshList();
	}

	/** Zero-notes-found notice (Should): points at Detect when the configured type property has nothing to classify. */
	private renderClassificationStatus(statusEl: HTMLElement): void {
		statusEl.empty();
		const s = this.plugin.settings;
		if (!s.typeProperty) {
			statusEl.createEl('p', { cls: 'oon-setting-note', text: 'No type property set — the @ trigger is off.' });
			return;
		}
		const count = countNotesWithProperty(this.app, s.typeProperty);
		if (count === 0) {
			statusEl.createEl('p', {
				cls: 'oon-setting-note',
				text: `No notes found with the "${s.typeProperty}" property — try Detect below.`,
			});
		}
	}

	/** Runs Detect and shows the result inline, never changing a setting without the user confirming. */
	private runDetect(statusEl: HTMLElement): void {
		const result = detectClassificationProperties(this.app);
		statusEl.empty();
		const s = this.plugin.settings;
		const save = this.saver();

		if (result.kind === 'none') {
			statusEl.createEl('p', { cls: 'oon-setting-note', text: 'Detect found nothing that looks like a classification property.' });
			return;
		}

		const row = statusEl.createDiv({ cls: 'oon-detect-result' });
		if (result.kind === 'pair') {
			const { typeProp, subtypeProp, typeCount, subtypeCount } = result.pair;
			row.createEl('p', {
				text: `${typeProp} on ${typeCount} notes, ${subtypeProp} on ${subtypeCount} of them. Use as type and subtype?`,
			});
			new ButtonComponent(row).setButtonText('Use these').setCta().onClick(async () => {
				s.typeProperty = typeProp;
				s.subtypeProperty = subtypeProp;
				await save();
				this.display();
			});
			new ButtonComponent(row).setButtonText('Dismiss').onClick(() => this.renderClassificationStatus(statusEl));
		} else {
			const { prop, count } = result.single;
			row.createEl('p', { text: `${prop} on ${count} notes. Use as the type property?` });
			new ButtonComponent(row).setButtonText('Use this').setCta().onClick(async () => {
				s.typeProperty = prop;
				await save();
				this.display();
			});
			new ButtonComponent(row).setButtonText('Dismiss').onClick(() => this.renderClassificationStatus(statusEl));
		}
	}

	// ---- Folders & templates -----------------------------------------------

	private renderFoldersSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'Folders & templates', 'Where OON creates new type notes, .base files, and notes.');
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
			.setName('Note template')
			.setDesc('Used by the create-type dialog for both a type and a subtype. Blank = built-in shape.')
			.addText((t) => {
				t.setValue(s.noteTemplate).onChange(async (v) => { s.noteTemplate = v.trim(); await save(); });
				new TemplateSuggest(this.app, t.inputEl, s);
			});
	}

	// ---- Appearance --------------------------------------------------------

	private renderAppearanceSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'Appearance', 'Icons and colors shown next to links.');
		const save = this.saver();

		new Setting(section)
			.setName('Show type icons')
			.setDesc('Turns the icon and color decoration on links on or off.')
			.addToggle((t) => t.setValue(s.showTypeIcons).onChange(async (v) => { s.showTypeIcons = v; await save(); }));

		new Setting(section)
			.setName('Show all type icons')
			.setDesc("Off: one colored icon from the note's primary type. On: up to 3 small icons (no color) for every type and subtype it has.")
			.addToggle((t) => t.setValue(s.showAllTypeIcons).onChange(async (v) => { s.showAllTypeIcons = v; await save(); }));

		new Setting(section)
			.setName('Default icon')
			.setDesc('Used when a type or subtype has no icon of its own.')
			.addText((t) => t.setValue(s.defaultIcon).onChange(async (v) => { s.defaultIcon = v.trim(); await save(); }));

		const defaultColorSetting = new Setting(section)
			.setName('Default link color')
			.setDesc('Used when a type or subtype has no color of its own.');
		renderColorSwatches(defaultColorSetting.controlEl, s.defaultColor, (v) => {
			s.defaultColor = v;
			void save();
		});
	}

	// ---- Object panel --------------------------------------------------------

	private renderObjectPanelSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'Object panel', 'The "Objects" sidebar view — what links to the active note, grouped by type.');
		const save = this.saver();

		new Setting(section)
			.setName('Show untyped notes')
			.setDesc('Off hides the untyped-notes summary line at the bottom of the panel entirely.')
			.addToggle((t) => t.setValue(s.objectPanelShowUntyped).onChange(async (v) => { s.objectPanelShowUntyped = v; await save(); }));

		new Setting(section)
			.setName('Group by subtype')
			.setDesc('On: a subtype gets its own group. Off: its notes fold into their parent type\'s group instead.')
			.addToggle((t) => t.setValue(s.objectPanelGroupBySubtype).onChange(async (v) => { s.objectPanelGroupBySubtype = v; await save(); }));

		new Setting(section)
			.setName('Show how notes link')
			.setDesc('Off hides the "via <property>"/"mentioned" label, showing just the note name.')
			.addToggle((t) => t.setValue(s.objectPanelShowHowLinked).onChange(async (v) => { s.objectPanelShowHowLinked = v; await save(); }));
	}

	// ---- Advanced ------------------------------------------------------------

	private renderAdvancedSection(containerEl: HTMLElement): void {
		const s = this.plugin.settings;
		const section = this.section(containerEl, 'Advanced', 'For conflicts with other plugins.');
		const save = this.saver();

		new Setting(section)
			.setName('Compatibility mode')
			.setDesc("For other plugins that also suggest as you type, such as Tasks. Doesn't fix a clash with the Objects plugin — disable one of the two.")
			.addToggle((t) => t.setValue(s.compatibilityMode).onChange(async (v) => { s.compatibilityMode = v; await save(); }));
	}

	// ---- Information / changelog ----------------------------------------------

	private renderInfoSection(containerEl: HTMLElement): void {
		const section = this.section(containerEl, 'About', 'Version and what changed.');
		const m = this.plugin.manifest;

		const rows = section.createDiv({ cls: 'oon-info-rows' });
		this.infoRow(rows, 'Description', m.description);
		this.infoRow(rows, 'Version', m.version);
		if (m.author) this.infoRow(rows, 'Author', m.author);
		if (m.authorUrl) this.infoRow(rows, 'Author link', m.authorUrl);

		new Setting(section)
			.setName(`What's new in ${m.version}`)
			.setDesc('See recent updates and improvements.')
			.addButton((b) => b.setButtonText('View recent updates').onClick(() => new ChangelogModal(this.app).open()));
	}

	// ---- Helpers -----------------------------------------------------------

	private saver(): () => Promise<void> {
		return async () => {
			await this.plugin.saveSettings();
			this.plugin.index.rebuild();
		};
	}
}
