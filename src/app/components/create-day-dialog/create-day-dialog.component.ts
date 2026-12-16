import { ChangeDetectorRef, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import {
  ACTIVITY_DIARY_ENTRY_TYPE,
  DEFAULT_DIARY_ENTRY_TYPE,
  DailyRecord,
  SleepQuality,
} from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS } from '../../models/measurement-columns';
import { DEFAULT_SLEEP_QUALITY, SLEEP_QUALITY_OPTIONS } from '../../models/sleep-quality';

interface GlucoseField {
  title: string;
  meal: string;
  mealRelation: string;
  time: string;
  glucoseLevel: number | null;
}

interface DiaryRow {
  time: string;
  description: string;
  entryType: 'meal' | 'activity' | 'medicine';
}

@Component({
  selector: 'app-create-day-dialog',
  imports: [FormsModule],
  templateUrl: './create-day-dialog.component.html',
  styleUrl: './create-day-dialog.component.scss',
})
export class CreateDayDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly closeConfirmDialog = viewChild.required<ElementRef<HTMLDialogElement>>('closeConfirmDialog');
  private readonly form = viewChild.required(NgForm);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly defaultMedicineDiaryDescription = input('');
  readonly defaultWakeUpTime = input('');
  readonly defaultBedTime = input('');
  readonly created = output<DailyRecord>();

  protected date = '';
  protected wakeUpTime = '';
  protected sleepQuality: SleepQuality = DEFAULT_SLEEP_QUALITY;
  protected bedTime = '';
  protected needleReplaced = false;
  protected insulinReplaced = false;
  protected glucoseFields: GlucoseField[] = [];
  protected insulinTimes = ['', '', '', ''];
  protected diaryRows: DiaryRow[] = [];
  protected validationError = '';
  protected readonly sleepQualityOptions = SLEEP_QUALITY_OPTIONS;

  open(): void {
    const now = new Date();
    now.setDate(now.getDate() - 1);
    const pad = (value: number) => String(value).padStart(2, '0');
    this.date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    this.wakeUpTime = this.normalize(this.defaultWakeUpTime());
    this.sleepQuality = DEFAULT_SLEEP_QUALITY;
    this.bedTime = this.normalize(this.defaultBedTime());
    this.needleReplaced = false;
    this.insulinReplaced = false;
    this.glucoseFields = MEASUREMENT_COLUMNS.map((column) => ({
      title: column.title,
      meal: column.meal,
      mealRelation: column.relation ?? '',
      time: '',
      glucoseLevel: null,
    }));
    this.insulinTimes = ['', '', '', ''];
    this.diaryRows = [{ time: '', description: '', entryType: 'meal' }];
    this.validationError = '';
    this.form().resetForm({
      date: this.date,
      wakeUpTime: this.wakeUpTime,
      sleepQuality: this.sleepQuality,
      bedTime: this.bedTime,
      needleReplaced: false,
      insulinReplaced: false,
    });
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected requestClose(): void {
    if (this.hasAnyEnteredData()) {
      this.closeConfirmDialog().nativeElement.showModal();
      return;
    }
    this.close();
  }

  protected onDialogCancel(event: Event): void {
    event.preventDefault();
    this.requestClose();
  }

  protected addDiaryRow(): void {
    const newIndex = this.diaryRows.length;
    this.diaryRows = [...this.diaryRows, { time: '', description: '', entryType: 'meal' }];
    this.changeDetector.detectChanges();
    this.focusDiaryTimeInput(newIndex);
  }

  protected onDiaryTypeChange(index: number, entryType: DiaryRow['entryType']): void {
    const row = this.diaryRows[index];
    if (!row) {
      return;
    }
    row.entryType = entryType;
    if (entryType === 'medicine' && !this.normalize(row.description)) {
      row.description = this.normalize(this.defaultMedicineDiaryDescription());
    }
  }

  protected onInsulinReplacementChange(checked: boolean): void {
    this.insulinReplaced = checked;
    if (checked) {
      this.needleReplaced = true;
    }
  }

  protected confirmCloseWithoutSave(): void {
    this.closeConfirmDialog().nativeElement.close();
    this.close();
  }

  protected cancelCloseWithoutSave(): void {
    this.closeConfirmDialog().nativeElement.close();
  }

  protected isSaveDisabled(form: NgForm): boolean {
    return form.invalid || !this.hasAnySavableData() || this.hasIncompleteData();
  }

  protected save(form: NgForm): void {
    this.validationError = '';
    if (form.invalid) {
      return;
    }

    const bloodGlucoseMeasurements: DailyRecord['bloodGlucoseMeasurements'] = [];
    for (const field of this.glucoseFields) {
      const time = this.normalize(field.time);
      const hasTime = !!time;
      const hasValue = field.glucoseLevel !== null;
      if (hasTime !== hasValue) {
        this.validationError = `A "${field.title}" mérésnél az időpontot és a vércukorszintet is ki kell tölteni.`;
        return;
      }
      if (!hasTime) {
        continue;
      }
      bloodGlucoseMeasurements.push({
        time,
        meal: field.meal,
        mealRelation: field.mealRelation,
        glucoseLevel: field.glucoseLevel as number,
      });
    }

    const insulinAdministrations = this.insulinTimes
      .map((time) => this.normalize(time))
      .filter((time) => !!time)
      .map((time) => ({ time }));

    const diaryEntries: DailyRecord['diaryEntries'] = [];
    const medicines: DailyRecord['medicines'] = [];
    for (const [index, row] of this.diaryRows.entries()) {
      const diaryTime = this.normalize(row.time);
      const diaryDescription = this.normalize(row.description);
      const hasDiaryTime = !!diaryTime;
      const hasDiaryDescription = !!diaryDescription;
      if (hasDiaryTime !== hasDiaryDescription) {
        this.validationError = `A napló ${index + 1}. sorában az időpontot és a bejegyzést is ki kell tölteni.`;
        return;
      }
      if (!hasDiaryTime) {
        continue;
      }
      if (row.entryType === 'medicine') {
        medicines.push({ time: diaryTime, description: diaryDescription });
      } else {
        diaryEntries.push({
          time: diaryTime,
          description: diaryDescription,
          type: row.entryType === 'activity' ? ACTIVITY_DIARY_ENTRY_TYPE : DEFAULT_DIARY_ENTRY_TYPE,
        });
      }
    }

    this.created.emit({
      date: this.date,
      needleReplaced: this.needleReplaced || this.insulinReplaced,
      insulinReplaced: this.insulinReplaced,
      bloodGlucoseMeasurements,
      insulinAdministrations,
      diaryEntries,
      medicines,
      sleep: this.normalize(this.wakeUpTime) || this.normalize(this.bedTime)
        ? {
          wakeUpTime: this.normalize(this.wakeUpTime) || null,
          bedTime: this.normalize(this.bedTime) || null,
          quality: this.sleepQuality,
        }
        : null,
    });
    this.close();
  }

  private normalize(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private hasAnyEnteredData(): boolean {
    return this.needleReplaced || this.insulinReplaced || !!this.normalize(this.wakeUpTime) || !!this.normalize(this.bedTime) ||
      this.glucoseFields.some((field) => this.normalize(field.time) || field.glucoseLevel !== null) ||
      this.insulinTimes.some((time) => this.normalize(time)) ||
      this.diaryRows.some((row) => this.normalize(row.time) || this.normalize(row.description) || row.entryType !== 'meal');
  }

  private hasAnySavableData(): boolean {
    return !!this.normalize(this.wakeUpTime) || !!this.normalize(this.bedTime) ||
      this.glucoseFields.some((field) => this.normalize(field.time) && field.glucoseLevel !== null) ||
      this.insulinTimes.some((time) => this.normalize(time)) ||
      this.diaryRows.some((row) => this.normalize(row.time) && this.normalize(row.description));
  }

  private hasIncompleteData(): boolean {
    return this.glucoseFields.some((field) => {
      const hasTime = !!this.normalize(field.time);
      const hasValue = field.glucoseLevel !== null;
      return hasTime !== hasValue;
    }) || this.diaryRows.some((row) => {
      const hasTime = !!this.normalize(row.time);
      const hasDescription = !!this.normalize(row.description);
      return hasTime !== hasDescription;
    });
  }

  private focusDiaryTimeInput(index: number): void {
    this.focusDiaryTimeInputWithRetry(index, 0);
  }

  private focusDiaryTimeInputWithRetry(index: number, attempt: number): void {
    setTimeout(() => {
      const timeInput = this.dialog().nativeElement
        .querySelector<HTMLInputElement>(`#diary-time-${index}`);
      if (!timeInput) {
        if (attempt < 5) {
          this.focusDiaryTimeInputWithRetry(index, attempt + 1);
        }
        return;
      }

      const row = timeInput.closest<HTMLElement>('.diary-row');
      const scrollContainer = this.dialog().nativeElement.querySelector<HTMLElement>('.form-scroll');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      } else if (row) {
        row.scrollIntoView(false);
      }

      try {
        timeInput.focus({ preventScroll: true });
      } catch {
        timeInput.focus();
      }
    }, 0);
  }
}
