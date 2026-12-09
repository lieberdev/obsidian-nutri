import { MarkdownView, Notice } from 'obsidian';
import type NutriScannerPlugin from '../main';
import { recalculateFileNutritionTotals } from '../nutrition/vault-logger';
import { NutriScannerModal } from '../ui/scanner-modal';

export function registerCommands(plugin: NutriScannerPlugin): void {
	plugin.addCommand({
		id: 'scan-barcode',
		name: 'Scan product barcode',
		callback: () => {
			new NutriScannerModal(plugin.app, plugin, false).open();
		},
	});

	plugin.addCommand({
		id: 'lookup-barcode-manual',
		name: 'Look up barcode manually',
		callback: () => {
			new NutriScannerModal(plugin.app, plugin, true).open();
		},
	});

	plugin.addCommand({
		id: 'recalculate-nutrition-totals',
		name: 'Recalculate nutrition totals in current note',
		checkCallback: (checking: boolean) => {
			const view = plugin.app.workspace.getActiveViewOfType(MarkdownView);
			const file = view?.file;
			if (!file) {
				return false;
			}
			if (!checking) {
				void recalculateFileNutritionTotals(
					plugin.app,
					file,
					plugin.settings,
				).then((result) => {
					if (!result) {
						new Notice('No nutrition table found in the current note.');
						return;
					}
					new Notice(
						`Updated nutrition totals: ${result.totals.kcal} kcal · ${result.totals.protein} g protein (${result.entryCount} items).`,
					);
				});
			}
			return true;
		},
	});
}
