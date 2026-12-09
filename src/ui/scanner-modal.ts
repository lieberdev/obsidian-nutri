import { App, Modal, Notice, Platform } from 'obsidian';
import {
	LoggedNutritionEntry,
	NutrientValues,
	NutriSettings,
	ProductNutrition,
	ProductSource,
} from '../types';
import {
	formatNutrientNumber,
	formatProductLabel,
	scaleNutrients,
} from '../nutrition/calculator';
import { logNutritionEntryToVault } from '../nutrition/vault-logger';
import { lookupProductByBarcode } from '../services/barcode-lookup';
import { BrowserScannerBridge } from '../services/browser-bridge';
import { decodeBarcodeFromImageFile } from '../services/image-barcode-decoder';
import { renderManualEntryView } from './manual-entry-view';

export interface ScannerModalHost {
	settings: NutriSettings;
	cacheProduct: (product: ProductNutrition) => Promise<void>;
	saveSettings: () => Promise<void>;
}

type ModalStep = 'scan' | 'browser-wait' | 'loading' | 'grams' | 'not-found';

function sourceLabel(source: ProductSource): string {
	switch (source) {
		case 'open-food-facts':
			return 'Open Food Facts';
		case 'cache':
			return 'Local cache';
		case 'manual':
			return 'Manual entry';
		default:
			return 'Local cache';
	}
}

export class NutriScannerModal extends Modal {
	private host: ScannerModalHost;
	private browserBridge = new BrowserScannerBridge();
	private step: ModalStep = 'scan';
	private browserWaitUrl = '';
	private currentBarcode = '';
	private currentProduct: ProductNutrition | null = null;
	private lookupErrors: string[] = [];
	private lookupGeneration = 0;
	private startInManualMode: boolean;
	private initialBarcode: string | undefined;
	private lastScanUsedBrowser = false;
	private pasteHandler: ((evt: ClipboardEvent) => void) | null = null;

	constructor(
		app: App,
		host: ScannerModalHost,
		startInManualMode = false,
		initialBarcode?: string,
	) {
		super(app);
		this.host = host;
		this.startInManualMode = startInManualMode;
		this.initialBarcode = initialBarcode?.trim() || undefined;
	}

	onOpen(): void {
		this.modalEl.addClass('nutri-scanner-modal');
		this.setTitle('Scan product barcode');
		if (this.initialBarcode) {
			const code = this.initialBarcode;
			this.initialBarcode = undefined;
			void this.handleBarcodeLookup(code);
			return;
		}
		this.renderStep();
	}

	onClose(): void {
		this.lookupGeneration++;
		this.detachPasteListener();
		this.browserBridge.stop();
		this.contentEl.empty();
	}

	private detachPasteListener(): void {
		if (this.pasteHandler) {
			window.removeEventListener('paste', this.pasteHandler);
			this.pasteHandler = null;
		}
	}

	private renderStep(): void {
		this.detachPasteListener();
		if (this.step !== 'browser-wait' && this.step !== 'loading') {
			this.browserBridge.stop();
		}
		this.contentEl.empty();

		switch (this.step) {
			case 'scan':
				this.renderScanStep();
				break;
			case 'browser-wait':
				this.renderBrowserWaitStep();
				break;
			case 'loading':
				this.renderLoadingStep();
				break;
			case 'grams':
				this.renderGramsStep();
				break;
			case 'not-found':
				this.renderNotFoundStep();
				break;
		}
	}

