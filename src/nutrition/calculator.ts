import { NutrientValues } from '../types';

export function emptyNutrients(): NutrientValues {
	return {
		kcal: 0,
		protein: 0,
		carbs: 0,
		sugar: 0,
		fat: 0,
		saturatedFat: 0,
		fiber: 0,
		salt: 0,
	};
}

export function roundTo(value: number, decimals: number): number {
	if (!Number.isFinite(value)) {
		return 0;
	}
	const factor = Math.pow(10, decimals);
	return Math.round(value * factor) / factor;
}

/**
 * Scales per-100g nutrients to the specified gram amount with sensible precision:
 * - kcal: whole numbers
 * - salt: 2 decimal places (EU labels use 0.01g resolution)
 * - other macros: 1 decimal place
 */
export function scaleNutrients(per100g: NutrientValues, grams: number): NutrientValues {
	const safeGrams = Number.isFinite(grams) && grams > 0 ? grams : 0;
	const factor = safeGrams / 100;

	return {
		kcal: roundTo(per100g.kcal * factor, 0),
		protein: roundTo(per100g.protein * factor, 1),
		carbs: roundTo(per100g.carbs * factor, 1),
		sugar: roundTo(per100g.sugar * factor, 1),
		fat: roundTo(per100g.fat * factor, 1),
		saturatedFat: roundTo(per100g.saturatedFat * factor, 1),
		fiber: roundTo(per100g.fiber * factor, 1),
		salt: roundTo(per100g.salt * factor, 2),
	};
}

export function sumNutrients(items: NutrientValues[]): NutrientValues {
	const acc = emptyNutrients();
	for (const item of items) {
		acc.kcal += item.kcal;
		acc.protein += item.protein;
		acc.carbs += item.carbs;
		acc.sugar += item.sugar;
		acc.fat += item.fat;
		acc.saturatedFat += item.saturatedFat;
		acc.fiber += item.fiber;
		acc.salt += item.salt;
	}

	return {
		kcal: roundTo(acc.kcal, 0),
		protein: roundTo(acc.protein, 1),
		carbs: roundTo(acc.carbs, 1),
		sugar: roundTo(acc.sugar, 1),
		fat: roundTo(acc.fat, 1),
		saturatedFat: roundTo(acc.saturatedFat, 1),
		fiber: roundTo(acc.fiber, 1),
		salt: roundTo(acc.salt, 2),
	};
}

export function formatNutrientNumber(value: number, decimals: number): string {
	const rounded = roundTo(value, decimals);
	if (decimals === 0) {
		return String(Math.round(rounded));
	}
	return rounded.toFixed(decimals);
}

/**
 * Formats a product display label for tables, e.g. "Haferflocken (Kölln)".
 * Strips pipe characters so Markdown tables remain valid.
 */
export function formatProductLabel(name: string, brand?: string): string {
	const cleanName = sanitizeTableText(name);
	const cleanBrand = brand ? sanitizeTableText(brand.split(',')[0] ?? '') : '';

	if (cleanBrand && !cleanName.toLowerCase().includes(cleanBrand.toLowerCase())) {
		return `${cleanName} (${cleanBrand})`;
	}
	return cleanName;
}

export function sanitizeTableText(text: string): string {
	return text.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}
