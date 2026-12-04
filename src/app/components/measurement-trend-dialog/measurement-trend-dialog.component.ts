import { ChangeDetectorRef, Component, ElementRef, inject, OnDestroy, viewChild } from '@angular/core';
import { Chart, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { DailyRecord } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis';
import { destroyAfterDialogClose } from '../glucose-risk-zones/destroy-after-dialog-close';

Chart.register(LineController, LineElement, LinearScale, PointElement, Tooltip);

interface TrendMeasurement {
  date: string;
  time: string;
  glucoseLevel: number;
}

@Component({
  selector: 'app-measurement-trend-dialog',
  imports: [GlucoseRiskZonesComponent],
  templateUrl: './measurement-trend-dialog.component.html',
  styleUrl: '../glucose-chart-dialog/glucose-chart-dialog.component.scss',
})
export class MeasurementTrendDialogComponent implements OnDestroy {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly valueFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  private chart: Chart<'line', { x: number; y: number }[]> | undefined;

  protected dateFrom = '';
  protected dateTo = '';
  protected title = '';
  protected measurements: TrendMeasurement[] = [];
  protected hasBelowAxisMeasurements = false;

  open(columnIndex: number, records: DailyRecord[]): void {
    this.destroyChart();
    const dates = records.map((record) => record.date).sort();
    this.dateFrom = dates[0];
    this.dateTo = dates[dates.length - 1];
    this.title = MEASUREMENT_COLUMNS[columnIndex].title;
    this.measurements = records
      .flatMap((record) => record.bloodGlucoseMeasurements
        .filter((measurement) => measurementColumnIndex(measurement) === columnIndex)
        .map((measurement) => ({
          date: record.date,
          time: measurement.time,
          glucoseLevel: measurement.glucoseLevel,
        })))
      .sort((a, b) => a.date.localeCompare(b.date) || this.minutes(a.time) - this.minutes(b.time));
    this.hasBelowAxisMeasurements = this.measurements.some((measurement) => measurement.glucoseLevel < 3);
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
    if (this.measurements.length) {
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

  private minutes(time: string): number {
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
  }

  private createChart(): void {
    const colors = getComputedStyle(this.dialog().nativeElement);
    const lineColor = colors.getPropertyValue('--color-chart-line').trim();
    const pointColor = colors.getPropertyValue('--color-chart-point').trim();
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const day = 24 * 60 * 60 * 1000;
    const timestamp = (date: string): number => Date.parse(`${date}T00:00:00Z`);

    this.chart = new Chart(this.canvas().nativeElement, {
      type: 'line',
      data: {
        datasets: [{
          data: this.measurements.map((measurement) => ({
            x: timestamp(measurement.date),
            y: measurement.glucoseLevel,
          })),
          borderColor: lineColor,
          backgroundColor: pointColor,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2,
          tension: 0,
        }],
      },
      plugins: [createGlucoseRiskZones(colors)],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 24 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const measurement = this.measurements[items[0].dataIndex];
                return `${measurement.date} ${measurement.time}`;
              },
              label: (item) => `${this.valueFormat.format(this.measurements[item.dataIndex].glucoseLevel)} mmol/L`,
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            min: timestamp(this.dateFrom) - day / 2,
            max: timestamp(this.dateTo) + day / 2,
            afterBuildTicks: (scale) => {
              const first = timestamp(this.dateFrom);
              const last = timestamp(this.dateTo);
              const step = Math.max(1, Math.ceil((last - first) / day / 8)) * day;
              scale.ticks = [];
              for (let value = first; value <= last; value += step) {
                scale.ticks.push({ value });
              }
              if (scale.ticks[scale.ticks.length - 1].value !== last) {
                scale.ticks.push({ value: last });
              }
            },
            ticks: {
              color: textColor,
              callback: (value) => new Date(Number(value)).toISOString().slice(0, 10),
            },
            grid: { color: gridColor },
            title: { display: true, text: 'Dátum', color: textColor },
          },
          y: {
            ...glucoseAxisBounds(this.measurements),
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Vércukorszint (mmol/L)', color: textColor },
          },
        },
      },
    });
  }
}
