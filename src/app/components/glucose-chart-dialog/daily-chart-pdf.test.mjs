import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('./daily-chart-pdf.ts', import.meta.url))],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  write: false,
});
const { dailyChartDocument } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

const measurement = (time, meal, mealRelation, glucoseLevel) => ({ time, meal, mealRelation, glucoseLevel });
const emptyData = {
  date: '2026-03-01',
  chartImage: null,
  measurements: [],
  insulinAdministrations: [],
  meals: [],
  medicines: [],
};

test('includes all measurements and chronological history, including unclassified values', () => {
  const doc = dailyChartDocument({
    ...emptyData,
    measurements: [measurement('12:00', '?', '', 8), measurement('8:00', 'r', 'AC', 5.5)],
    meals: [{ time: '10:00', description: 'Őszibarack', carbohydrates: 20 }],
    insulinAdministrations: [{ time: '7:00' }],
    medicines: [{ time: '11:00', description: 'Gyógyszer' }],
  });
  const texts = doc.content.map((item) => item.text).filter((text) => typeof text === 'string');
  assert.ok(texts.some((text) => text.includes('8:00') && text.includes('5,5') && text.includes('Éhgyomri')));
  assert.ok(texts.some((text) => text.includes('12:00') && text.includes('Nem besorolható')));
  assert.ok(texts.findIndex((text) => text.includes('Inzulin beadása')) < texts.findIndex((text) => text.includes('Őszibarack')));
  assert.ok(texts.findIndex((text) => text.includes('Őszibarack')) < texts.findIndex((text) => text.includes('Gyógyszer:')));
  assert.ok(texts.some((text) => text.includes('20 g szénhidrát')));
  const coloredHistory = doc.content
    .filter((item) => typeof item.text === 'string' && item.text.includes(' – '))
    .map((item) => ({ text: item.text, color: item.color ?? null }));
  assert.ok(coloredHistory.some((entry) => entry.text.includes('Vércukormérés: 5,5 mmol/L') && entry.color === '#1b668f'));
  assert.ok(coloredHistory.some((entry) => entry.text.includes('Inzulin beadása') && entry.color === '#0b8548'));
  assert.ok(coloredHistory.some((entry) => entry.text.includes('Gyógyszer: Gyógyszer') && entry.color === '#0b8548'));
});

test('creates a multipage PDF with unicode text and an image', async () => {
  const pdfMake = require('pdfmake/build/pdfmake');
  const fonts = require('pdfmake/build/vfs_fonts');
  const chartImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWJiYGBgAAAAAP//XRcpzQAAAAZJREFUAwAADwADJDd96QAAAABJRU5ErkJggg==';
  const doc = dailyChartDocument({
    ...emptyData,
    chartImage,
    meals: Array.from({ length: 200 }, (_, index) => ({ time: '12:00', description: `Étel ${index}` })),
  });
  assert.ok(doc.content.some((item) => item.image === chartImage));
  const buffer = await new Promise((resolve) => pdfMake.createPdf(doc, undefined, undefined, fonts).getBuffer(resolve));
  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
  assert.ok((buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length > 1);
});

test('identifies days with no chart or measurements', () => {
  const doc = dailyChartDocument(emptyData);
  const texts = doc.content.map((item) => item.text).filter((text) => typeof text === 'string');
  assert.ok(texts.some((text) => text.includes('nincs megjeleníthető diagram')));
  assert.ok(texts.some((text) => text.includes('nincs vércukormérés')));
  assert.ok(texts.some((text) => text.includes('nincs naplóbejegyzés')));
});
