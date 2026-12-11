import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { DailyRecord } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { sleepQualityForWake, sleepQualityLabel } from '../../models/sleep-quality';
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
  includeMealPattern: boolean;
  includePostprandial: boolean;
  includeVariability: boolean;
  includeSleepCorrelation: boolean;
  includeDetailedLog: boolean;
  includeAverages: boolean;
  comparisonChartImage: string | null;
  timeInRangeChartImage: string | null;
  timeInRangeSummary: TimeInRangeSummary | null;
}

interface MealPatternPoint {
  title: string;
  average: number | null;
}

interface PostprandialRow {
  date: string;
  breakfast: number | null;
  lunch: number | null;
  dinner: number | null;
}

interface VariabilityStats {
  mean: number;
  sd: number;
  cv: number;
}

interface DailyVariabilityPoint {
  date: string;
  stats: VariabilityStats | null;
}

interface SleepCorrelationRow {
  date: string;
  fasting: number | null;
  quality: string | null;
  sleepHours: number | null;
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
      { text: 'Vércukor-görbék', style: 'heading' },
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
    const tirSection: Content[] = [
      { text: 'Cél tartományban eltöltött idő diagram (TIR)', style: 'heading' },
    ];
    if (data.timeInRangeSummary) {
      tirSection.push({
        text: `Céltartomány: ${numberFormat.format(data.timeInRangeSummary.lower)}–${numberFormat.format(data.timeInRangeSummary.upper)} mmol/L; ${data.timeInRangeSummary.inRange} / ${data.timeInRangeSummary.total} mérés (${averageFormat.format(data.timeInRangeSummary.percentage)}%)`,
        margin: [0, 0, 0, 4],
      });
    }
    if (data.timeInRangeChartImage) {
      tirSection.push({
        image: data.timeInRangeChartImage,
        fit: [220, 220],
        alignment: 'center',
        margin: [0, 0, 0, 8],
      });
    } else {
      tirSection.push({
        text: 'A kiválasztott időszakban nincs vércukormérés.',
        margin: [0, 0, 0, 8],
      });
    }
    content.push({
      unbreakable: true,
      stack: tirSection,
    });
  }

  if (data.includeMealPattern) {
    const mealPattern = buildMealPattern(sortedRecords);
    const maxAverage = mealPattern
      .map((point) => point.average)
      .filter((value): value is number => value !== null)
      .reduce((max, value) => (value > max ? value : max), 0);
    const trackWidth = 240;
    const trackHeight = 8;
    const mealPatternRows: Content[] = mealPattern.map((point) => {
      const ratio = point.average === null || maxAverage <= 0 ? 0 : point.average / maxAverage;
      const fillWidth = Math.max(0, Math.min(trackWidth, trackWidth * ratio));
      return {
        columns: [
          { width: 130, text: point.title, color: '#35527c', fontSize: 9 },
          {
            width: trackWidth,
            canvas: [
              { type: 'rect', x: 0, y: 1, w: trackWidth, h: trackHeight, r: 4, color: '#e8eef8' },
              { type: 'rect', x: 0, y: 1, w: fillWidth, h: trackHeight, r: 4, color: '#2f72d6' },
            ],
          },
          {
            width: 95,
            text: point.average === null ? '–' : `${averageFormat.format(point.average)} mmol/L`,
            color: '#2f72d6',
            fontSize: 9,
            alignment: 'right',
          },
        ],
        columnGap: 10,
        margin: [0, 0, 0, 6],
      };
    });
    content.push({
      unbreakable: true,
      stack: [
        { text: 'Napszakos mintázat', style: 'heading' },
        {
          text: 'Az értékek napszakonként mutatják az átlagolt vércukorszintet. Így gyorsan látszik, melyik étkezés környékén tér el leginkább a mintázat.',
          margin: [0, 0, 0, 6],
        },
        ...mealPatternRows,
      ],
      margin: [0, 0, 0, 6],
    });
  }

  if (data.includePostprandial) {
    const postprandialRows = buildPostprandialRows(sortedRecords);
    const postprandialAverage = {
      breakfast: averageNullable(postprandialRows.map((row) => row.breakfast)),
      lunch: averageNullable(postprandialRows.map((row) => row.lunch)),
      dinner: averageNullable(postprandialRows.map((row) => row.dinner)),
    };
    const postprandialTable: string[][] = [
      ['Nap', 'Reggeli', 'Ebéd', 'Vacsora'],
      ...postprandialRows.map((row) => [
        row.date,
        formatSigned(row.breakfast, averageFormat),
        formatSigned(row.lunch, averageFormat),
        formatSigned(row.dinner, averageFormat),
      ]),
      [
        'Átlag',
        formatSigned(postprandialAverage.breakfast, averageFormat),
        formatSigned(postprandialAverage.lunch, averageFormat),
        formatSigned(postprandialAverage.dinner, averageFormat),
      ],
    ];
    content.push({
      unbreakable: true,
      stack: [
        { text: 'Étkezési ugrás', style: 'heading' },
        {
          text: 'Ez a mutató azt jelzi, átlagosan mennyit emelkedik a vércukor étkezés után. A magasabb ugrások tartósan erősebb étkezés utáni kilengésre utalhatnak.',
          margin: [0, 0, 0, 6],
        },
        {
          table: {
            headerRows: 1,
            widths: [74, '*', '*', '*'],
            body: postprandialTable,
          },
          margin: [0, 0, 0, 6],
          fontSize: 9,
        },
      ],
    });
  }

  if (data.includeVariability) {
    const dailyVariability = buildDailyVariability(sortedRecords);
    const allValues = sortedRecords
      .flatMap((record) => record.bloodGlucoseMeasurements)
      .map((measurement) => Number(measurement.glucoseLevel))
      .filter((level) => Number.isFinite(level));
    const overallVariability = variabilityStats(allValues);

    const variabilityTable: string[][] = [
      ['Nap', 'Érték'],
      ...dailyVariability.map((day) => [
        day.date,
        day.stats
          ? `CV: ${averageFormat.format(day.stats.cv)}% • SD: ${averageFormat.format(day.stats.sd)}`
          : 'Nincs elég mérés',
      ]),
    ];

    const variabilityStack: Content[] = [{ text: 'Ingadozás', style: 'heading' }];
    if (overallVariability) {
      variabilityStack.push({
        text: `Összesített CV: ${averageFormat.format(overallVariability.cv)}% (SD: ${averageFormat.format(overallVariability.sd)} mmol/L)`,
        margin: [0, 0, 0, 6],
      });
    } else {
      variabilityStack.push({
        text: 'A megadott dátumtartományban nincs elég mérés a variabilitás számításához.',
        margin: [0, 0, 0, 6],
      });
    }
    variabilityStack.push({
      table: {
        headerRows: 1,
        widths: [74, '*'],
        body: variabilityTable,
      },
      margin: [0, 0, 0, 6],
      fontSize: 9,
    });
    variabilityStack.push({
      text: 'A variabilitás az ingadozás mértékét mutatja. A CV ideálisan 36% alatt marad; magasabb értéknél nagyobb a vércukor „hullámvasút” kockázata.',
    });

    content.push({
      unbreakable: true,
      stack: variabilityStack,
    });
  }

  if (data.includeSleepCorrelation) {
    const sleepRows = buildSleepCorrelationRows(sortedRecords);
    const hasSleepData = sleepRows.some((row) => row.fasting !== null || row.quality !== null || row.sleepHours !== null);
    const sleepSection: Content[] = [{ text: 'Alvás és reggeli éhgyomri mintázat', style: 'heading' }];
    if (hasSleepData) {
      sleepSection.push({
        table: {
          headerRows: 1,
          widths: [74, '*', '*', '*'],
          body: [
            ['Nap', 'Éhgyomri vércukor (mmol/L)', 'Alvás minőség', 'Előző éjszaka alvásideje (óra)'],
            ...sleepRows.map((row) => [
              row.date,
              row.fasting === null ? '–' : averageFormat.format(row.fasting),
              row.quality ?? '–',
              row.sleepHours === null ? '–' : averageFormat.format(row.sleepHours),
            ]),
          ],
        },
        margin: [0, 0, 0, 6],
        fontSize: 9,
      });
    } else {
      sleepSection.push({
        text: 'A megadott dátumtartományban nincs elég adat az alvás és éhgyomri vércukor együtt vizsgálatához.',
        margin: [0, 0, 0, 6],
      });
    }
    sleepSection.push({
      text: 'Kombinált mintázat, amely a reggeli éhgyomri vércukrot az előző éjszaka alvásidejével mutatja napokra bontva.',
    });
    content.push({
      unbreakable: true,
      stack: sleepSection,
    });
  }

  if (data.includeDetailedLog) {
    const grouped = new Map<string, DailyRecord[]>();
    for (const record of sortedRecords) {
      grouped.set(record.date, [...(grouped.get(record.date) ?? []), record]);
    }
    const dayBlocks: Content[] = [];
    for (const [date, records] of grouped.entries()) {
      const measurements = records.flatMap((record) => record.bloodGlucoseMeasurements);
      const diaryEntries = records.flatMap((record) => record.diaryEntries);
      const insulin = records.flatMap((record) => record.insulinAdministrations);
      const medicines = records.flatMap((record) => record.medicines);
      const entries = [
        ...buildDailyLogEntries(
          measurements,
          diaryEntries,
          insulin,
          medicines,
          numberFormat,
        ),
        ...buildSleepLogEntries(records),
      ].sort((a, b) => minutesFromTime(a.time) - minutesFromTime(b.time));
      if (!entries.length) {
        dayBlocks.push({
          unbreakable: true,
          stack: [
            { text: date, style: 'subheading' },
            { text: 'Ezen a napon nincs naplóbejegyzés.', margin: [0, 0, 0, 6] },
          ],
        });
        continue;
      }
      const dayStack: Content[] = [{ text: date, style: 'subheading' }];
      for (const entry of entries) {
        dayStack.push({
          text: `${entry.time}  –  ${entry.description}`,
          color: entry.color,
          margin: [0, 0, 0, 3],
        });
      }
      dayStack.push({ text: '' });
      dayBlocks.push({
        unbreakable: true,
        stack: dayStack,
      });
    }

    const columnBlocks: Content[] = [];
    for (let i = 0; i < dayBlocks.length; i += 2) {
      columnBlocks.push({
        columns: [
          { width: '*', stack: [dayBlocks[i]] },
          { width: '*', stack: dayBlocks[i + 1] ? [dayBlocks[i + 1]] : [{ text: '' }] },
        ],
        columnGap: 20,
      });
    }

    if (columnBlocks.length) {
      content.push({
        unbreakable: true,
        stack: [
          { text: 'Részletes napló', style: 'heading' },
          columnBlocks[0],
        ],
      });
      content.push(...columnBlocks.slice(1));
    } else {
      content.push({
        unbreakable: true,
        stack: [
          { text: 'Részletes napló', style: 'heading' },
          { text: 'A kiválasztott időszakban nincs naplóbejegyzés.', margin: [0, 0, 0, 6] },
        ],
      });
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

function buildMealPattern(records: DailyRecord[]): MealPatternPoint[] {
  const totals = MEASUREMENT_COLUMNS.map(() => ({ sum: 0, count: 0 }));
  for (const record of records) {
    for (const measurement of record.bloodGlucoseMeasurements) {
      const index = measurementColumnIndex(measurement);
      if (index < 0) continue;
      totals[index].sum += measurement.glucoseLevel;
      totals[index].count++;
    }
  }
  return MEASUREMENT_COLUMNS.map((column, index) => {
    const { sum, count } = totals[index];
    return {
      title: column.title,
      average: count ? sum / count : null,
    };
  });
}

function buildPostprandialRows(records: DailyRecord[]): PostprandialRow[] {
  return records.map((record) => ({
    date: record.date,
    breakfast: postprandialDelta(record, 'r'),
    lunch: postprandialDelta(record, 'e'),
    dinner: postprandialDelta(record, 'v'),
  }));
}

function postprandialDelta(record: DailyRecord, meal: 'r' | 'e' | 'v'): number | null {
  const pre = mealAverage(record, meal, 'AC');
  const post = mealAverage(record, meal, 'PC');
  if (pre === null || post === null) {
    return null;
  }
  return post - pre;
}

function mealAverage(record: DailyRecord, meal: 'r' | 'e' | 'v', relation: 'AC' | 'PC'): number | null {
  const values = record.bloodGlucoseMeasurements
    .filter((measurement) =>
      measurement.meal === meal &&
      measurement.mealRelation === relation)
    .map((measurement) => Number(measurement.glucoseLevel))
    .filter((level) => Number.isFinite(level));
  if (!values.length) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function averageNullable(values: Array<number | null>): number | null {
  const filtered = values.filter((value): value is number => value !== null);
  if (!filtered.length) {
    return null;
  }
  return filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
}

function formatSigned(
  value: number | null,
  averageFormat: Intl.NumberFormat,
): string {
  if (value === null) {
    return '–';
  }
  const rounded = Number(value.toFixed(1));
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${averageFormat.format(rounded)}`;
}

function variabilityStats(values: number[]): VariabilityStats | null {
  if (!values.length) {
    return null;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / values.length;
  const sd = Math.sqrt(variance);
  return {
    mean,
    sd,
    cv: mean === 0 ? 0 : (sd / Math.abs(mean)) * 100,
  };
}

function buildDailyVariability(records: DailyRecord[]): DailyVariabilityPoint[] {
  return records.map((record) => {
    const values = record.bloodGlucoseMeasurements
      .map((measurement) => Number(measurement.glucoseLevel))
      .filter((level) => Number.isFinite(level));
    return {
      date: record.date,
      stats: variabilityStats(values),
    };
  });
}

function buildSleepCorrelationRows(records: DailyRecord[]): SleepCorrelationRow[] {
  return records.map((record, index) => {
    const previousRecord = index > 0 ? records[index - 1] : null;
    return {
      date: record.date,
      fasting: fastingGlucose(record),
      quality: sleepQualityForWake(record.sleep) ? sleepQualityLabel(record.sleep?.quality) : null,
      sleepHours: previousNightSleepHours(previousRecord, record),
    };
  });
}

function fastingGlucose(record: DailyRecord): number | null {
  const values = record.bloodGlucoseMeasurements
    .filter((measurement) =>
      measurement.meal === 'r' &&
      measurement.mealRelation === 'AC')
    .map((measurement) => Number(measurement.glucoseLevel))
    .filter((level) => Number.isFinite(level));
  if (!values.length) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function previousNightSleepHours(previousRecord: DailyRecord | null, currentRecord: DailyRecord): number | null {
  const bedTime = previousRecord?.sleep?.bedTime ?? null;
  const wakeUpTime = currentRecord.sleep?.wakeUpTime ?? null;
  if (!bedTime || !wakeUpTime) {
    return null;
  }
  const bedMinutes = parsedMinutesFromTime(bedTime);
  const wakeMinutes = parsedMinutesFromTime(wakeUpTime);
  if (bedMinutes === null || wakeMinutes === null) {
    return null;
  }
  const rawDuration = wakeMinutes - bedMinutes;
  const durationMinutes = rawDuration <= 0 ? rawDuration + 1440 : rawDuration;
  if (durationMinutes <= 0 || durationMinutes > 1440) {
    return null;
  }
  return durationMinutes / 60;
}

function parsedMinutesFromTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

function buildSleepLogEntries(records: DailyRecord[]): Array<{ time: string; description: string; color: string }> {
  const entries: Array<{ time: string; description: string; color: string }> = [];
  for (const record of records) {
    if (!record.sleep) {
      continue;
    }
    if (record.sleep.wakeUpTime) {
      entries.push({
        time: record.sleep.wakeUpTime,
        description: `Ébredés (${sleepQualityLabel(record.sleep?.quality)})`,
        color: '#475569',
      });
    }
    if (record.sleep.bedTime) {
      entries.push({ time: record.sleep.bedTime, description: 'Lefekvés', color: '#475569' });
    }
  }
  return entries;
}

function minutesFromTime(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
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
