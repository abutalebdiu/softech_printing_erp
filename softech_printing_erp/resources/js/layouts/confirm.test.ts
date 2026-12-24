import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { answerQuestion, askConfirm, currentQuestion, subscribeQuestions } from './confirm.ts';

test('a question stays on screen until it is answered and resolves with the answer', async () => {
    assert.equal(currentQuestion(), null);
    const first = askConfirm('Archive this supplier?', { danger: true });
    const shown = currentQuestion();
    assert.equal(shown?.message, 'Archive this supplier?');
    assert.equal(shown?.danger, true);
    assert.equal(currentQuestion(), shown, 'the same object until it changes, for useSyncExternalStore');
    answerQuestion(true);
    assert.equal(await first, true);
    assert.equal(currentQuestion(), null);
});

test('questions asked while one is open wait their turn, in order', async () => {
    const first = askConfirm('one');
    const second = askConfirm('two');
    assert.equal(currentQuestion()?.message, 'one');
    assert.equal(currentQuestion()?.danger, false);
    answerQuestion(false);
    assert.equal(await first, false);
    assert.equal(currentQuestion()?.message, 'two');
    answerQuestion(true);
    assert.equal(await second, true);
    answerQuestion(true);
    assert.equal(currentQuestion(), null);
});

test('listeners hear about every change and can stop listening', async () => {
    let heard = 0;
    const stop = subscribeQuestions(() => heard++);
    const pending = askConfirm('x');
    answerQuestion(true);
    await pending;
    assert.equal(heard, 2);
    stop();
    const later = askConfirm('y');
    answerQuestion(true);
    await later;
    assert.equal(heard, 2);
});

test('no page uses the browser confirm box any more', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const offenders: string[] = [];
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !/\.(tsx?|jsx?)$/.test(entry.name) || entry.name.endsWith('.test.ts')) continue;
        const file = join(entry.parentPath, entry.name);
        if (/\b(?:window\.)?confirm\(/.test(readFileSync(file, 'utf8').replace(/askConfirm\(/g, ''))) offenders.push(file);
    }
    assert.deepEqual(offenders, []);
});
