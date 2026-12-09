import { NutrientValues, ProductNutrition } from '../types';

export interface ManualEntryCallbacks {
	onSubmit: (product: ProductNutrition) => void;
	onBack: () => void;
}

function parseInputNum(input: HTMLInputElement): number {
	const parsed = Number(input.value.replace(',', '.').trim());
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Renders an inline per-100g manual nutrition form when a scanned barcode
 * is missing from public databases.
 */
export function renderManualEntryView(
	container: HTMLElement,
	barcode: string,
	errors: string[],
	callbacks: ManualEntryCallbacks,
): void {
	const alertEl = container.createDiv({ cls: 'nutri-alert' });
	alertEl.createEl('strong', {
		text: `Barcode ${barcode} was not found in the database.`,
	});

	if (errors.length > 0) {
		alertEl.createDiv({
			cls: 'nutri-alert-detail',
			text: errors.join(' · '),
		});
	}

	alertEl.createDiv({
		cls: 'nutri-alert-hint',
		text: 'Enter the per-100 g values from the packaging once — it will be cached locally for future scans.',
	});

	const form = container.createEl('form', { cls: 'nutri-manual-form' });

	const nameRow = form.createDiv({ cls: 'nutri-form-row-wide' });
	const nameField = nameRow.createDiv({ cls: 'nutri-field' });
	nameField.createEl('label', { text: 'Product name' });
	const nameInput = nameField.createEl('input', {
		type: 'text',
		placeholder: 'e.g. Haferflocken',
	});
	nameInput.required = true;

	const brandField = nameRow.createDiv({ cls: 'nutri-field' });
	brandField.createEl('label', { text: 'Brand (optional)' });
	const brandInput = brandField.createEl('input', {
		type: 'text',
		placeholder: 'e.g. Kölln',
	});

	const grid = form.createDiv({ cls: 'nutri-manual-grid' });

	const addNumField = (
		label: string,
		placeholder: string,
		step = '0.1',
	): HTMLInputElement => {
		const field = grid.createDiv({ cls: 'nutri-field' });
		field.createEl('label', { text: label });
		const input = field.createEl('input', {
			type: 'number',
			placeholder,
		});
		input.min = '0';
		input.step = step;
		return input;
	};

	const kcalInput = addNumField('Calories (kcal / 100 g)', '0', '1');
	const proteinInput = addNumField('Protein (g / 100 g)', '0');
	const carbsInput = addNumField('Carbs (g / 100 g)', '0');
	const sugarInput = addNumField('Sugar (g / 100 g)', '0');
	const fatInput = addNumField('Fat (g / 100 g)', '0');
	const satFatInput = addNumField('Saturated fat (g / 100 g)', '0');
	const fiberInput = addNumField('Fiber (g / 100 g)', '0');
	const saltInput = addNumField('Salt (g / 100 g)', '0', '0.01');

	const errorMsg = form.createDiv({ cls: 'nutri-inline-error' });

	const actions = form.createDiv({ cls: 'nutri-actions' });
	const backBtn = actions.createEl('button', {
		text: 'Scan another',
		type: 'button',
	});
	backBtn.addEventListener('click', () => callbacks.onBack());

	actions.createEl('button', {
		text: 'Save & enter grams',
		type: 'submit',
		cls: 'mod-cta',
	});

	form.addEventListener('submit', (evt) => {
		evt.preventDefault();
		const name = nameInput.value.trim();
		if (!name) {
			errorMsg.setText('Please enter a product name.');
			nameInput.focus();
			return;
		}

		const per100g: NutrientValues = {
			kcal: parseInputNum(kcalInput),
			protein: parseInputNum(proteinInput),
			carbs: parseInputNum(carbsInput),
			sugar: parseInputNum(sugarInput),
			fat: parseInputNum(fatInput),
			saturatedFat: parseInputNum(satFatInput),
			fiber: parseInputNum(fiberInput),
			salt: parseInputNum(saltInput),
		};

		const product: ProductNutrition = {
			barcode,
			name,
			brand: brandInput.value.trim() || undefined,
			per100g,
			source: 'manual',
		};

		callbacks.onSubmit(product);
	});

	window.setTimeout(() => nameInput.focus(), 50);
}
