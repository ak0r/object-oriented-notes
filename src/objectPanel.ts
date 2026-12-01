import { App, HoverPopover, ItemView, Keymap, TFile, WorkspaceLeaf, setIcon } from 'obsidian';
import type OONPlugin from './main';
import { ClassifiedNote } from './types';
import { primaryClassifiedNote } from './linkStyle';
import { applyStoredColor } from './colorPalette';

export const OBJECT_PANEL_VIEW_TYPE = 'oon-object-panel';

type Direction = 'incoming' | 'outgoing';

interface LinkedNote {
	file: TFile;
	/** undefined = a plain body mention (no label shown); set = "via <property>" (FR-29). */
	via?: string;
}

interface RenderedRow {
	el: HTMLElement;
	name: string;
}

interface RenderedGroup {
	el: HTMLElement;
	rows: RenderedRow[];
}

interface GroupBucket {
	note: ClassifiedNote;
	rows: LinkedNote[];
	/** Set when the link itself is to this type/subtype note, not to one of its members — see renderGroupHeader. */
	selfLink?: LinkedNote;
}

interface SectionState {
	direction: Direction;
	groups: RenderedGroup[];
	untypedRows: RenderedRow[] | null;
	untypedListEl: HTMLElement | null;
}

function emptySection(direction: Direction): SectionState {
	return { direction, groups: [], untypedRows: null, untypedListEl: null };
}

/**
 * How `source` links to `dest` (FR-29): a frontmatter property wins over a
 * body mention. Neither resolving to an actual link (e.g. the query behind
 * a type note's embedded base block, which is not a wikilink at all) means
 * no real link exists, so the caller excludes that pair entirely (FR-28).
 * Used in both directions — for an incoming note, `source` is the linking
 * note; for an outgoing link, `source` is the active note itself.
 */
function linkInfo(app: App, source: TFile, dest: TFile): { via?: string } | null {
	const cache = app.metadataCache.getFileCache(source);
	if (!cache) return null;

	for (const l of cache.frontmatterLinks ?? []) {
		const d = app.metadataCache.getFirstLinkpathDest(l.link, source.path);
		if (d?.path === dest.path) return { via: l.key.replace(/\.\d+$/, '') };
	}

	const bodyLinks = [...(cache.links ?? []), ...(cache.embeds ?? [])];
	for (const l of bodyLinks) {
		const d = app.metadataCache.getFirstLinkpathDest(l.link, source.path);
		if (d?.path === dest.path) return {};
	}

	return null;
}

/** Every note that links to `file` (FR-28), via the metadata cache's own resolved-links index. */
function getIncomingNotes(app: App, file: TFile): LinkedNote[] {
	const resolved = app.metadataCache.resolvedLinks;
	const results: LinkedNote[] = [];
	for (const sourcePath in resolved) {
		if (sourcePath === file.path) continue;
		const targets = resolved[sourcePath];
		if (!targets || !(file.path in targets)) continue;
		const source = app.vault.getAbstractFileByPath(sourcePath);
		if (!(source instanceof TFile)) continue;
		const info = linkInfo(app, source, file);
		if (!info) continue;
		results.push({ file: source, via: info.via });
	}
	return results;
}

/** Every note `file` itself links to — the reverse of getIncomingNotes, same source of truth. */
function getOutgoingNotes(app: App, file: TFile): LinkedNote[] {
	const targets = app.metadataCache.resolvedLinks[file.path] ?? {};
	const results: LinkedNote[] = [];
	for (const destPath in targets) {
		if (destPath === file.path) continue;
		const dest = app.vault.getAbstractFileByPath(destPath);
		if (!(dest instanceof TFile)) continue;
		const info = linkInfo(app, file, dest);
		if (!info) continue;
		results.push({ file: dest, via: info.via });
	}
	return results;
}

/** Empty for a plain body mention — the section heading ("This note is referenced in"/"...has references to") already says that much, so there's nothing worth labeling (FR-29). */
function linkLabel(note: LinkedNote): string {
	return note.via ? `via ${note.via}` : '';
}

function summaryText(notes: LinkedNote[]): string {
	const labels: string[] = [];
	for (const n of notes) {
		const label = linkLabel(n);
		if (label && !labels.includes(label)) labels.push(label);
	}
	return labels.join(', ');
}

const byBasename = (a: LinkedNote, b: LinkedNote) => a.file.basename.localeCompare(b.file.basename);

/**
 * Sidebar view: "what is connected to this note?", grouped by type/subtype
 * instead of a flat backlinks list (REQUIREMENTS.md § Object panel).
 * Shows both notes that link to the active note and notes it links out to.
 * Read-only — it never writes to any file.
 */
