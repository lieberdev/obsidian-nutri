import {
	LoggedNutritionEntry,
	NutrientValues,
	TableColumnOptions,
} from '../types';
import {
	emptyNutrients,
	formatNutrientNumber,
	roundTo,
	sanitizeTableText,
} from './calculator';

export type ColumnKey =
	| 'product'
	| 'grams'
	| 'kcal'
	| 'protein'
	| 'carbs'
	| 'sugar'
	| 'fat'
	| 'saturatedFat'
	| 'fiber'
	| 'salt';

export interface TableColumnDef {
	key: ColumnKey;
	header: string;
	align: 'left' | 'right';
	decimals: number;
}

const COLUMN_DEFS: Record<ColumnKey, TableColumnDef> = {
	product: { key: 'product', header: '', align: 'left', decimals: 0 },
	grams: { key: 'grams', header: 'Grams', align: 'right', decimals: 0 },
	kcal: { key: 'kcal', header: 'kcal', align: 'right', decimals: 0 },
	protein: { key: 'protein', header: 'Protein (g)', align: 'right', decimals: 1 },
	carbs: { key: 'carbs', header: 'Carbs (g)', align: 'right', decimals: 1 },
	sugar: { key: 'sugar', header: 'Sugar (g)', align: 'right', decimals: 1 },
	fat: { key: 'fat', header: 'Fat (g)', align: 'right', decimals: 1 },
	saturatedFat: {
		key: 'saturatedFat',
		header: 'Sat. fat (g)',
		align: 'right',
		decimals: 1,
	},
	fiber: { key: 'fiber', header: 'Fiber (g)', align: 'right', decimals: 1 },
	salt: { key: 'salt', header: 'Salt (g)', align: 'right', decimals: 2 },
};

export function buildTableColumns(options: TableColumnOptions): TableColumnDef[] {
	const keys: ColumnKey[] = ['product', 'grams', 'kcal', 'protein', 'carbs'];
	if (options.showSugar) {
		keys.push('sugar');
	}
	keys.push('fat');
	if (options.showSaturatedFat) {
		keys.push('saturatedFat');
	}
	if (options.showFiber) {
		keys.push('fiber');
	}
	if (options.showSalt) {
		keys.push('salt');
	}
	return keys.map((k) => COLUMN_DEFS[k]);
}

function matchHeaderToColumnKey(
	headerCell: string,
	index = 0,
): ColumnKey | null {
	const normalized = headerCell
		.toLowerCase()
		.replace(/\([^)]*\)/g, '')
		.replace(/[^a-z.]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

	if (
		(index === 0 && normalized === '') ||
		normalized === 'product' ||
		normalized === 'item' ||
		normalized === 'food' ||
		normalized === 'name'
	) {
		return 'product';
	}
	if (normalized === 'grams' || normalized === 'gram' || normalized === 'g' || normalized === 'amount') {
		return 'grams';
	}
	if (normalized === 'kcal' || normalized === 'calories' || normalized === 'energy') {
		return 'kcal';
	}
	if (normalized === 'protein' || normalized === 'proteins') {
		return 'protein';
	}
	if (normalized === 'carbs' || normalized === 'carbohydrates' || normalized === 'carb') {
		return 'carbs';
	}
	if (normalized === 'sugar' || normalized === 'sugars') {
		return 'sugar';
	}
	if (
		normalized === 'sat. fat' ||
		normalized === 'sat fat' ||
		normalized === 'saturated fat' ||
		normalized === 'saturated'
	) {
		return 'saturatedFat';
	}
	if (normalized === 'fat' || normalized === 'fats') {
		return 'fat';
	}
	if (normalized === 'fiber' || normalized === 'fibre') {
		return 'fiber';
	}
	if (normalized === 'salt') {
		return 'salt';
	}
	return null;
}

function splitMarkdownRow(line: string): string[] {
	const trimmed = line.trim();
	const withoutOuterPipes = trimmed.replace(/^\|/, '').replace(/\|$/, '');
	return withoutOuterPipes.split('|').map((cell) => cell.trim());
}

