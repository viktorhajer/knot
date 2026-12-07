import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, GLUCOSE_HIGH_THRESHOLD, GLUCOSE_LOW_THRESHOLD } from '../../constant';
import type { BloodGlucoseMeasurement, DiaryEntry, InsulinAdministration, Medicine } from '../../models/daily-record.model';
import { buildDailyLogEntries, describeMeasurement, GLUCOSE_ENTRY_COLOR, INSULIN_AND_MEDICINE_ENTRY_COLOR, sortedMeasurements } from './daily-log';

export interface DailyChartPdfData {
  date: string;
  chartImage: string | null;
  measurements: BloodGlucoseMeasurement[];
  insulinAdministrations: InsulinAdministration[];
  diaryEntries: DiaryEntry[];
  medicines: Medicine[];
}

export function dailyChartDocument(data: DailyChartPdfData): TDocumentDefinitions {
  const numberFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  const measurements = sortedMeasurements(data.measurements);
  const history = buildDailyLogEntries(
    measurements,
    data.diaryEntries,
    data.insulinAdministrations,
    data.medicines,
    numberFormat,
  );

  const content: Content[] = [
    { text: `Vércukorszint alakulása: ${data.date}`, style: 'title' },
  ];
  if (data.chartImage) {
    content.push(
      { image: data.chartImage, fit: [515, 260], margin: [0, 5, 0, 5] },
      { text: [
        { text: '━ Vércukorszint  ', color: GLUCOSE_ENTRY_COLOR },
        { text: '● Inzulin  ', color: '#a64b00' },
        { text: '● Gyógyszer  ', color: INSULIN_AND_MEDICINE_ENTRY_COLOR },
        { text: '● Naplóbejegyzés', color: '#823eab' },
      ], fontSize: 9 },
      { text: 'Az inzulin, a gyógyszer és a naplóbejegyzés pontjai csak az időpontot mutatják.', fontSize: 9, margin: [0, 2, 0, 0] },
      { text: `Sávok (mmol/L): ${numberFormat.format(GLUCOSE_LOW_THRESHOLD)} alatt hipoglikémia veszélye; ${numberFormat.format(GLUCOSE_HIGH_THRESHOLD)}–${numberFormat.format(GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD)} magas; ${numberFormat.format(GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD)} felett veszélyesen magas.`, fontSize: 9, margin: [0, 2, 0, 8] },
    );
  } else {
    content.push({ text: 'Ezen a napon nincs megjeleníthető diagram.', margin: [0, 4, 0, 8] });
  }
  content.push({ text: 'Vércukormérések (mmol/L)', style: 'heading' });
  if (measurements.length) {
    for (const measurement of measurements) {
      content.push({ text: `${measurement.time}  –  ${describeMeasurement(measurement, numberFormat)}`, margin: [0, 0, 0, 3] });
    }
  } else {
    content.push({ text: 'Ezen a napon nincs vércukormérés.' });
  }
  content.push({ text: 'Napló', style: 'heading' });
  if (history.length) {
    for (const entry of history) {
      content.push({ text: `${entry.time}  –  ${entry.description}`, margin: [0, 0, 0, 3], color: entry.color });
    }
  } else {
    content.push({ text: 'Ezen a napon nincs naplóbejegyzés.' });
  }
  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    content,
    styles: {
      title: { fontSize: 18, bold: true, margin: [0, 0, 0, 8] },
      heading: { fontSize: 13, bold: true, margin: [0, 12, 0, 6] },
    },
    defaultStyle: { font: 'Roboto', fontSize: 10 },
  };
}

export async function downloadDailyChartPdf(data: DailyChartPdfData): Promise<void> {
  const [pdfModule, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const pdfMake = pdfModule.default;
  const fonts = fontsModule.default;
  const stream = pdfMake.createPdf(dailyChartDocument(data), undefined, undefined, fonts).getStream();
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
    link.download = `vercukor-${data.date}.pdf`;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
