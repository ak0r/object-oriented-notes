import { setIcon } from 'obsidian';
import { EditorView, ViewPlugin, ViewUpdate, Decoration, DecorationSet, WidgetType } from '@codemirror/view';
import { Range } from '@codemirror/state';
import type OONPlugin from './main';
import { applyStoredColor, colorAttributes } from './colorPalette';

/** FR-12: the icon shown before a link in Live Preview. */
class IconWidget extends WidgetType {
	constructor(private icon: string, private color: string) {
		super();
	}
	eq(other: IconWidget): boolean {
		return other.icon === this.icon && other.color === this.color;
	}
	toDOM(): HTMLElement {
		const span = document.createElement('span');
		span.addClass('oon-link-icon');
		applyStoredColor(span, this.color);
		setIcon(span, this.icon);
		return span;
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
			if (deco.color) applyStoredColor(el2, deco.color);
			if (deco.icon && !a.querySelector('.oon-link-icon')) {
				const span = document.createElement('span');
				span.addClass('oon-link-icon');
				if (deco.color) applyStoredColor(span, deco.color);
				setIcon(span, deco.icon);
				a.prepend(span);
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
				if (update.docChanged || update.viewportChanged) {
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
						if (!deco || (!deco.icon && !deco.color)) continue;
						const pos = from + match.index;
						if (deco.icon) {
							widgets.push(Decoration.widget({ widget: new IconWidget(deco.icon, deco.color), side: -1 }).range(pos));
						}
						if (deco.color) {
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
