import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArcElement, BarController, BarElement, CategoryScale, Chart, LineController, LineElement, LinearScale, PieController, PointElement, Tooltip } from 'chart.js';
import { DEFAULT_TIR_LOWER_BOUND, DEFAULT_TIR_UPPER_BOUND } from '../../constant';
import { ACTIVITY_DIARY_ENTRY_TYPE, DailyRecord, SleepQuality } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { sleepQualityForWake, sleepQualityLabel } from '../../models/sleep-quality';
import { ESTIMATED_HBA1C_TARGET_DAYS, estimateHbA1cFromRecentRecords } from '../estimated-hba1c/estimated-hba1c';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { ComparisonDay, comparisonDays, timeInHours } from '../glucose-compare-dialog/glucose-comparison';
import { TimeInRangeResult, timeInRange } from '../time-in-range-dialog/time-in-range';
import { DEFAULT_OVERVIEW_MODULES, OverviewModules } from '../../models/overview-modules.model';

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

type PostprandialMeal = 'r' | 'e' | 'v';

interface TopMealSpikeEntry {
  id: string;
  date: string;
  foodLabel: string;
  jump: number;
  postLevel: number;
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

type WeeklyTrendMetricKey = 'average' | 'variability' | 'timeInRange' | 'mealJump';

interface DailyTrendSeries {
  key: WeeklyTrendMetricKey;
  label: string;
  unit: '%' | 'mmol/L';
  color: string;
  values: Array<number | null>;
}

interface WeeklyTrendPoint {
  label: string;
  average: number | null;
  variability: number | null;
  timeInRange: number | null;
  mealJump: number | null;
}

interface WeeklyTrendMetric {
  key: WeeklyTrendMetricKey;
  label: string;
  unit: '%' | 'mmol/L';
  color: string;
}

const DAILY_TREND_COLORS = {
  average: '#1a56b8',
  variability: '#d97706',
  timeInRange: '#1f9d55',
  mealJump: '#7c3aed',
} as const;

const WEEKLY_TREND_METRICS: WeeklyTrendMetric[] = [
  { key: 'average', label: 'Átlag', unit: 'mmol/L', color: DAILY_TREND_COLORS.average },
  { key: 'variability', label: 'Ingadozás', unit: '%', color: DAILY_TREND_COLORS.variability },
  { key: 'timeInRange', label: 'Időben a célban', unit: '%', color: DAILY_TREND_COLORS.timeInRange },
  { key: 'mealJump', label: 'Átlagos étkezési ugrás', unit: 'mmol/L', color: DAILY_TREND_COLORS.mealJump },
];

const WEEKLY_TREND_WEEK_MIN = 1;
const WEEKLY_TREND_WEEK_MAX = 10;
const WEEKLY_TREND_WEEK_DEFAULT = 2;
const POSTPRANDIAL_MEALS: PostprandialMeal[] = ['r', 'e', 'v'];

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
  @Input() visibleModules: OverviewModules = DEFAULT_OVERVIEW_MODULES;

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
  private dailyTrendActiveMetricKey: WeeklyTrendMetricKey | null = null;
  private viewReady = false;
  private deferredRefreshTimeoutId: ReturnType<typeof setTimeout> | null = null;

