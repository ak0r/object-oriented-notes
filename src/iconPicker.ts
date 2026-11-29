import { getIconIds, setIcon } from 'obsidian';

let cachedIds: string[] | null = null;
function allIconIds(): string[] {
	if (cachedIds) return cachedIds;
	try {
		cachedIds = getIconIds();
	} catch (e) {
		console.error('OON: getIconIds() failed', e);
		cachedIds = [];
	}
	return cachedIds;
}

/**
 * Renders a searchable icon grid under `inputEl` (Must). The input is both
 * the search box and the stored value, so a hand-typed icon name — one the
 * grid doesn't surface — is kept exactly as typed.
 */
export function renderIconPicker(container: HTMLElement, inputEl: HTMLInputElement, onChange: (value: string) => void): void {
	container.empty();
	container.addClass('oon-icon-picker');
	const grid = container.createDiv({ cls: 'oon-icon-grid' });

	const renderGrid = (query: string) => {
		grid.empty();

		const noneBtn = grid.createEl('button', { cls: 'oon-icon-cell', attr: { type: 'button', title: 'No icon' } });
		noneBtn.setText('—');
		noneBtn.toggleClass('is-selected', inputEl.value.trim() === '');
		noneBtn.addEventListener('click', () => {
			inputEl.value = '';
			onChange('');
			renderGrid('');
		});

		const q = query.trim().toLowerCase();
		const ids = allIconIds();

		let matches: string[];
		if (!q) {
			// Nothing typed yet: show a default browsable set instead of an empty grid.
			matches = [...ids].sort().slice(0, 80);
		} else {
			const starts: string[] = [];
			const contains: string[] = [];
			for (const id of ids) {
				const lower = id.toLowerCase();
				if (lower.startsWith(q)) starts.push(id);
				else if (lower.includes(q)) contains.push(id);
			}
			matches = [...starts.sort(), ...contains.sort()].slice(0, 80);
		}

		for (const id of matches) {
			const btn = grid.createEl('button', { cls: 'oon-icon-cell', attr: { type: 'button', title: id } });
			setIcon(btn, id);
			btn.toggleClass('is-selected', id === inputEl.value.trim());
			btn.addEventListener('click', () => {
				inputEl.value = id;
				onChange(id);
				renderGrid(id);
			});
		}
	};

	inputEl.addEventListener('input', () => {
		onChange(inputEl.value);
		renderGrid(inputEl.value);
	});

	renderGrid(inputEl.value);
}
