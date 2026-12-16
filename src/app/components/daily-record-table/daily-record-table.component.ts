import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import {
  DIARY_ACTIVITY_COLOR,
  GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD,
  GLUCOSE_GREEN_MAX,
  GLUCOSE_GREEN_MIN,
  GLUCOSE_HIGH_THRESHOLD,
  GLUCOSE_LOW_THRESHOLD,
} from '../../constant';
import { BloodGlucoseMeasurement, DailyRecord, DiaryEntryChange, MeasurementChange, InsulinSelection, MedicineChange, NeedleReplacementChange, SleepChange } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';
import { sleepQualityForWake, sleepQualityLabel } from '../../models/sleep-quality';
import { EditMeasurementDialogComponent } from '../edit-measurement-dialog/edit-measurement-dialog.component';
import { EditMealDialogComponent } from '../edit-meal-dialog/edit-meal-dialog.component';
import { GlucoseChartDialogComponent } from '../glucose-chart-dialog/glucose-chart-dialog.component';
import { MeasurementTrendDialogComponent } from '../measurement-trend-dialog/measurement-trend-dialog.component';

interface MeasurementEntry {
  measurement: BloodGlucoseMeasurement;
  index: number;
  previousLevel: number | undefined;
}

interface MeasurementContextEvent {
  time: string;
  description: string;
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
  readonly highlightDailyExtremes = input(false);
  readonly measurementChanged = output<MeasurementChange>();
  readonly insulinDeleted = output<InsulinSelection>();
  readonly diaryEntryChanged = output<DiaryEntryChange>();
  readonly medicineChanged = output<MedicineChange>();
  readonly sleepChanged = output<SleepChange>();
  readonly needleReplacementChanged = output<NeedleReplacementChange>();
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
  protected readonly activityDiaryColor = DIARY_ACTIVITY_COLOR;
  protected readonly sleepQualityLabel = sleepQualityLabel;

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

  protected toggleNeedleReplacement(record: DailyRecord): void {
    if (!record.needleReplaced) {
      this.needleReplacementChanged.emit({ record, needleReplaced: true, insulinReplaced: false });
      return;
    }
    if (!record.insulinReplaced) {
      this.needleReplacementChanged.emit({ record, needleReplaced: true, insulinReplaced: true });
      return;
    }
    this.needleReplacementChanged.emit({ record, needleReplaced: false, insulinReplaced: false });
  }

  protected needleStateDescription(record: DailyRecord): string {
    if (record.insulinReplaced) {
      return 'Inzulinpatron csere történt';
    }
    return record.needleReplaced ? 'Tűcsere történt' : 'Tűcsere nem történt';
  }

  protected needleToggleLabel(record: DailyRecord): string {
    if (!record.needleReplaced) {
      return 'Tűcsere jelölése';
    }
    if (!record.insulinReplaced) {
      return 'Inzulinpatron csere jelölése';
    }
    return 'Tűcsere és inzulinpatron csere jelölés kikapcsolása';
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
          minGlucose: measurements.length ? Math.min(...measurements.map((entry) => entry.measurement.glucoseLevel)) : null,
          maxGlucose: measurements.length ? Math.max(...measurements.map((entry) => entry.measurement.glucoseLevel)) : null,
          measurementCells: columns,
          diaryEntriesAndInsulinEntries: [
            ...record.diaryEntries.map((diaryEntry, index) => ({ time: diaryEntry.time, diaryEntry, index, kind: 'diaryEntry' as const })),
            ...record.insulinAdministrations.map((administration, index) => ({
              time: administration.time, administration, index, kind: 'insulin' as const,
            })),
            ...record.medicines.map((medicine, index) => ({ time: medicine.time, medicine, index, kind: 'medicine' as const })),
            ...(record.sleep ? [
              ...(record.sleep.wakeUpTime
                ? [{ time: record.sleep.wakeUpTime, quality: sleepQualityForWake(record.sleep), kind: 'sleepWake' as const }]
                : []),
              ...(record.sleep.bedTime ? [{ time: record.sleep.bedTime, kind: 'sleepBed' as const }] : []),
            ] : []),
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

  protected isExtremeValue(row: { minGlucose: number | null; maxGlucose: number | null }, entry: MeasurementEntry): boolean {
    if (!this.highlightDailyExtremes()) {
      return false;
    }
    return (row.maxGlucose !== null && entry.measurement.glucoseLevel === row.maxGlucose) ||
      (row.minGlucose !== null && entry.measurement.glucoseLevel === row.minGlucose);
  }

  protected isMaximumValue(row: { maxGlucose: number | null }, entry: MeasurementEntry): boolean {
    return row.maxGlucose !== null &&
      entry.measurement.glucoseLevel === row.maxGlucose;
  }

  protected isMinimumValue(row: { minGlucose: number | null }, entry: MeasurementEntry): boolean {
    return row.minGlucose !== null &&
      entry.measurement.glucoseLevel === row.minGlucose;
  }

  protected measurementContextEvents(record: DailyRecord, measurementTime: string): MeasurementContextEvent[] {
    const measurementMinutes = this.minutesFromTime(measurementTime);
    const earliestMinutes = measurementMinutes - 180;
    return [
      ...record.insulinAdministrations.map((administration) => ({
        time: administration.time,
        description: 'Inzulin beadása',
      })),
      ...record.medicines.map((medicine) => ({
        time: medicine.time,
        description: `Gyógyszer: ${medicine.description}`,
      })),
      ...record.diaryEntries.map((entry) => ({
        time: entry.time,
        description: entry.description,
      })),
    ]
      .filter((event) => {
        const eventMinutes = this.minutesFromTime(event.time);
        return eventMinutes >= earliestMinutes && eventMinutes <= measurementMinutes;
      })
      .sort((a, b) => this.compareTimes(a.time, b.time));
  }

  private compareTimes(a: string, b: string): number {
    return this.minutesFromTime(a) - this.minutesFromTime(b);
  }

  private minutesFromTime(time: string): number {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }

  private weekday(date: string): string {
    const days = ['v', 'h', 'k', 'sz', 'cs', 'p', 'sz'];
    return days[new Date(`${date}T00:00:00Z`).getUTCDay()];
  }
}
