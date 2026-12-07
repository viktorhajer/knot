import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: [fileURLToPath(new URL('./report-pdf.ts', import.meta.url))],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  write: false,
});
const { reportDocument } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const require = createRequire(import.meta.url);

const measurement = (time, meal, mealRelation, glucoseLevel) => ({ time, meal, mealRelation, glucoseLevel });
const record = (date, bloodGlucoseMeasurements, diaryEntries = [], insulinAdministrations = [], medicines = []) => ({
  date,
  bloodGlucoseMeasurements,
  diaryEntries,
  insulinAdministrations,
  medicines,
});

test('orders sections based on selected options and includes average row only when enabled', () => {
  const doc = reportDocument({
    dateFrom: '2026-03-01',
    dateTo: '2026-03-03',
    records: [
      record('2026-03-01', [measurement('08:00', 'r', 'AC', 5), measurement('09:00', 'r', 'PC', 7)]),
      record('2026-03-02', [measurement('08:00', 'r', 'AC', 9)]),
    ],
    includeComparisonChart: true,
    includeTimeInRangeChart: true,
    includeDetailedLog: true,
    includeAverages: true,
    comparisonChartImage: 'data:image/png;base64,AA==',
    timeInRangeChartImage: 'data:image/png;base64,AA==',
    timeInRangeSummary: { lower: 3.9, upper: 7.8, inRange: 2, total: 3, percentage: 66.6667 },
  });
  const texts = doc.content.map((item) => item.text).filter((text) => typeof text === 'string');
  const compareIndex = texts.findIndex((text) => text.includes('Összehasonlító diagram'));
  const tableIndex = texts.findIndex((text) => text.includes('Táblázat (egyszerűsített nézet)'));
  const tirIndex = texts.findIndex((text) => text.includes('Cél tartományban eltöltött idő diagram'));
  const diaryIndex = texts.findIndex((text) => text.includes('Napló (napokra bontva)'));
  assert.ok(compareIndex >= 0 && compareIndex < tableIndex);
  assert.ok(tableIndex < tirIndex);
  assert.ok(tirIndex < diaryIndex);
  const chart = doc.content.find((item) => item.columns);
  assert.ok(chart.columns[0].stack[0].image);
  assert.deepEqual(chart.columns[1].stack.map((item) => item.color), ['#9c1616', '#169c3d']);
  const table = doc.content.find((item) => item.table);
  assert.ok(table);
  const rows = table.table.body;
  assert.equal(rows.at(-1)[0].text, 'Átlag (mmol/L)');
  assert.equal(rows.at(-1)[1], '7');
  assert.equal(rows.at(-1)[2], '7');
});

test('renders distinct legend colors to the right of the chart', async () => {
  const records = Array.from({ length: 80 }, (_, index) =>
    record(new Date(Date.UTC(2026, 2, 1 + index)).toISOString().slice(0, 10), [measurement('08:00', 'r', 'AC', 5)]),
  );
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWJiYGBgAAAAAP//XRcpzQAAAAZJREFUAwAADwADJDd96QAAAABJRU5ErkJggg==';
  const doc = reportDocument({
    dateFrom: records[0].date, dateTo: records.at(-1).date, records,
    includeComparisonChart: true, includeTimeInRangeChart: false,
    includeDetailedLog: false, includeAverages: false,
    comparisonChartImage: image, timeInRangeChartImage: null, timeInRangeSummary: null,
  });
  const chart = doc.content.find((item) => item.columns);
  assert.equal(chart.columns.length, 2);
  assert.equal(chart.columns[0].stack[0].image, image);
  const legend = chart.columns[1].stack;
  assert.equal(legend.length, 80);
  assert.deepEqual(legend.map((item) => item.text), records.map((item) => `■ ${item.date}`));
  assert.ok(legend.every((item) => /^#[0-9a-f]{6}$/.test(item.color)));
  const pdfMake = require('pdfmake/build/pdfmake');
  const fonts = require('pdfmake/build/vfs_fonts');
  const buffer = await new Promise((resolve) => pdfMake.createPdf(doc, undefined, undefined, fonts).getBuffer(resolve));
  const pdf = buffer.toString('latin1');
  const streams = [...pdf.matchAll(/\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/g)]
    .map((match) => inflateSync(buffer.subarray(match.index + match[0].length, match.index + match[0].length + Number(match[1]))).toString('latin1'))
    .join('\n');
  const colorCommands = streams.match(/[^\n]* scn/g) ?? [];
  assert.ok(colorCommands.includes(`${156 / 255} ${22 / 255} ${22 / 255} scn`), 'first legend color is missing');
  assert.ok(colorCommands.includes(`${22 / 255} ${156 / 255} ${61 / 255} scn`), 'second legend color is missing');
  for (const item of legend) {
    const rgb = item.color.match(/[0-9a-f]{2}/g).map((channel) => parseInt(channel, 16) / 255);
    assert.ok(colorCommands.includes(`${rgb.join(' ')} scn`), `legend color ${item.color} is missing`);
  }
});

test('builds compact table cells and skips optional sections when disabled', () => {
  const doc = reportDocument({
    dateFrom: '2026-03-01',
    dateTo: '2026-03-01',
    records: [record('2026-03-01', [measurement('08:00', 'r', 'AC', 5), measurement('08:30', 'r', 'AC', 6)])],
    includeComparisonChart: false,
    includeTimeInRangeChart: false,
    includeDetailedLog: false,
    includeAverages: false,
    comparisonChartImage: null,
    timeInRangeChartImage: null,
    timeInRangeSummary: null,
  });
  const texts = doc.content.map((item) => item.text).filter((text) => typeof text === 'string');
  assert.ok(!texts.some((text) => text.includes('Összehasonlító diagram')));
  assert.ok(!texts.some((text) => text.includes('Cél tartományban eltöltött idő diagram')));
  assert.ok(!texts.some((text) => text.includes('Napló (napokra bontva)')));
  const table = doc.content.find((item) => item.table);
  const row = table.table.body[1];
  assert.equal(row[1], '5 (08:00)\n6 (08:30)');
});

test('includes daily log entries with measurement and insulin/medicine colors', () => {
  const doc = reportDocument({
    dateFrom: '2026-03-01',
    dateTo: '2026-03-01',
    records: [
      record('2026-03-01', [measurement('08:00', 'r', 'AC', 5)], [{ time: '10:00', description: 'Reggeli' }], [{ time: '07:00' }], [{ time: '11:00', description: 'Metformin' }]),
    ],
    includeComparisonChart: false,
    includeTimeInRangeChart: false,
    includeDetailedLog: true,
    includeAverages: false,
    comparisonChartImage: null,
    timeInRangeChartImage: null,
    timeInRangeSummary: null,
  });
  const colored = doc.content.filter((item) => typeof item.text === 'string' && item.text.includes(' – '));
  assert.ok(colored.some((item) => item.text.includes('Vércukormérés') && item.color === '#1b668f'));
  assert.ok(colored.some((item) => item.text.includes('Inzulin beadása') && item.color === '#0b8548'));
  assert.ok(colored.some((item) => item.text.includes('Gyógyszer: Metformin') && item.color === '#0b8548'));
});
