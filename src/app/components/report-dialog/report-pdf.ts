import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { DailyRecord } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { buildDailyLogEntries, sortedMeasurements } from '../glucose-chart-dialog/daily-log';
import { comparisonDays } from '../glucose-compare-dialog/glucose-comparison';

export interface TimeInRangeSummary {
  lower: number;
  upper: number;
  inRange: number;
  total: number;
  percentage: number;
}

export interface ReportPdfData {
  dateFrom: string;
  dateTo: string;
  records: DailyRecord[];
  includeComparisonChart: boolean;
  includeTimeInRangeChart: boolean;
  includeDetailedLog: boolean;
  includeAverages: boolean;
  comparisonChartImage: string | null;
  timeInRangeChartImage: string | null;
  timeInRangeSummary: TimeInRangeSummary | null;
}

export function reportDocument(data: ReportPdfData): TDocumentDefinitions {
  const numberFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  const averageFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
  const sortedRecords = [...data.records].sort((a, b) => a.date.localeCompare(b.date));
  const comparisonSeries = comparisonDays(sortedRecords);
  const content: Content[] = [
    { text: `Report készítése: ${data.dateFrom} – ${data.dateTo}`, style: 'title' },
  ];

  if (data.includeComparisonChart && data.comparisonChartImage) {
    content.push(
      { text: 'Összehasonlító diagram', style: 'heading' },
      {
        columns: [
          { width: '*', stack: [{ image: data.comparisonChartImage, fit: [640, 280] }] },
          {
            width: 110,
            stack: comparisonSeries.map((series) => ({
              text: `■ ${series.date}`,
              color: series.color,
              fontSize: 9,
              margin: [0, 0, 0, 4],
            })),
          },
        ],
        columnGap: 10,
        margin: [0, 0, 0, 8],
      },
    );
  }

  content.push({ text: 'Táblázat (egyszerűsített nézet)', style: 'heading' });
  const tableBody: (string | { text: string; bold: true })[][] = [
    ['Dátum', ...MEASUREMENT_COLUMNS.map((column) => column.title)],
  ];
  const totals = MEASUREMENT_COLUMNS.map(() => ({ sum: 0, count: 0 }));
  for (const record of sortedRecords) {
    const measurementsByColumn = MEASUREMENT_COLUMNS.map(() => [] as string[]);
    for (const measurement of sortedMeasurements(record.bloodGlucoseMeasurements)) {
      const index = measurementColumnIndex(measurement);
      if (index < 0) continue;
      measurementsByColumn[index].push(
        `${numberFormat.format(measurement.glucoseLevel)} (${measurement.time})`,
      );
      totals[index].sum += measurement.glucoseLevel;
      totals[index].count++;
    }
    tableBody.push([
      record.date,
      ...measurementsByColumn.map((values) => (values.length ? values.join('\n') : '–')),
    ]);
  }
  if (data.includeAverages) {
    tableBody.push([
      { text: 'Átlag (mmol/L)', bold: true },
      ...totals.map(({ sum, count }) => (count ? averageFormat.format(sum / count) : '–')),
    ]);
  }
  content.push({
    table: {
      headerRows: 1,
      widths: [74, ...MEASUREMENT_COLUMNS.map(() => '*')],
      body: tableBody,
    },
    margin: [0, 0, 0, 6],
    fontSize: 9,
  });

  if (data.includeTimeInRangeChart) {
    content.push({ text: 'Cél tartományban eltöltött idő diagram (TIR)', style: 'heading' });
    if (data.timeInRangeSummary) {
      content.push({
        text: `Céltartomány: ${numberFormat.format(data.timeInRangeSummary.lower)}–${numberFormat.format(data.timeInRangeSummary.upper)} mmol/L; ${data.timeInRangeSummary.inRange} / ${data.timeInRangeSummary.total} mérés (${averageFormat.format(data.timeInRangeSummary.percentage)}%)`,
        margin: [0, 0, 0, 4],
      });
    }
    if (data.timeInRangeChartImage) {
      content.push({
        image: data.timeInRangeChartImage,
        fit: [220, 220],
        alignment: 'center',
        margin: [0, 0, 0, 8],
      });
    } else {
      content.push({
        text: 'A kiválasztott időszakban nincs vércukormérés.',
        margin: [0, 0, 0, 8],
      });
    }
  }

  if (data.includeDetailedLog) {
    const grouped = new Map<string, DailyRecord[]>();
    for (const record of sortedRecords) {
      grouped.set(record.date, [...(grouped.get(record.date) ?? []), record]);
    }
    content.push({ text: 'Napló (napokra bontva)', style: 'heading' });
    for (const [date, records] of grouped.entries()) {
      const measurements = records.flatMap((record) => record.bloodGlucoseMeasurements);
      const diaryEntries = records.flatMap((record) => record.diaryEntries);
      const insulin = records.flatMap((record) => record.insulinAdministrations);
      const medicines = records.flatMap((record) => record.medicines);
      const entries = buildDailyLogEntries(
        measurements,
        diaryEntries,
        insulin,
        medicines,
        numberFormat,
      );
      content.push({ text: date, style: 'subheading' });
      if (!entries.length) {
        content.push({ text: 'Ezen a napon nincs naplóbejegyzés.', margin: [0, 0, 0, 6] });
        continue;
      }
      for (const entry of entries) {
        content.push({
          text: `${entry.time}  –  ${entry.description}`,
          color: entry.color,
          margin: [0, 0, 0, 3],
        });
      }
      content.push({ text: '' });
    }
  }

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [40, 35, 40, 35],
    content,
    styles: {
      title: { fontSize: 18, bold: true, margin: [0, 0, 0, 10] },
      heading: { fontSize: 13, bold: true, margin: [0, 10, 0, 6] },
      subheading: { fontSize: 11, bold: true, margin: [0, 8, 0, 4] },
    },
    defaultStyle: { font: 'Roboto', fontSize: 10 },
  };
}

export async function downloadReportPdf(data: ReportPdfData): Promise<void> {
  const [pdfModule, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const pdfMake = pdfModule.default;
  const fonts = fontsModule.default;
  const stream = pdfMake.createPdf(reportDocument(data), undefined, undefined, fonts).getStream();
  const blob = await new Promise<Blob>((resolve, reject) => {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    stream.on('data', (chunk: Uint8Array) => chunks.push(new Uint8Array(chunk)));
    stream.on('error', reject);
    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
    stream.end();
  });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = `report-${data.dateFrom}-${data.dateTo}.pdf`;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