	private renderScanStep(): void {
		const { contentEl } = this;

		const heroBox = contentEl.createDiv({ cls: 'nutri-scan-hero' });
		const statusEl = heroBox.createDiv({ cls: 'nutri-scan-status' });

		const handleImageFile = (file: File) => {
			statusEl.removeClass('is-error');
			statusEl.setText('Reading barcode from photo...');
			void decodeBarcodeFromImageFile(file).then((code) => {
				if (code) {
					void this.handleBarcodeLookup(code);
				} else {
					statusEl.addClass('is-error');
					statusEl.setText(
						'No barcode found in that photo. Try getting closer in good light, or enter the barcode manually below.',
					);
				}
			});
		};

		const primaryActions = heroBox.createDiv({ cls: 'nutri-hero-actions' });

		if (Platform.isMobile) {
			// Phone default: native camera photo capture
			const captureInput = heroBox.createEl('input', {
				type: 'file',
				cls: 'nutri-hidden-file-input',
			});
			captureInput.accept = 'image/*';
			captureInput.setAttribute('capture', 'environment');

			const takePhotoBtn = primaryActions.createEl('button', {
				type: 'button',
				text: 'Take barcode photo',
				cls: 'mod-cta nutri-hero-btn',
			});
			takePhotoBtn.addEventListener('click', () => {
				captureInput.value = '';
				captureInput.click();
			});
			captureInput.addEventListener('change', () => {
				const file = captureInput.files?.[0];
				if (file) {
					handleImageFile(file);
				}
			});

			const galleryInput = heroBox.createEl('input', {
				type: 'file',
				cls: 'nutri-hidden-file-input',
			});
			galleryInput.accept = 'image/*';

			const galleryBtn = primaryActions.createEl('button', {
				type: 'button',
				text: 'Pick photo',
			});
			galleryBtn.addEventListener('click', () => {
				galleryInput.value = '';
				galleryInput.click();
			});
			galleryInput.addEventListener('change', () => {
				const file = galleryInput.files?.[0];
				if (file) {
					handleImageFile(file);
				}
			});

			statusEl.setText('Snap a photo of a product barcode to look up its nutrients.');
		} else {
			// Desktop (macOS/Windows/Linux): local browser webcam scanner + photo drop/paste
			if (BrowserScannerBridge.isAvailable()) {
				const openBrowserBtn = primaryActions.createEl('button', {
					type: 'button',
					text: 'Open webcam scanner',
					cls: 'mod-cta nutri-hero-btn',
				});
				openBrowserBtn.addEventListener('click', () => {
					void this.openBrowserScanner();
				});
			}

			const photoInput = heroBox.createEl('input', {
				type: 'file',
				cls: 'nutri-hidden-file-input',
			});
			photoInput.accept = 'image/*';

			const scanPhotoBtn = primaryActions.createEl('button', {
				type: 'button',
				text: 'Scan barcode photo',
			});
			scanPhotoBtn.addEventListener('click', () => {
				photoInput.value = '';
				photoInput.click();
			});
			photoInput.addEventListener('change', () => {
				const file = photoInput.files?.[0];
				if (file) {
					handleImageFile(file);
				}
			});

			statusEl.setText(
				'Opens a local webcam page in your browser, or drop / paste a barcode photo here.',
			);

			// Drag-and-drop image support on desktop
			heroBox.addEventListener('dragover', (evt) => {
				evt.preventDefault();
				heroBox.addClass('is-dragover');
			});
			heroBox.addEventListener('dragleave', () => {
				heroBox.removeClass('is-dragover');
			});
			heroBox.addEventListener('drop', (evt) => {
				evt.preventDefault();
				heroBox.removeClass('is-dragover');
				const file = evt.dataTransfer?.files?.[0];
				if (file && file.type.startsWith('image/')) {
					handleImageFile(file);
				}
			});

			// Clipboard image paste support (Cmd+V / Ctrl+V)
			this.pasteHandler = (evt: ClipboardEvent) => {
				const items = evt.clipboardData?.items;
				if (!items) {
					return;
				}
				for (const item of Array.from(items)) {
					if (item.type.startsWith('image/')) {
						const file = item.getAsFile();
						if (file) {
							evt.preventDefault();
							handleImageFile(file);
							return;
						}
					}
				}
			};
			window.addEventListener('paste', this.pasteHandler);
		}

		// Manual barcode input fallback
		const divider = contentEl.createDiv({ cls: 'nutri-divider' });
		divider.createSpan({ text: 'Or enter barcode manually' });

		const manualForm = contentEl.createEl('form', { cls: 'nutri-barcode-form' });
		const barcodeInput = manualForm.createEl('input', {
			type: 'text',
			placeholder: 'e.g. 4000417025005 (EAN / UPC)',
			cls: 'nutri-barcode-input',
		});
		barcodeInput.inputMode = 'numeric';
		barcodeInput.autocomplete = 'off';

		manualForm.createEl('button', {
			type: 'submit',
			text: 'Look up',
		});

		manualForm.addEventListener('submit', (evt) => {
			evt.preventDefault();
			const raw = barcodeInput.value.trim();
			if (!raw) {
				barcodeInput.focus();
				return;
			}
			void this.handleBarcodeLookup(raw);
		});

		if (this.startInManualMode) {
			window.setTimeout(() => barcodeInput.focus(), 50);
		}
	}

