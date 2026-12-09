import { App, MarkdownView, TFile } from 'obsidian';
import {
	LoggedNutritionEntry,
	NutrientValues,
	NutriSettings,
} from '../types';
import {
	MarkdownLogResult,
	recalculateNutritionTableInMarkdown,
	upsertNutritionEntryInMarkdown,
} from './markdown-table';

export interface LogActionResult {
	file: TFile;
	totals: NutrientValues;
	totalGrams: number;
	entryCount: number;
}

function resolveActiveMarkdownFile(app: App): TFile {
	const activeView = app.workspace.getActiveViewOfType(MarkdownView);
	if (activeView?.file) {
		return activeView.file;
	}
	const activeFile = app.workspace.getActiveFile();
	if (activeFile && activeFile.extension === 'md') {
		return activeFile;
	}
	throw new Error('No active Markdown note is open. Open a note first.');
}

export async function logNutritionEntryToVault(
	app: App,
	entry: LoggedNutritionEntry,
	settings: NutriSettings,
): Promise<LogActionResult> {
	const file = resolveActiveMarkdownFile(app);

	let logResult: MarkdownLogResult | null = null;

	await app.vault.process(file, (currentContent) => {
		logResult = upsertNutritionEntryInMarkdown(
			currentContent,
			entry,
			settings.sectionHeading,
			settings,
		);
		return logResult.content;
	});

	if (!logResult) {
		throw new Error('Failed to update nutrition log.');
	}

	const finalResult: MarkdownLogResult = logResult;

	return {
		file,
		totals: finalResult.totals,
		totalGrams: finalResult.totalGrams,
		entryCount: finalResult.entryCount,
	};
}

export async function recalculateFileNutritionTotals(
	app: App,
	file: TFile,
	settings: NutriSettings,
): Promise<LogActionResult | null> {
	let recalcResult: MarkdownLogResult | null = null;

	await app.vault.process(file, (currentContent) => {
		recalcResult = recalculateNutritionTableInMarkdown(
			currentContent,
			settings.sectionHeading,
		);
		return recalcResult.content;
	});

	if (!recalcResult) {
		return null;
	}

	const finalResult: MarkdownLogResult = recalcResult;
	if (!finalResult.updated) {
		return null;
	}

	return {
		file,
		totals: finalResult.totals,
		totalGrams: finalResult.totalGrams,
		entryCount: finalResult.entryCount,
	};
}
