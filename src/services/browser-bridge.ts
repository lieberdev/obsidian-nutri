import { Platform } from 'obsidian';
import {
	BarcodeFormat,
	BinaryBitmap,
	DecodeHintType,
	HybridBinarizer,
	MultiFormatOneDReader,
	RGBLuminanceSource,
} from '@zxing/library';

interface MinimalHttpRequest {
	method?: string;
	url?: string;
	on(event: 'data', listener: (chunk: Uint8Array) => void): void;
	on(event: 'end', listener: () => void): void;
	on(event: 'error', listener: (err: unknown) => void): void;
}

interface MinimalHttpResponse {
	writeHead(statusCode: number, headers?: Record<string, string>): void;
	end(body?: string): void;
}

interface MinimalHttpServer {
	listen(port: number, host: string, callback: () => void): void;
	address(): { port: number } | string | null;
	close(): void;
	once(event: 'error', listener: (err: unknown) => void): void;
	removeListener(event: 'error', listener: (err: unknown) => void): void;
}

interface MinimalHttpModule {
	createServer(
		listener: (req: MinimalHttpRequest, res: MinimalHttpResponse) => void,
	): MinimalHttpServer;
}

export interface BrowserBridgeCallbacks {
	onDetected: (barcode: string) => void;
	onError?: (message: string) => void;
}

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

const MAX_FRAME_BYTES = 2 * 1024 * 1024;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const FIXED_BRIDGE_PORT = 27129;

function generateToken(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function loadNodeHttp(): MinimalHttpModule | null {
	if (!Platform.isDesktop) {
		return null;
	}
	const win = window as unknown as {
		require?: (id: string) => unknown;
	};
	if (typeof win.require !== 'function') {
		return null;
	}
	try {
		return win.require('http') as MinimalHttpModule;
	} catch {
		return null;
	}
}

export function buildBrowserScannerHtml(
	token: string,
	vaultName?: string,
): string {
	const safeToken = JSON.stringify(token);
	const focusUri = vaultName
		? `obsidian://nutri-focus?vault=${encodeURIComponent(vaultName)}`
		: 'obsidian://nutri-focus';
	const safeFocusUri = JSON.stringify(focusUri);
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Nutri Scanner — Obsidian</title>
<style>
	:root { color-scheme: dark light; }
	* { box-sizing: border-box; }
	body {
		margin: 0;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		background: #141519;
		color: #f2f4f8;
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
	}
	.card {
		width: 100%;
		max-width: 560px;
		background: #1e2028;
		border: 1px solid #303443;
		border-radius: 14px;
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35);
	}
	h1 {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
	}
	.sub {
		margin: 0;
		font-size: 0.88rem;
		color: #a6adbf;
	}
	.viewport {
		position: relative;
		width: 100%;
		aspect-ratio: 16 / 10;
		background: #000;
		border-radius: 10px;
		overflow: hidden;
		border: 1px solid #303443;
	}
	video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}
	.reticle {
		width: 78%;
		height: 44%;
		border: 2px solid #7c6df2;
		border-radius: 8px;
		box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.35);
	}
	.status {
		font-size: 0.9rem;
		text-align: center;
		color: #b7bfcf;
		min-height: 1.3em;
	}
	.status.ok {
		color: #4ade80;
		font-weight: 600;
	}
	.status.err {
		color: #f87171;
	}
	.row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		justify-content: center;
	}
	select, input, button {
		font: inherit;
		border-radius: 8px;
		border: 1px solid #3a3f52;
		background: #272a36;
		color: #f2f4f8;
		padding: 8px 12px;
	}
	select { max-width: 280px; }
	input { flex: 1; min-width: 180px; }
	button { cursor: pointer; }
	a.btn {
		text-decoration: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 8px;
		padding: 8px 14px;
	}
	button.primary, a.btn.primary {
		background: #7c6df2;
		border: 1px solid #7c6df2;
		color: #fff;
		font-weight: 600;
	}
	button:hover, a.btn:hover { filter: brightness(1.08); }
</style>
</head>
<body>
<div class="card">
	<div>
		<h1>Nutri Scanner (Obsidian)</h1>
		<p class="sub">Point your webcam at a product barcode. Once detected, it is sent straight back to Obsidian.</p>
	</div>

	<div class="viewport" id="viewport">
		<video id="video" autoplay playsinline muted></video>
		<div class="overlay"><div class="reticle"></div></div>
	</div>

	<div class="status" id="status">Requesting camera access...</div>

	<div class="row">
		<select id="cameraSelect" hidden></select>
		<button type="button" id="restartBtn">Restart camera</button>
		<a class="btn primary" id="returnBtn" hidden>Return to Obsidian</a>
	</div>

	<form class="row" id="manualForm">
		<input type="text" id="barcodeInput" inputmode="numeric" autocomplete="off" placeholder="Or enter barcode manually..." />
		<button type="submit" class="primary">Send to Obsidian</button>
	</form>
