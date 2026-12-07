import { ChangeDetectorRef, Component, computed, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArcElement, Chart, PieController, Tooltip } from 'chart.js';
import { DailyRecord } from '../../models/daily-record.model';
import { DEFAULT_TIR_LOWER_BOUND, DEFAULT_TIR_UPPER_BOUND } from '../../constant';
import { destroyAfterDialogClose } from '../glucose-risk-zones/destroy-after-dialog-close';
import { timeInRange } from './time-in-range';

Chart.register(PieController, ArcElement, Tooltip);

@Component({
  selector: 'app-time-in-range-dialog',
  imports: [FormsModule],
  templateUrl: './time-in-range-dialog.component.html',
  styleUrl: './time-in-range-dialog.component.scss',
})
export class TimeInRangeDialogComponent implements OnDestroy {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly levels = signal<number[]>([]);
  private readonly percentageFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
  private chart: Chart<'pie', number[]> | undefined;

  protected readonly lower = signal<number | null>(DEFAULT_TIR_LOWER_BOUND);
  protected readonly upper = signal<number | null>(DEFAULT_TIR_UPPER_BOUND);
  protected readonly invalidRange = computed(() => {
    const lower = this.lower();
    const upper = this.upper();
    return lower === null || upper === null || !Number.isFinite(lower) || !Number.isFinite(upper) ||
      lower < 0 || upper < 0 || lower > upper;
  });
  protected readonly result = computed(() => {
    const lower = this.lower();
    const upper = this.upper();
    if (this.invalidRange() || lower === null || upper === null) return null;
    return timeInRange(this.levels(), lower, upper);
  });
  protected readonly percentage = computed(() => {
    const result = this.result();
    return result ? this.percentageFormat.format(result.percentage) : '';
  });
  protected readonly hasMeasurements = computed(() => this.levels().length > 0);

  open(records: DailyRecord[], lowerBound = DEFAULT_TIR_LOWER_BOUND, upperBound = DEFAULT_TIR_UPPER_BOUND): void {
    this.destroyChart();
    this.lower.set(lowerBound);
    this.upper.set(upperBound);
    this.levels.set(records.flatMap((record) => record.bloodGlucoseMeasurements.map((measurement) => measurement.glucoseLevel)));
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
    this.refreshChart();
  }

  protected changeBound(bound: 'lower' | 'upper', value: number | null): void {
    if (bound === 'lower') this.lower.set(value);
    else this.upper.set(value);
    this.changeDetector.detectChanges();
    this.refreshChart();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected onDialogClose(): void {
    const chart = this.chart;
    destroyAfterDialogClose(this.dialog().nativeElement, () => {
      if (this.chart === chart) this.destroyChart();
    });
  }

  ngOnDestroy(): void {
    this.destroyChart();
  }

  private destroyChart(): void {
    this.chart?.destroy();
    this.chart = undefined;
  }

  private refreshChart(): void {
    const result = this.result();
    if (!result) return;
    if (this.chart) {
      this.chart.data.datasets[0].data = [result.inRange, result.total - result.inRange];
      this.chart.resize();
      this.chart.update();
      return;
    }
    const colors = getComputedStyle(this.dialog().nativeElement);
    this.chart = new Chart(this.canvas().nativeElement, {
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
