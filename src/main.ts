import { Plugin } from 'obsidian';
import { registerCommands } from './commands';
import { DEFAULT_SETTINGS, NutriSettingTab } from './settings';
import { NutriSettings, ProductNutrition } from './types';
import { NutriScannerModal, ScannerModalHost } from './ui/scanner-modal';

export default class NutriScannerPlugin
	extends Plugin
	implements ScannerModalHost
{
	settings!: NutriSettings;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addRibbonIcon('scan-barcode', 'Scan product barcode', () => {
			new NutriScannerModal(this.app, this, false).open();
		});

		this.registerObsidianProtocolHandler('nutri-scan', (params) => {
			const barcode = (params.barcode || params.code || '').trim();
			if (barcode) {
				new NutriScannerModal(this.app, this, false, barcode).open();
			} else {
				new NutriScannerModal(this.app, this, false).open();
			}
		});

		this.registerObsidianProtocolHandler('nutri-focus', () => {
			window.focus();
		});

		registerCommands(this);
		this.addSettingTab(new NutriSettingTab(this.app, this));
	}

	onunload(): void {}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<NutriSettings> | null;
		this.settings = {
			sectionHeading:
				typeof loaded?.sectionHeading === 'string' && loaded.sectionHeading.trim()
					? loaded.sectionHeading
					: DEFAULT_SETTINGS.sectionHeading,
			showSugar:
				typeof loaded?.showSugar === 'boolean'
					? loaded.showSugar
					: DEFAULT_SETTINGS.showSugar,
			showSaturatedFat:
				typeof loaded?.showSaturatedFat === 'boolean'
					? loaded.showSaturatedFat
					: DEFAULT_SETTINGS.showSaturatedFat,
			showFiber:
				typeof loaded?.showFiber === 'boolean'
					? loaded.showFiber
					: DEFAULT_SETTINGS.showFiber,
			showSalt:
				typeof loaded?.showSalt === 'boolean'
					? loaded.showSalt
					: DEFAULT_SETTINGS.showSalt,
			defaultGrams:
				typeof loaded?.defaultGrams === 'number' &&
				Number.isFinite(loaded.defaultGrams) &&
				loaded.defaultGrams > 0
					? loaded.defaultGrams
					: DEFAULT_SETTINGS.defaultGrams,
			preferServingSize:
				typeof loaded?.preferServingSize === 'boolean'
					? loaded.preferServingSize
					: DEFAULT_SETTINGS.preferServingSize,
			preferredLanguage:
				typeof loaded?.preferredLanguage === 'string' &&
				loaded.preferredLanguage.trim()
					? loaded.preferredLanguage
					: DEFAULT_SETTINGS.preferredLanguage,
			productCache:
				loaded?.productCache && typeof loaded.productCache === 'object'
					? loaded.productCache
					: {},
		};
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async cacheProduct(product: ProductNutrition): Promise<void> {
		const key = product.barcode.trim();
		if (!key) {
			return;
		}
		this.settings.productCache[key] = {
			...product,
			source: product.source === 'cache' ? 'open-food-facts' : product.source,
		};
		await this.saveSettings();
	}
}
