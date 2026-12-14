import { ChangeDetectorRef, Component, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ArcElement,
  Chart,
  LineController,
  LineElement,
  LinearScale,
  PieController,
  PointElement,
  Tooltip,
} from 'chart.js';
import { DailyRecord } from '../../models/daily-record.model';
import { comparisonDays, timeInHours } from '../glucose-compare-dialog/glucose-comparison';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { timeInRange } from '../time-in-range-dialog/time-in-range';
import { downloadReportPdf, TimeInRangeSummary } from './report-pdf';

Chart.register(LineController, LineElement, LinearScale, PointElement, PieController, ArcElement, Tooltip);

const TIR_LOWER_DEFAULT = 3.9;
const TIR_UPPER_DEFAULT = 7.8;

@Component({
  selector: 'app-report-dialog',
  imports: [FormsModule],
  templateUrl: './report-dialog.component.html',
  styleUrl: './report-dialog.component.scss',
})
export class ReportDialogComponent implements OnDestroy {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly compareCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('compareCanvas');
  private readonly tirCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('tirCanvas');
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly records = signal<DailyRecord[]>([]);
  private readonly allRecords = signal<DailyRecord[]>([]);
  protected dateFrom = '';
  protected dateTo = '';
  protected readonly includeComparisonChart = signal(false);
  protected readonly includeTimeInRangeChart = signal(false);
  protected readonly includeMealPattern = signal(false);
  protected readonly includePostprandial = signal(false);
  protected readonly includeVariability = signal(false);
  protected readonly includeSleepCorrelation = signal(false);
  protected readonly includeEstimatedHbA1c = signal(false);
  protected readonly includeDailyTrend = signal(false);
  protected readonly includeWeeklyTrend = signal(false);
  protected readonly includeDetailedLog = signal(false);
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  open(records: DailyRecord[], allRecords: DailyRecord[], dateFrom: string, dateTo: string): void {
    const dates = records.map((record) => record.date).sort();
    this.records.set(records);
    this.allRecords.set(allRecords);
    this.dateFrom = dateFrom || dates[0];
    this.dateTo = dateTo || dates[dates.length - 1];
    this.includeComparisonChart.set(true);
    this.includeTimeInRangeChart.set(true);
    this.includeMealPattern.set(true);
    this.includePostprandial.set(true);
    this.includeVariability.set(true);
    this.includeSleepCorrelation.set(true);
    this.includeEstimatedHbA1c.set(true);
    this.includeDailyTrend.set(true);
    this.includeWeeklyTrend.set(true);
    this.includeDetailedLog.set(true);
    this.error.set('');
    this.loading.set(false);
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  ngOnDestroy(): void {
    // Charts are created only per-export and are immediately destroyed.
  }

  protected async download(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const records = this.records();
      const includeComparison = this.includeComparisonChart();
      const includeTir = this.includeTimeInRangeChart();
      const includeMealPattern = this.includeMealPattern();
      const includePostprandial = this.includePostprandial();
      const includeVariability = this.includeVariability();
      const includeSleepCorrelation = this.includeSleepCorrelation();
      const includeEstimatedHbA1c = this.includeEstimatedHbA1c();
      const includeDailyTrend = this.includeDailyTrend();
      const includeWeeklyTrend = this.includeWeeklyTrend();
      const includeDiary = this.includeDetailedLog();
      const includeAverages = true;
      const allRecords = this.allRecords();
      const comparisonChartImage = includeComparison
        ? this.renderComparisonChart(records)
        : null;
      const timeInRangeSummary = this.buildTimeInRangeSummary(records);
      const timeInRangeChartImage = includeTir && timeInRangeSummary
        ? this.renderTimeInRangeChart(timeInRangeSummary)
        : null;
      await downloadReportPdf({
        dateFrom: this.dateFrom,
        dateTo: this.dateTo,
        records,
        includeComparisonChart: includeComparison,
        includeTimeInRangeChart: includeTir,
        includeMealPattern,
        includePostprandial,
        includeVariability,
        includeSleepCorrelation,
        includeEstimatedHbA1c,
        includeDailyTrend,
        includeWeeklyTrend,
        includeDetailedLog: includeDiary,
        includeAverages,
        comparisonChartImage,
        timeInRangeChartImage,
        timeInRangeSummary,
        estimatedHbA1cRecords: allRecords,
        weeklyTrendRecords: allRecords,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.error.set(`A report készítése nem sikerült: ${detail}`);
    } finally {
      this.loading.set(false);
      this.changeDetector.markForCheck();
    }
  }

  private buildTimeInRangeSummary(records: DailyRecord[]): TimeInRangeSummary | null {
    const levels = records.flatMap((record) => record.bloodGlucoseMeasurements.map((measurement) => measurement.glucoseLevel));
    const result = timeInRange(levels, TIR_LOWER_DEFAULT, TIR_UPPER_DEFAULT);
    if (!result) return null;
    return {
      lower: TIR_LOWER_DEFAULT,
      upper: TIR_UPPER_DEFAULT,
      inRange: result.inRange,
      total: result.total,
      percentage: result.percentage,
    };
  }

  private renderComparisonChart(records: DailyRecord[]): string | null {
    const days = comparisonDays(records);
    if (!days.length) return null;
    const canvas = this.compareCanvas().nativeElement;
    canvas.width = 1200;
    canvas.height = 520;
    const colors = getComputedStyle(this.dialog().nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        datasets: days.map((day) => ({
          label: day.date,
          data: day.measurements.map((measurement) => ({
            x: timeInHours(measurement.time),
            y: measurement.glucoseLevel,
          })),
          borderColor: day.color,
          backgroundColor: day.color,
          pointRadius: 3,
          borderWidth: 2,
          tension: 0,
        })),
      },
      plugins: [createGlucoseRiskZones(colors)],
      options: {
        animation: false,
        responsive: false,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false },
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
            ...glucoseAxisBounds(days.flatMap((day) => day.measurements)),
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Vércukorszint (mmol/L)', color: textColor },
          },
        },
      },
    });
    try {
      chart.update('none');
      return canvas.toDataURL('image/png');
    } finally {
      chart.destroy();
    }
  }

  private renderTimeInRangeChart(summary: TimeInRangeSummary): string {
    const canvas = this.tirCanvas().nativeElement;
    canvas.width = 600;
    canvas.height = 600;
    const colors = getComputedStyle(this.dialog().nativeElement);
    const chart = new Chart(canvas, {
      type: 'pie',
      data: {
        labels: ['Céltartományban', 'Céltartományon kívül'],
        datasets: [{
          data: [summary.inRange, summary.total - summary.inRange],
          backgroundColor: [
            colors.getPropertyValue('--color-chart-medicine').trim(),
            colors.getPropertyValue('--color-chart-grid').trim(),
          ],
        }],
      },
      options: {
        animation: false,
        responsive: false,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
    try {
      chart.update('none');
      return canvas.toDataURL('image/png');
    } finally {
      chart.destroy();
    }
  }
}
