import { Component, computed, effect, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { DailyRecordTableComponent } from './components/daily-record-table/daily-record-table.component';
import { DailyRecord, DiaryEntryChange, InsulinSelection, MeasurementChange, MedicineChange, NeedleReplacementChange, SleepChange } from './models/daily-record.model';
import { measurementColumnIndex } from './models/measurement-columns';
import { DailyRecordCsvService } from './services/daily-record-csv.service';
import { SampleDataService } from './services/sample-data.service';
import { CreateDataDialogComponent } from './components/create-data-dialog/create-data-dialog.component';
import { ReportDialogComponent } from './components/report-dialog/report-dialog.component';
import { CreateDayDialogComponent } from './components/create-day-dialog/create-day-dialog.component';
import { OverviewDashboardComponent } from './components/overview-dashboard/overview-dashboard.component';
import { AdviceTipsService } from './services/advice-tips.service';
import { DEFAULT_SLEEP_QUALITY, normalizeSleepQuality } from './models/sleep-quality';
import { DEFAULT_OVERVIEW_MODULES, OverviewModules } from './models/overview-modules.model';
import {
  DEFAULT_DATE_FILTER_LAST_DAYS,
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
  imports: [DailyRecordTableComponent, CreateDataDialogComponent, ReportDialogComponent, CreateDayDialogComponent, OverviewDashboardComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnDestroy {
  private static readonly NEEDLE_WARNING_DAYS_STORAGE_KEY = 'needleReplacementWarningDays';
  private static readonly NEEDLE_WARNING_ADMINISTRATIONS_STORAGE_KEY = 'needleReplacementWarningAdministrations';
  private static readonly TIR_LOWER_BOUND_STORAGE_KEY = 'tirLowerBound';
  private static readonly TIR_UPPER_BOUND_STORAGE_KEY = 'tirUpperBound';
  private static readonly DEFAULT_MEDICINE_DIARY_DESCRIPTION_STORAGE_KEY = 'defaultMedicineDiaryDescription';
  private static readonly DEFAULT_DATE_FILTER_LAST_DAYS_STORAGE_KEY = 'defaultDateFilterLastDays';
  private static readonly DEFAULT_WAKE_UP_TIME_STORAGE_KEY = 'defaultWakeUpTime';
  private static readonly DEFAULT_BED_TIME_STORAGE_KEY = 'defaultBedTime';
  private static readonly OVERVIEW_MODULES_STORAGE_KEY = 'overviewModules';
  private readonly csvService = inject(DailyRecordCsvService);
  private readonly sampleDataService = inject(SampleDataService);
  private readonly adviceTipsService = inject(AdviceTipsService);
  private readonly warningsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('warningsDialog');
  private readonly settingsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('settingsDialog');
  private generation = 0;
  private pendingImports = 0;
  private viewSwitchTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private compactViewSwitchTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private compactViewFadeTimeoutId: ReturnType<typeof setTimeout> | null = null;

  protected readonly records = signal<DailyRecord[]>([]);
  protected readonly defaultDateFilterLastDays = signal(DEFAULT_DATE_FILTER_LAST_DAYS);
  protected readonly defaultMedicineDiaryDescription = signal(DEFAULT_MEDICINE_DIARY_DESCRIPTION);
  protected readonly defaultWakeUpTime = signal('');
  protected readonly defaultBedTime = signal('');
  protected readonly overviewModules = signal<OverviewModules>(DEFAULT_OVERVIEW_MODULES);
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
  protected readonly dateFrom = signal(this.startOfLastDays(DEFAULT_DATE_FILTER_LAST_DAYS));
  protected readonly dateTo = signal(this.todayDate());
  protected readonly compactView = signal(false);
  protected readonly highlightDailyExtremes = signal(false);
  protected readonly showOverview = signal(true);
  protected readonly viewFading = signal(false);
  protected readonly tableViewFading = signal(false);
  protected readonly clearSelectedOnly = signal(true);
  protected readonly adviceTipVisible = this.adviceTipsService.visible;
  protected readonly currentAdvice = this.adviceTipsService.currentAdvice;
  protected readonly invalidDateRange = computed(
    () => !!this.dateFrom() && !!this.dateTo() && this.dateFrom() > this.dateTo(),
  );
  protected readonly filteredRecords = computed(() =>
    this.records().filter((record) =>
      (!this.dateFrom() || record.date >= this.dateFrom()) &&
      (!this.dateTo() || record.date <= this.dateTo()),
    ),
  );
  protected readonly todayLabel = this.formatDate(this.todayDate());
  protected readonly printFilteredDateRangeLabel = computed(() =>
    `${this.formatDateOrDash(this.dateFrom())} – ${this.formatDateOrDash(this.dateTo())}`,
  );
  protected readonly summary = computed(() => {
    const records = this.filteredRecords();
    const dates = records.map((record) => record.date).sort();
    const levels = records.flatMap((record) => record.bloodGlucoseMeasurements.map((m) => m.glucoseLevel))
      .filter((level) => Number.isFinite(level));
    const inRange = levels.filter((level) => level >= this.tirLowerBound() && level <= this.tirUpperBound()).length;
    const days = dates.length ? this.daysBetweenDates(dates[0], dates[dates.length - 1]) + 1 : 0;
    const mean = levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : 0;
    const variance = levels.length > 1 ? levels.reduce((sum, level) => sum + ((level - mean) ** 2), 0) / levels.length : 0;
    const sd = Math.sqrt(variance);
    const cv = levels.length > 1 && mean > 0 ? (sd / mean) * 100 : null;
    return {
      average: levels.length ? mean.toFixed(2).replace('.', ',') : '–',
      min: levels.length ? Math.min(...levels).toFixed(1).replace('.', ',') : '–',
      max: levels.length ? Math.max(...levels).toFixed(1).replace('.', ',') : '–',
      days,
      period: dates.length ? `${this.formatDate(dates[0])} – ${this.formatDate(dates[dates.length - 1])}` : '–',
      count: levels.length,
      dailyAverage: days ? Math.round(levels.length / days) : 0,
      timeInRange: levels.length ? Math.round((inRange / levels.length) * 100) : null,
      variabilityCv: cv === null ? null : Number(cv.toFixed(1)),
    };
  });
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly warnings = computed<WarningItem[]>(() => {
    const records = this.records();
    if (!records.length) {
      return [];
    }

    const warningDaysLimit = this.needleReplacementWarningDays();
    const warningAdministrationsLimit = this.needleReplacementWarningAdministrations();
    const lastNeedleReplacementDate = records
      .filter((record) => record.needleReplaced)
      .map((record) => record.date)
      .sort()
      .at(-1);
    const referenceDate = lastNeedleReplacementDate ?? records.map((record) => record.date).sort()[0];
    if (!referenceDate) return [];

    const daysSinceReplacement = this.daysBetweenDates(referenceDate, this.todayDate());
    const insulinSinceReplacement = records.reduce((sum, record) =>
      record.date >= referenceDate ? sum + record.insulinAdministrations.length : sum, 0);
    const reachedDaysLimit = daysSinceReplacement >= warningDaysLimit;
    const reachedAdministrationsLimit = insulinSinceReplacement >= warningAdministrationsLimit;
    if (!reachedDaysLimit && !reachedAdministrationsLimit) {
      return [];
    }

    const prefix = lastNeedleReplacementDate
      ? `Az utolsó tűcsere: ${referenceDate}.`
      : `Még nem volt jelölt tűcsere. Az első naplózott nap: ${referenceDate}.`;
    return [{
      id: 'needle-replacement-due',
      title: 'Tűcsere esedékes',
      message: `${prefix} Azóta ${daysSinceReplacement} nap telt el és ${insulinSinceReplacement} inzulin beadás történt. A beállított korlát: ${warningDaysLimit} nap vagy ${warningAdministrationsLimit} beadás.`,
    }];
  });

  constructor() {
    this.loadSettings();
    effect(() => {
      if (this.showOverview()) {
        this.adviceTipsService.start();
      } else {
        this.adviceTipsService.stop();
      }
    });
  }

  ngOnDestroy(): void {
    if (this.viewSwitchTimeoutId !== null) {
      clearTimeout(this.viewSwitchTimeoutId);
      this.viewSwitchTimeoutId = null;
    }
    if (this.compactViewSwitchTimeoutId !== null) {
      clearTimeout(this.compactViewSwitchTimeoutId);
      this.compactViewSwitchTimeoutId = null;
    }
    if (this.compactViewFadeTimeoutId !== null) {
      clearTimeout(this.compactViewFadeTimeoutId);
      this.compactViewFadeTimeoutId = null;
    }
    this.adviceTipsService.stop();
  }

  protected addRecord(record: DailyRecord): void {
    this.records.update((records) => {
      const index = records.findIndex((existing) => existing.date === record.date);
      if (index < 0) {
        return [...records, record];
      }
      const existing = records[index];
      const insulinReplaced = existing.insulinReplaced || record.insulinReplaced;
      const updated: DailyRecord = {
        ...existing,
        needleReplaced: existing.needleReplaced || record.needleReplaced || insulinReplaced,
        insulinReplaced,
        bloodGlucoseMeasurements: [...existing.bloodGlucoseMeasurements, ...record.bloodGlucoseMeasurements],
        insulinAdministrations: [...existing.insulinAdministrations, ...record.insulinAdministrations],
        diaryEntries: [...existing.diaryEntries, ...record.diaryEntries],
        medicines: [...existing.medicines, ...record.medicines],
        sleep: this.mergeSleep(existing.sleep ?? null, record.sleep ?? null),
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
    this.replaceRecord(records, recordIndex, {
      ...change.record,
      needleReplaced: change.needleReplaced || change.insulinReplaced,
      insulinReplaced: change.insulinReplaced,
    }, false);
  }

  protected changeSleep(change: SleepChange): void {
    const { record } = change.selection;
    const records = this.records();
    const recordIndex = records.indexOf(record);
    if (recordIndex < 0) {
      this.error.set('Az alvásbejegyzéshez tartozó nap már nem található, a módosítás nem történt meg.');
      return;
    }

    const sleep = { ...(record.sleep ?? {}), quality: normalizeSleepQuality(record.sleep?.quality) };
    if (!change.sleep) {
      if (change.selection.kind === 'wakeUpTime') {
        sleep.wakeUpTime = null;
      } else {
        sleep.bedTime = null;
      }
    } else if (change.sleep.kind === 'wakeUpTime') {
      sleep.wakeUpTime = change.sleep.time;
      sleep.quality = normalizeSleepQuality(change.sleep.quality);
      if (change.selection.kind === 'bedTime') {
        sleep.bedTime = null;
      }
    } else {
      sleep.bedTime = change.sleep.time;
      if (change.selection.kind === 'wakeUpTime') {
        sleep.wakeUpTime = null;
      }
    }
    const normalizedSleep = sleep.wakeUpTime || sleep.bedTime
      ? { wakeUpTime: sleep.wakeUpTime, bedTime: sleep.bedTime, quality: normalizeSleepQuality(sleep.quality) }
      : null;
    this.replaceRecord(records, recordIndex, { ...record, sleep: normalizedSleep }, !change.sleep);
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
    defaultDateFilterLastDaysValue: string,
    defaultWakeUpTimeValue: string,
    defaultBedTimeValue: string,
    overviewModules: OverviewModules,
  ): void {
    this.settingsError.set('');
    const days = Number(daysValue);
    const administrations = Number(administrationsValue);
    const tirLower = Number(tirLowerValue);
    const tirUpper = Number(tirUpperValue);
    const defaultMedicineDiaryDescription = defaultMedicineDiaryDescriptionValue.trim();
    const defaultDateFilterLastDays = Number(defaultDateFilterLastDaysValue);
    const defaultWakeUpTime = defaultWakeUpTimeValue.trim();
    const defaultBedTime = defaultBedTimeValue.trim();
    if (!Number.isInteger(days) || days < 1 || !Number.isInteger(administrations) || administrations < 1) {
      this.settingsError.set('A tűcsere korlátok csak pozitív egész számok lehetnek.');
      return;
    }
    if (!Number.isFinite(tirLower) || !Number.isFinite(tirUpper) || tirLower < 0 || tirUpper < 0 || tirLower > tirUpper) {
      this.settingsError.set('A vércukor céltartományhoz nem negatív értékeket adjon meg, ahol az alsó határ nem nagyobb a felsőnél.');
      return;
    }
    if (!Number.isInteger(defaultDateFilterLastDays) || defaultDateFilterLastDays < 1) {
      this.settingsError.set('Az alapértelmezett dátumszűrő napjai csak pozitív egész szám lehet.');
      return;
    }
    if ((defaultWakeUpTime && !this.isValidTime(defaultWakeUpTime)) ||
        (defaultBedTime && !this.isValidTime(defaultBedTime))) {
      this.settingsError.set('Az alvás alapértékeknél érvényes időpontot adjon meg (óra:perc).');
      return;
    }

    this.needleReplacementWarningDays.set(days);
    this.needleReplacementWarningAdministrations.set(administrations);
    this.tirLowerBound.set(tirLower);
    this.tirUpperBound.set(tirUpper);
    this.defaultMedicineDiaryDescription.set(defaultMedicineDiaryDescription);
    this.defaultDateFilterLastDays.set(defaultDateFilterLastDays);
    this.defaultWakeUpTime.set(defaultWakeUpTime);
    this.defaultBedTime.set(defaultBedTime);
    this.overviewModules.set(overviewModules);
    localStorage.setItem(App.NEEDLE_WARNING_DAYS_STORAGE_KEY, String(days));
    localStorage.setItem(App.NEEDLE_WARNING_ADMINISTRATIONS_STORAGE_KEY, String(administrations));
    localStorage.setItem(App.TIR_LOWER_BOUND_STORAGE_KEY, String(tirLower));
    localStorage.setItem(App.TIR_UPPER_BOUND_STORAGE_KEY, String(tirUpper));
    localStorage.setItem(App.DEFAULT_MEDICINE_DIARY_DESCRIPTION_STORAGE_KEY, defaultMedicineDiaryDescription);
    localStorage.setItem(App.DEFAULT_DATE_FILTER_LAST_DAYS_STORAGE_KEY, String(defaultDateFilterLastDays));
    localStorage.setItem(App.DEFAULT_WAKE_UP_TIME_STORAGE_KEY, defaultWakeUpTime);
    localStorage.setItem(App.DEFAULT_BED_TIME_STORAGE_KEY, defaultBedTime);
    localStorage.setItem(App.OVERVIEW_MODULES_STORAGE_KEY, JSON.stringify(overviewModules));
    this.dateFrom.set(this.startOfLastDays(defaultDateFilterLastDays));
    this.dateTo.set(this.todayDate());
    this.settingsDialog().nativeElement.close();
  }

  private replaceRecord(records: DailyRecord[], index: number, record: DailyRecord, deleted: boolean): void {
    const updated = [...records];
    if (deleted && !record.bloodGlucoseMeasurements.length && !record.insulinAdministrations.length &&
        !record.diaryEntries.length && !record.medicines.length && !record.needleReplaced && !record.insulinReplaced && !this.hasSleep(record.sleep)) {
      updated.splice(index, 1);
    } else {
      updated[index] = record;
    }
    this.records.set(updated);
  }

  private mergeSleep(
    existing: DailyRecord['sleep'],
    incoming: DailyRecord['sleep'],
  ): DailyRecord['sleep'] {
    if (!existing && !incoming) {
      return null;
    }
    const wakeUpTime = incoming?.wakeUpTime ?? existing?.wakeUpTime ?? null;
    const bedTime = incoming?.bedTime ?? existing?.bedTime ?? null;
    if (!wakeUpTime && !bedTime) {
      return null;
    }
    const quality = incoming?.quality ?? existing?.quality ?? DEFAULT_SLEEP_QUALITY;
    return { wakeUpTime, bedTime, quality };
  }

  private hasSleep(sleep: DailyRecord['sleep']): boolean {
    return !!(sleep?.wakeUpTime || sleep?.bedTime);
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
    if (this.clearSelectedOnly()) {
      const from = this.dateFrom();
      const to = this.dateTo();
      this.records.update((records) =>
        records.filter((record) =>
          (from && record.date < from) || (to && record.date > to),
        ),
      );
    } else {
      this.records.set([]);
    }
    this.error.set('');
    this.loading.set(false);
  }

  protected toggleOverview(): void {
    if (this.viewFading()) {
      return;
    }
    this.viewFading.set(true);
    this.viewSwitchTimeoutId = setTimeout(() => {
      this.showOverview.update((value) => !value);
      this.viewFading.set(false);
      this.viewSwitchTimeoutId = null;
    }, 170);
  }

  protected toggleCompactView(): void {
    if (this.tableViewFading()) {
      return;
    }
    this.tableViewFading.set(true);
    this.compactViewSwitchTimeoutId = setTimeout(() => {
      this.compactView.update((value) => !value);
      this.compactViewSwitchTimeoutId = null;
    }, 90);
    this.compactViewFadeTimeoutId = setTimeout(() => {
      this.tableViewFading.set(false);
      this.compactViewFadeTimeoutId = null;
    }, 170);
  }

  protected insertSampleDays(): void {
    this.records.set(this.sampleDataService.createSampleDays(7));
    this.error.set('');
  }

  protected showNextAdvice(): void {
    this.adviceTipsService.showNextAdvice();
  }

  private startOfLastDays(lastDays: number): string {
    const now = new Date();
    now.setDate(now.getDate() - (lastDays - 1));
    return this.dateString(now);
  }

  private formatDate(date: string): string {
    const [year, month, day] = date.split('-');
    return `${year}. ${month}. ${day}.`;
  }

  private formatDateOrDash(date: string): string {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? this.formatDate(date) : '–';
  }

  private todayDate(): string {
    return this.dateString(new Date());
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

    const defaultDateFilterLastDays = this.readStoredPositiveInteger(
      App.DEFAULT_DATE_FILTER_LAST_DAYS_STORAGE_KEY,
      DEFAULT_DATE_FILTER_LAST_DAYS,
    );
    this.defaultDateFilterLastDays.set(defaultDateFilterLastDays);
    const defaultWakeUpTime = this.readStoredString(App.DEFAULT_WAKE_UP_TIME_STORAGE_KEY, '');
    const defaultBedTime = this.readStoredString(App.DEFAULT_BED_TIME_STORAGE_KEY, '');
    this.defaultWakeUpTime.set(this.isValidTime(defaultWakeUpTime) ? defaultWakeUpTime : '');
    this.defaultBedTime.set(this.isValidTime(defaultBedTime) ? defaultBedTime : '');
    this.overviewModules.set(this.readStoredOverviewModules());
    this.dateFrom.set(this.startOfLastDays(defaultDateFilterLastDays));
    this.dateTo.set(this.todayDate());
  }

  private isValidTime(value: string): boolean {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value);
    return !!match && Number(match[1]) <= 23 && Number(match[2]) <= 59;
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

  private readStoredOverviewModules(): OverviewModules {
    const stored = localStorage.getItem(App.OVERVIEW_MODULES_STORAGE_KEY);
    if (!stored) {
      return { ...DEFAULT_OVERVIEW_MODULES };
    }

    try {
      const parsed = JSON.parse(stored) as Partial<OverviewModules>;
      return {
        warnings: typeof parsed.warnings === 'boolean' ? parsed.warnings : DEFAULT_OVERVIEW_MODULES.warnings,
        variability: typeof parsed.variability === 'boolean' ? parsed.variability : DEFAULT_OVERVIEW_MODULES.variability,
        estimatedHbA1c: typeof parsed.estimatedHbA1c === 'boolean' ? parsed.estimatedHbA1c : DEFAULT_OVERVIEW_MODULES.estimatedHbA1c,
        tir: typeof parsed.tir === 'boolean' ? parsed.tir : DEFAULT_OVERVIEW_MODULES.tir,
        sleepCorrelation: typeof parsed.sleepCorrelation === 'boolean' ? parsed.sleepCorrelation : DEFAULT_OVERVIEW_MODULES.sleepCorrelation,
        topMealSpikes: typeof parsed.topMealSpikes === 'boolean' ? parsed.topMealSpikes : DEFAULT_OVERVIEW_MODULES.topMealSpikes,
        glucoseCurves: typeof parsed.glucoseCurves === 'boolean' ? parsed.glucoseCurves : DEFAULT_OVERVIEW_MODULES.glucoseCurves,
        mealPattern: typeof parsed.mealPattern === 'boolean' ? parsed.mealPattern : DEFAULT_OVERVIEW_MODULES.mealPattern,
        postprandialJump: typeof parsed.postprandialJump === 'boolean' ? parsed.postprandialJump : DEFAULT_OVERVIEW_MODULES.postprandialJump,
        dailyTrend: typeof parsed.dailyTrend === 'boolean' ? parsed.dailyTrend : DEFAULT_OVERVIEW_MODULES.dailyTrend,
        weeklyTrend: typeof parsed.weeklyTrend === 'boolean' ? parsed.weeklyTrend : DEFAULT_OVERVIEW_MODULES.weeklyTrend,
      };
    } catch {
      return { ...DEFAULT_OVERVIEW_MODULES };
    }
  }

  private dateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