function isSeparatorRow(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed.includes('|')) {
		return false;
	}
	const cells = splitMarkdownRow(trimmed);
	return (
		cells.length >= 2 &&
		cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s+/g, '')))
	);
}

function isTableLine(line: string): boolean {
	const trimmed = line.trim();
	return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
}

function isTotalRow(cells: string[], productIndex: number): boolean {
	const firstCell = (cells[productIndex] ?? cells[0] ?? '')
		.replace(/\*/g, '')
		.trim()
		.toLowerCase();
	return firstCell === 'total' || firstCell === 'sum';
}

function parseCellNumber(cell: string | undefined): number {
	if (!cell) {
		return 0;
	}
	const cleaned = cell
		.replace(/\*/g, '')
		.replace(/,/g, '.')
		.replace(/[^\d.-]/g, '')
		.trim();
	if (!cleaned) {
		return 0;
	}
	const num = Number(cleaned);
	return Number.isFinite(num) ? num : 0;
}

function getEntryCellValue(
	entry: LoggedNutritionEntry,
	key: ColumnKey,
	decimals: number,
): string {
	switch (key) {
		case 'product':
			return sanitizeTableText(entry.productName);
		case 'grams':
			return formatNutrientNumber(entry.grams, Number.isInteger(entry.grams) ? 0 : 1);
		case 'kcal':
			return formatNutrientNumber(entry.nutrients.kcal, decimals);
		case 'protein':
			return formatNutrientNumber(entry.nutrients.protein, decimals);
		case 'carbs':
			return formatNutrientNumber(entry.nutrients.carbs, decimals);
		case 'sugar':
			return formatNutrientNumber(entry.nutrients.sugar, decimals);
		case 'fat':
			return formatNutrientNumber(entry.nutrients.fat, decimals);
		case 'saturatedFat':
			return formatNutrientNumber(entry.nutrients.saturatedFat, decimals);
		case 'fiber':
			return formatNutrientNumber(entry.nutrients.fiber, decimals);
		case 'salt':
			return formatNutrientNumber(entry.nutrients.salt, decimals);
	}
}

function formatRow(cells: string[]): string {
	return `| ${cells.join(' | ')} |`;
}

function formatSeparator(columns: TableColumnDef[]): string {
	return formatRow(columns.map((c) => (c.align === 'right' ? '---:' : '---')));
}

interface ParsedSectionRange {
	headingLine: number;
	endLine: number;
}