</div>
<script>
(() => {
	const TOKEN = ${safeToken};
	const FOCUS_URI = ${safeFocusUri};
	const video = document.getElementById('video');
	const statusEl = document.getElementById('status');
	const cameraSelect = document.getElementById('cameraSelect');
	const restartBtn = document.getElementById('restartBtn');
	const returnBtn = document.getElementById('returnBtn');
	const manualForm = document.getElementById('manualForm');
	const barcodeInput = document.getElementById('barcodeInput');

	const canvas = document.createElement('canvas');
	let stream = null;
	let timer = null;
	let busy = false;
	let done = false;
	let nativeDetector = null;
	let selectedDeviceId = '';

	function setStatus(text, cls) {
		statusEl.textContent = text;
		statusEl.className = 'status' + (cls ? ' ' + cls : '');
	}

	function stopCamera() {
		if (timer) { clearInterval(timer); timer = null; }
		if (stream) {
			stream.getTracks().forEach((t) => t.stop());
			stream = null;
		}
		video.srcObject = null;
	}

	function finish(barcode) {
		if (done) return;
		done = true;
		stopCamera();
		returnBtn.href = FOCUS_URI;
		returnBtn.hidden = false;
		setStatus('Scanned ' + barcode + '! Returning to Obsidian...', 'ok');
		window.location.href = FOCUS_URI;
		setTimeout(() => { window.close(); }, 2000);
	}

	async function sendBarcode(barcode) {
		const res = await fetch('/barcode?token=' + encodeURIComponent(TOKEN), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ barcode }),
		});
		if (res.ok) {
			finish(barcode);
		}
	}

	async function initNativeDetector() {
		if (!('BarcodeDetector' in window)) return null;
		try {
			const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
			if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
				const supported = await window.BarcodeDetector.getSupportedFormats();
				const usable = formats.filter((f) => supported.includes(f));
				if (!usable.length) return null;
				return new window.BarcodeDetector({ formats: usable });
			}
			return new window.BarcodeDetector({ formats });
		} catch {
			return null;
		}
	}

	async function populateCameras(activeId) {
		if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
		const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
		if (!devices.length) return;
		cameraSelect.innerHTML = '';
		cameraSelect.hidden = false;
		for (const [idx, d] of devices.entries()) {
			const opt = document.createElement('option');
			opt.value = d.deviceId;
			opt.textContent = d.label || ('Camera ' + (idx + 1));
			if (d.deviceId === activeId) opt.selected = true;
			cameraSelect.appendChild(opt);
		}
	}

	async function scanFrame() {
		if (done || busy || !stream || video.readyState < 2 || !video.videoWidth) return;
		busy = true;
		try {
			if (nativeDetector) {
				try {
					const found = await nativeDetector.detect(video);
					const hit = found.find((r) => r.rawValue && r.rawValue.trim().length >= 8);
					if (hit) {
						await sendBarcode(hit.rawValue.trim());
						return;
					}
				} catch {}
			}

			// Fallback: send compact grayscale frame over 127.0.0.1 for ZXing decoding in Obsidian
			const maxW = 720;
			const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
			const w = Math.max(1, Math.round(video.videoWidth * scale));
			const h = Math.max(1, Math.round(video.videoHeight * scale));
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
			}
			const ctx = canvas.getContext('2d', { willReadFrequently: true });
			if (!ctx) return;
			ctx.drawImage(video, 0, 0, w, h);
			const rgba = ctx.getImageData(0, 0, w, h).data;
			const gray = new Uint8Array(w * h);
			for (let i = 0; i < w * h; i++) {
				const o = i * 4;
				gray[i] = (rgba[o] + (rgba[o + 1] << 1) + rgba[o + 2]) >> 2;
			}

			const res = await fetch(
				'/decode?token=' + encodeURIComponent(TOKEN) + '&w=' + w + '&h=' + h,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/octet-stream' },
					body: gray,
				},
			);
			if (res.ok) {
				const data = await res.json();
				if (data && data.barcode) {
					finish(data.barcode);
				}
			}
		} catch {
			// Ignore transient frame errors
		} finally {
			busy = false;
		}
	}

	async function startCamera(deviceId) {
		stopCamera();
		done = false;
		setStatus('Starting camera...', '');
		try {
			const constraints = deviceId
				? { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } }
				: { audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 } } };
			stream = await navigator.mediaDevices.getUserMedia(constraints);
			video.srcObject = stream;
			await video.play();
			const track = stream.getVideoTracks()[0];
			const activeId = (track && track.getSettings().deviceId) || deviceId || '';
			selectedDeviceId = activeId;
			await populateCameras(activeId);
			nativeDetector = await initNativeDetector();
			setStatus('Scanning (' + ((track && track.label) || 'Camera') + ') — hold barcode steady in the frame', '');
			timer = setInterval(scanFrame, 220);
		} catch (err) {
			setStatus('Camera error: ' + (err && err.message ? err.message : String(err)), 'err');
		}
	}

	cameraSelect.addEventListener('change', () => {
		selectedDeviceId = cameraSelect.value;
		startCamera(selectedDeviceId);
	});
	restartBtn.addEventListener('click', () => startCamera(selectedDeviceId));
	manualForm.addEventListener('submit', (e) => {
		e.preventDefault();
		const code = barcodeInput.value.trim();
		if (code) sendBarcode(code);
	});

	window.addEventListener('beforeunload', stopCamera);
	startCamera('');
})();
</script>
</body>
</html>`;
}

/**
 * Desktop-only ephemeral loopback server (127.0.0.1) that opens a local webcam
 * scanner page in the user's system browser (Safari/Chrome), avoiding macOS
 * Obsidian Electron camera entitlement restrictions.
 */
export class BrowserScannerBridge {
	private server: MinimalHttpServer | null = null;
	private idleTimer: number | null = null;
	private shutdownTimer: number | null = null;
	private token = '';
	private vaultName = '';
	private url = '';
	private zxingReader = new MultiFormatOneDReader(ZXING_HINTS);
	private lastCandidate = '';
	private lastCandidateCount = 0;
	private completed = false;

	static isAvailable(): boolean {
		return loadNodeHttp() !== null;
	}

	getUrl(): string {
		return this.url;
	}

	async start(
		callbacks: BrowserBridgeCallbacks,
		vaultName?: string,
	): Promise<string> {
		this.stop();

		const http = loadNodeHttp();
		if (!http) {
			throw new Error('Local browser scanner is only available on desktop.');
		}

		this.token = generateToken();
		this.vaultName = vaultName?.trim() || '';
		this.lastCandidate = '';
		this.lastCandidateCount = 0;
		this.completed = false;

		const server = http.createServer((req, res) => {
			void this.handleRequest(req, res, callbacks);
		});

		const listenOnPort = (port: number): Promise<void> =>
			new Promise<void>((resolve, reject) => {
				server.once('error', reject);
				server.listen(port, '127.0.0.1', () => {
					server.removeListener('error', reject);
					resolve();
				});
			});

		// Prefer a fixed port so the browser keeps a stable origin (127.0.0.1:27129)
		// and remembers both camera access and "Always allow obsidian://".
		try {
			await listenOnPort(FIXED_BRIDGE_PORT);
		} catch (err) {
			const code =
				err && typeof err === 'object' && 'code' in err
					? (err as { code?: unknown }).code
					: undefined;
			if (code === 'EADDRINUSE') {
				await listenOnPort(0);
			} else {
				throw err;
			}
		}

		const address = server.address();
		if (!address || typeof address === 'string') {
			server.close();
			throw new Error('Could not bind local scanner server port.');
		}

		this.server = server;
		this.url = `http://127.0.0.1:${address.port}/?token=${encodeURIComponent(this.token)}`;

		this.idleTimer = window.setTimeout(() => {
			this.stop();
		}, IDLE_TIMEOUT_MS);

		return this.url;
	}

	stop(): void {
		if (this.idleTimer !== null) {
			window.clearTimeout(this.idleTimer);
			this.idleTimer = null;
		}
		if (this.shutdownTimer !== null) {
			window.clearTimeout(this.shutdownTimer);
			this.shutdownTimer = null;
		}
		if (this.server) {
			try {
				this.server.close();
			} catch {
				// Ignore close races
			}
			this.server = null;
		}
		this.url = '';
		this.token = '';
		this.zxingReader.reset();
	}

	private async handleRequest(
		req: MinimalHttpRequest,
		res: MinimalHttpResponse,
		callbacks: BrowserBridgeCallbacks,
	): Promise<void> {
		const rawUrl = req.url ?? '/';
		let parsedUrl: URL;
		try {
			parsedUrl = new URL(rawUrl, 'http://127.0.0.1');
		} catch {
			res.writeHead(400);
			res.end('Bad request');
			return;
		}

		if (parsedUrl.searchParams.get('token') !== this.token) {
			res.writeHead(403);
			res.end('Forbidden');
			return;
		}

		if (req.method === 'GET' && parsedUrl.pathname === '/') {
			res.writeHead(200, {
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'no-store',
			});
			res.end(buildBrowserScannerHtml(this.token, this.vaultName));
			return;
		}

		if (req.method === 'POST' && parsedUrl.pathname === '/barcode') {
			const body = await this.readBody(req, 4096);
			if (!body) {
				res.writeHead(400);
				res.end('Invalid payload');
				return;
			}
			try {
				const text = new TextDecoder().decode(body);
				const parsed = JSON.parse(text) as {
					barcode?: unknown;
				};
				const code =
					typeof parsed.barcode === 'string' ? parsed.barcode.trim() : '';
				if (code.length < 4) {
					res.writeHead(400);
					res.end('Invalid barcode');
					return;
				}
				this.acceptBarcode(code, callbacks);
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ ok: true, barcode: code }));
			} catch {
				res.writeHead(400);
				res.end('Invalid JSON');
			}
			return;
		}

		if (req.method === 'POST' && parsedUrl.pathname === '/decode') {
			const width = Number(parsedUrl.searchParams.get('w'));
			const height = Number(parsedUrl.searchParams.get('h'));
			if (
				!Number.isInteger(width) ||
				!Number.isInteger(height) ||
				width <= 0 ||
				height <= 0 ||
				width * height > MAX_FRAME_BYTES
			) {
				res.writeHead(400);
				res.end('Invalid frame dimensions');
				return;
			}

			const body = await this.readBody(req, MAX_FRAME_BYTES);
			if (!body || body.length < width * height) {
				res.writeHead(400);
				res.end('Incomplete frame');
				return;
			}

			const decoded = this.decodeGrayscale(
				new Uint8ClampedArray(body.buffer, body.byteOffset, width * height),
				width,
				height,
			);

			let confirmed: string | null = null;
			if (decoded) {
				if (decoded === this.lastCandidate) {
					this.lastCandidateCount++;
					if (this.lastCandidateCount >= 2) {
						confirmed = decoded;
						this.acceptBarcode(decoded, callbacks);
					}
				} else {
					this.lastCandidate = decoded;
					this.lastCandidateCount = 1;
				}
			}

			res.writeHead(200, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ barcode: confirmed }));
			return;
		}

		res.writeHead(404);
		res.end('Not found');
	}

	private acceptBarcode(
		barcode: string,
		callbacks: BrowserBridgeCallbacks,
	): void {
		if (this.completed) {
			return;
		}
		this.completed = true;
		callbacks.onDetected(barcode);

		// Give the browser response a moment to flush before shutting down the socket.
		this.shutdownTimer = window.setTimeout(() => {
			this.stop();
		}, 1200);
	}

	private decodeGrayscale(
		grayscale: Uint8ClampedArray,
		width: number,
		height: number,
	): string | null {
		try {
			const luminance = new RGBLuminanceSource(grayscale, width, height);
			const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
			const result = this.zxingReader.decode(bitmap, ZXING_HINTS);
			const text = result.getText().trim();
			return text.length >= 8 ? text : null;
		} catch {
			return null;
		}
	}

	private readBody(
		req: MinimalHttpRequest,
		maxBytes: number,
	): Promise<Uint8Array | null> {
		return new Promise((resolve) => {
			const chunks: Uint8Array[] = [];
			let total = 0;
			let aborted = false;

			req.on('data', (chunk: Uint8Array) => {
				if (aborted) {
					return;
				}
				total += chunk.byteLength;
				if (total > maxBytes) {
					aborted = true;
					resolve(null);
					return;
				}
				chunks.push(chunk);
			});

			req.on('end', () => {
				if (!aborted) {
					const combined = new Uint8Array(total);
					let offset = 0;
					for (const chunk of chunks) {
						combined.set(chunk, offset);
						offset += chunk.byteLength;
					}
					resolve(combined);
				}
			});

			req.on('error', () => {
				if (!aborted) {
					aborted = true;
					resolve(null);
				}
			});
		});
	}
}
