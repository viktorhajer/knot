import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArcElement, Chart, LineController, LineElement, LinearScale, PieController, PointElement, Tooltip } from 'chart.js';
import { DEFAULT_TIR_LOWER_BOUND, DEFAULT_TIR_UPPER_BOUND } from '../../constant';
import { DailyRecord } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { ComparisonDay, comparisonDays, timeInHours } from '../glucose-compare-dialog/glucose-comparison';
import { TimeInRangeResult, timeInRange } from '../time-in-range-dialog/time-in-range';

Chart.register(LineController, LineElement, LinearScale, PointElement, PieController, ArcElement, Tooltip);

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

@Component({
  selector: 'app-overview-dashboard',
  imports: [FormsModule, GlucoseRiskZonesComponent],
  templateUrl: './overview-dashboard.component.html',
  styleUrl: './overview-dashboard.component.scss',
})
export class OverviewDashboardComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input({ required: true }) records: DailyRecord[] = [];
  @Input() dateFrom = '';
  @Input() dateTo = '';
  @Input() tirLowerBound = DEFAULT_TIR_LOWER_BOUND;
  @Input() tirUpperBound = DEFAULT_TIR_UPPER_BOUND;
  @Input() warnings: OverviewWarningItem[] = [];

  @ViewChild('compareCanvas') private compareCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('tirCanvas') private tirCanvas?: ElementRef<HTMLCanvasElement>;

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly valueFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  private readonly percentageFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
  private compareChart: Chart<'line', { x: number; y: number }[]> | undefined;
  private tirChart: Chart<'pie', number[]> | undefined;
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

  protected formatSigned(value: number | null): string {
    if (value === null) {
      return '–';
    }
    const rounded = Number(value.toFixed(1));
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded.toFixed(1).replace('.', ',')}`;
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
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.refreshCompareChart();
    this.refreshTirChart();
  }

  ngOnDestroy(): void {
    this.compareChart?.destroy();
    this.tirChart?.destroy();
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

  private refreshCompareChart(): void {
    this.compareChart?.destroy();
    this.compareChart = undefined;
    if (!this.days.length || !this.compareCanvas) {
      return;
    }
    const colors = getComputedStyle(this.host.nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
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
      plugins: [createGlucoseRiskZones(colors)],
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
