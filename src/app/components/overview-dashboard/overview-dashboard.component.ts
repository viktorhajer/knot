import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArcElement, BarController, BarElement, CategoryScale, Chart, LineController, LineElement, LinearScale, PieController, PointElement, Tooltip } from 'chart.js';
import { DEFAULT_TIR_LOWER_BOUND, DEFAULT_TIR_UPPER_BOUND } from '../../constant';
import { DailyRecord, SleepQuality } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { sleepQualityForWake, sleepQualityLabel } from '../../models/sleep-quality';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { ComparisonDay, comparisonDays, timeInHours } from '../glucose-compare-dialog/glucose-comparison';
import { TimeInRangeResult, timeInRange } from '../time-in-range-dialog/time-in-range';

Chart.register(LineController, LineElement, LinearScale, CategoryScale, PointElement, PieController, ArcElement, BarController, BarElement, Tooltip);

interface OverviewWarningItem {
  id: string;
  title: string;
  message: string;
}

interface MealPatternPoint {
  title: string;
  average: number | null;
  count: number;
}

interface PostprandialDeltaRow {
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
  count: number;
  stats: VariabilityStats | null;
}

interface DailyTrendSeries {
  label: string;
  unit: string;
  color: string;
  values: Array<number | null>;
}

interface WeeklyTrendPoint {
  label: string;
  average: number | null;
  variability: number | null;
}

