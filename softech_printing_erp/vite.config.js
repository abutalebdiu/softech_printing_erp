import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import laravel from 'laravel-vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync, mkdirSync } from 'node:fs';

// The scanner's text reading loads its worker and WebAssembly core from this site, never a CDN. They are copied from
// the installed packages, so their versions always match; only the three LSTM cores a browser can ask for are needed.
function ocrEngine() {
    return {
        name: 'ocr-engine',
        buildStart() {
            mkdirSync('public/ocr/engine', { recursive: true });
            copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/engine/worker.min.js');
            copyFileSync('node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt', 'public/ocr/engine/worker.min.js.LICENSE.txt');
            for (const core of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
                const file = `tesseract-core-${core}.wasm.js`;
                copyFileSync(`node_modules/tesseract.js-core/${file}`, `public/ocr/engine/${file}`);
            }
        },
    };
}

// The passport photo tool's background removal loads MediaPipe's WebAssembly from this site. The library also reports
// usage to a Google address; the build swaps that address for an empty `data:` one, so nothing leaves the browser.
function segmentationEngine() {
    const usageReport = 'https://odml.pa.googleapis.com/v1/log';

    return {
        name: 'segmentation-engine',
        buildStart() {
            mkdirSync('public/segmentation/engine', { recursive: true });
            for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
                copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `public/segmentation/engine/${file}`);
            }
        },
        transform(code, id) {
            if (!id.includes('@mediapipe/tasks-vision/vision_bundle')) return null;
            if (!code.includes(usageReport)) this.error('The MediaPipe usage report address was not found; check the new version.');

            return { code: code.replaceAll(usageReport, 'data:,'), map: null };
        },
    };
}

export default defineConfig({
    // Served unbundled by the dev server so that the transform above also applies there.
    optimizeDeps: { exclude: ['@mediapipe/tasks-vision'] },
    plugins: [
        ocrEngine(),
        segmentationEngine(),
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.tsx', 'resources/js/site.ts'],
            refresh: true,
        }),
        tailwindcss(),
        react(),
    ],
    server: {
        watch: {
            ignored: ['**/storage/framework/views/**'],
        },
    },
});