export class ObjectPanelView extends ItemView {
	plugin: OONPlugin;
	hoverPopover: HoverPopover | null = null;

	private activeFile: TFile | null = null;
	private filterQuery = '';
	private incomingUntypedExpanded = false;
	private outgoingUntypedExpanded = false;
	private incoming: SectionState = emptySection('incoming');
	private outgoing: SectionState = emptySection('outgoing');
	private renderTimer: number | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: OONPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return OBJECT_PANEL_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Objects';
	}

	getIcon(): string {
		return 'boxes';
	}

	async onOpen(): Promise<void> {
		// Switching the active note updates immediately; everything else
		// (a note's content, type, or existence changing — including a
		// brand-new note that didn't exist when the panel last rendered)
		// goes through its own ~300ms throttle (FR-38), rather than relying
		// solely on the type index's own rebuild cadence, which is tuned
		// for classification and isn't guaranteed to fire for every change
		// a plain link depends on.
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.render()));
		this.registerEvent(this.app.metadataCache.on('resolved', () => this.scheduleRender()));
		this.registerEvent(this.app.metadataCache.on('changed', () => this.scheduleRender()));
		this.registerEvent(this.app.vault.on('create', () => this.scheduleRender()));
		this.registerEvent(this.app.vault.on('delete', () => this.scheduleRender()));
		this.registerEvent(this.app.vault.on('rename', () => this.scheduleRender()));
		this.render();
	}

	async onClose(): Promise<void> {
		if (this.renderTimer) window.clearTimeout(this.renderTimer);
	}

	/** Throttled, not debounced — see main.ts's scheduleRebuild for why. */
	private scheduleRender(): void {
		if (this.renderTimer) return;
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			this.render();
		}, 300);
	}

	private render(): void {
		const file = this.app.workspace.getActiveFile();
		this.activeFile = file;

		const container = this.contentEl;
		container.empty();
		container.addClass('oon-object-panel');

		if (!file) {
			container.createEl('p', { cls: 'oon-object-empty', text: 'Open a note to see its linked objects.' });
			return;
		}

		container.createEl('h4', { cls: 'oon-object-title', text: file.basename });

		const filterEl = container.createEl('input', {
			cls: 'oon-object-filter',
			attr: { type: 'text', placeholder: 'Filter notes…' },
		});
		filterEl.value = this.filterQuery;
		filterEl.addEventListener('input', () => {
			this.filterQuery = filterEl.value;
			this.applyFilter();
		});

		const body = container.createDiv({ cls: 'oon-object-body' });

		this.incoming = this.renderSection(body, 'incoming', 'This note is referenced in', getIncomingNotes(this.app, file), 'No notes reference this one yet.');
		this.outgoing = this.renderSection(body, 'outgoing', 'This note has references to', getOutgoingNotes(this.app, file), "This note doesn't reference anything yet.");

		this.applyFilter();
	}

	private renderSection(body: HTMLElement, direction: Direction, title: string, notes: LinkedNote[], emptyText: string): SectionState {
		const section = body.createDiv({ cls: 'oon-object-section' });
		const heading = section.createDiv({ cls: 'oon-object-section-heading' });
		heading.createSpan({ cls: 'oon-object-section-title', text: title });
		heading.createSpan({ cls: 'oon-object-section-count', text: String(notes.length) });

		if (notes.length === 0) {
			section.createEl('p', { cls: 'oon-object-empty', text: emptyText });
			return emptySection(direction);
		}

		const groupsEl = section.createDiv({ cls: 'oon-object-groups' });
		const { buckets, untyped } = this.bucketize(notes);

		const sortedBuckets = Array.from(buckets.values()).sort((a, b) => a.note.name.localeCompare(b.note.name));
		const groups = sortedBuckets.map((b) => this.renderGroup(groupsEl, b));

		let untypedRows: RenderedRow[] | null = null;
		let untypedListEl: HTMLElement | null = null;
		if (this.plugin.settings.objectPanelShowUntyped && untyped.length > 0) {
			const result = this.renderUntyped(section, untyped, direction);
			untypedRows = result.rows;
			untypedListEl = result.listEl;
		}

		return { direction, groups, untypedRows, untypedListEl };
	}

	/**
	 * Groups linked notes by primary type/subtype — a single flat level
	 * (FR-30/FR-31): a type and a subtype are both just "a group", never
	 * nested one inside the other. "Group by subtype" decides only whether
	 * a subtype gets its own group or folds into its parent type's.
	 */
	private bucketize(notes: LinkedNote[]): { buckets: Map<string, GroupBucket>; untyped: LinkedNote[] } {
		const buckets = new Map<string, GroupBucket>();
		const untyped: LinkedNote[] = [];
		const groupBySubtype = this.plugin.settings.objectPanelGroupBySubtype;

		const bucketFor = (note: ClassifiedNote): GroupBucket => {
			let b = buckets.get(note.file.path);
			if (!b) {
				b = { note, rows: [] };
				buckets.set(note.file.path, b);
			}
			return b;
		};

		for (const inc of notes) {
			const primary = primaryClassifiedNote(this.plugin, inc.file);
			if (!primary) {
				untyped.push(inc);
				continue;
			}

			let target = primary;
			if (primary.kind === 'subtype' && !groupBySubtype) {
				const parent = primary.parentName ? this.plugin.index.getAllTypes().find((t) => t.name === primary.parentName) : undefined;
				if (parent) target = parent;
			}

			const bucket = bucketFor(target);
			// A link that points at a type/subtype note directly (e.g. a
			// homepage linking straight to its "Notes" hub note) classifies
			// as its own primary type — primaryClassifiedNote(file) returns
			// the note itself. Without this check it would render as a
			// plain row under a group header of the very same note, which
			// looks like a duplicate (see renderGroupHeader).
			if (target.file.path === inc.file.path) bucket.selfLink = inc;
			else bucket.rows.push(inc);
		}

		return { buckets, untyped };
	}

	private renderGroup(parent: HTMLElement, bucket: GroupBucket): RenderedGroup {
		const allRows = [...(bucket.selfLink ? [bucket.selfLink] : []), ...bucket.rows];
		const wrap = parent.createDiv({ cls: 'oon-object-group' });
		const path = bucket.note.file.path;

		// The header must be created (and so appended) before the body — an
		// Obsidian createDiv() call appends immediately, so creating the
		// collapsible body first would put the note rows ABOVE the clickable
		// header that's supposed to own them.
		let bodyEl!: HTMLElement;
		this.renderGroupHeader(wrap, bucket.note, allRows.length, allRows, bucket.selfLink, () => this.onToggleGroup(path, wrap, bodyEl));
		bodyEl = wrap.createDiv({ cls: 'oon-object-group-body' });
		this.setCollapsedState(wrap, bodyEl, this.isCollapsed(path));

		const rows = [...bucket.rows].sort(byBasename).map((inc) => this.renderNoteRow(bodyEl, inc));
		return { el: wrap, rows };
	}

	/**
	 * `selfLink` is set when the link itself points at this type/subtype
	 * note (e.g. a homepage linking straight to its "Notes" hub note), not
	 * at one of its members — rather than add a row that just duplicates
	 * the header, the header's own name becomes the clickable/hoverable
	 * target for that link, with its own click kept from also toggling the
	 * group open/closed.
	 */
	private renderGroupHeader(wrap: HTMLElement, note: ClassifiedNote, count: number, rowsForSummary: LinkedNote[], selfLink: LinkedNote | undefined, onToggle: () => void): void {
		const header = wrap.createDiv({ cls: 'oon-object-group-header', attr: { role: 'button', tabindex: '0' } });

		const chevron = header.createSpan({ cls: 'oon-object-group-chevron' });
		setIcon(chevron, 'chevron-right');

		const icon = this.plugin.index.resolveSetting(note, 'icon');
		const color = this.plugin.index.resolveSetting(note, 'color');
		const iconEl = header.createSpan({ cls: 'oon-object-group-icon' });
		if (icon) setIcon(iconEl, icon);
		applyStoredColor(iconEl, color);

		const nameEl = header.createSpan({ cls: 'oon-object-group-name', text: note.name });
		header.createSpan({ cls: 'oon-object-group-count', text: String(count) });

		if (this.plugin.settings.objectPanelShowHowLinked) {
			const summary = summaryText(rowsForSummary);
			if (summary) header.createSpan({ cls: 'oon-object-group-summary', text: summary });
		}

		if (selfLink) {
			nameEl.addClass('oon-object-group-name-link');
			nameEl.setAttribute('role', 'link');
			nameEl.setAttribute('tabindex', '0');
			const open = (evt?: MouseEvent) => {
				const newLeaf = evt ? Keymap.isModEvent(evt) : false;
				void this.app.workspace.getLeaf(newLeaf).openFile(selfLink.file);
			};
			nameEl.addEventListener('click', (evt) => {
				evt.stopPropagation();
				open(evt);
			});
			nameEl.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					e.stopPropagation();
					open();
				}
			});
			nameEl.addEventListener('mouseover', (event) => {
				this.app.workspace.trigger('hover-link', {
					event,
					source: OBJECT_PANEL_VIEW_TYPE,
					hoverParent: this,
					targetEl: nameEl,
					linkText: selfLink.file.path,
					sourcePath: this.activeFile?.path ?? '',
				});
			});
		}

		header.addEventListener('click', onToggle);
		header.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onToggle();
			}
		});
	}

	private renderNoteRow(parent: HTMLElement, inc: LinkedNote): RenderedRow {
		const row = parent.createDiv({ cls: 'oon-object-note-row', attr: { role: 'button', tabindex: '0' } });
		row.createSpan({ cls: 'oon-object-note-name', text: inc.file.basename });
		const label = linkLabel(inc);
		if (this.plugin.settings.objectPanelShowHowLinked && label) {
			row.createSpan({ cls: 'oon-object-note-via', text: label });
		}

		const open = (evt?: MouseEvent) => {
			const newLeaf = evt ? Keymap.isModEvent(evt) : false;
			void this.app.workspace.getLeaf(newLeaf).openFile(inc.file);
		};
		row.addEventListener('click', (evt) => open(evt));
		row.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				open();
			}
		});
		row.addEventListener('mouseover', (event) => {
			this.app.workspace.trigger('hover-link', {
				event,
				source: OBJECT_PANEL_VIEW_TYPE,
				hoverParent: this,
				targetEl: row,
				linkText: inc.file.path,
				sourcePath: this.activeFile?.path ?? '',
			});
		});

		return { el: row, name: inc.file.basename.toLowerCase() };
	}

	private renderUntyped(body: HTMLElement, untyped: LinkedNote[], direction: Direction): { rows: RenderedRow[]; listEl: HTMLElement } {
		const wrap = body.createDiv({ cls: 'oon-object-untyped' });
		const summary = wrap.createDiv({ cls: 'oon-object-untyped-summary', attr: { role: 'button', tabindex: '0' } });
		summary.createSpan({ text: `${untyped.length} untyped note${untyped.length === 1 ? '' : 's'}` });
		const listEl = wrap.createDiv({ cls: 'oon-object-untyped-list' });
		listEl.toggleClass('oon-hidden', !this.isUntypedExpanded(direction));

		const toggle = () => {
			this.setUntypedExpanded(direction, !this.isUntypedExpanded(direction));
			listEl.toggleClass('oon-hidden', !this.isUntypedExpanded(direction));
		};
		summary.addEventListener('click', toggle);
		summary.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				toggle();
			}
		});

		const rows = [...untyped].sort(byBasename).map((inc) => this.renderNoteRow(listEl, inc));
		return { rows, listEl };
	}

	private isUntypedExpanded(direction: Direction): boolean {
		return direction === 'incoming' ? this.incomingUntypedExpanded : this.outgoingUntypedExpanded;
	}

	private setUntypedExpanded(direction: Direction, value: boolean): void {
		if (direction === 'incoming') this.incomingUntypedExpanded = value;
		else this.outgoingUntypedExpanded = value;
	}

	private applyFilter(): void {
		const q = this.filterQuery.trim().toLowerCase();
		for (const section of [this.incoming, this.outgoing]) {
			for (const g of section.groups) this.applyFilterToGroup(g, q);

			if (!section.untypedRows || !section.untypedListEl) continue;
			let any = false;
			for (const r of section.untypedRows) {
				const match = !q || r.name.includes(q);
				r.el.toggleClass('oon-hidden', !match);
				if (match) any = true;
			}
			if (q) section.untypedListEl.toggleClass('oon-hidden', !any);
			else section.untypedListEl.toggleClass('oon-hidden', !this.isUntypedExpanded(section.direction));
		}
	}

	private applyFilterToGroup(g: RenderedGroup, q: string): boolean {
		let any = false;
		for (const r of g.rows) {
			const match = !q || r.name.includes(q);
			r.el.toggleClass('oon-hidden', !match);
			if (match) any = true;
		}
		g.el.toggleClass('oon-hidden', !any);
		return any;
	}

	private isCollapsed(path: string): boolean {
		return this.plugin.settings.objectPanelCollapsed.includes(path);
	}

	private setCollapsedState(wrap: HTMLElement, bodyEl: HTMLElement, collapsed: boolean): void {
		wrap.toggleClass('is-collapsed', collapsed);
		bodyEl.toggleClass('oon-hidden', collapsed);
	}

	private onToggleGroup(path: string, wrap: HTMLElement, bodyEl: HTMLElement): void {
		const collapsed = !this.isCollapsed(path);
		this.setCollapsedState(wrap, bodyEl, collapsed);
		void this.persistCollapsed(path, collapsed);
	}

	/** Collapse state persists per type/subtype across notes (FR-34), not just for this render. */
	private async persistCollapsed(path: string, collapsed: boolean): Promise<void> {
		const s = this.plugin.settings;
		s.objectPanelCollapsed = collapsed ? [...new Set([...s.objectPanelCollapsed, path])] : s.objectPanelCollapsed.filter((p) => p !== path);
		await this.plugin.saveSettings();
	}
}
