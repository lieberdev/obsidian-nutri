import { NutrientValues, ProductNutrition } from '../types';
import { roundTo } from '../nutrition/calculator';

export interface OffProductPayload {
	code?: string;
	product_name?: string;
	product_name_en?: string;
	product_name_de?: string;
	product_name_fr?: string;
	product_name_es?: string;
	product_name_it?: string;
	product_name_nl?: string;
	brands?: string;
	quantity?: string;
	serving_size?: string;
	serving_quantity?: number | string;
	nutriscore_grade?: string;
	nutriments?: Record<string, unknown>;
}

/** Strips whitespace and non-digit characters from barcode strings. */
export function normalizeBarcode(raw: string): string {
	return raw.replace(/[^\d]/g, '').trim();
}

/** Generates candidate barcodes to handle EAN-13/UPC-A leading-zero equivalence. */
export function barcodeCandidates(normalized: string): string[] {
	const candidates = [normalized];
	if (normalized.length === 13 && normalized.startsWith('0')) {
		candidates.push(normalized.slice(1));
	} else if (normalized.length === 12) {
		candidates.push(`0${normalized}`);
	}
	return candidates;
}

function toFiniteNumber(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return value;
	}
	if (typeof value === 'string') {
		const parsed = Number(value.replace(',', '.').trim());
		if (Number.isFinite(parsed)) {
			return parsed;
		}
	}
	return undefined;
}

/** Extracts numeric gram count from a serving_quantity or serving_size string like "30 g" or "250ml". */
export function parseServingGrams(
	servingQuantity: unknown,
	servingSize: unknown,
): number | undefined {
	const direct = toFiniteNumber(servingQuantity);
	if (direct !== undefined && direct > 0) {
		return roundTo(direct, 1);
	}
	if (typeof servingSize === 'string') {
		const match = servingSize.match(/(\d+(?:[.,]\d+)?)\s*(?:g|ml)\b/i);
		if (match?.[1]) {
			const parsed = toFiniteNumber(match[1]);
			if (parsed !== undefined && parsed > 0) {
				return roundTo(parsed, 1);
			}
		}
	}
	return undefined;
}

export function parseOpenFoodFactsProduct(
	barcode: string,
	product: OffProductPayload,
	preferredLanguage: string,
): ProductNutrition | null {
	const langKey =
		preferredLanguage && preferredLanguage !== 'auto'
			? (`product_name_${preferredLanguage.toLowerCase()}` as keyof OffProductPayload)
			: undefined;

	const localizedName =
		langKey && typeof product[langKey] === 'string' ? product[langKey] : undefined;

	const name = (
		localizedName ||
		product.product_name ||
		product.product_name_en ||
		product.product_name_de ||
		product.product_name_fr ||
		product.product_name_nl ||
		product.product_name_es ||
		product.product_name_it ||
		''
	).trim();

	const nutriments = product.nutriments ?? {};
	const protein = toFiniteNumber(nutriments['proteins_100g']) ?? 0;
	const carbs = toFiniteNumber(nutriments['carbohydrates_100g']) ?? 0;
	const sugar = toFiniteNumber(nutriments['sugars_100g']) ?? 0;
	const fat = toFiniteNumber(nutriments['fat_100g']) ?? 0;
	const saturatedFat = toFiniteNumber(nutriments['saturated-fat_100g']) ?? 0;
	const fiber = toFiniteNumber(nutriments['fiber_100g']) ?? 0;

	const saltDirect = toFiniteNumber(nutriments['salt_100g']);
	const sodium = toFiniteNumber(nutriments['sodium_100g']);
	const salt =
		saltDirect !== undefined
			? saltDirect
			: sodium !== undefined
				? sodium * 2.5
				: 0;

	const kcalDirect = toFiniteNumber(nutriments['energy-kcal_100g']);
	const kjDirect = toFiniteNumber(nutriments['energy-kj_100g']);
	const energyGeneric = toFiniteNumber(nutriments['energy_100g']);
	const energyUnit =
		typeof nutriments['energy_unit'] === 'string'
			? nutriments['energy_unit'].toLowerCase()
			: '';

	let kcal: number;
	if (kcalDirect !== undefined) {
		kcal = kcalDirect;
	} else if (kjDirect !== undefined) {
		kcal = kjDirect / 4.184;
	} else if (energyGeneric !== undefined) {
		kcal = energyUnit === 'kcal' ? energyGeneric : energyGeneric / 4.184;
	} else {
		kcal = protein * 4 + carbs * 4 + fat * 9;
	}

	const hasAnyNutrition =
		kcalDirect !== undefined ||
		kjDirect !== undefined ||
		energyGeneric !== undefined ||
		toFiniteNumber(nutriments['proteins_100g']) !== undefined ||
		toFiniteNumber(nutriments['carbohydrates_100g']) !== undefined ||
		toFiniteNumber(nutriments['fat_100g']) !== undefined;

	if (!name && !hasAnyNutrition) {
		return null;
	}

	const per100g: NutrientValues = {
		kcal: roundTo(Math.max(0, kcal), 1),
		protein: roundTo(Math.max(0, protein), 2),
		carbs: roundTo(Math.max(0, carbs), 2),
		sugar: roundTo(Math.max(0, sugar), 2),
		fat: roundTo(Math.max(0, fat), 2),
		saturatedFat: roundTo(Math.max(0, saturatedFat), 2),
		fiber: roundTo(Math.max(0, fiber), 2),
		salt: roundTo(Math.max(0, salt), 3),
	};

	const nutriscoreRaw = product.nutriscore_grade?.toLowerCase().trim();
	const nutriscore =
		nutriscoreRaw && ['a', 'b', 'c', 'd', 'e'].includes(nutriscoreRaw)
			? nutriscoreRaw
			: undefined;

	return {
		barcode: product.code || barcode,
		name: name || `Product ${barcode}`,
		brand: product.brands?.trim() || undefined,
		quantity: product.quantity?.trim() || undefined,
		servingGrams: parseServingGrams(product.serving_quantity, product.serving_size),
		servingLabel: product.serving_size?.trim() || undefined,
		nutriscore,
		per100g,
		source: 'open-food-facts',
	};
}
