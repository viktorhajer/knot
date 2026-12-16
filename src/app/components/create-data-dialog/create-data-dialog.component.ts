import { ChangeDetectorRef, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import {
  ACTIVITY_DIARY_ENTRY_TYPE,
  DEFAULT_DIARY_ENTRY_TYPE,
  DiaryEntryType,
  DailyRecord,
  SleepQuality,
} from '../../models/daily-record.model';
import { DEFAULT_SLEEP_QUALITY, SLEEP_QUALITY_OPTIONS } from '../../models/sleep-quality';

type DataType = 'glucose' | 'insulin' | 'diaryEntry' | 'medicine' | 'sleep';
type MealType = 'r' | 'e' | 'v' | 'l';
type MealRelation = 'AC' | 'PC' | '';
type SleepType = 'wake' | 'bed';

@Component({
  selector: 'app-create-data-dialog',
  imports: [FormsModule],
  templateUrl: './create-data-dialog.component.html',
  styleUrl: './create-data-dialog.component.scss',
})
export class CreateDataDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly form = viewChild.required(NgForm);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly defaultWakeUpTime = input('');
  readonly defaultBedTime = input('');
  readonly created = output<DailyRecord>();

  protected type: DataType = 'glucose';
  protected date = '';
  protected time = '';
  protected glucoseLevel: number | null = null;
  protected meal: MealType = 'r';
  protected mealRelation: MealRelation = 'AC';
  protected sleepType: SleepType = 'wake';
  protected sleepQuality: SleepQuality = DEFAULT_SLEEP_QUALITY;
  protected readonly sleepQualityOptions = SLEEP_QUALITY_OPTIONS;
  protected diaryEntryType: DiaryEntryType = DEFAULT_DIARY_ENTRY_TYPE;
  protected readonly diaryEntryTypeOptions = [
    { value: DEFAULT_DIARY_ENTRY_TYPE, label: 'Étkezés' },
    { value: ACTIVITY_DIARY_ENTRY_TYPE, label: 'Aktivitás' },
  ] as const;
  protected description = '';
  protected descriptionError = false;

  open(): void {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    this.form().resetForm({
      type: 'glucose',
      date,
      time,
      glucoseLevel: null,
      meal: 'r',
      mealRelation: 'AC',
      sleepType: 'wake',
      sleepQuality: DEFAULT_SLEEP_QUALITY,
      diaryEntryType: DEFAULT_DIARY_ENTRY_TYPE,
      description: '',
    });
    this.type = 'glucose';
    this.date = date;
    this.time = time;
    this.glucoseLevel = null;
    this.meal = 'r';
    this.mealRelation = 'AC';
    this.sleepType = 'wake';
    this.sleepQuality = DEFAULT_SLEEP_QUALITY;
    this.diaryEntryType = DEFAULT_DIARY_ENTRY_TYPE;
    this.description = '';
    this.descriptionError = false;
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected changeMeal(meal: MealType): void {
    this.meal = meal;
    if (meal === 'l') {
      this.mealRelation = '';
    } else if (this.mealRelation === '') {
      this.mealRelation = 'AC';
    }
  }

  protected changeType(type: DataType): void {
    this.type = type;
    if (type !== 'sleep') {
      return;
    }
    this.sleepType = 'wake';
    const defaultTime = this.defaultTimeForSleepType(this.sleepType);
    if (defaultTime) {
      this.time = defaultTime;
    }
  }

  protected changeSleepType(sleepType: SleepType): void {
    this.sleepType = sleepType;
    const defaultTime = this.defaultTimeForSleepType(sleepType);
    if (defaultTime) {
      this.time = defaultTime;
    }
  }

  protected add(form: NgForm): void {
    this.descriptionError = (this.type === 'diaryEntry' || this.type === 'medicine') && !this.description.trim();
    if (form.invalid || this.descriptionError) {
      return;
    }

    const record: DailyRecord = {
      date: this.date,
      needleReplaced: false,
      insulinReplaced: false,
      bloodGlucoseMeasurements: [],
      insulinAdministrations: [],
      diaryEntries: [],
      medicines: [],
    };
    if (this.type === 'glucose' && this.glucoseLevel !== null) {
      record.bloodGlucoseMeasurements.push({
        time: this.time, meal: this.meal, mealRelation: this.mealRelation, glucoseLevel: this.glucoseLevel,
      });
    } else if (this.type === 'insulin') {
      record.insulinAdministrations.push({ time: this.time });
    } else if (this.type === 'diaryEntry') {
      record.diaryEntries.push({ time: this.time, description: this.description.trim(), type: this.diaryEntryType });
    } else if (this.type === 'medicine') {
      record.medicines.push({ time: this.time, description: this.description.trim() });
    } else if (this.type === 'sleep') {
      record.sleep = this.sleepType === 'wake'
        ? { wakeUpTime: this.time, quality: this.sleepQuality }
        : { bedTime: this.time };
    } else {
      return;
    }
    this.created.emit(record);
    this.close();
  }

  protected isSaveDisabled(form: NgForm): boolean {
    if (form.invalid) {
      return true;
    }
    return (this.type === 'diaryEntry' || this.type === 'medicine') && !this.description.trim();
  }

  private defaultTimeForSleepType(type: SleepType): string {
    return type === 'wake' ? this.defaultWakeUpTime().trim() : this.defaultBedTime().trim();
  }
}
