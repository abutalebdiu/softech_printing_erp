import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ocrLanguages, ocrPaths } from './ocr.ts';

test('OCR files are addressed under the given base, including a subdirectory', () => {
    assert.deepEqual(ocrPaths('http://localhost/shop/public/ocr/'), {
        workerPath: 'http://localhost/shop/public/ocr/engine/worker.min.js',
        corePath: 'http://localhost/shop/public/ocr/engine',
        langPath: 'http://localhost/shop/public/ocr/lang',
    });
});

test('every offered language has its data in the repository', () => {
    for (const code of Object.values(ocrLanguages).flatMap((value) => value.split('+'))) {
        assert.ok(existsSync(fileURLToPath(new URL(`../../../public/ocr/lang/${code}.traineddata.gz`, import.meta.url))), code);
    }
});
