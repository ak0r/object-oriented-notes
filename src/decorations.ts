import { MarkdownView, setIcon } from 'obsidian';
import { EditorView, ViewPlugin, ViewUpdate, Decoration, DecorationSet, WidgetType } from '@codemirror/view';
import { Range, StateEffect } from '@codemirror/state';
import type OONPlugin from './main';
import { applyStoredColor, colorAttributes } from './colorPalette';

/**
 * Forces every open Live Preview editor to redecorate, and every open
 * Reading view to re-render, when the type index changes classification
 * data out from under an already-rendered view — neither a doc change nor
 * a viewport change on its own, so nothing else would trigger it (main.ts
 * dispatches this from the type index's own onChange).
 */
export const oonRefreshEffect = StateEffect.define<null>();

export function refreshOpenViews(plugin: OONPlugin): void {
	for (const leaf of plugin.app.workspace.getLeavesOfType('markdown')) {
		const view = leaf.view;
		if (!(view instanceof MarkdownView)) continue;
		const cm = (view.editor as unknown as { cm?: EditorView }).cm;
		cm?.dispatch({ effects: oonRefreshEffect.of(null) });
		// Reading view's rendered HTML, unlike Live Preview, has no update
		// cycle of its own to hook into — `rerender` isn't part of the
		// public API, so this is best-effort and never throws if it's gone.
		try {
			(view as unknown as { previewMode?: { rerender: (full: boolean) => void } }).previewMode?.rerender(true);
		} catch {
			// best-effort only
		}
	}
}

/** FR-12: the icon(s) shown before a link in Live Preview. */
class IconWidget extends WidgetType {
	constructor(private icons: string[], private color: string, private label: string, private multi: boolean) {
		super();
	}
	eq(other: IconWidget): boolean {
		return other.icons.join(',') === this.icons.join(',') && other.color === this.color && other.label === this.label && other.multi === this.multi;
	}
	toDOM(): HTMLElement {
		const wrap = document.createElement('span');
		wrap.addClass('oon-link-icon');
		if (this.label) wrap.setAttribute('title', this.label);
		if (this.multi) {
			wrap.addClass('oon-link-icon-multi');
			for (const icon of this.icons.slice(0, 3)) {
				const span = wrap.createSpan();
				setIcon(span, icon);
			}
		} else {
			applyStoredColor(wrap, this.color);
			setIcon(wrap, this.icons[0] ?? '');
		}
		return wrap;
	}
}

/** FR-12/FR-13 in Reading view, via a markdown post processor. */
export function registerReadingViewIcons(plugin: OONPlugin): void {
	plugin.registerMarkdownPostProcessor((el, ctx) => {
		if (!plugin.settings.showTypeIcons) return;
		const anchors = el.querySelectorAll('a.internal-link');
		anchors.forEach((a) => {
			const href = a.getAttribute('data-href') || a.getAttribute('href');
			if (!href) return;
			const dest = plugin.app.metadataCache.getFirstLinkpathDest(href, ctx.sourcePath);
			if (!dest) return;
			const deco = plugin.getLinkDecoration(dest);
			if (!deco) return;
			const el2 = a as HTMLElement;
			const multi = plugin.settings.showAllTypeIcons;
			if (!multi && deco.color) applyStoredColor(el2, deco.color);
			if (a.querySelector('.oon-link-icon')) return;

			const wrap = document.createElement('span');
			wrap.addClass('oon-link-icon');
			if (deco.label) wrap.setAttribute('title', deco.label);
			if (multi && deco.icons.length) {
				wrap.addClass('oon-link-icon-multi');
				for (const icon of deco.icons.slice(0, 3)) {
					const span = wrap.createSpan();
					setIcon(span, icon);
				}
				a.prepend(wrap);
			} else if (!multi && deco.icon) {
				if (deco.color) applyStoredColor(wrap, deco.color);
				setIcon(wrap, deco.icon);
				a.prepend(wrap);
			}
		});
	});
}

/** FR-12/FR-13 in Live Preview, via a CodeMirror 6 view plugin. */
export function buildLivePreviewExtension(plugin: OONPlugin) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = this.build(view);
			}
			update(update: ViewUpdate): void {
				const forced = update.transactions.some((tr) => tr.effects.some((e) => e.is(oonRefreshEffect)));
				if (update.docChanged || update.viewportChanged || forced) {
					this.decorations = this.build(update.view);
				}
			}
			build(view: EditorView): DecorationSet {
				if (!plugin.settings.showTypeIcons) return Decoration.none;
				const widgets: Range<Decoration>[] = [];
				const sourceFile = plugin.app.workspace.getActiveFile();
				const linkPattern = /\[\[([^\]|#]+)(#[^\]|]+)?(\|[^\]]+)?\]\]/g;
				for (const { from, to } of view.visibleRanges) {
					const text = view.state.doc.sliceString(from, to);
					let match: RegExpExecArray | null;
					linkPattern.lastIndex = 0;
					while ((match = linkPattern.exec(text))) {
						const linkText = match[1];
						const dest = plugin.app.metadataCache.getFirstLinkpathDest(linkText, sourceFile?.path ?? '');
						if (!dest) continue;
						const deco = plugin.getLinkDecoration(dest);
						if (!deco || (!deco.icon && !deco.color && deco.icons.length === 0)) continue;
						const pos = from + match.index;
						const multi = plugin.settings.showAllTypeIcons;
						if (multi && deco.icons.length) {
							widgets.push(Decoration.widget({ widget: new IconWidget(deco.icons, '', deco.label, true), side: -1 }).range(pos));
						} else if (!multi && deco.icon) {
							widgets.push(Decoration.widget({ widget: new IconWidget([deco.icon], deco.color, deco.label, false), side: -1 }).range(pos));
						}
						if (!multi && deco.color) {
							widgets.push(Decoration.mark({ attributes: colorAttributes(deco.color) }).range(pos, pos + match[0].length));
						}
					}
				}
				return Decoration.set(widgets, true);
			}
		},
		{ decorations: (v) => v.decorations }
	);
}
