import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { NutriSettings } from './types';
import type NutriScannerPlugin from './main';

export const DEFAULT_SETTINGS: NutriSettings = {
	sectionHeading: '## Nutrition',
	showSugar: true,
	showSaturatedFat: false,
	showFiber: true,
	showSalt: true,
	defaultGrams: 100,
	preferServingSize: true,
	preferredLanguage: 'auto',
	productCache: {},
};

export class NutriSettingTab extends PluginSettingTab {
	plugin: NutriScannerPlugin;

	constructor(app: App, plugin: NutriScannerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('Logging & Markdown').setHeading();

		new Setting(containerEl)
			.setName('Section heading')
			.setDesc(
				'Heading in the active note where the Markdown nutrition table is inserted and updated.',
			)
			.addText((text) =>
				text
					.setPlaceholder('## Nutrition')
					.setValue(this.plugin.settings.sectionHeading)
					.onChange(async (value) => {
						this.plugin.settings.sectionHeading =
							value.trim() || '## Nutrition';
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl).setName('Table columns').setHeading();

		new Setting(containerEl)
			.setName('Include sugar column')
			.setDesc('Show sugar (g) in newly created nutrition tables.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showSugar)
					.onChange(async (value) => {
						this.plugin.settings.showSugar = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Include saturated fat column')
			.setDesc('Show saturated fat (g) in newly created nutrition tables.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showSaturatedFat)
					.onChange(async (value) => {
						this.plugin.settings.showSaturatedFat = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Include fiber column')
			.setDesc('Show fiber (g) in newly created nutrition tables.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showFiber)
					.onChange(async (value) => {
						this.plugin.settings.showFiber = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Include salt column')
			.setDesc('Show salt (g) in newly created nutrition tables.')
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showSalt)
					.onChange(async (value) => {
						this.plugin.settings.showSalt = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl).setName('Scanner & database').setHeading();

		new Setting(containerEl)
			.setName('Default gram amount')
			.setDesc('Pre-filled gram amount when a product has no serving size.')
			.addText((text) =>
				text
					.setPlaceholder('100')
					.setValue(String(this.plugin.settings.defaultGrams))
					.onChange(async (value) => {
						const parsed = Number(value);
						if (Number.isFinite(parsed) && parsed > 0) {
							this.plugin.settings.defaultGrams = parsed;
							await this.plugin.saveSettings();
						}
					}),
			);

		new Setting(containerEl)
			.setName('Pre-fill package serving size when available')
			.setDesc(
				'Use the product serving size in grams as the initial amount when provided by the database.',
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.preferServingSize)
					.onChange(async (value) => {
						this.plugin.settings.preferServingSize = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Preferred product name language')
			.setDesc(
				'Preferred language when reading localized product names from the food database.',
			)
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', 'Packaging language (automatic)')
					.addOption('en', 'English')
					.addOption('de', 'German')
					.addOption('fr', 'French')
					.addOption('nl', 'Dutch')
					.addOption('es', 'Spanish')
					.addOption('it', 'Italian')
					.setValue(this.plugin.settings.preferredLanguage)
					.onChange(async (value) => {
						this.plugin.settings.preferredLanguage = value;
						await this.plugin.saveSettings();
					}),
			);

		const cacheCount = Object.keys(this.plugin.settings.productCache).length;
		new Setting(containerEl)
			.setName('Local product cache')
			.setDesc(
				`${cacheCount} scanned or manually entered products cached locally for instant offline re-scanning.`,
			)
			.addButton((button) =>
				button.setButtonText('Clear cache').onClick(async () => {
					this.plugin.settings.productCache = {};
					await this.plugin.saveSettings();
					new Notice('Cleared local product cache.');
					this.display();
				}),
			);
	}
}
