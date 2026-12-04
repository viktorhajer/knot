import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, GLUCOSE_GREEN_MAX, GLUCOSE_GREEN_MIN, GLUCOSE_HIGH_THRESHOLD, GLUCOSE_LOW_THRESHOLD } from '../../constant';
import { BloodGlucoseMeasurement, DailyRecord, InsulinSelection, MealChange, MeasurementChange, MedicineChange } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { EditMeasurementDialogComponent } from '../edit-measurement-dialog/edit-measurement-dialog.component';
import { EditMealDialogComponent } from '../edit-meal-dialog/edit-meal-dialog.component';
import { GlucoseChartDialogComponent } from '../glucose-chart-dialog/glucose-chart-dialog.component';
import { MeasurementTrendDialogComponent } from '../measurement-trend-dialog/measurement-trend-dialog.component';

interface MeasurementEntry {
  measurement: BloodGlucoseMeasurement;
  index: number;
  previousLevel: number | undefined;
}

@Component({
  selector: 'app-daily-record-table',
  imports: [EditMeasurementDialogComponent, EditMealDialogComponent, GlucoseChartDialogComponent, MeasurementTrendDialogComponent],
  templateUrl: './daily-record-table.component.html',
  styleUrl: './daily-record-table.component.scss',
})
export class DailyRecordTableComponent {
  readonly records = input.required<DailyRecord[]>();
  readonly compactView = input(false);
  readonly measurementChanged = output<MeasurementChange>();
  readonly insulinDeleted = output<InsulinSelection>();
  readonly mealChanged = output<MealChange>();
  readonly medicineChanged = output<MedicineChange>();
  private readonly insulinDialog = viewChild.required<ElementRef<HTMLDialogElement>>('insulinDialog');
  private readonly averageFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
  private readonly expandedHistory = new WeakSet<DailyRecord>();
  private readonly historyVersion = signal(0);
  protected readonly selectedInsulin = signal<InsulinSelection | null>(null);
  protected readonly measurementColumns = MEASUREMENT_COLUMNS;
  protected readonly isDangerouslyHigh = (entry: MeasurementEntry): boolean =>
    entry.measurement.glucoseLevel > GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD;
  protected readonly isAbnormalGlucose = (level: number): boolean =>
    level < GLUCOSE_LOW_THRESHOLD || level > GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD;
  protected readonly isHighGlucose = (level: number): boolean =>
    level > GLUCOSE_HIGH_THRESHOLD && level <= GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD;
  protected readonly isGreenGlucose = (level: number): boolean =>
    level >= GLUCOSE_GREEN_MIN && level <= GLUCOSE_GREEN_MAX;

  protected isHistoryExpanded(record: DailyRecord): boolean {
    this.historyVersion();
    return this.expandedHistory.has(record);
  }

  protected toggleHistory(record: DailyRecord): void {
    if (this.expandedHistory.has(record)) {
      this.expandedHistory.delete(record);
    } else {
      this.expandedHistory.add(record);
    }
    this.historyVersion.update((version) => version + 1);
  }

  protected confirmInsulinDeletion(selection: InsulinSelection): void {
    this.selectedInsulin.set(selection);
    this.insulinDialog().nativeElement.showModal();
  }

  protected deleteInsulin(): void {
    const selection = this.selectedInsulin();
    if (selection) {
      this.insulinDeleted.emit(selection);
    }
    this.insulinDialog().nativeElement.close();
  }

  protected readonly rows = computed(() =>
    this.records()
      .map((record) => {
        const measurements = record.bloodGlucoseMeasurements
          .map((measurement, index) => ({ measurement, index }))
          .filter(({ measurement }) => measurementColumnIndex(measurement) >= 0)
          .sort((a, b) => this.compareTimes(a.measurement.time, b.measurement.time));
        const columns = MEASUREMENT_COLUMNS.map<MeasurementEntry[]>(() => []);
        measurements.forEach(({ measurement, index }, sortedIndex) => {
          columns[measurementColumnIndex(measurement)].push({
            measurement,
            index,
            previousLevel: sortedIndex > 0 ? measurements[sortedIndex - 1].measurement.glucoseLevel : undefined,
          });
        });
        return {
          ...record,
          record,
          weekday: this.weekday(record.date),
          measurementCells: columns,
          mealAndInsulinEntries: [
            ...record.meals.map((meal, index) => ({ time: meal.time, meal, index, kind: 'meal' as const })),
            ...record.insulinAdministrations.map((administration, index) => ({
              time: administration.time, administration, index, kind: 'insulin' as const,
            })),
            ...record.medicines.map((medicine, index) => ({ time: medicine.time, medicine, index, kind: 'medicine' as const })),
          ].sort((a, b) => this.compareTimes(a.time, b.time)),
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date)),
  );

  protected readonly columnAverages = computed(() => {
    const totals = MEASUREMENT_COLUMNS.map(() => ({ sum: 0, count: 0 }));
    for (const row of this.rows()) {
      row.measurementCells.forEach((entries, index) => {
        for (const entry of entries) {
          totals[index].sum += entry.measurement.glucoseLevel;
          totals[index].count++;
        }
      });
    }
    return totals.map(({ sum, count }) => count ? this.averageFormat.format(sum / count) : null);
  });

  private compareTimes(a: string, b: string): number {
    const minutes = (time: string): number => {
      const [hours, minutes] = time.split(':').map(Number);
      return hours * 60 + minutes;
    };
    return minutes(a) - minutes(b);
  }

  private weekday(date: string): string {
    const days = ['v', 'h', 'k', 'sz', 'cs', 'p', 'sz'];
    return days[new Date(`${date}T00:00:00Z`).getUTCDay()];
  }
}