  protected resolvedDateFrom = '';
  protected resolvedDateTo = '';
  protected days: ComparisonDay[] = [];
  protected hasBelowAxisMeasurements = false;
  protected lower: number | null = DEFAULT_TIR_LOWER_BOUND;
  protected upper: number | null = DEFAULT_TIR_UPPER_BOUND;
  protected levels: number[] = [];
  protected mealPatternPoints: MealPatternPoint[] = [];
  protected postprandialRows: PostprandialDeltaRow[] = [];
  protected topMealSpikes: TopMealSpikeEntry[] = [];
  protected postprandialAverage: Omit<PostprandialDeltaRow, 'date'> = {
    breakfast: null,
    lunch: null,
    dinner: null,
  };
  protected dailyVariability: DailyVariabilityPoint[] = [];
  protected overallVariability: VariabilityStats | null = null;
  protected dailyTrendDates: string[] = [];
  protected dailyTrendSeries: DailyTrendSeries[] = [];
  protected readonly dailyTrendMetrics = WEEKLY_TREND_METRICS;
  protected dailyTrendMetricEnabled: Record<WeeklyTrendMetricKey, boolean> = {
    average: true,
    variability: false,
    timeInRange: false,
    mealJump: false,
  };
  protected sleepCorrelationDates: string[] = [];
  protected sleepCorrelationSleepHours: Array<number | null> = [];
  protected sleepCorrelationFastingLevels: Array<number | null> = [];
  protected sleepCorrelationQualities: Array<SleepQuality | null> = [];
  protected weeklyTrendPoints: WeeklyTrendPoint[] = [];
  protected weeklyTrendWeekCount = WEEKLY_TREND_WEEK_DEFAULT;
  protected readonly weeklyTrendWeekCountOptions = Array.from(
    { length: WEEKLY_TREND_WEEK_MAX - WEEKLY_TREND_WEEK_MIN + 1 },
    (_, index) => WEEKLY_TREND_WEEK_MIN + index,
  );
  protected readonly weeklyTrendMetrics = WEEKLY_TREND_METRICS;
  protected weeklyTrendMetricEnabled: Record<WeeklyTrendMetricKey, boolean> = {
    average: true,
    variability: false,
    timeInRange: false,
    mealJump: false,
  };
  protected estimatedHbA1cConsideredDays: number | null = null;
  protected readonly estimatedHbA1cTargetDays = ESTIMATED_HBA1C_TARGET_DAYS;
  protected readonly sleepCorrelationFastingColor = '#c62828';
  private estimatedHbA1cValue: number | null = null;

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
    return this.estimatedHbA1cValue;
  }

  protected get estimatedHbA1cText(): string | null {
    const value = this.estimatedHbA1c;
    return value === null ? null : value.toFixed(1).replace('.', ',');
  }

  protected get hasDailyTrendSourceData(): boolean {
    return this.dailyTrendSeries.some((series) => series.values.some((value) => value !== null));
  }

  protected get hasDailyTrendData(): boolean {
    return this.selectedDailyTrendSeries.some((series) => series.values.some((value) => value !== null));
  }

  protected get hasDailyTrendMetricSelected(): boolean {
    return this.dailyTrendMetrics.some((metric) => this.dailyTrendMetricEnabled[metric.key]);
  }

  protected get hasSleepCorrelationData(): boolean {
    return this.sleepCorrelationDates.some((_, index) =>
      this.sleepCorrelationSleepHours[index] !== null || this.sleepCorrelationFastingLevels[index] !== null,
    );
  }

  protected get hasWeeklyTrendData(): boolean {
    return this.weeklyTrendPoints.length > 0;
  }

  protected get hasWeeklyTrendMetricSelected(): boolean {
    return this.weeklyTrendMetrics.some((metric) => this.weeklyTrendMetricEnabled[metric.key]);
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
    this.refreshAllCharts();
    this.scheduleDeferredRefresh();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.refreshAllCharts();
  }

  ngOnDestroy(): void {
    if (this.deferredRefreshTimeoutId !== null) {
      clearTimeout(this.deferredRefreshTimeoutId);
      this.deferredRefreshTimeoutId = null;
    }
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
    this.recomputeData();
    this.refreshTirChart();
    this.refreshDailyTrendChart();
    this.refreshWeeklyTrendChart();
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
    const estimatedHbA1cSummary = estimateHbA1cFromRecentRecords(
      this.allRecords.length ? this.allRecords : this.records,
    );
    this.estimatedHbA1cValue = estimatedHbA1cSummary.value;
    this.estimatedHbA1cConsideredDays = estimatedHbA1cSummary.consideredDays;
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

    this.topMealSpikes = [...this.records]
      .sort((a, b) => a.date.localeCompare(b.date))
      .flatMap((record) =>
        POSTPRANDIAL_MEALS
          .map((meal) => this.topMealSpikeEntry(record, meal))
          .filter((entry): entry is TopMealSpikeEntry => entry !== null),
      )
      .sort((a, b) => b.jump - a.jump || b.postLevel - a.postLevel || b.date.localeCompare(a.date))
      .slice(0, 5);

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
      { key: 'average', label: 'Átlag', unit: 'mmol/L', color: DAILY_TREND_COLORS.average, values: dailyAverage },
      { key: 'variability', label: 'Ingadozás', unit: '%', color: DAILY_TREND_COLORS.variability, values: dailyVariabilityCv },
      { key: 'timeInRange', label: 'Időben a célban', unit: '%', color: DAILY_TREND_COLORS.timeInRange, values: dailyTir },
      { key: 'mealJump', label: 'Átlagos étkezési ugrás', unit: 'mmol/L', color: DAILY_TREND_COLORS.mealJump, values: dailyMealJump },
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

  private topMealSpikeEntry(record: DailyRecord, meal: PostprandialMeal): TopMealSpikeEntry | null {
    const pre = this.mealAverage(record, meal, 'AC');
    const post = this.mealAverage(record, meal, 'PC');
    if (pre === null || post === null) {
      return null;
    }
    const postMealMinute = this.mealAverageMinute(record, meal, 'PC');
    const jump = post - pre;
    if (!Number.isFinite(jump) || jump <= 0) {
      return null;
    }
    return {
      id: `${record.date}-${meal}`,
      date: record.date,
      foodLabel: this.precedingMealDiaryDescription(record, postMealMinute),
      jump,
      postLevel: post,
    };
  }

  private postprandialDelta(record: DailyRecord, meal: PostprandialMeal): number | null {
    const pre = this.mealAverage(record, meal, 'AC');
    const post = this.mealAverage(record, meal, 'PC');
    if (pre === null || post === null) {
      return null;
    }
    return post - pre;
  }

  private mealAverage(record: DailyRecord, meal: PostprandialMeal, relation: 'AC' | 'PC'): number | null {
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

  private mealAverageMinute(record: DailyRecord, meal: PostprandialMeal, relation: 'AC' | 'PC'): number | null {
    const minutes = record.bloodGlucoseMeasurements
      .filter((measurement) =>
        measurement.meal === meal &&
        measurement.mealRelation === relation,
      )
      .map((measurement) => this.parsedMinutesFromTime(measurement.time))
      .filter((minute): minute is number => minute !== null);
    if (!minutes.length) {
      return null;
    }
    return minutes.reduce((sum, minute) => sum + minute, 0) / minutes.length;
  }

  private precedingMealDiaryDescription(record: DailyRecord, referenceMinute: number | null): string {
    const mealEntries = record.diaryEntries
      .filter((entry) => entry.type !== ACTIVITY_DIARY_ENTRY_TYPE && entry.description.trim().length > 0)
      .map((entry) => ({
        timeLabel: entry.time.trim(),
        description: entry.description.trim(),
        minute: this.parsedMinutesFromTime(entry.time),
      }))
      .filter((entry): entry is { timeLabel: string; description: string; minute: number } => entry.minute !== null);
    if (!mealEntries.length || referenceMinute === null) {
      return 'Nincs rögzítve';
    }

    const preceding = mealEntries
      .filter((entry) => entry.minute <= referenceMinute)
      .sort((a, b) => b.minute - a.minute)[0];

    if (!preceding) {
      return 'Nincs rögzítve';
    }

    return `${preceding.timeLabel} – ${preceding.description}`;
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

  protected activateDailyTrendSeries(metricKey: WeeklyTrendMetricKey | null): void {
    this.dailyTrendActiveMetricKey = metricKey;
    this.applyDailyTrendHighlight();
  }

  protected setDailyTrendMetricEnabled(metricKey: WeeklyTrendMetricKey, enabled: boolean): void {
    this.dailyTrendMetricEnabled = {
      ...this.dailyTrendMetricEnabled,
      [metricKey]: enabled,
    };
    if (!enabled && this.dailyTrendActiveMetricKey === metricKey) {
      this.dailyTrendActiveMetricKey = null;
    }
    this.refreshDailyTrendChart();
  }

  protected setWeeklyTrendMetricEnabled(metricKey: WeeklyTrendMetricKey, enabled: boolean): void {
    this.weeklyTrendMetricEnabled = {
      ...this.weeklyTrendMetricEnabled,
      [metricKey]: enabled,
    };
    this.refreshWeeklyTrendChart();
  }

  protected setWeeklyTrendWeekCount(value: number): void {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const next = Math.min(WEEKLY_TREND_WEEK_MAX, Math.max(WEEKLY_TREND_WEEK_MIN, Math.trunc(parsed)));
    if (next === this.weeklyTrendWeekCount) {
      return;
    }
    this.weeklyTrendWeekCount = next;
    this.weeklyTrendPoints = this.buildWeeklyTrendPoints();
    this.refreshWeeklyTrendChart();
  }

  private applyDailyTrendHighlight(): void {
    if (!this.dailyTrendChart) {
      return;
    }
    const selectedSeries = this.selectedDailyTrendSeries;
    const activeIndex = this.dailyTrendActiveMetricKey === null
      ? null
      : selectedSeries.findIndex((series) => series.key === this.dailyTrendActiveMetricKey);
    const resolvedActiveIndex = activeIndex !== null && activeIndex >= 0 ? activeIndex : null;
    this.dailyTrendChart.data.datasets.forEach((dataset, index) => {
      const base = selectedSeries[index]?.color ?? '#1a56b8';
      const dimmed = resolvedActiveIndex !== null && resolvedActiveIndex !== index;
      const color = dimmed ? this.withAlpha(base, 0.22) : base;
      dataset.borderColor = color;
      dataset.backgroundColor = color;
      dataset.pointBackgroundColor = color;
      dataset.pointBorderColor = color;
      dataset.pointRadius = resolvedActiveIndex === index ? 4 : 2.5;
      dataset.pointHoverRadius = resolvedActiveIndex === index ? 5 : 3.5;
      dataset.borderWidth = resolvedActiveIndex === index ? 2.6 : 2;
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
    for (let offset = this.weeklyTrendWeekCount - 1; offset >= 0; offset--) {
      const currentWeekDate = this.addUtcDays(weekStart, -offset * 7);
      const week = this.isoWeekInfo(currentWeekDate);
      weekKeys.push({
        key: `${week.year}-${week.number}`,
        label: `${week.number}. hét`,
      });
    }

    const recordsByWeek = new Map<string, DailyRecord[]>();
    for (const record of sourceRecords) {
      const date = this.parseIsoDate(record.date);
      if (!date) {
        continue;
      }
      const week = this.isoWeekInfo(date);
      const key = `${week.year}-${week.number}`;
      recordsByWeek.set(key, [...(recordsByWeek.get(key) ?? []), record]);
    }

    return weekKeys.map(({ key, label }) => {
      const weeklyRecords = recordsByWeek.get(key) ?? [];
      const levels = weeklyRecords
        .flatMap((record) => record.bloodGlucoseMeasurements)
        .map((measurement) => Number(measurement.glucoseLevel))
        .filter((level) => Number.isFinite(level));
      const stats = this.variabilityStats(levels);
      const lower = this.lower;
      const upper = this.upper;
      const hasValidRange = !this.invalidRange && lower !== null && upper !== null;
      const timeInRange = !hasValidRange || !levels.length
        ? null
        : (levels.filter((value) => value >= lower && value <= upper).length / levels.length) * 100;
      const mealJump = this.averageNullable(weeklyRecords.map((record) =>
        this.averageNullable([
          this.postprandialDelta(record, 'r'),
          this.postprandialDelta(record, 'e'),
          this.postprandialDelta(record, 'v'),
        ]),
      ));
      return {
        label,
        average: levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : null,
        variability: stats?.cv ?? null,
        timeInRange,
        mealJump,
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
    if (!this.dailyTrendCanvas || !this.dailyTrendDates.length || !this.hasDailyTrendMetricSelected || !this.hasDailyTrendData) {
      return;
    }
    const selectedSeries = this.selectedDailyTrendSeries;

    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const labelPlugin = {
      id: 'active-line-values',
      afterDatasetsDraw: (chart: Chart<'line', Array<number | null>, string>) => {
        if (this.dailyTrendActiveMetricKey === null) {
          return;
        }
        const activeIndex = selectedSeries.findIndex((series) => series.key === this.dailyTrendActiveMetricKey);
        if (activeIndex < 0) {
          return;
        }
        const dataset = chart.data.datasets[activeIndex];
        if (!dataset) {
          return;
        }
        const meta = chart.getDatasetMeta(activeIndex);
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
          const text = `${Number(value).toFixed(1).replace('.', ',')}${selectedSeries[activeIndex].unit === '%' ? '%' : ''}`;
          ctx.fillText(text, point.x, point.y - 7);
        }
        ctx.restore();
      },
    };

    this.dailyTrendChart = new Chart(this.dailyTrendCanvas.nativeElement, {
      type: 'line',
      data: {
        labels: this.dailyTrendDates,
        datasets: selectedSeries.map((series) => ({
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
                const unit = selectedSeries[context.datasetIndex]?.unit ?? '';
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

  private get selectedDailyTrendSeries(): DailyTrendSeries[] {
    return this.dailyTrendSeries.filter((series) => this.dailyTrendMetricEnabled[series.key]);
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
    const selectedMetrics = this.weeklyTrendMetrics.filter((metric) => this.weeklyTrendMetricEnabled[metric.key]);
    if (!selectedMetrics.length) {
      return;
    }

    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const hasMmol = selectedMetrics.some((metric) => metric.unit === 'mmol/L');
    const hasPercent = selectedMetrics.some((metric) => metric.unit === '%');

    this.weeklyTrendChart = new Chart(this.weeklyTrendCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: this.weeklyTrendPoints.map((point) => point.label),
        datasets: selectedMetrics.map((metric) => ({
          label: `${metric.label} (${metric.unit})`,
          data: this.weeklyTrendPoints.map((point) => this.weeklyTrendMetricValue(point, metric.key)),
          yAxisID: metric.unit === '%' ? 'yPercent' : 'yMmol',
          backgroundColor: metric.color,
          borderColor: metric.color,
          borderWidth: 1.2,
          borderRadius: 4,
        })),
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
                const unit = selectedMetrics[context.datasetIndex]?.unit ?? '';
                const value = Number(context.parsed.y).toFixed(1).replace('.', ',');
                return unit === '%'
                  ? `${context.dataset.label}: ${value}%`
                  : `${context.dataset.label}: ${value} mmol/L`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
          yMmol: {
            type: 'linear',
            position: 'left',
            display: hasMmol,
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: hasMmol, text: 'mmol/L', color: textColor },
          },
          yPercent: {
            type: 'linear',
            position: 'right',
            display: hasPercent,
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { drawOnChartArea: false },
            title: { display: hasPercent, text: '%', color: textColor },
          },
        },
      },
    });
  }

  private weeklyTrendMetricValue(point: WeeklyTrendPoint, metric: WeeklyTrendMetricKey): number | null {
    if (metric === 'average') {
      return point.average;
    }
    if (metric === 'variability') {
      return point.variability;
    }
    if (metric === 'timeInRange') {
      return point.timeInRange;
    }
    return point.mealJump;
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

  private refreshAllCharts(): void {
    this.refreshCompareChart();
    this.refreshTirChart();
    this.refreshDailyTrendChart();
    this.refreshSleepCorrelationChart();
    this.refreshWeeklyTrendChart();
  }

  private scheduleDeferredRefresh(): void {
    if (this.deferredRefreshTimeoutId !== null) {
      clearTimeout(this.deferredRefreshTimeoutId);
    }
    this.deferredRefreshTimeoutId = setTimeout(() => {
      this.deferredRefreshTimeoutId = null;
      if (!this.viewReady) {
        return;
      }
      this.refreshAllCharts();
    }, 0);
  }
}
