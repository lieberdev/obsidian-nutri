import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	formatProductLabel,
	scaleNutrients,
	sumNutrients,
} from '../src/nutrition/calculator';
import {
	barcodeCandidates,
	normalizeBarcode,
	parseOpenFoodFactsProduct,
	parseServingGrams,
} from '../src/services/barcode-parser';
import {
	recalculateNutritionTableInMarkdown,
	upsertNutritionEntryInMarkdown,
} from '../src/nutrition/markdown-table';
import { TableColumnOptions } from '../src/types';

const DEFAULT_COLUMNS: TableColumnOptions = {
	showSugar: true,
	showSaturatedFat: false,
	showFiber: true,
	showSalt: true,
};

describe('nutrition calculator', () => {
	it('scales per-100g values to entered gram amount accurately', () => {
		const per100g = {
			kcal: 370,
			protein: 13.5,
			carbs: 58.7,
			sugar: 1.2,
			fat: 7.0,
			saturatedFat: 1.3,
			fiber: 10.0,
			salt: 0.02,
		};

		const scaled = scaleNutrients(per100g, 80);
		assert.equal(scaled.kcal, 296);
		assert.equal(scaled.protein, 10.8);
		assert.equal(scaled.carbs, 47.0);
		assert.equal(scaled.sugar, 1.0);
		assert.equal(scaled.fat, 5.6);
		assert.equal(scaled.saturatedFat, 1.0);
		assert.equal(scaled.fiber, 8.0);
		assert.equal(scaled.salt, 0.02);
	});

	it('sums multiple scaled entries and formats safe table product labels', () => {
		const total = sumNutrients([
			{
				kcal: 296,
				protein: 10.8,
				carbs: 47.0,
				sugar: 1.0,
				fat: 5.6,
				saturatedFat: 1.0,
				fiber: 8.0,
				salt: 0.02,
			},
			{
				kcal: 168,
				protein: 30.0,
				carbs: 10.0,
				sugar: 10.0,
				fat: 0.8,
				saturatedFat: 0.5,
				fiber: 0,
				salt: 0.25,
			},
		]);

		assert.equal(total.kcal, 464);
		assert.equal(total.protein, 40.8);
		assert.equal(total.salt, 0.27);

		assert.equal(
			formatProductLabel('Haferflocken | Zart', 'Kölln, Peter Kölln'),
			'Haferflocken / Zart (Kölln)',
		);
		assert.equal(
			formatProductLabel('Kölln Haferflocken', 'Kölln'),
			'Kölln Haferflocken',
		);
	});
});

describe('barcode & database parsers', () => {
	it('normalizes barcodes and produces EAN-13 / UPC-A candidates', () => {
		assert.equal(normalizeBarcode(' 4000-417 025005 '), '4000417025005');
		assert.deepEqual(barcodeCandidates('0123456789012'), [
			'0123456789012',
			'123456789012',
		]);
		assert.deepEqual(barcodeCandidates('123456789012'), [
			'123456789012',
			'0123456789012',
		]);
	});

	it('parses Open Food Facts EU products including kJ-only energy and sodium-to-salt fallback', () => {
		const parsed = parseOpenFoodFactsProduct(
			'4000417025005',
			{
				code: '4000417025005',
				product_name: 'Vollkorn Haferflocken',
				product_name_en: 'Wholegrain Oats',
				brands: 'Kölln',
				quantity: '500 g',
				serving_size: '40 g (1 Portion)',
				nutriscore_grade: 'A',
				nutriments: {
					'energy-kj_100g': 1550,
					proteins_100g: 13.5,
					carbohydrates_100g: 58.7,
					sugars_100g: 1.2,
					fat_100g: 7.0,
					'saturated-fat_100g': 1.3,
					fiber_100g: 10.0,
					sodium_100g: 0.008,
				},
			},
			'auto',
		);

		assert.ok(parsed);
		assert.equal(parsed.name, 'Vollkorn Haferflocken');
		assert.equal(parsed.servingGrams, 40);
		assert.equal(parsed.nutriscore, 'a');
		assert.equal(parsed.per100g.kcal, 370.5);
		assert.equal(parsed.per100g.salt, 0.02);
		assert.equal(parseServingGrams(undefined, '250ml'), 250);
	});
});

describe('Markdown table logging and recalculation', () => {
	it('creates a new Nutrition section and appends entries while updating Total row', () => {
		const initialNote = '# 2026-12-08\n\nMorning run done.\n';

		const first = upsertNutritionEntryInMarkdown(
			initialNote,
			{
				productName: 'Haferflocken (Kölln)',
				grams: 80,
				nutrients: {
					kcal: 296,
					protein: 10.8,
					carbs: 47.0,
					sugar: 1.0,
					fat: 5.6,
					saturatedFat: 1.0,
					fiber: 8.0,
					salt: 0.02,
				},
			},
			'## Nutrition',
			DEFAULT_COLUMNS,
		);

		assert.ok(first.content.includes('## Nutrition'));
		assert.ok(first.content.includes('|  | Grams | kcal |'));
		assert.ok(first.content.includes('| Haferflocken (Kölln) | 80 | 296 |'));
		assert.ok(first.content.includes('| **Total** | **80** | **296** |'));
		assert.equal(first.entryCount, 1);

		const second = upsertNutritionEntryInMarkdown(
			first.content,
			{
				productName: 'Magerquark (Ja!)',
				grams: 250,
				nutrients: {
					kcal: 168,
					protein: 30.0,
					carbs: 10.0,
					sugar: 10.0,
					fat: 0.8,
					saturatedFat: 0.5,
					fiber: 0,
					salt: 0.25,
				},
			},
			'## Nutrition',
			DEFAULT_COLUMNS,
		);

		assert.equal(second.entryCount, 2);
		assert.equal(second.totalGrams, 330);
		assert.equal(second.totals.kcal, 464);
		assert.equal(second.totals.protein, 40.8);
		assert.equal(second.totals.salt, 0.27);
		assert.ok(
			second.content.includes(
				'| **Total** | **330** | **464** | **40.8** | **57.0** | **11.0** | **6.4** | **8.0** | **0.27** |',
			),
		);
	});

	it('recalculates totals accurately after manual Markdown edits and preserves surrounding sections', () => {
		const editedNote = [
			'# Daily Note',
			'',
			'## Nutrition',
			'',
			'| Product | Grams | kcal | Protein (g) | Carbs (g) | Fat (g) |',
			'| --- | ---: | ---: | ---: | ---: | ---: |',
			'| Haferflocken | 100 | 370 | 13.5 | 58.7 | 7.0 |',
			'| Banana (manual) | 120 | 107 | 1.3 | 27.4 | 0.4 |',
			'| **Total** | **100** | **370** | **13.5** | **58.7** | **7.0** |',
			'',
			'## Notes',
			'Keep this section intact.',
		].join('\n');

		const result = recalculateNutritionTableInMarkdown(
			editedNote,
			'## Nutrition',
		);

		assert.equal(result.updated, true);
		assert.equal(result.entryCount, 2);
		assert.equal(result.totalGrams, 220);
		assert.equal(result.totals.kcal, 477);
		assert.equal(result.totals.protein, 14.8);
		assert.equal(result.totals.carbs, 86.1);
		assert.equal(result.totals.fat, 7.4);
		assert.ok(
			result.content.includes(
				'| **Total** | **220** | **477** | **14.8** | **86.1** | **7.4** |',
			),
		);
		assert.ok(result.content.includes('## Notes\nKeep this section intact.'));
	});
});
