import { Modal, Setting, Notice } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote, isFlatMode } from './types';
import { createTypeOrSubtypeNote, editTypeOrSubtypeNote } from './noteCreate';
import { renderIconPicker } from './iconPicker';
import { renderColorSwatches } from './colorPalette';
import { FolderSuggest } from './folderSuggest';
import { TemplateSuggest } from './templateSuggest';

/** FR-8/FR-19: one dialog that creates a type or subtype, and — given `existing` — edits one instead. */
export class CreateTypeModal extends Modal {
	plugin: OONPlugin;
	private isEdit: boolean;
	private existing?: ClassifiedNote;
	private name: string;
	private kind: 'type' | 'subtype' = 'type';
	private parentName = '';
	private aliases = '';
	private icon = '';
	private color = '';
	private folder = '';
	private template = '';
	private onDone: (note: ClassifiedNote) => void;

	constructor(plugin: OONPlugin, prefillName: string, onDone: (note: ClassifiedNote) => void, existing?: ClassifiedNote) {
		super(plugin.app);
		this.plugin = plugin;
		this.onDone = onDone;
		this.isEdit = !!existing;
		this.existing = existing;

		if (existing) {
			this.name = existing.name;
			this.kind = existing.kind;
			this.parentName = existing.parentName ?? '';
			this.aliases = existing.aliases.join(', ');
			this.icon = existing.icon;
			this.color = existing.color;
			this.folder = existing.folder;
			this.template = existing.template;
		} else {
			this.name = prefillName;
		}
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl('h2', { text: this.isEdit ? `Edit ${this.kind}` : 'Create type or subtype' });

		const nameSetting = new Setting(contentEl).setName('Name');
		nameSetting.addText((t) => {
			t.setValue(this.name);
			t.setDisabled(this.isEdit);
			if (this.isEdit) return;
			t.onChange((v) => (this.name = v));
			window.setTimeout(() => {
				t.inputEl.focus();
				t.inputEl.select();
			});
		});
		if (this.isEdit) nameSetting.setDesc('Rename this note from Obsidian itself; links update automatically.');

		const flat = isFlatMode(this.plugin.settings);
		if (!flat) {
			new Setting(contentEl).setName('Kind').addDropdown((d) => {
				d.addOption('type', 'Type');
				d.addOption('subtype', 'Subtype');
				d.setValue(this.kind);
				d.setDisabled(this.isEdit);
				if (this.isEdit) return;
				d.onChange((v) => {
					this.kind = v as 'type' | 'subtype';
					parentSetting.settingEl.toggleClass('oon-hidden', this.kind !== 'subtype');
				});
			});
		} else {
			this.kind = 'type';
		}

		const parentSetting = new Setting(contentEl).setName('Parent type').setDesc('Only used when kind is Subtype');
		parentSetting.addDropdown((d) => {
			const types = this.plugin.index.getAllTypes();
			for (const t of types) d.addOption(t.name, t.name);
			if (this.parentName) d.setValue(this.parentName);
			else this.parentName = types[0]?.name ?? '';
			d.onChange((v) => (this.parentName = v));
		});
		parentSetting.settingEl.toggleClass('oon-hidden', flat || this.kind !== 'subtype');

		new Setting(contentEl)
			.setName('Aliases')
			.setDesc('Comma-separated')
			.addText((t) => t.setValue(this.aliases).onChange((v) => (this.aliases = v)));

		const iconSetting = new Setting(contentEl).setName('Icon').setDesc('Search Lucide icons, or type a name directly');
		let iconInputEl!: HTMLInputElement;
		iconSetting.addText((t) => {
			t.setValue(this.icon);
			iconInputEl = t.inputEl;
		});
		const iconGrid = contentEl.createDiv();
		renderIconPicker(iconGrid, iconInputEl, (v) => (this.icon = v));

		const colorSetting = new Setting(contentEl).setName('Color');
		renderColorSwatches(colorSetting.controlEl, this.color, (v) => (this.color = v));

		new Setting(contentEl).setName('Folder').addText((t) => {
			t.setValue(this.folder).onChange((v) => (this.folder = v));
			new FolderSuggest(this.plugin.app, t.inputEl);
		});

		new Setting(contentEl)
			.setName('Note template')
			.setDesc('Searches the Templates folder setting, or the whole vault when that setting is blank.')
			.addText((t) => {
				t.setValue(this.template).onChange((v) => (this.template = v));
				new TemplateSuggest(this.plugin.app, t.inputEl, this.plugin.settings);
			});

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText(this.isEdit ? 'Save' : 'Create')
				.setCta()
				.onClick(() => this.submit())
		);
	}

	private async submit(): Promise<void> {
		const aliases = this.aliases.split(',').map((s) => s.trim()).filter(Boolean);

		if (this.isEdit && this.existing) {
			try {
				await editTypeOrSubtypeNote(this.plugin, this.existing, {
					aliases,
					icon: this.icon.trim(),
					color: this.color.trim(),
					folder: this.folder.trim(),
					template: this.template.trim(),
					parentName: this.kind === 'subtype' ? this.parentName : undefined,
				});
				this.plugin.index.rebuild();
				const updated = this.plugin.index.findExact(this.name);
				this.close();
				if (updated) this.onDone(updated);
			} catch (e) {
				new Notice(`OON: could not save — ${(e as Error).message}`);
			}
			return;
		}

		const name = this.name.trim();
		if (!name) {
			new Notice('OON: name is required');
			return;
		}
		if (this.plugin.index.findExact(name)) {
			new Notice(`OON: "${name}" already exists`);
			return;
		}

		try {
			await createTypeOrSubtypeNote(this.plugin, {
				name,
				kind: this.kind,
				parentName: this.kind === 'subtype' ? this.parentName : undefined,
				aliases,
				icon: this.icon.trim(),
				color: this.color.trim(),
				folder: this.folder.trim(),
				template: this.template.trim(),
			});
			this.plugin.index.rebuild();
			const note = this.plugin.index.findExact(name);
			this.close();
			if (note) this.onDone(note);
		} catch (e) {
			new Notice(`OON: could not create — ${(e as Error).message}`);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
