import { ChangeDetectorRef, Component, ElementRef, inject, OnDestroy, viewChild } from '@angular/core';
import {
  Chart,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type Plugin,
} from 'chart.js';
import { BloodGlucoseMeasurement, DailyRecord, InsulinAdministration, Meal, Medicine } from '../../models/daily-record.model';
import { GlucoseRiskZonesComponent } from '../glucose-risk-zones/glucose-risk-zones.component';
import { createGlucoseRiskZones } from '../glucose-risk-zones/glucose-risk-zones';
import { destroyAfterDialogClose } from '../glucose-risk-zones/destroy-after-dialog-close';
import { downloadDailyChartPdf } from './daily-chart-pdf';

Chart.register(LineController, LineElement, LinearScale, PointElement, Tooltip);

@Component({
  selector: 'app-glucose-chart-dialog',
  imports: [GlucoseRiskZonesComponent],
  templateUrl: './glucose-chart-dialog.component.html',
  styleUrl: './glucose-chart-dialog.component.scss',
})
export class GlucoseChartDialogComponent implements OnDestroy {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly changeDetector = inject(ChangeDetectorRef);
  private chart: Chart<'line', { x: number; y: number }[]> | undefined;
  private readonly numberFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
  private readonly valueFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });

  protected date = '';
  protected measurements: BloodGlucoseMeasurement[] = [];
  protected insulinAdministrations: InsulinAdministration[] = [];
  protected medicines: Medicine[] = [];
  protected meals: Meal[] = [];
  protected minimum = '';
  protected maximum = '';
  protected average = '';
  protected pdfError = '';
  protected pdfLoading = false;

  open(date: string, records: DailyRecord[]): void {
    this.destroyChart();
    this.pdfError = '';
    this.date = date;
    const dailyRecords = records.filter((record) => record.date === date);
    this.measurements = dailyRecords
      .flatMap((record) => record.bloodGlucoseMeasurements)
      .sort((a, b) => this.minutes(a.time) - this.minutes(b.time));
    this.insulinAdministrations = dailyRecords
      .flatMap((record) => record.insulinAdministrations)
      .sort((a, b) => this.minutes(a.time) - this.minutes(b.time));
    this.medicines = dailyRecords
      .flatMap((record) => record.medicines)
      .sort((a, b) => this.minutes(a.time) - this.minutes(b.time));
    this.meals = dailyRecords
      .flatMap((record) => record.meals)
      .sort((a, b) => this.minutes(a.time) - this.minutes(b.time));
    if (this.measurements.length) {
      const levels = this.measurements.map((measurement) => measurement.glucoseLevel);
      this.minimum = this.numberFormat.format(Math.min(...levels));
      this.maximum = this.numberFormat.format(Math.max(...levels));
      this.average = this.numberFormat.format(levels.reduce((sum, level) => sum + level, 0) / levels.length);
    }
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
    if (this.measurements.length || this.insulinAdministrations.length || this.medicines.length || this.meals.length) {
      this.createChart();
    }
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected async exportPdf(): Promise<void> {
    if (this.pdfLoading) return;
    this.pdfLoading = true;
    this.pdfError = '';
    try {
      this.chart?.update('none');
      const chartImage = this.chart ? this.canvas().nativeElement.toDataURL('image/png') : null;
      await downloadDailyChartPdf({
        date: this.date,
        chartImage,
        measurements: [...this.measurements],
        insulinAdministrations: [...this.insulinAdministrations],
        meals: [...this.meals],
        medicines: [...this.medicines],
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.pdfError = `A PDF exportálása nem sikerült: ${detail}`;
    } finally {
      this.pdfLoading = false;
      this.changeDetector.markForCheck();
    }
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
    const insulinColor = colors.getPropertyValue('--color-chart-insulin').trim();
    const medicineColor = colors.getPropertyValue('--color-chart-medicine').trim();
    const mealColor = colors.getPropertyValue('--color-chart-meal').trim();
    const textColor = colors.getPropertyValue('--color-chart-text').trim();
    const gridColor = colors.getPropertyValue('--color-chart-grid').trim();
    const eventTimes = [...this.insulinAdministrations, ...this.medicines, ...this.meals]
      .map((event) => this.minutes(event.time) / 60);
    const measurementTimes = this.measurements.map((measurement) => this.minutes(measurement.time) / 60);
    const minTime = measurementTimes.length
      ? Math.min(measurementTimes[0] - 2, ...eventTimes.map((time) => time - 0.25))
      : Math.min(...eventTimes) - 2;
    const maxTime = measurementTimes.length
      ? Math.max(measurementTimes[measurementTimes.length - 1] + 2, ...eventTimes.map((time) => time + 0.25))
      : Math.max(...eventTimes) + 2;
    const valueLabels: Plugin<'line'> = {
      id: 'glucoseValueLabels',
      afterDatasetsDraw: (chart) => {
        if (!chart.isDatasetVisible(0)) {
          return;
        }
        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.fillStyle = textColor;
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        chart.getDatasetMeta(0).data.forEach((point, index) => {
          const label = this.valueFormat.format(this.measurements[index].glucoseLevel);
          const halfWidth = ctx.measureText(label).width / 2;
          const x = Math.max(chartArea.left + halfWidth, Math.min(point.x, chartArea.right - halfWidth));
          ctx.fillText(label, x, point.y - 7);
        });
        ctx.restore();
      },
    };

    this.chart = new Chart(this.canvas().nativeElement, {
      type: 'line',
      data: {
        datasets: [{
          label: 'Vércukorszint',
          data: this.measurements.map((measurement) => ({
            x: this.minutes(measurement.time) / 60,
            y: measurement.glucoseLevel,
          })),
          borderColor: lineColor,
          backgroundColor: pointColor,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2,
          tension: 0,
        }, {
          label: 'Inzulin',
          data: this.insulinAdministrations.map((administration) => ({
            x: this.minutes(administration.time) / 60,
            y: 0.1,
          })),
          yAxisID: 'events',
          borderColor: insulinColor,
          backgroundColor: insulinColor,
          pointRadius: 5,
          pointHoverRadius: 7,
          showLine: false,
        }, {
          label: 'Gyógyszer',
          data: this.medicines.map((medicine) => ({
            x: this.minutes(medicine.time) / 60,
            y: 0.2,
          })),
          yAxisID: 'events',
          borderColor: medicineColor,
          backgroundColor: medicineColor,
          pointRadius: 5,
          pointHoverRadius: 7,
          showLine: false,
        }, {
          label: 'Étkezés',
          data: this.meals.map((meal) => ({
            x: this.minutes(meal.time) / 60,
            y: 0.3,
          })),
          yAxisID: 'events',
          borderColor: mealColor,
          backgroundColor: mealColor,
          pointRadius: 5,
          pointHoverRadius: 7,
          showLine: false,
        }],
      },
      plugins: [createGlucoseRiskZones(colors), valueLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 24 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const { datasetIndex, dataIndex } = items[0];
                if (datasetIndex === 0) return this.measurements[dataIndex].time;
                if (datasetIndex === 1) return this.insulinAdministrations[dataIndex].time;
                if (datasetIndex === 2) return this.medicines[dataIndex].time;
                return this.meals[dataIndex].time;
              },
              label: (item) => {
                if (item.datasetIndex === 0) {
                  return `Vércukorszint: ${this.valueFormat.format(this.measurements[item.dataIndex].glucoseLevel)} mmol/L`;
                }
                if (item.datasetIndex === 1) return 'Inzulin';
                if (item.datasetIndex === 2) return `Gyógyszer: ${this.medicines[item.dataIndex].description}`;
                const meal = this.meals[item.dataIndex];
                const carbohydrates = meal.carbohydrates === undefined
                  ? ''
                  : ` (${this.valueFormat.format(meal.carbohydrates)} g szénhidrát)`;
                return `Étkezés: ${meal.description}${carbohydrates}`;
              },
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            min: minTime,
            max: maxTime,
            ticks: { stepSize: 2, color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Időpont (óra)', color: textColor },
          },
          y: {
            beginAtZero: true,
            ticks: { color: textColor },
            grid: { color: gridColor },
            title: { display: true, text: 'Vércukorszint (mmol/L)', color: textColor },
          },
          events: {
            axis: 'y',
            type: 'linear',
            display: false,
            min: 0,
            max: 1,
          },
        },
      },
    });
  }
}