	private async openBrowserScanner(): Promise<void> {
		try {
			const url = await this.browserBridge.start(
				{
					onDetected: (code) => {
						window.focus();
						void this.handleBarcodeLookup(code, true);
					},
				},
				this.app.vault.getName(),
			);
			this.browserWaitUrl = url;
			window.open(url, '_blank');
			this.step = 'browser-wait';
			this.renderStep();
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not start local scanner page: ${msg}`);
		}
	}

	private renderBrowserWaitStep(): void {
		const { contentEl } = this;
		const box = contentEl.createDiv({ cls: 'nutri-loading-box' });
		box.createDiv({
			cls: 'nutri-loading-title',
			text: 'Local scanner page opened in your browser',
		});
		box.createDiv({
			cls: 'nutri-loading-subtitle',
			text: 'Scan a barcode in the browser window — it will be sent straight back here automatically.',
		});

		const urlEl = box.createDiv({
			cls: 'nutri-bridge-url',
			text: this.browserWaitUrl,
		});
		urlEl.title = 'Local loopback scanner URL';

		const actions = contentEl.createDiv({ cls: 'nutri-actions' });

		const backBtn = actions.createEl('button', {
			type: 'button',
			text: 'Back',
		});
		backBtn.addEventListener('click', () => {
			this.lastScanUsedBrowser = false;
			this.browserBridge.stop();
			this.step = 'scan';
			this.renderStep();
		});

		const copyBtn = actions.createEl('button', {
			type: 'button',
			text: 'Copy link',
		});
		copyBtn.addEventListener('click', () => {
			if (this.browserWaitUrl && navigator.clipboard) {
				void navigator.clipboard.writeText(this.browserWaitUrl).then(() => {
					new Notice('Copied local scanner link.');
				});
			}
		});

		const reopenBtn = actions.createEl('button', {
			type: 'button',
			text: 'Open page again',
			cls: 'mod-cta',
		});
		reopenBtn.addEventListener('click', () => {
			if (this.browserWaitUrl) {
				window.open(this.browserWaitUrl, '_blank');
			}
		});
	}

	private async handleBarcodeLookup(
		rawBarcode: string,
		fromBridge = false,
	): Promise<void> {
		this.lastScanUsedBrowser = fromBridge;
		if (!fromBridge) {
			this.browserBridge.stop();
		}
		const gen = ++this.lookupGeneration;
		this.currentBarcode = rawBarcode.trim();
		this.lookupErrors = [];
		this.step = 'loading';
		this.renderStep();

		const result = await lookupProductByBarcode(rawBarcode, {
			preferredLanguage: this.host.settings.preferredLanguage,
			cache: this.host.settings.productCache,
		});

		if (gen !== this.lookupGeneration) {
			return;
		}

		this.currentBarcode = result.normalizedBarcode || rawBarcode.trim();
		this.lookupErrors = result.errors;

		if (result.product) {
			this.currentProduct = result.product;
			if (result.product.source !== 'cache') {
				await this.host.cacheProduct(result.product);
			}
			this.step = 'grams';
		} else {
			this.currentProduct = null;
			this.step = 'not-found';
		}

		this.renderStep();
	}

	private renderLoadingStep(): void {
		const { contentEl } = this;
		const box = contentEl.createDiv({ cls: 'nutri-loading-box' });
		box.createDiv({
			cls: 'nutri-loading-title',
			text: `Looking up ${this.currentBarcode}...`,
		});
		box.createDiv({
			cls: 'nutri-loading-subtitle',
			text: 'Checking local cache and Open Food Facts',
		});

		const actions = contentEl.createDiv({ cls: 'nutri-actions' });
		const cancelBtn = actions.createEl('button', {
			type: 'button',
			text: 'Cancel',
		});
		cancelBtn.addEventListener('click', () => {
			this.lookupGeneration++;
			this.step = 'scan';
			this.renderStep();
		});
	}

	private renderGramsStep(): void {
		const product = this.currentProduct;
		if (!product) {
			this.step = 'scan';
			this.renderStep();
			return;
		}

		const { contentEl } = this;

		const header = contentEl.createDiv({ cls: 'nutri-product-header' });
		const titleRow = header.createDiv({ cls: 'nutri-product-title-row' });
		titleRow.createEl('h3', {
			text: product.name,
			cls: 'nutri-product-name',
		});

		if (product.nutriscore) {
			titleRow.createSpan({
				text: `Nutri-Score ${product.nutriscore.toUpperCase()}`,
				cls: `nutri-score-badge nutri-score-${product.nutriscore}`,
			});
		}

		const metaParts: string[] = [];
		if (product.brand) {
			metaParts.push(product.brand);
		}
		if (product.quantity) {
			metaParts.push(product.quantity);
		}
		metaParts.push(`Barcode: ${product.barcode}`);
		metaParts.push(sourceLabel(product.source));

		header.createDiv({
			cls: 'nutri-product-meta',
			text: metaParts.join(' · '),
		});

		const form = contentEl.createEl('form', { cls: 'nutri-grams-form' });
		const gramsRow = form.createDiv({ cls: 'nutri-grams-input-row' });
		gramsRow.createEl('label', {
			text: 'Amount (grams)',
			cls: 'nutri-grams-label',
		});

		const initialGrams =
			this.host.settings.preferServingSize && product.servingGrams
				? product.servingGrams
				: this.host.settings.defaultGrams || 100;

		const gramsInput = gramsRow.createEl('input', {
			type: 'number',
			cls: 'nutri-grams-input',
			value: String(initialGrams),
		});
		gramsInput.min = '1';
		gramsInput.step = 'any';
		gramsInput.required = true;
		gramsInput.inputMode = 'decimal';

		const presetsRow = form.createDiv({ cls: 'nutri-presets-row' });
		const presets: { label: string; grams: number }[] = [];

		if (product.servingGrams && product.servingGrams > 0) {
			presets.push({
				label: `Serving (${product.servingGrams} g)`,
				grams: product.servingGrams,
			});
		}
		for (const g of [30, 50, 100, 150, 200, 250]) {
			if (!presets.some((p) => p.grams === g)) {
				presets.push({ label: `${g} g`, grams: g });
			}
		}

		const previewHeader = form.createDiv({ cls: 'nutri-preview-header' });
		const previewTitle = previewHeader.createSpan();
		previewHeader.createSpan({
			text: 'Per 100 g shown below',
			cls: 'nutri-preview-sub',
		});

		const statsGrid = form.createDiv({ cls: 'nutri-stats-grid' });

		const parseGrams = (): number => {
			const val = Number(gramsInput.value.replace(',', '.').trim());
			return Number.isFinite(val) && val > 0 ? val : 0;
		};

		const updatePreview = () => {
			const grams = parseGrams();
			const scaled = scaleNutrients(product.per100g, grams);
			previewTitle.setText(
				grams > 0 ? `Nutrients for ${grams} g` : 'Enter a gram amount above',
			);
			this.renderNutrientCards(statsGrid, scaled, product.per100g);
		};

		for (const preset of presets) {
			const chip = presetsRow.createEl('button', {
				type: 'button',
				text: preset.label,
				cls: 'nutri-preset-chip',
			});
			chip.addEventListener('click', () => {
				gramsInput.value = String(preset.grams);
				updatePreview();
				gramsInput.focus();
			});
		}

		gramsInput.addEventListener('input', updatePreview);
		updatePreview();

		const errorEl = form.createDiv({ cls: 'nutri-inline-error' });

		const actions = form.createDiv({ cls: 'nutri-actions' });
		const backBtn = actions.createEl('button', {
			type: 'button',
			text: 'Scan another',
		});
		backBtn.addEventListener('click', () => {
			this.step = 'scan';
			this.renderStep();
		});

		const saveAndNextBtn = actions.createEl('button', {
			type: 'button',
			text: 'Add & scan next',
		});

		const saveBtn = actions.createEl('button', {
			type: 'submit',
			text: 'Add to note',
			cls: 'mod-cta',
		});

		const submitEntry = async (scanNext: boolean) => {
			const grams = parseGrams();
			if (grams <= 0) {
				errorEl.setText('Please enter a gram amount greater than 0.');
				gramsInput.focus();
				return;
			}

			saveBtn.disabled = true;
			saveAndNextBtn.disabled = true;

			try {
				const scaled = scaleNutrients(product.per100g, grams);
				const entry: LoggedNutritionEntry = {
					productName: formatProductLabel(product.name, product.brand),
					grams,
					nutrients: scaled,
				};

				const result = await logNutritionEntryToVault(
					this.app,
					entry,
					this.host.settings,
				);

				new Notice(
					`Logged ${entry.productName} (${grams} g · ${scaled.kcal} kcal) to ${result.file.basename}. Total: ${result.totals.kcal} kcal.`,
				);

				if (scanNext) {
					this.currentProduct = null;
					if (this.lastScanUsedBrowser && BrowserScannerBridge.isAvailable()) {
						void this.openBrowserScanner();
					} else {
						this.step = 'scan';
						this.renderStep();
					}
				} else {
					this.close();
				}
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				errorEl.setText(`Could not save entry: ${msg}`);
				saveBtn.disabled = false;
				saveAndNextBtn.disabled = false;
			}
		};

		form.addEventListener('submit', (evt) => {
			evt.preventDefault();
			void submitEntry(false);
		});

		saveAndNextBtn.addEventListener('click', () => {
			void submitEntry(true);
		});

		window.setTimeout(() => {
			gramsInput.focus();
			gramsInput.select();
		}, 50);
	}

	private renderNutrientCards(
		container: HTMLElement,
		scaled: NutrientValues,
		per100g: NutrientValues,
	): void {
		container.empty();

		const items: {
			label: string;
			value: string;
			base: string;
			highlight?: boolean;
		}[] = [
			{
				label: 'Calories',
				value: `${formatNutrientNumber(scaled.kcal, 0)} kcal`,
				base: `${formatNutrientNumber(per100g.kcal, 0)} kcal`,
				highlight: true,
			},
			{
				label: 'Protein',
				value: `${formatNutrientNumber(scaled.protein, 1)} g`,
				base: `${formatNutrientNumber(per100g.protein, 1)} g`,
			},
			{
				label: 'Carbs',
				value: `${formatNutrientNumber(scaled.carbs, 1)} g`,
				base: `${formatNutrientNumber(per100g.carbs, 1)} g`,
			},
			{
				label: 'Fat',
				value: `${formatNutrientNumber(scaled.fat, 1)} g`,
				base: `${formatNutrientNumber(per100g.fat, 1)} g`,
			},
			{
				label: 'Sugar',
				value: `${formatNutrientNumber(scaled.sugar, 1)} g`,
				base: `${formatNutrientNumber(per100g.sugar, 1)} g`,
			},
			{
				label: 'Sat. fat',
				value: `${formatNutrientNumber(scaled.saturatedFat, 1)} g`,
				base: `${formatNutrientNumber(per100g.saturatedFat, 1)} g`,
			},
			{
				label: 'Fiber',
				value: `${formatNutrientNumber(scaled.fiber, 1)} g`,
				base: `${formatNutrientNumber(per100g.fiber, 1)} g`,
			},
			{
				label: 'Salt',
				value: `${formatNutrientNumber(scaled.salt, 2)} g`,
				base: `${formatNutrientNumber(per100g.salt, 2)} g`,
			},
		];

		for (const item of items) {
			const card = container.createDiv({
				cls: item.highlight ? 'nutri-stat-card is-highlight' : 'nutri-stat-card',
			});
			card.createDiv({ cls: 'nutri-stat-label', text: item.label });
			card.createDiv({ cls: 'nutri-stat-value', text: item.value });
			card.createDiv({ cls: 'nutri-stat-base', text: `${item.base} / 100 g` });
		}
	}

	private renderNotFoundStep(): void {
		renderManualEntryView(
			this.contentEl,
			this.currentBarcode,
			this.lookupErrors,
			{
				onSubmit: (product) => {
					this.currentProduct = product;
					void this.host.cacheProduct(product);
					this.step = 'grams';
					this.renderStep();
				},
				onBack: () => {
					this.step = 'scan';
					this.renderStep();
				},
			},
		);
	}
}
