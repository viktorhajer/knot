import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DailyRecordTableComponent } from './components/daily-record-table/daily-record-table.component';
import { DailyRecord, DiaryEntryChange, InsulinSelection, MeasurementChange, MedicineChange, NeedleReplacementChange } from './models/daily-record.model';
import { measurementColumnIndex } from './models/measurement-columns';
import { DailyRecordCsvService } from './services/daily-record-csv.service';
import { CreateDataDialogComponent } from './components/create-data-dialog/create-data-dialog.component';
import { GlucoseCompareDialogComponent } from './components/glucose-compare-dialog/glucose-compare-dialog.component';
import { TimeInRangeDialogComponent } from './components/time-in-range-dialog/time-in-range-dialog.component';
import { ReportDialogComponent } from './components/report-dialog/report-dialog.component';
import { CreateDayDialogComponent } from './components/create-day-dialog/create-day-dialog.component';
import { NEEDLE_REPLACEMENT_WARNING_DAYS } from './constant';

interface WarningItem {
  id: string;
  title: string;
  message: string;
}

@Component({
  selector: 'app-root',
  imports: [DailyRecordTableComponent, CreateDataDialogComponent, GlucoseCompareDialogComponent, TimeInRangeDialogComponent, ReportDialogComponent, CreateDayDialogComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly csvService = inject(DailyRecordCsvService);
  private readonly warningsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('warningsDialog');
  private generation = 0;
  private pendingImports = 0;

  protected readonly records = signal<DailyRecord[]>([]);
  protected readonly measurementErrors = computed(() =>
    this.records().flatMap((record) =>
      record.bloodGlucoseMeasurements
        .filter((measurement) => measurementColumnIndex(measurement) < 0)
        .map((measurement) =>
          `${record.date} ${measurement.time}: nem besorolható mérés (meal: "${measurement.meal}", mealRelation: "${measurement.mealRelation}").`,
        ),
    ),
  );
  protected readonly dateFrom = signal(this.startOfCurrentMonth());
  protected readonly dateTo = signal('');
  protected readonly compactView = signal(false);
  protected readonly highlightDailyExtremes = signal(false);
  protected readonly invalidDateRange = computed(
    () => !!this.dateFrom() && !!this.dateTo() && this.dateFrom() > this.dateTo(),
  );
  protected readonly filteredRecords = computed(() =>
    this.records().filter((record) =>
      (!this.dateFrom() || record.date >= this.dateFrom()) &&
      (!this.dateTo() || record.date <= this.dateTo()),
    ),
  );
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly warnings = computed<WarningItem[]>(() => {
    const records = this.records();
    const lastNeedleReplacementDate = records
      .filter((record) => record.needleReplaced)
      .map((record) => record.date)
      .sort()
      .at(-1);
    if (!lastNeedleReplacementDate) {
      return [];
    }

    const daysSinceReplacement = this.daysBetweenDates(lastNeedleReplacementDate, this.todayDate());
    if (daysSinceReplacement <= NEEDLE_REPLACEMENT_WARNING_DAYS) {
      return [];
    }

    const insulinSinceReplacement = records.reduce((sum, record) =>
      record.date >= lastNeedleReplacementDate ? sum + record.insulinAdministrations.length : sum, 0);

    return [{
      id: 'needle-replacement-due',
      title: 'Tűcsere esedékes',
      message: `Az utolsó tűcsere: ${lastNeedleReplacementDate}. Azóta ${insulinSinceReplacement} inzulin beadás történt.`,
    }];
  });

  protected addRecord(record: DailyRecord): void {
    this.records.update((records) => {
      const index = records.findIndex((existing) => existing.date === record.date);
      if (index < 0) {
        return [...records, record];
      }
      const existing = records[index];
      const updated: DailyRecord = {
        ...existing,
        needleReplaced: existing.needleReplaced || record.needleReplaced,
        bloodGlucoseMeasurements: [...existing.bloodGlucoseMeasurements, ...record.bloodGlucoseMeasurements],
        insulinAdministrations: [...existing.insulinAdministrations, ...record.insulinAdministrations],
        diaryEntries: [...existing.diaryEntries, ...record.diaryEntries],
        medicines: [...existing.medicines, ...record.medicines],
      };
      return records.map((item, i) => i === index ? updated : item);
    });
  }

  protected changeMeasurement(change: MeasurementChange): void {
    const { record, measurement, index } = change.selection;
    const records = this.records();
    const recordIndex = records.indexOf(record);
    if (recordIndex < 0 || record.bloodGlucoseMeasurements[index] !== measurement) {
      this.error.set('A mérés már nem található, a módosítás nem történt meg.');
      return;
    }
    const measurements = [...record.bloodGlucoseMeasurements];
    if (change.measurement) {
      measurements[index] = change.measurement;
    } else {
      measurements.splice(index, 1);
    }
    this.replaceRecord(records, recordIndex, { ...record, bloodGlucoseMeasurements: measurements }, !change.measurement);
  }

  protected deleteInsulin(selection: InsulinSelection): void {
    const { record, administration, index } = selection;
    const records = this.records();
    const recordIndex = records.indexOf(record);
    if (recordIndex < 0 || record.insulinAdministrations[index] !== administration) {
      this.error.set('Az inzulinbeadás már nem található, a törlés nem történt meg.');
      return;
    }
    const administrations = [...record.insulinAdministrations];
    administrations.splice(index, 1);
    this.replaceRecord(records, recordIndex, { ...record, insulinAdministrations: administrations }, true);
  }

  protected changeDiaryEntry(change: DiaryEntryChange): void {
    const { record, diaryEntry, index } = change.selection;
    const records = this.records();
    const recordIndex = records.indexOf(record);
    if (recordIndex < 0 || record.diaryEntries[index] !== diaryEntry) {
      this.error.set('A naplóbejegyzés már nem található, a módosítás nem történt meg.');
      return;
    }
    const diaryEntries = [...record.diaryEntries];
    if (change.diaryEntry) {
      diaryEntries[index] = change.diaryEntry;
    } else {
      diaryEntries.splice(index, 1);
    }
    this.replaceRecord(records, recordIndex, { ...record, diaryEntries }, !change.diaryEntry);
  }

  protected changeMedicine(change: MedicineChange): void {
    const { record, medicine, index } = change.selection;
    const records = this.records();
    const recordIndex = records.indexOf(record);
    if (recordIndex < 0 || record.medicines[index] !== medicine) {
      this.error.set('A gyógyszer már nem található, a módosítás nem történt meg.');
      return;
    }
    const medicines = [...record.medicines];
    if (change.medicine) {
      medicines[index] = change.medicine;
    } else {
      medicines.splice(index, 1);
    }
    this.replaceRecord(records, recordIndex, { ...record, medicines }, !change.medicine);
  }

  protected changeNeedleReplacement(change: NeedleReplacementChange): void {
    const records = this.records();
    const recordIndex = records.indexOf(change.record);
    if (recordIndex < 0) {
      this.error.set('A naplózott nap már nem található, a tűcsere jelölés nem módosult.');
      return;
    }
    this.replaceRecord(records, recordIndex, { ...change.record, needleReplaced: change.needleReplaced }, false);
  }

  protected openWarningsDialog(): void {
    if (!this.warnings().length) {
      return;
    }
    this.warningsDialog().nativeElement.showModal();
  }

  protected closeWarningsDialog(): void {
    this.warningsDialog().nativeElement.close();
  }

  private replaceRecord(records: DailyRecord[], index: number, record: DailyRecord, deleted: boolean): void {
    const updated = [...records];
    if (deleted && !record.bloodGlucoseMeasurements.length && !record.insulinAdministrations.length &&
        !record.diaryEntries.length && !record.medicines.length && !record.needleReplaced) {
      updated.splice(index, 1);
    } else {
      updated[index] = record;
    }
    this.records.set(updated);
  }

  protected exportData(): void {
    try {
      const csv = this.csvService.serialize(this.records());
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'knot.csv';
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.error.set(`Az exportálás nem sikerült: ${detail}`);
    }
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    input.value = '';
    const generation = this.generation;
    this.pendingImports++;
    this.loading.set(true);
    this.error.set('');

    try {
      const records = await this.csvService.parseFile(file);
      if (generation === this.generation) {
        this.records.update((existing) => [...existing, ...records]);
      }
    } catch (error) {
      if (generation === this.generation) {
        const detail = error instanceof Error ? error.message : String(error);
        const message = `A fájl beolvasása nem sikerült (${file.name}): ${detail}`;
        this.error.update((previous) => previous ? `${previous}\n${message}` : message);
      }
    } finally {
      if (generation === this.generation) {
        this.pendingImports--;
        this.loading.set(this.pendingImports > 0);
      }
    }
  }

  protected clearAll(): void {
    this.generation++;
    this.pendingImports = 0;
    this.records.set([]);
    this.error.set('');
    this.loading.set(false);
  }

  private startOfCurrentMonth(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  }

  private todayDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private daysBetweenDates(from: string, to: string): number {
    const fromDate = new Date(`${from}T00:00:00Z`);
    const toDate = new Date(`${to}T00:00:00Z`);
    const msPerDay = 24 * 60 * 60 * 1000;
    return Math.floor((toDate.getTime() - fromDate.getTime()) / msPerDay);
  }
}
