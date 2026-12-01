import { Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, TFile, Notice } from 'obsidian';
import type OONPlugin from './main';
import { SuggestItem, ClassifiedNote, isDisabled } from './types';
import { matchScore, normalizeMatch, frontmatterOf } from './linkUtils';
import { createInstanceNote } from './noteCreate';
import { CreateTypeModal } from './createModal';

/**
 * The @ suggester: FR-1 (trigger), FR-2/FR-3 (stage 1 / stage 2),
 * FR-5/FR-6/FR-7 (selection outcomes), FR-10 (escape is handled by the
 * EditorSuggest base class itself once onTrigger returns null/undefined).
 */
export class OONSuggest extends EditorSuggest<SuggestItem> {
	plugin: OONPlugin;
	private typeQuery = '';
	private noteQuery = '';
	private hasSeparator = false;
	private matchedNote: ClassifiedNote | null = null;

	constructor(plugin: OONPlugin) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
		if (isDisabled(this.plugin.settings)) return null;
		const trigger = this.plugin.settings.triggerSymbol || '@';
		const line = editor.getLine(cursor.line);
		const sub = line.slice(0, cursor.ch);
		const escapedTrigger = trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`(?:^|[\\s(\\[{,;:"'])${escapedTrigger}([^\\s${escapedTrigger}]*)$`);
		const match = sub.match(re);
		if (!match) return null;

		const query = match[1];
		if (this.isInFrontmatter(editor, cursor.line)) return null;
		if (this.isInFencedCode(editor, cursor.line)) return null;
		if (this.isInInlineCode(line, cursor.ch)) return null;
		if (/:\/\/\S*$/.test(sub.slice(0, (match.index ?? 0) + 1))) return null;

		const startCh = cursor.ch - query.length - trigger.length;
		return { start: { line: cursor.line, ch: startCh }, end: cursor, query };
	}

	private isInFrontmatter(editor: Editor, lineNum: number): boolean {
		if (editor.getLine(0).trim() !== '---') return false;
		for (let i = 1; i < editor.lineCount(); i++) {
			if (editor.getLine(i).trim() === '---') return lineNum > 0 && lineNum < i;
		}
		return false;
	}

	private isInFencedCode(editor: Editor, lineNum: number): boolean {
		let fenced = false;
		for (let i = 0; i < lineNum; i++) {
			if (/^\s*(```|~~~)/.test(editor.getLine(i))) fenced = !fenced;
		}
		return fenced;
	}

	private isInInlineCode(line: string, ch: number): boolean {
		let count = 0;
		for (let i = 0; i < ch && i < line.length; i++) if (line[i] === '`') count++;
		return count % 2 === 1;
	}

	getSuggestions(context: EditorSuggestContext): SuggestItem[] {
		const sep = this.plugin.settings.noteSeparator;
		const query = context.query;
		const sepIdx = sep ? query.indexOf(sep) : -1;

		if (sepIdx >= 0) {
			this.typeQuery = query.slice(0, sepIdx);
			this.noteQuery = query.slice(sepIdx + sep.length);
			this.hasSeparator = true;
		} else {
			this.typeQuery = query;
			this.noteQuery = '';
			this.hasSeparator = false;
		}

		const exact = this.plugin.index.findExact(this.typeQuery);
		const linkable = exact && (!this.plugin.settings.strictMode || exact.classification === 'declared') ? exact : null;
		if (linkable && (this.hasSeparator || this.typeQuery.length > 0)) {
			this.matchedNote = linkable;
			return this.stage2();
		}
		this.matchedNote = null;
		return this.stage1();
	}

	private stage1(): SuggestItem[] {
		const query = this.typeQuery;
		const notes = this.plugin.index.getLinkableTypeAndSubtypeNotes();
		const scored = notes
			.map((note) => {
				const nameScore = matchScore(query, note.name);
				const aliasScore = note.aliases.reduce((m, a) => Math.max(m, matchScore(query, a)), 0);
				return { note, score: Math.max(nameScore, aliasScore) };
			})
			.filter((s) => query.length === 0 || s.score > 0)
			.sort((a, b) => {
				if (b.score !== a.score) return b.score - a.score;
				if (a.note.kind !== b.note.kind) return a.note.kind === 'subtype' ? -1 : 1;
				return a.note.name.localeCompare(b.note.name);
			})
			.slice(0, this.plugin.settings.maxResults);

		const items: SuggestItem[] = scored.map((s) => ({ kind: 'type', note: s.note }));
		const hasExact = scored.some((s) => normalizeMatch(s.note.name) === normalizeMatch(query));
		if (query.length > 0 && !hasExact) items.push({ kind: 'create-type', query });
		else if (items.length === 0 && query.length > 0) items.push({ kind: 'create-type', query });
		return items;
	}

	private stage2(): SuggestItem[] {
		if (!this.matchedNote) return [];
		const query = this.noteQuery;
		const members = this.plugin.index.membersOf(this.matchedNote);
		const scored = members
			.map((file) => {
				const cache = this.plugin.app.metadataCache.getFileCache(file);
				const rawAliases = frontmatterOf(cache).aliases;
				const aliases: string[] = Array.isArray(rawAliases) ? rawAliases.filter((a): a is string => typeof a === 'string') : [];
				const nameScore = matchScore(query, file.basename);
				const aliasScore = aliases.reduce((m, a) => Math.max(m, matchScore(query, a)), 0);
				const matchedAlias = aliasScore > nameScore ? aliases.find((a) => matchScore(query, a) === aliasScore) : undefined;
				return { file, score: Math.max(nameScore, aliasScore), alias: matchedAlias, mtime: file.stat.mtime };
			})
			.filter((s) => query.length === 0 || s.score > 0)
			.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.mtime - a.mtime))
			.slice(0, this.plugin.settings.maxResults);

		const items: SuggestItem[] = scored.map((s) => ({ kind: 'note', file: s.file, alias: s.alias }));
		if (query.length > 0) {
			items.push({ kind: 'create-note', query, target: this.matchedNote });
			items.push({ kind: 'link-only', query });
		}
		return items;
	}

	renderSuggestion(item: SuggestItem, el: HTMLElement): void {
		el.addClass('oon-suggest-item');
		if (item.kind === 'type') {
			el.createDiv({ cls: 'oon-suggest-title', text: item.note.name });
			const meta =
				item.note.kind === 'subtype' && item.note.parentName
					? `Subtype · ${item.note.parentName} · ${item.note.memberCount} notes`
					: `Type · ${item.note.memberCount} notes`;
			el.createDiv({ cls: 'oon-suggest-meta', text: meta });
		} else if (item.kind === 'create-type') {
			el.createDiv({ cls: 'oon-suggest-title', text: `Create "${item.query}"` });
			el.createDiv({ cls: 'oon-suggest-meta', text: 'New type or subtype' });
		} else if (item.kind === 'note') {
			el.createDiv({ cls: 'oon-suggest-title', text: item.file.basename });
			const cache = this.plugin.app.metadataCache.getFileCache(item.file);
			const subtypeProp = this.plugin.settings.subtypeProperty;
			const rawSubtypes: unknown = subtypeProp ? frontmatterOf(cache)[subtypeProp] : undefined;
			const subtypesRaw: unknown[] = Array.isArray(rawSubtypes) ? rawSubtypes : rawSubtypes ? [rawSubtypes] : [];
			const parts = [subtypesRaw.map((s) => String(s).replace(/\[\[|\]\]/g, '')).join(', '), item.file.parent?.path ?? ''].filter(Boolean);
			el.createDiv({ cls: 'oon-suggest-meta', text: parts.join(' · ') });
		} else if (item.kind === 'create-note') {
			el.createDiv({ cls: 'oon-suggest-title', text: `Create note "${item.query}"` });
			el.createDiv({ cls: 'oon-suggest-meta', text: `From the ${item.target.name} template` });
		} else if (item.kind === 'link-only') {
			el.createDiv({ cls: 'oon-suggest-title', text: `Link only "${item.query}"` });
			el.createDiv({ cls: 'oon-suggest-meta', text: 'No file created' });
		}
	}

	// Synchronous void on purpose — the base class declares selectSuggestion
	// as returning void, and Obsidian calls it without awaiting or handling
	// a rejection; the one async branch (create-note) is fired off below
	// with its own try/catch, not awaited by this method itself.
	selectSuggestion(item: SuggestItem): void {
		const context = this.context;
		if (!context) return;
		const editor = context.editor;

		if (item.kind === 'type') {
			const sep = this.plugin.settings.noteSeparator;
			const replacement = this.plugin.settings.triggerSymbol + item.note.name + sep;
			editor.replaceRange(replacement, context.start, context.end);
			editor.setCursor({ line: context.start.line, ch: context.start.ch + replacement.length });
			return;
		}

		if (item.kind === 'create-type') {
			editor.replaceRange('', context.start, context.end);
			new CreateTypeModal(this.plugin, item.query, (note) => {
				const sep = this.plugin.settings.noteSeparator;
				const insertion = this.plugin.settings.triggerSymbol + note.name + sep;
				const cur = editor.getCursor();
				editor.replaceRange(insertion, cur, cur);
				editor.setCursor({ line: cur.line, ch: cur.ch + insertion.length });
			}).open();
			return;
		}

		if (item.kind === 'note') {
			const link = this.plugin.app.fileManager.generateMarkdownLink(
				item.file,
				context.file.path,
				undefined,
				this.plugin.settings.includeTriggerInLinkText
					? item.alias ?? item.file.basename
					: item.alias
			);
			editor.replaceRange(link, context.start, context.end);
			return;
		}

		if (item.kind === 'create-note') {
			void (async () => {
				try {
					const file = await createInstanceNote(this.plugin, item.target, item.query);
					const link = this.plugin.app.fileManager.generateMarkdownLink(file, context.file.path);
					editor.replaceRange(link, context.start, context.end);
					this.plugin.index.rebuild();
				} catch (e) {
					new Notice(`OON: could not create note — ${(e as Error).message}`);
				}
			})();
			return;
		}

		if (item.kind === 'link-only') {
			const text = this.plugin.settings.includeTriggerInLinkText
				? `[[${item.query}|${this.plugin.settings.triggerSymbol}${item.query}]]`
				: `[[${item.query}]]`;
			editor.replaceRange(text, context.start, context.end);
			return;
		}
	}
}
