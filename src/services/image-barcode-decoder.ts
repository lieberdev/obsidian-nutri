import {
	BarcodeFormat,
	BinaryBitmap,
	DecodeHintType,
	HybridBinarizer,
	InvertedLuminanceSource,
	MultiFormatOneDReader,
	RGBLuminanceSource,
} from '@zxing/library';

interface NativeDetectedBarcode {
	rawValue: string;
}

interface NativeBarcodeDetector {
	detect(source: ImageBitmapSource): Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
	new (options?: { formats?: string[] }): NativeBarcodeDetector;
	getSupportedFormats?: () => Promise<string[]>;
}

const SUPPORTED_NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

const ZXING_HINTS = new Map<DecodeHintType, unknown>([
	[
		DecodeHintType.POSSIBLE_FORMATS,
		[
			BarcodeFormat.EAN_13,
			BarcodeFormat.EAN_8,
			BarcodeFormat.UPC_A,
			BarcodeFormat.UPC_E,
			BarcodeFormat.CODE_128,
		],
	],
	[DecodeHintType.TRY_HARDER, true],
]);

async function createNativeDetector(): Promise<NativeBarcodeDetector | null> {
	const win = window as unknown as {
		BarcodeDetector?: NativeBarcodeDetectorConstructor;
	};
	const DetectorCtor = win.BarcodeDetector;
	if (!DetectorCtor) {
		return null;
	}

	try {
		if (typeof DetectorCtor.getSupportedFormats === 'function') {
			const supported = await DetectorCtor.getSupportedFormats();
			const usable = SUPPORTED_NATIVE_FORMATS.filter((f) =>
				supported.includes(f),
			);
			if (usable.length === 0) {
				return null;
			}
			return new DetectorCtor({ formats: usable });
		}
		return new DetectorCtor({ formats: SUPPORTED_NATIVE_FORMATS });
	} catch {
		return null;
	}
}

function renderRegionToCanvas(
	img: HTMLImageElement,
	sx: number,
	sy: number,
	sw: number,
	sh: number,
	maxDim: number,
	rotate90: boolean,
): HTMLCanvasElement {
	const scale = Math.min(1, maxDim / Math.max(sw, sh, 1));
	const dw = Math.max(1, Math.round(sw * scale));
	const dh = Math.max(1, Math.round(sh * scale));

	const canvas = createEl('canvas');
	canvas.width = rotate90 ? dh : dw;
	canvas.height = rotate90 ? dw : dh;

	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (ctx) {
		if (rotate90) {
			ctx.translate(canvas.width / 2, canvas.height / 2);
			ctx.rotate(Math.PI / 2);
			ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
		} else {
			ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
		}
	}

	return canvas;
}

function decodeCanvasWithZxing(
	reader: MultiFormatOneDReader,
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
): string | null {
	const rgba = ctx.getImageData(0, 0, width, height).data;
	const pixelCount = width * height;
	const grayscale = new Uint8ClampedArray(pixelCount);
	for (let i = 0; i < pixelCount; i++) {
		const offset = i * 4;
		const r = rgba[offset] ?? 0;
		const g = rgba[offset + 1] ?? 0;
		const b = rgba[offset + 2] ?? 0;
		grayscale[i] = (r + 2 * g + b) >> 2;
	}

	const luminance = new RGBLuminanceSource(grayscale, width, height);
	try {
		const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
		const result = reader.decode(bitmap, ZXING_HINTS);
		const text = result.getText().trim();
		if (text.length >= 8) {
			return text;
		}
	} catch {
		// Fall through to inverted luminance pass
	}

	try {
		const inverted = new InvertedLuminanceSource(luminance);
		const bitmap = new BinaryBitmap(new HybridBinarizer(inverted));
		const result = reader.decode(bitmap, ZXING_HINTS);
		const text = result.getText().trim();
		return text.length >= 8 ? text : null;
	} catch {
		return null;
	}
}

async function decodeCanvasMultiPass(
	canvas: HTMLCanvasElement,
	reader: MultiFormatOneDReader,
	detector: NativeBarcodeDetector | null,
): Promise<string | null> {
	if (detector) {
		try {
			const results = await detector.detect(canvas);
			const first = results.find(
				(r) => typeof r.rawValue === 'string' && r.rawValue.trim().length >= 8,
			);
			if (first) {
				return first.rawValue.trim();
			}
		} catch {
			// Fall through to ZXing
		}
	}

	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) {
		return null;
	}
	return decodeCanvasWithZxing(reader, ctx, canvas.width, canvas.height);
}

/**
 * Decodes a 1D supermarket barcode from a photo or pasted image using multiple
 * passes (full frame, center crop, 90° rotation, and inverted contrast).
 */
export async function decodeBarcodeFromImageFile(
	file: File,
): Promise<string | null> {
	const url = URL.createObjectURL(file);
	const reader = new MultiFormatOneDReader(ZXING_HINTS);

	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error('Failed to load image'));
			el.src = url;
		});

		const naturalW = img.naturalWidth || 1;
		const naturalH = img.naturalHeight || 1;
		const detector = await createNativeDetector();

		// Pass 1: Full image
		const fullCanvas = renderRegionToCanvas(
			img,
			0,
			0,
			naturalW,
			naturalH,
			1400,
			false,
		);
		const hitFull = await decodeCanvasMultiPass(fullCanvas, reader, detector);
		if (hitFull) {
			return hitFull;
		}

		// Pass 2: Center crop (middle 65%)
		const cropW = Math.round(naturalW * 0.65);
		const cropH = Math.round(naturalH * 0.65);
		const cropX = Math.round((naturalW - cropW) / 2);
		const cropY = Math.round((naturalH - cropH) / 2);
		const cropCanvas = renderRegionToCanvas(
			img,
			cropX,
			cropY,
			cropW,
			cropH,
			1400,
			false,
		);
		const hitCrop = await decodeCanvasMultiPass(cropCanvas, reader, detector);
		if (hitCrop) {
			return hitCrop;
		}

		// Pass 3: 90° rotated full image (handles vertical barcodes in portrait photos)
		const rotFullCanvas = renderRegionToCanvas(
			img,
			0,
			0,
			naturalW,
			naturalH,
			1200,
			true,
		);
		const hitRotFull = await decodeCanvasMultiPass(
			rotFullCanvas,
			reader,
			detector,
		);
		if (hitRotFull) {
			return hitRotFull;
		}

		// Pass 4: 90° rotated center crop
		const rotCropCanvas = renderRegionToCanvas(
			img,
			cropX,
			cropY,
			cropW,
			cropH,
			1200,
			true,
		);
		return await decodeCanvasMultiPass(rotCropCanvas, reader, detector);
	} finally {
		reader.reset();
		URL.revokeObjectURL(url);
	}
}
