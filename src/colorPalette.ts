/** Fixed palette (Must): names only are ever stored; rendering maps a name to its theme variable. */
export const COLOR_PALETTE = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'] as const;
export type PaletteColor = (typeof COLOR_PALETTE)[number];

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function paletteClass(name: string): string {
	return `oon-color-${name}`;
}

function isPaletteName(raw: string): raw is PaletteColor {
	return (COLOR_PALETTE as readonly string[]).includes(raw.trim().toLowerCase());
}

function isHex(raw: string): boolean {
	return HEX_RE.test(raw.trim());
}

/**
 * Applies a stored color value to `el` with no hardcoded style property.
 * A palette name becomes a class, so the actual color lives in styles.css
 * as a theme variable; a hand-typed hex value is the one case that can't
 * be known ahead of time, so it's the one case this still touches
 * `el.style` — and even then only to set a custom property, never a
 * literal `color`/`background` value, so every consumer still resolves
 * its color the same way via CSS.
 */
export function applyStoredColor(el: HTMLElement, raw: string): void {
	for (const name of COLOR_PALETTE) el.removeClass(paletteClass(name));
	el.removeClass('oon-colored');
	el.style.removeProperty('--oon-color');

	const trimmed = raw.trim();
	if (!trimmed) return;

	if (isPaletteName(trimmed)) {
		el.addClass('oon-colored');
		el.addClass(paletteClass(trimmed.toLowerCase()));
	} else if (isHex(trimmed)) {
		el.addClass('oon-colored');
		el.style.setProperty('--oon-color', trimmed);
	}
}

/** Same resolution as applyStoredColor, for contexts with no live element yet (a CodeMirror decoration's static attributes). */
export function colorAttributes(raw: string): Record<string, string> {
	const trimmed = raw.trim();
	if (!trimmed) return {};
	if (isPaletteName(trimmed)) return { class: `oon-colored ${paletteClass(trimmed.toLowerCase())}` };
	if (isHex(trimmed)) return { class: 'oon-colored', style: `--oon-color: ${trimmed}` };
	return {};
}

/** Renders the fixed palette as a row of swatches (plus "None") into `container`. */
export function renderColorSwatches(container: HTMLElement, value: string, onChange: (value: string) => void): void {
	container.empty();
	container.addClass('oon-color-swatches');
	const current = value.trim().toLowerCase();

	const makeSwatch = (label: string, name: PaletteColor | null) => {
		const btn = container.createEl('button', {
			cls: ['oon-color-swatch', name ? paletteClass(name) : 'oon-color-swatch-none'],
			attr: { type: 'button', 'aria-label': label, title: label },
		});
		const isSelected = name ? current === name : current === '';
		btn.toggleClass('is-selected', isSelected);
		btn.addEventListener('click', () => {
			onChange(name ?? '');
			renderColorSwatches(container, name ?? '', onChange);
		});
	};

	for (const name of COLOR_PALETTE) makeSwatch(name, name);
	makeSwatch('None', null);
}