@Component({
  selector: 'app-overview-dashboard',
  imports: [FormsModule, GlucoseRiskZonesComponent],
  templateUrl: './overview-dashboard.component.html',
  styleUrl: './overview-dashboard.component.scss',
})
export class OverviewDashboardComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input({ required: true }) records: DailyRecord[] = [];
  @Input() allRecords: DailyRecord[] = [];
  @Input() dateFrom = '';
  @Input() dateTo = '';
  @Input() tirLowerBound = DEFAULT_TIR_LOWER_BOUND;
  @Input() tirUpperBound = DEFAULT_TIR_UPPER_BOUND;
  @Input() warnings: OverviewWarningItem[] = [];

  @ViewChild('compareCanvas') private compareCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('tirCanvas') private tirCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('dailyTrendCanvas') private dailyTrendCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('sleepCorrelationCanvas') private sleepCorrelationCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('weeklyTrendCanvas') private weeklyTrendCanvas?: ElementRef<HTMLCanvasElement>;

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly valueFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  private readonly percentageFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
  private compareChart: Chart<'line', { x: number; y: number }[]> | undefined;
  private tirChart: Chart<'pie', number[]> | undefined;
  private dailyTrendChart: Chart<'line', Array<number | null>, string> | undefined;
  private sleepCorrelationChart: Chart<'bar' | 'line', Array<number | null>, string> | undefined;
  private weeklyTrendChart: Chart<'bar', Array<number | null>, string> | undefined;
  private compareActiveDatasetIndex: number | null = null;
  private dailyTrendActiveDatasetIndex: number | null = null;
  private viewReady = false;

  protected resolvedDateFrom = '';
  protected resolvedDateTo = '';
  protected days: ComparisonDay[] = [];
  protected hasBelowAxisMeasurements = false;
  protected lower: number | null = DEFAULT_TIR_LOWER_BOUND;
  protected upper: number | null = DEFAULT_TIR_UPPER_BOUND;
  protected levels: number[] = [];
  protected mealPatternPoints: MealPatternPoint[] = [];
  protected postprandialRows: PostprandialDeltaRow[] = [];
  protected postprandialAverage: Omit<PostprandialDeltaRow, 'date'> = {
    breakfast: null,
    lunch: null,
    dinner: null,
  };
  protected dailyVariability: DailyVariabilityPoint[] = [];
  protected overallVariability: VariabilityStats | null = null;
  protected dailyTrendDates: string[] = [];
  protected dailyTrendSeries: DailyTrendSeries[] = [];
  protected sleepCorrelationDates: string[] = [];
  protected sleepCorrelationSleepHours: Array<number | null> = [];
  protected sleepCorrelationFastingLevels: Array<number | null> = [];
  protected sleepCorrelationQualities: Array<SleepQuality | null> = [];
  protected weeklyTrendPoints: WeeklyTrendPoint[] = [];
  protected readonly sleepCorrelationFastingColor = '#c62828';

  protected get maxMealPatternAverage(): number {
    const values = this.mealPatternPoints
      .map((point) => point.average)
      .filter((value): value is number => value !== null);
    return values.length ? Math.max(...values) : 0;
  }

  protected get hasMealPatternData(): boolean {
    return this.mealPatternPoints.some((point) => point.count > 0);
  }

  protected get invalidRange(): boolean {
    return this.lower === null || this.upper === null || !Number.isFinite(this.lower) || !Number.isFinite(this.upper) ||
      this.lower < 0 || this.upper < 0 || this.lower > this.upper;
  }

  protected get tirResult(): TimeInRangeResult | null {
    if (this.invalidRange || this.lower === null || this.upper === null) {
      return null;
    }
    return timeInRange(this.levels, this.lower, this.upper);
  }

  protected get hasMeasurements(): boolean {
    return this.levels.length > 0;
  }

  protected get percentage(): string {
    return this.tirResult ? this.percentageFormat.format(this.tirResult.percentage) : '';
  }

  protected get estimatedHbA1c(): number | null {
    if (!this.levels.length) {
      return null;
    }
    const averageMmol = this.levels.reduce((sum, level) => sum + level, 0) / this.levels.length;
    return (averageMmol + 2.59) / 1.59;
  }

  protected get estimatedHbA1cText(): string | null {
    const value = this.estimatedHbA1c;
    return value === null ? null : value.toFixed(1).replace('.', ',');
  }

  protected get intervalDays(): number | null {
    if (!this.resolvedDateFrom || !this.resolvedDateTo) {
      return null;
    }
    const from = this.parseIsoDate(this.resolvedDateFrom);
    const to = this.parseIsoDate(this.resolvedDateTo);
    if (!from || !to) {
      return null;
    }
    const diffMs = to.getTime() - from.getTime();
    if (diffMs < 0) {
      return null;
    }
    return Math.floor(diffMs / 86_400_000) + 1;
  }

  protected get hasDailyTrendData(): boolean {
    return this.dailyTrendSeries.some((series) => series.values.some((value) => value !== null));
  }

  protected get hasSleepCorrelationData(): boolean {
    return this.sleepCorrelationDates.some((_, index) =>
      this.sleepCorrelationSleepHours[index] !== null || this.sleepCorrelationFastingLevels[index] !== null,
    );
  }

  protected get hasWeeklyTrendData(): boolean {
    return this.weeklyTrendPoints.some((point) => point.average !== null || point.variability !== null);
  }

  protected formatSigned(value: number | null): string {
    if (value === null) {
      return '–';
    }
    const rounded = Number(value.toFixed(1));
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded.toFixed(1).replace('.', ',')}`;
  }

  protected activateCompareSeries(index: number | null): void {
    this.compareActiveDatasetIndex = index;
    this.applyCompareHighlight();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tirLowerBound']) {
      this.lower = this.tirLowerBound;
    }
    if (changes['tirUpperBound']) {
      this.upper = this.tirUpperBound;
    }
    this.recomputeData();
    if (!this.viewReady) {
      return;
    }
    this.refreshCompareChart();
    this.refreshTirChart();
    this.refreshDailyTrendChart();
    this.refreshSleepCorrelationChart();
    this.refreshWeeklyTrendChart();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.refreshCompareChart();
    this.refreshTirChart();
    this.refreshDailyTrendChart();
    this.refreshSleepCorrelationChart();
    this.refreshWeeklyTrendChart();
  }

  ngOnDestroy(): void {
    this.compareChart?.destroy();
    this.tirChart?.destroy();
    this.dailyTrendChart?.destroy();
    this.sleepCorrelationChart?.destroy();
    this.weeklyTrendChart?.destroy();
  }

  protected changeBound(bound: 'lower' | 'upper', value: number | null): void {
    if (bound === 'lower') {
      this.lower = value;
    } else {
      this.upper = value;
    }
    this.refreshTirChart();
  }

  private recomputeData(): void {
    const dates = this.records.map((record) => record.date).sort();
    this.resolvedDateFrom = this.dateFrom || dates[0] || '';
    this.resolvedDateTo = this.dateTo || dates[dates.length - 1] || '';
    this.days = comparisonDays(this.records);
    if (this.compareActiveDatasetIndex !== null && this.compareActiveDatasetIndex >= this.days.length) {
      this.compareActiveDatasetIndex = null;
    }
    this.hasBelowAxisMeasurements = this.days.some((day) => day.measurements.some((measurement) => measurement.glucoseLevel < 3));
    this.levels = this.records
      .flatMap((record) => record.bloodGlucoseMeasurements.map((measurement) => Number(measurement.glucoseLevel)))
      .filter((level) => Number.isFinite(level));
    const totals = MEASUREMENT_COLUMNS.map(() => ({ sum: 0, count: 0 }));
    for (const record of this.records) {
      for (const measurement of record.bloodGlucoseMeasurements) {
        const index = measurementColumnIndex(measurement);
        const level = Number(measurement.glucoseLevel);
        if (index >= 0 && Number.isFinite(level)) {
          totals[index].sum += level;
          totals[index].count++;
        }
      }
    }
    this.mealPatternPoints = MEASUREMENT_COLUMNS.map((column, index) => {
      const { sum, count } = totals[index];
      return {
        title: column.title,
        average: count ? sum / count : null,
        count,
      };
    });

    this.postprandialRows = [...this.records]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((record) => ({
        date: record.date,
        breakfast: this.postprandialDelta(record, 'r'),
        lunch: this.postprandialDelta(record, 'e'),
        dinner: this.postprandialDelta(record, 'v'),
      }));

    this.postprandialAverage = {
      breakfast: this.averageNullable(this.postprandialRows.map((row) => row.breakfast)),
      lunch: this.averageNullable(this.postprandialRows.map((row) => row.lunch)),
      dinner: this.averageNullable(this.postprandialRows.map((row) => row.dinner)),
    };

    this.dailyVariability = [...this.records]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((record) => {
        const values = record.bloodGlucoseMeasurements
          .map((measurement) => Number(measurement.glucoseLevel))
          .filter((level) => Number.isFinite(level));
        return {
          date: record.date,
          count: values.length,
          stats: this.variabilityStats(values),
        };
      });

    this.overallVariability = this.variabilityStats(this.levels);

    this.dailyTrendDates = [...this.records]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((record) => record.date);

    const dailyAverage = this.dailyTrendDates.map((date) => {
      const record = this.records.find((item) => item.date === date);
      if (!record) {
        return null;
      }
      const values = record.bloodGlucoseMeasurements
        .map((measurement) => Number(measurement.glucoseLevel))
        .filter((level) => Number.isFinite(level));
      if (!values.length) {
        return null;
      }
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    });

    const dailyVariabilityCv = this.dailyTrendDates.map((date) => {
      const day = this.dailyVariability.find((item) => item.date === date);
      return day?.stats?.cv ?? null;
    });

    const dailyTir = this.dailyTrendDates.map((date) => {
      const record = this.records.find((item) => item.date === date);
      if (!record) {
        return null;
      }
      const values = record.bloodGlucoseMeasurements
        .map((measurement) => Number(measurement.glucoseLevel))
        .filter((level) => Number.isFinite(level));
      if (!values.length) {
        return null;
      }
      const inRange = values.filter((value) => value >= (this.lower ?? 0) && value <= (this.upper ?? 0)).length;
      return (inRange / values.length) * 100;
    });

    const dailyMealJump = this.dailyTrendDates.map((date) => {
      const row = this.postprandialRows.find((item) => item.date === date);
      if (!row) {
        return null;
      }
      return this.averageNullable([row.breakfast, row.lunch, row.dinner]);
    });

    this.dailyTrendSeries = [
      { label: 'Átlag', unit: 'mmol/L', color: '#1a56b8', values: dailyAverage },
      { label: 'Ingadozás', unit: '%', color: '#d97706', values: dailyVariabilityCv },
      { label: 'Időben a célban', unit: '%', color: '#1f9d55', values: dailyTir },
      { label: 'Átlagos étkezési ugrás', unit: 'mmol/L', color: '#7c3aed', values: dailyMealJump },
    ];

    this.weeklyTrendPoints = this.buildWeeklyTrendPoints();

    const sortedRecords = [...this.records].sort((a, b) => a.date.localeCompare(b.date));
    this.sleepCorrelationDates = [];
    this.sleepCorrelationSleepHours = [];
    this.sleepCorrelationFastingLevels = [];
    this.sleepCorrelationQualities = [];
    for (let index = 0; index < sortedRecords.length; index++) {
      const current = sortedRecords[index];
      const previous = index > 0 ? sortedRecords[index - 1] : null;
      this.sleepCorrelationDates.push(current.date);
      this.sleepCorrelationSleepHours.push(this.previousNightSleepHours(previous, current));
      this.sleepCorrelationFastingLevels.push(this.fastingGlucose(current));
      this.sleepCorrelationQualities.push(sleepQualityForWake(current.sleep));
    }
  }

  private postprandialDelta(record: DailyRecord, meal: 'r' | 'e' | 'v'): number | null {
    const pre = this.mealAverage(record, meal, 'AC');
    const post = this.mealAverage(record, meal, 'PC');
    if (pre === null || post === null) {
      return null;
    }
    return post - pre;
  }

  private mealAverage(record: DailyRecord, meal: 'r' | 'e' | 'v', relation: 'AC' | 'PC'): number | null {
    const values = record.bloodGlucoseMeasurements
      .filter((measurement) =>
        measurement.meal === meal &&
        measurement.mealRelation === relation,
      )
      .map((measurement) => Number(measurement.glucoseLevel))
      .filter((level) => Number.isFinite(level));
    if (!values.length) {
      return null;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  private fastingGlucose(record: DailyRecord): number | null {
    const values = record.bloodGlucoseMeasurements
      .filter((measurement) =>
        measurement.meal === 'r' &&
        measurement.mealRelation === 'AC',
      )
      .map((measurement) => Number(measurement.glucoseLevel))
      .filter((level) => Number.isFinite(level));
    if (!values.length) {
      return null;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  private previousNightSleepHours(previousRecord: DailyRecord | null, currentRecord: DailyRecord): number | null {
    const bedTime = previousRecord?.sleep?.bedTime ?? null;
    const wakeUpTime = currentRecord.sleep?.wakeUpTime ?? null;
    if (!bedTime || !wakeUpTime) {
      return null;
    }
    const bedMinutes = this.parsedMinutesFromTime(bedTime);
    const wakeMinutes = this.parsedMinutesFromTime(wakeUpTime);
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

  private parsedMinutesFromTime(value: string): number | null {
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

  private averageNullable(values: Array<number | null>): number | null {
    const filtered = values.filter((value): value is number => value !== null);
    if (!filtered.length) {
      return null;
    }
    return filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
  }

  private variabilityStats(values: number[]): VariabilityStats | null {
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

  protected activateDailyTrendSeries(index: number | null): void {
    this.dailyTrendActiveDatasetIndex = index;
    this.applyDailyTrendHighlight();
  }

  private applyDailyTrendHighlight(): void {
    if (!this.dailyTrendChart) {
      return;
    }
    this.dailyTrendChart.data.datasets.forEach((dataset, index) => {
      const base = this.dailyTrendSeries[index]?.color ?? '#1a56b8';
      const dimmed = this.dailyTrendActiveDatasetIndex !== null && this.dailyTrendActiveDatasetIndex !== index;
      const color = dimmed ? this.withAlpha(base, 0.22) : base;
      dataset.borderColor = color;
      dataset.backgroundColor = color;
      dataset.pointBackgroundColor = color;
      dataset.pointBorderColor = color;
      dataset.pointRadius = this.dailyTrendActiveDatasetIndex === index ? 4 : 2.5;
      dataset.pointHoverRadius = this.dailyTrendActiveDatasetIndex === index ? 5 : 3.5;
      dataset.borderWidth = this.dailyTrendActiveDatasetIndex === index ? 2.6 : 2;
    });
    this.dailyTrendChart.update('none');
  }

  private withAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) {
      return hex;
    }
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  private parseIsoDate(value: string): Date | null {
    const parts = value.split('-');
    if (parts.length !== 3) {
      return null;
    }
    const [yearText, monthText, dayText] = parts;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
      return null;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return null;
    }
    return date;
  }

  private buildWeeklyTrendPoints(): WeeklyTrendPoint[] {
    const sourceRecords = this.allRecords.length ? this.allRecords : this.records;
    const anchorDateText = sourceRecords
      .map((record) => record.date)
      .sort()
      .at(-1) ?? '';
    const anchorDate = this.parseIsoDate(anchorDateText);
    if (!anchorDate) {
      return [];
    }

    const weekStart = this.isoWeekStart(anchorDate);
    const weekKeys: Array<{ key: string; label: string }> = [];
    for (let offset = 7; offset >= 0; offset--) {
      const currentWeekDate = this.addUtcDays(weekStart, -offset * 7);
      const week = this.isoWeekInfo(currentWeekDate);
      weekKeys.push({
        key: `${week.year}-${week.number}`,
        label: `${week.number}. hét`,
      });
    }

    const levelsByWeek = new Map<string, number[]>();
    for (const record of sourceRecords) {
      const date = this.parseIsoDate(record.date);
      if (!date) {
        continue;
      }
      const week = this.isoWeekInfo(date);
      const key = `${week.year}-${week.number}`;
      const bucket = levelsByWeek.get(key) ?? [];
      for (const measurement of record.bloodGlucoseMeasurements) {
        const level = Number(measurement.glucoseLevel);
        if (Number.isFinite(level)) {
          bucket.push(level);
        }
      }
      levelsByWeek.set(key, bucket);
    }

    return weekKeys.map(({ key, label }) => {
      const levels = levelsByWeek.get(key) ?? [];
      const stats = this.variabilityStats(levels);
      return {
        label,
        average: levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : null,
        variability: stats?.cv ?? null,
      };
    });
  }

  private isoWeekStart(date: Date): Date {
    const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = utcDate.getUTCDay() || 7;
    utcDate.setUTCDate(utcDate.getUTCDate() - day + 1);
    return utcDate;
  }

  private addUtcDays(date: Date, days: number): Date {
    const next = new Date(date.getTime());
    next.setUTCDate(next.getUTCDate() + days);
    return next;
  }

  private isoWeekInfo(date: Date): { year: number; number: number } {
    const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = utcDate.getUTCDay() || 7;
    utcDate.setUTCDate(utcDate.getUTCDate() + 4 - day);
    const year = utcDate.getUTCFullYear();
    const yearStart = new Date(Date.UTC(year, 0, 1));
    const dayDiff = Math.floor((utcDate.getTime() - yearStart.getTime()) / 86_400_000);
    const number = Math.ceil((dayDiff + 1) / 7);
    return { year, number };
  }

  private refreshDailyTrendChart(): void {
    this.dailyTrendChart?.destroy();
    this.dailyTrendChart = undefined;
    if (!this.dailyTrendCanvas || !this.dailyTrendDates.length || !this.hasDailyTrendData) {
      return;
    }

    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const labelPlugin = {
      id: 'active-line-values',
      afterDatasetsDraw: (chart: Chart<'line', Array<number | null>, string>) => {
        if (this.dailyTrendActiveDatasetIndex === null) {
          return;
        }
        const dataset = chart.data.datasets[this.dailyTrendActiveDatasetIndex];
        if (!dataset) {
          return;
        }
        const meta = chart.getDatasetMeta(this.dailyTrendActiveDatasetIndex);
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = String(dataset.borderColor);
        ctx.font = '12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (let i = 0; i < meta.data.length; i++) {
          const value = dataset.data[i];
          if (value === null || value === undefined) {
            continue;
          }
          const point = meta.data[i];
          const text = `${Number(value).toFixed(1).replace('.', ',')}${this.dailyTrendSeries[this.dailyTrendActiveDatasetIndex].unit === '%' ? '%' : ''}`;
          ctx.fillText(text, point.x, point.y - 7);
        }
        ctx.restore();
      },
    };

    this.dailyTrendChart = new Chart(this.dailyTrendCanvas.nativeElement, {
      type: 'line',
      data: {
        labels: this.dailyTrendDates,
        datasets: this.dailyTrendSeries.map((series) => ({
          label: `${series.label} (${series.unit})`,
          data: series.values,
          borderColor: series.color,
          backgroundColor: series.color,
          pointBackgroundColor: series.color,
          pointBorderColor: series.color,
          spanGaps: true,
          tension: 0.25,
          pointRadius: 2.5,
          pointHoverRadius: 3.5,
          borderWidth: 2,
        })),
      },
      plugins: [labelPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => {
                const unit = this.dailyTrendSeries[context.datasetIndex].unit;
                return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(1).replace('.', ',')}${unit === '%' ? '%' : ` ${unit}`}`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
          y: {
            ticks: { display: false },
            grid: { color: gridColor },
          },
        },
      },
    });

    this.applyDailyTrendHighlight();
  }

  private refreshSleepCorrelationChart(): void {
    this.sleepCorrelationChart?.destroy();
    this.sleepCorrelationChart = undefined;
    if (!this.sleepCorrelationCanvas || !this.sleepCorrelationDates.length || !this.hasSleepCorrelationData) {
      return;
    }

    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const sleepBarColors = this.sleepCorrelationQualities.map((quality) => this.sleepBarColor(quality, colors));

    this.sleepCorrelationChart = new Chart(this.sleepCorrelationCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: this.sleepCorrelationDates,
        datasets: [
          {
            type: 'line',
            label: 'Éhgyomri vércukor (mmol/L)',
            data: this.sleepCorrelationFastingLevels,
            yAxisID: 'yGlucose',
            borderColor: this.sleepCorrelationFastingColor,
            backgroundColor: this.sleepCorrelationFastingColor,
            pointBackgroundColor: this.sleepCorrelationFastingColor,
            pointBorderColor: this.sleepCorrelationFastingColor,
            pointRadius: 3,
            pointHoverRadius: 4.5,
            borderWidth: 2.2,
            tension: 0.25,
            spanGaps: true,
            order: 0,
          },
          {
            type: 'bar',
            label: 'Előző éjszaka alvásideje (óra)',
            data: this.sleepCorrelationSleepHours,
            yAxisID: 'ySleep',
            backgroundColor: sleepBarColors,
            borderColor: sleepBarColors,
            borderWidth: 1.2,
            borderRadius: 4,
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => {
                if (context.parsed.y === null || context.parsed.y === undefined) {
                  return `${context.dataset.label}: –`;
                }
                if (context.dataset.yAxisID === 'ySleep') {
                  const quality = this.sleepCorrelationQualities[context.dataIndex];
                  const qualityText = quality ? `, ${sleepQualityLabel(quality)}` : '';
                  return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(1).replace('.', ',')} óra${qualityText}`;
                }
                return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(1).replace('.', ',')} mmol/L`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
          yGlucose: {
            type: 'linear',
            position: 'left',
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Éhgyomri vércukor (mmol/L)', color: textColor },
          },
          ySleep: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Alvásidő (óra)', color: textColor },
          },
        },
      },
    });
  }

  private refreshWeeklyTrendChart(): void {
    this.weeklyTrendChart?.destroy();
    this.weeklyTrendChart = undefined;
    if (!this.weeklyTrendCanvas || !this.weeklyTrendPoints.length || !this.hasWeeklyTrendData) {
      return;
    }

    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const averageColor = colors.getPropertyValue('--color-chart-medicine').trim() || '#6fb7bd';
    const variabilityColor = colors.getPropertyValue('--color-chart-sleep-correlation-medium').trim() || '#9cc4f7';

    this.weeklyTrendChart = new Chart(this.weeklyTrendCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: this.weeklyTrendPoints.map((point) => point.label),
        datasets: [
          {
            label: 'Átlag vércukorszint (mmol/L)',
            data: this.weeklyTrendPoints.map((point) => point.average),
            yAxisID: 'yAverage',
            backgroundColor: averageColor,
            borderColor: averageColor,
            borderWidth: 1.2,
            borderRadius: 4,
          },
          {
            label: 'Ingadozás (CV %)',
            data: this.weeklyTrendPoints.map((point) => point.variability),
            yAxisID: 'yVariability',
            backgroundColor: variabilityColor,
            borderColor: variabilityColor,
            borderWidth: 1.2,
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => {
                if (context.parsed.y === null || context.parsed.y === undefined) {
                  return `${context.dataset.label}: –`;
                }
                if (context.dataset.yAxisID === 'yVariability') {
                  return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(1).replace('.', ',')}%`;
                }
                return `${context.dataset.label}: ${Number(context.parsed.y).toFixed(1).replace('.', ',')} mmol/L`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
          yAverage: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Átlag (mmol/L)', color: textColor },
          },
          yVariability: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Ingadozás (CV %)', color: textColor },
          },
        },
      },
    });
  }

  private sleepBarColor(quality: SleepQuality | null, colors: CSSStyleDeclaration): string {
    if (quality === 'low') {
      return colors.getPropertyValue('--color-chart-sleep-correlation-low').trim() || '#d7e8ff';
    }
    if (quality === 'high') {
      return colors.getPropertyValue('--color-chart-sleep-correlation-high').trim() || '#4a90e2';
    }
    return colors.getPropertyValue('--color-chart-sleep-correlation-medium').trim() || '#9cc4f7';
  }

  private refreshCompareChart(): void {
    this.compareChart?.destroy();
    this.compareChart = undefined;
    if (!this.days.length || !this.compareCanvas) {
      return;
    }
    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const compareLabelPlugin = {
      id: 'active-day-values',
      afterDatasetsDraw: (chart: Chart<'line', { x: number; y: number }[]>) => {
        if (this.compareActiveDatasetIndex === null) {
          return;
        }
        const dataset = chart.data.datasets[this.compareActiveDatasetIndex];
        if (!dataset) {
          return;
        }
        const meta = chart.getDatasetMeta(this.compareActiveDatasetIndex);
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = String(dataset.borderColor);
        ctx.font = '12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (let i = 0; i < meta.data.length; i++) {
          const point = meta.data[i];
          const value = dataset.data[i]?.y;
          if (value === undefined || value === null || !Number.isFinite(value)) {
            continue;
          }
          const text = `${Number(value).toFixed(1).replace('.', ',')}`;
          ctx.fillText(text, point.x, point.y - 7);
        }
        ctx.restore();
      },
    };

    this.compareChart = new Chart(this.compareCanvas.nativeElement, {
      type: 'line',
      data: {
        datasets: this.days.map((day) => ({
          label: day.date,
          data: day.measurements.map((measurement) => ({
            x: timeInHours(measurement.time),
            y: measurement.glucoseLevel,
          })),
          borderColor: day.color,
          backgroundColor: day.color,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2,
          tension: 0,
        })),
      },
      plugins: [createGlucoseRiskZones(colors), compareLabelPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const day = this.days[items[0].datasetIndex];
                return `${day.date} ${day.measurements[items[0].dataIndex].time}`;
              },
              label: (item) => `${this.valueFormat.format(this.days[item.datasetIndex].measurements[item.dataIndex].glucoseLevel)} mmol/L`,
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            max: 24,
            ticks: { stepSize: 2, color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Időpont (óra)', color: textColor },
          },
          y: {
            ...glucoseAxisBounds(this.days.flatMap((day) => day.measurements)),
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Vércukorszint (mmol/L)', color: textColor },
          },
        },
      },
    });
    this.applyCompareHighlight();
  }

  private applyCompareHighlight(): void {
    if (!this.compareChart) {
      return;
    }
    this.compareChart.data.datasets.forEach((dataset, index) => {
      const base = this.days[index]?.color ?? '#1a56b8';
      const dimmed = this.compareActiveDatasetIndex !== null && this.compareActiveDatasetIndex !== index;
      const color = dimmed ? this.withAlpha(base, 0.22) : base;
      dataset.borderColor = color;
      dataset.backgroundColor = color;
      dataset.pointBackgroundColor = color;
      dataset.pointBorderColor = color;
      dataset.pointRadius = this.compareActiveDatasetIndex === index ? 4.5 : 4;
      dataset.pointHoverRadius = this.compareActiveDatasetIndex === index ? 6.5 : 6;
      dataset.borderWidth = this.compareActiveDatasetIndex === index ? 2.6 : 2;
    });
    this.compareChart.update('none');
  }

  private refreshTirChart(): void {
    const result = this.tirResult;
    if (!result || !this.tirCanvas) {
      this.tirChart?.destroy();
      this.tirChart = undefined;
      return;
    }

    if (this.tirChart) {
      this.tirChart.data.datasets[0].data = [result.inRange, result.total - result.inRange];
      this.tirChart.update();
      return;
    }

    const colors = getComputedStyle(this.host.nativeElement);
    this.tirChart = new Chart(this.tirCanvas.nativeElement, {
      type: 'pie',
      data: {
        labels: ['Céltartományban', 'Céltartományon kívül'],
        datasets: [{
          data: [result.inRange, result.total - result.inRange],
          backgroundColor: [
            colors.getPropertyValue('--color-chart-medicine').trim(),
            colors.getPropertyValue('--color-chart-grid').trim(),
          ],
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
      },
    });
  }
}
