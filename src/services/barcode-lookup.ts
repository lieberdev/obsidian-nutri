import { requestUrl } from 'obsidian';
import { ProductNutrition } from '../types';
import {
	barcodeCandidates,
	normalizeBarcode,
	OffProductPayload,
	parseOpenFoodFactsProduct,
} from './barcode-parser';

const OFF_FIELDS = [
	'code',
	'product_name',
	'product_name_en',
	'product_name_de',
	'product_name_fr',
	'product_name_es',
	'product_name_it',
	'product_name_nl',
	'brands',
	'quantity',
	'serving_size',
	'serving_quantity',
	'nutriments',
	'nutriscore_grade',
].join(',');

const USER_AGENT = 'ObsidianNutri/1.0.0 (Obsidian Plugin)';

export interface LookupOptions {
	preferredLanguage: string;
	cache: Record<string, ProductNutrition>;
}

export interface LookupResult {
	product: ProductNutrition | null;
	normalizedBarcode: string;
	errors: string[];
}

interface OffApiResponse {
	status?: number;
	product?: OffProductPayload;
}

async function queryOpenFoodFacts(
	barcode: string,
	preferredLanguage: string,
): Promise<ProductNutrition | null> {
	const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${encodeURIComponent(OFF_FIELDS)}`;
	const response = await requestUrl({
		url,
		method: 'GET',
		headers: {
			'User-Agent': USER_AGENT,
			Accept: 'application/json',
		},
		throw: false,
	});

	if (response.status === 404) {
		return null;
	}
	if (response.status < 200 || response.status >= 300) {
		throw new Error(`Open Food Facts returned HTTP ${response.status}`);
	}

	const data = response.json as OffApiResponse;
	if (data.status !== 1 || !data.product) {
		return null;
	}

	return parseOpenFoodFactsProduct(barcode, data.product, preferredLanguage);
}

/**
 * Looks up a barcode in order:
 * 1. Local cache (instant, offline)
 * 2. Open Food Facts v2 (primary EU supermarket database)
 */
export async function lookupProductByBarcode(
	rawBarcode: string,
	options: LookupOptions,
): Promise<LookupResult> {
	const normalizedBarcode = normalizeBarcode(rawBarcode);
	const errors: string[] = [];

	if (normalizedBarcode.length < 4) {
		return {
			product: null,
			normalizedBarcode,
			errors: ['Please enter a valid barcode (at least 4 digits).'],
		};
	}

	const candidates = barcodeCandidates(normalizedBarcode);

	// 1. Check local cache first
	for (const candidate of candidates) {
		const cached = options.cache[candidate];
		if (cached) {
			return {
				product: { ...cached, source: 'cache' },
				normalizedBarcode,
				errors,
			};
		}
	}

	// 2. Query Open Food Facts (EU supermarket coverage)
	for (const candidate of candidates) {
		try {
			const product = await queryOpenFoodFacts(candidate, options.preferredLanguage);
			if (product) {
				return { product, normalizedBarcode, errors };
			}
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			errors.push(`Open Food Facts: ${message}`);
			break;
		}
	}

	return {
		product: null,
		normalizedBarcode,
		errors,
	};
}