function headingLevel(line: string): number {
	const match = line.trim().match(/^(#{1,6})\s+/);
	return match?.[1]?.length ?? 0;
}

function findSectionRange(lines: string[], sectionHeading: string): ParsedSectionRange | null {
	const target = sectionHeading.trim().toLowerCase();
	if (!target) {
		return null;
	}

	const targetLevel = headingLevel(sectionHeading) || 2;
	let start = -1;

	for (let i = 0; i < lines.length; i++) {
		if ((lines[i] ?? '').trim().toLowerCase() === target) {
			start = i;
			break;
		}
	}

	if (start === -1) {
		return null;
	}

	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		const lvl = headingLevel(lines[i] ?? '');
		if (lvl > 0 && lvl <= targetLevel) {
			end = i;
			break;
		}
	}

	return { headingLine: start, endLine: end };
}

interface FoundTable {
	startLine: number;
	endLine: number; // exclusive
	headerCells: string[];
	columnKeys: (ColumnKey | null)[];
	separatorLine: string;
	dataRows: string[][];
}

function findNutritionTableInRange(
	lines: string[],
	startSearch: number,
	endSearch: number,
): FoundTable | null {
	for (let i = startSearch; i < endSearch - 1; i++) {
		const headerLine = lines[i] ?? '';
		const sepLine = lines[i + 1] ?? '';
		if (!isTableLine(headerLine) || !isSeparatorRow(sepLine)) {
			continue;
		}

		const headerCells = splitMarkdownRow(headerLine);
		const columnKeys = headerCells.map(matchHeaderToColumnKey);

		// Confirm this is actually a nutrition table (has kcal or protein/carbs/fat)
		const isNutritionTable =
			columnKeys.includes('kcal') ||
			(columnKeys.includes('protein') && columnKeys.includes('carbs'));
		if (!isNutritionTable) {
			continue;
		}

		let tableEnd = i + 2;
		while (tableEnd < endSearch && isTableLine(lines[tableEnd] ?? '')) {
			tableEnd++;
		}

		const productIdx = Math.max(0, columnKeys.indexOf('product'));
		const dataRows: string[][] = [];

		for (let r = i + 2; r < tableEnd; r++) {
			const cells = splitMarkdownRow(lines[r] ?? '');
			if (cells.every((c) => c === '')) {
				continue;
			}
			if (isTotalRow(cells, productIdx)) {
				continue;
			}
			// Normalize row length to header cell count
			while (cells.length < headerCells.length) {
				cells.push('');
			}
			dataRows.push(cells.slice(0, headerCells.length));
		}

		return {
			startLine: i,
			endLine: tableEnd,
			headerCells,
			columnKeys,
			separatorLine: sepLine,
			dataRows,
		};
	}

	return null;
}

function computeTotalsFromRows(
	columnKeys: (ColumnKey | null)[],
	dataRows: string[][],
): { totals: NutrientValues; totalGrams: number; totalRowCells: string[] } {
	const totals = emptyNutrients();
	let totalGrams = 0;

	const numericSums: number[] = columnKeys.map(() => 0);

	for (const row of dataRows) {
		for (let c = 0; c < columnKeys.length; c++) {
			const key = columnKeys[c];
			if (!key || key === 'product') {
				continue;
			}
			const val = parseCellNumber(row[c]);
			numericSums[c] = (numericSums[c] ?? 0) + val;

			switch (key) {
				case 'grams':
					totalGrams += val;
					break;
				case 'kcal':
					totals.kcal += val;
					break;
				case 'protein':
					totals.protein += val;
					break;
				case 'carbs':
					totals.carbs += val;
					break;
				case 'sugar':
					totals.sugar += val;
					break;
				case 'fat':
					totals.fat += val;
					break;
				case 'saturatedFat':
					totals.saturatedFat += val;
					break;
				case 'fiber':
					totals.fiber += val;
					break;
				case 'salt':
					totals.salt += val;
					break;
			}
		}
	}

	const roundedTotals: NutrientValues = {
		kcal: roundTo(totals.kcal, 0),
		protein: roundTo(totals.protein, 1),
		carbs: roundTo(totals.carbs, 1),
		sugar: roundTo(totals.sugar, 1),
		fat: roundTo(totals.fat, 1),
		saturatedFat: roundTo(totals.saturatedFat, 1),
		fiber: roundTo(totals.fiber, 1),
		salt: roundTo(totals.salt, 2),
	};

	const roundedGrams = roundTo(totalGrams, 1);

	const totalRowCells = columnKeys.map((key, idx) => {
		if (key === 'product') {
			return '**Total**';
		}
		if (!key) {
			return '';
		}
		const sum = numericSums[idx] ?? 0;
		const def = COLUMN_DEFS[key];
		const decimals =
			key === 'grams' ? (Number.isInteger(roundTo(sum, 1)) ? 0 : 1) : def.decimals;
		return `**${formatNutrientNumber(sum, decimals)}**`;
	});

	return {
		totals: roundedTotals,
		totalGrams: roundedGrams,
		totalRowCells,
	};
}

export interface MarkdownLogResult {
	content: string;
	totals: NutrientValues;
	totalGrams: number;
	entryCount: number;
	updated: boolean;
}

/**
 * Inserts a newly logged nutrition entry into the note's Nutrition Markdown table
 * (creating the section and table if needed) and recalculates the **Total** row.
 */
export function upsertNutritionEntryInMarkdown(
	markdown: string,
	entry: LoggedNutritionEntry,
	sectionHeading: string,
	columnOptions: TableColumnOptions,
): MarkdownLogResult {
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const lines = markdown.length > 0 ? markdown.split(/\r?\n/) : [];
	const heading = sectionHeading.trim() || '## Nutrition';

	const section = findSectionRange(lines, heading);

	if (section) {
		const existingTable = findNutritionTableInRange(
			lines,
			section.headingLine + 1,
			section.endLine,
		);

		if (existingTable) {
			const newRowCells = existingTable.columnKeys.map((key) => {
				if (!key) {
					return '';
				}
				return getEntryCellValue(entry, key, COLUMN_DEFS[key].decimals);
			});

			const allDataRows = [...existingTable.dataRows, newRowCells];
			const { totals, totalGrams, totalRowCells } = computeTotalsFromRows(
				existingTable.columnKeys,
				allDataRows,
			);

			const rebuiltTableLines = [
				formatRow(existingTable.headerCells),
				existingTable.separatorLine,
				...allDataRows.map(formatRow),
				formatRow(totalRowCells),
			];

			const updatedLines = [
				...lines.slice(0, existingTable.startLine),
				...rebuiltTableLines,
				...lines.slice(existingTable.endLine),
			];

			return {
				content: updatedLines.join(newline),
				totals,
				totalGrams,
				entryCount: allDataRows.length,
				updated: true,
			};
		}

		// Heading exists, but no table inside this section yet
		const columns = buildTableColumns(columnOptions);
		const tableLines = buildFreshTableLines(columns, entry);
		const insertAt = section.headingLine + 1;

		const before = lines.slice(0, insertAt);
		const after = lines.slice(insertAt);
		const needsLeadingBlank = after[0]?.trim() !== '';
		const block = ['', ...tableLines, ...(needsLeadingBlank ? [''] : [])];

		const updatedLines = [...before, ...block, ...after];
		return {
			content: updatedLines.join(newline),
			totals: entry.nutrients,
			totalGrams: roundTo(entry.grams, 1),
			entryCount: 1,
			updated: true,
		};
	}

	// Heading does not exist yet: append section + table cleanly at end of note
	const columns = buildTableColumns(columnOptions);
	const tableLines = buildFreshTableLines(columns, entry);
	const trimmedEnd = markdown.trimEnd();
	const prefix = trimmedEnd.length > 0 ? `${trimmedEnd}${newline}${newline}` : '';

	const content = `${prefix}${heading}${newline}${newline}${tableLines.join(newline)}${newline}`;

	return {
		content,
		totals: entry.nutrients,
		totalGrams: roundTo(entry.grams, 1),
		entryCount: 1,
		updated: true,
	};
}

function buildFreshTableLines(
	columns: TableColumnDef[],
	entry: LoggedNutritionEntry,
): string[] {
	const headerRow = formatRow(columns.map((c) => c.header));
	const sepRow = formatSeparator(columns);
	const dataRow = columns.map((c) => getEntryCellValue(entry, c.key, c.decimals));
	const { totalRowCells } = computeTotalsFromRows(
		columns.map((c) => c.key),
		[dataRow],
	);

	return [headerRow, sepRow, formatRow(dataRow), formatRow(totalRowCells)];
}

/**
 * Finds the nutrition table in a note (preferring the configured section heading,
 * falling back to the first nutrition table in the note) and recalculates its **Total** row.
 */
export function recalculateNutritionTableInMarkdown(
	markdown: string,
	sectionHeading: string,
): MarkdownLogResult {
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const lines = markdown.length > 0 ? markdown.split(/\r?\n/) : [];
	const heading = sectionHeading.trim() || '## Nutrition';

	const section = findSectionRange(lines, heading);
	const table = section
		? findNutritionTableInRange(lines, section.headingLine + 1, section.endLine)
		: findNutritionTableInRange(lines, 0, lines.length);

	if (!table) {
		return {
			content: markdown,
			totals: emptyNutrients(),
			totalGrams: 0,
			entryCount: 0,
			updated: false,
		};
	}

	const { totals, totalGrams, totalRowCells } = computeTotalsFromRows(
		table.columnKeys,
		table.dataRows,
	);

	const rebuiltTableLines = [
		formatRow(table.headerCells),
		table.separatorLine,
		...table.dataRows.map(formatRow),
		formatRow(totalRowCells),
	];

	const updatedLines = [
		...lines.slice(0, table.startLine),
		...rebuiltTableLines,
		...lines.slice(table.endLine),
	];

	return {
		content: updatedLines.join(newline),
		totals,
		totalGrams,
		entryCount: table.dataRows.length,
		updated: true,
	};
}
