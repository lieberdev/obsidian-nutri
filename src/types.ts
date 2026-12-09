/** Macronutrient and EU-label values (either per 100g or scaled to a gram amount). */
export interface NutrientValues {
	kcal: number;
	protein: number;
	carbs: number;
	sugar: number;
	fat: number;
	saturatedFat: number;
	fiber: number;
	salt: number;
}

export type ProductSource = 'open-food-facts' | 'cache' | 'manual';

export interface ProductNutrition {
	barcode: string;
	name: string;
	brand?: string;
	quantity?: string;
	servingGrams?: number;
	servingLabel?: string;
	nutriscore?: string;
	per100g: NutrientValues;
	source: ProductSource;
}

export interface LoggedNutritionEntry {
	productName: string;
	grams: number;
	nutrients: NutrientValues;
}

export type OptionalNutrientColumn = 'sugar' | 'saturatedFat' | 'fiber' | 'salt';

export interface TableColumnOptions {
	showSugar: boolean;
	showSaturatedFat: boolean;
	showFiber: boolean;
	showSalt: boolean;
}

export interface NutriSettings extends TableColumnOptions {
	sectionHeading: string;
	defaultGrams: number;
	preferServingSize: boolean;
	preferredLanguage: string;
	productCache: Record<string, ProductNutrition>;
}
