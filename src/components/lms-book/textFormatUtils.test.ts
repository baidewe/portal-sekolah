import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultObject } from './types';
import {
  TEXT_STYLE_PRESETS,
  applyInlineTextFormat,
  duplicateInteractiveObject,
  shiftObjectLayer,
} from './textFormatUtils';

test('applyInlineTextFormat wraps selected text in bold/italic and inserts placeholder on empty selection', () => {
  const boldSel = applyInlineTextFormat('Hukum Newton kedua', 6, 12, 'bold');
  assert.equal(boldSel.nextText, 'Hukum **Newton** kedua');

  const italicEmpty = applyInlineTextFormat('Nama ilmiah: ', 13, 13, 'italic');
  assert.equal(italicEmpty.nextText, 'Nama ilmiah: *teks miring*');
});

test('applyInlineTextFormat formats multiline selections into bullets or numbered lists cleanly', () => {
  const src = 'Langkah pertama\nLangkah kedua';
  const bulleted = applyInlineTextFormat(src, 0, src.length, 'bullet');
  assert.equal(bulleted.nextText, '• Langkah pertama\n• Langkah kedua');

  const numbered = applyInlineTextFormat(bulleted.nextText, 0, bulleted.nextText.length, 'numbered');
  assert.equal(numbered.nextText, '1. Langkah pertama\n2. Langkah kedua');
});

test('duplicateInteractiveObject creates a distinct unlocked clone offset inside canvas bounds', () => {
  const orig = createDefaultObject('text', { x: 80, y: 85, width: 18, height: 14, locked: true, zIndex: 12 });
  const copy = duplicateInteractiveObject(orig, 15);
  assert.notEqual(copy.id, orig.id);
  assert.equal(copy.locked, false);
  assert.equal(copy.zIndex, 16);
  assert.ok(copy.x + copy.width <= 100);
  assert.ok(copy.y + copy.height <= 100);
  assert.notEqual(copy.data, orig.data);
});

test('shiftObjectLayer swaps zIndex forward and backward deterministically', () => {
  const a = createDefaultObject('text', { id: 'a', zIndex: 10 });
  const b = createDefaultObject('image', { id: 'b', zIndex: 11 });
  const c = createDefaultObject('button', { id: 'c', zIndex: 12 });

  const forwardA = shiftObjectLayer([a, b, c], 'a', 'forward');
  const zMapF = Object.fromEntries(forwardA.map((o) => [o.id, o.zIndex]));
  assert.ok(zMapF.b < zMapF.a && zMapF.a < zMapF.c);

  const backC = shiftObjectLayer(forwardA, 'c', 'backward');
  const zMapB = Object.fromEntries(backC.map((o) => [o.id, o.zIndex]));
  assert.ok(zMapB.c < zMapB.a);
});

test('TEXT_STYLE_PRESETS includes transparent borderless and heading styles for PDF overlays', () => {
  const transparent = TEXT_STYLE_PRESETS.find((p) => p.id === 'transparent');
  const heading = TEXT_STYLE_PRESETS.find((p) => p.id === 'heading');
  assert.equal(transparent?.data.bgTransparent, true);
  assert.equal(transparent?.data.borderStyle, 'none');
  assert.ok((heading?.data.fontSize || 0) >= 20);
});
