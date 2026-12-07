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
import {
  DEFAULT_MEDICINE_DIARY_DESCRIPTION,
  DEFAULT_TIR_LOWER_BOUND,
  DEFAULT_TIR_UPPER_BOUND,
  DEFAULT_NEEDLE_REPLACEMENT_WARNING_ADMINISTRATIONS,
  DEFAULT_NEEDLE_REPLACEMENT_WARNING_DAYS,
} from './constant';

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
  private static readonly NEEDLE_WARNING_DAYS_STORAGE_KEY = 'needleReplacementWarningDays';
  private static readonly NEEDLE_WARNING_ADMINISTRATIONS_STORAGE_KEY = 'needleReplacementWarningAdministrations';
  private static readonly TIR_LOWER_BOUND_STORAGE_KEY = 'tirLowerBound';
  private static readonly TIR_UPPER_BOUND_STORAGE_KEY = 'tirUpperBound';
  private static readonly DEFAULT_MEDICINE_DIARY_DESCRIPTION_STORAGE_KEY = 'defaultMedicineDiaryDescription';
  private readonly csvService = inject(DailyRecordCsvService);
  private readonly warningsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('warningsDialog');
  private readonly settingsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('settingsDialog');
  private generation = 0;
  private pendingImports = 0;

  protected readonly records = signal<DailyRecord[]>([]);
  protected readonly defaultMedicineDiaryDescription = signal(DEFAULT_MEDICINE_DIARY_DESCRIPTION);
  protected readonly tirLowerBound = signal(DEFAULT_TIR_LOWER_BOUND);
  protected readonly tirUpperBound = signal(DEFAULT_TIR_UPPER_BOUND);
  protected readonly needleReplacementWarningDays = signal(DEFAULT_NEEDLE_REPLACEMENT_WARNING_DAYS);
  protected readonly needleReplacementWarningAdministrations = signal(DEFAULT_NEEDLE_REPLACEMENT_WARNING_ADMINISTRATIONS);
  protected readonly settingsError = signal('');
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
    const warningDaysLimit = this.needleReplacementWarningDays();
    const warningAdministrationsLimit = this.needleReplacementWarningAdministrations();
    const lastNeedleReplacementDate = records
      .filter((record) => record.needleReplaced)
      .map((record) => record.date)
      .sort()
      .at(-1);
    if (!lastNeedleReplacementDate) {
      return [];
    }

    const daysSinceReplacement = this.daysBetweenDates(lastNeedleReplacementDate, this.todayDate());
    const insulinSinceReplacement = records.reduce((sum, record) =>
      record.date >= lastNeedleReplacementDate ? sum + record.insulinAdministrations.length : sum, 0);
    const reachedDaysLimit = daysSinceReplacement >= warningDaysLimit;
    const reachedAdministrationsLimit = insulinSinceReplacement >= warningAdministrationsLimit;
    if (!reachedDaysLimit && !reachedAdministrationsLimit) {
      return [];
    }

    return [{
      id: 'needle-replacement-due',
      title: 'Tűcsere esedékes',
      message: `Az utolsó tűcsere: ${lastNeedleReplacementDate}. Azóta ${daysSinceReplacement} nap telt el és ${insulinSinceReplacement} inzulin beadás történt. A beállított korlát: ${warningDaysLimit} nap vagy ${warningAdministrationsLimit} beadás.`,
    }];
  });

  constructor() {
    this.loadSettings();
  }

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

  protected openSettingsDialog(): void {
    this.settingsError.set('');
    this.settingsDialog().nativeElement.showModal();
  }

  protected closeSettingsDialog(): void {
    this.settingsDialog().nativeElement.close();
  }

  protected saveSettings(
    daysValue: string,
    administrationsValue: string,
    tirLowerValue: string,
    tirUpperValue: string,
    defaultMedicineDiaryDescriptionValue: string,
  ): void {
    this.settingsError.set('');
    const days = Number(daysValue);
    const administrations = Number(administrationsValue);
    const tirLower = Number(tirLowerValue);
    const tirUpper = Number(tirUpperValue);
    const defaultMedicineDiaryDescription = defaultMedicineDiaryDescriptionValue.trim();
    if (!Number.isInteger(days) || days < 1 || !Number.isInteger(administrations) || administrations < 1) {
      this.settingsError.set('A tűcsere korlátok csak pozitív egész számok lehetnek.');
      return;
    }
    if (!Number.isFinite(tirLower) || !Number.isFinite(tirUpper) || tirLower < 0 || tirUpper < 0 || tirLower > tirUpper) {
      this.settingsError.set('A vércukor céltartományhoz nem negatív értékeket adjon meg, ahol az alsó határ nem nagyobb a felsőnél.');
      return;
    }

    this.needleReplacementWarningDays.set(days);
    this.needleReplacementWarningAdministrations.set(administrations);
    this.tirLowerBound.set(tirLower);
    this.tirUpperBound.set(tirUpper);
    this.defaultMedicineDiaryDescription.set(defaultMedicineDiaryDescription);
    localStorage.setItem(App.NEEDLE_WARNING_DAYS_STORAGE_KEY, String(days));
    localStorage.setItem(App.NEEDLE_WARNING_ADMINISTRATIONS_STORAGE_KEY, String(administrations));
    localStorage.setItem(App.TIR_LOWER_BOUND_STORAGE_KEY, String(tirLower));
    localStorage.setItem(App.TIR_UPPER_BOUND_STORAGE_KEY, String(tirUpper));
    localStorage.setItem(App.DEFAULT_MEDICINE_DIARY_DESCRIPTION_STORAGE_KEY, defaultMedicineDiaryDescription);
    this.settingsDialog().nativeElement.close();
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

  private loadSettings(): void {
    const days = this.readStoredPositiveInteger(
      App.NEEDLE_WARNING_DAYS_STORAGE_KEY,
      DEFAULT_NEEDLE_REPLACEMENT_WARNING_DAYS,
    );
    const administrations = this.readStoredPositiveInteger(
      App.NEEDLE_WARNING_ADMINISTRATIONS_STORAGE_KEY,
      DEFAULT_NEEDLE_REPLACEMENT_WARNING_ADMINISTRATIONS,
    );
    this.needleReplacementWarningDays.set(days);
    this.needleReplacementWarningAdministrations.set(administrations);

    const tirLower = this.readStoredNonNegativeNumber(
      App.TIR_LOWER_BOUND_STORAGE_KEY,
      DEFAULT_TIR_LOWER_BOUND,
    );
    const tirUpper = this.readStoredNonNegativeNumber(
      App.TIR_UPPER_BOUND_STORAGE_KEY,
      DEFAULT_TIR_UPPER_BOUND,
    );
    if (tirLower > tirUpper) {
      this.tirLowerBound.set(DEFAULT_TIR_LOWER_BOUND);
      this.tirUpperBound.set(DEFAULT_TIR_UPPER_BOUND);
    } else {
      this.tirLowerBound.set(tirLower);
      this.tirUpperBound.set(tirUpper);
    }

    const defaultMedicineDiaryDescription = this.readStoredString(
      App.DEFAULT_MEDICINE_DIARY_DESCRIPTION_STORAGE_KEY,
      DEFAULT_MEDICINE_DIARY_DESCRIPTION,
    );
    this.defaultMedicineDiaryDescription.set(defaultMedicineDiaryDescription);
  }

  private readStoredPositiveInteger(storageKey: string, fallback: number): number {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) {
      return fallback;
    }
    const parsed = Number(stored);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return fallback;
    }
    return parsed;
  }

  private readStoredNonNegativeNumber(storageKey: string, fallback: number): number {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) {
      return fallback;
    }
    const parsed = Number(stored);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return fallback;
    }
    return parsed;
  }

  private readStoredString(storageKey: string, fallback: string): string {
    const stored = localStorage.getItem(storageKey);
    return stored === null ? fallback : stored.trim();
  }
}
