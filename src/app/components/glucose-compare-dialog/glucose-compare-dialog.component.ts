import { ChangeDetectorRef, Component, ElementRef, inject, OnDestroy, viewChild } from '@angular/core';
import { Chart, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { DailyRecord } from '../../models/daily-record.model';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { destroyAfterDialogClose } from '../glucose-risk-zones/destroy-after-dialog-close';
import { comparisonDays, ComparisonDay, timeInHours } from './glucose-comparison';

Chart.register(LineController, LineElement, LinearScale, PointElement, Tooltip);

@Component({
  selector: 'app-glucose-compare-dialog',
  imports: [GlucoseRiskZonesComponent],
  templateUrl: './glucose-compare-dialog.component.html',
  styleUrl: './glucose-compare-dialog.component.scss',
})
export class GlucoseCompareDialogComponent implements OnDestroy {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly valueFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  private chart: Chart<'line', { x: number; y: number }[]> | undefined;

  protected dateFrom = '';
  protected dateTo = '';
  protected days: ComparisonDay[] = [];
  protected hasBelowAxisMeasurements = false;

  open(records: DailyRecord[], dateFrom: string, dateTo: string): void {
    this.destroyChart();
    const dates = records.map((record) => record.date).sort();
    this.dateFrom = dateFrom || dates[0];
    this.dateTo = dateTo || dates[dates.length - 1];
    this.days = comparisonDays(records);
    this.hasBelowAxisMeasurements = this.days.some((day) =>
      day.measurements.some((measurement) => measurement.glucoseLevel < 3),
    );
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
    if (this.days.length) {
      this.createChart();
    }
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected destroyChart(): void {
    this.chart?.destroy();
    this.chart = undefined;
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

  private createChart(): void {
    const colors = getComputedStyle(this.dialog().nativeElement);
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    this.chart = new Chart(this.canvas().nativeElement, {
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
}
