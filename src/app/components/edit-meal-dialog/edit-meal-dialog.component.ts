import { ChangeDetectorRef, Component, ElementRef, inject, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import {
  ACTIVITY_DIARY_ENTRY_TYPE,
  DEFAULT_DIARY_ENTRY_TYPE,
  DiaryEntryChange,
  DiaryEntryType,
  DiaryEntrySelection,
  MedicineChange,
  MedicineSelection,
  SleepChange,
  SleepKind,
  SleepQuality,
  SleepSelection,
} from '../../models/daily-record.model';
import {
  DEFAULT_SLEEP_QUALITY,
  SLEEP_QUALITY_OPTIONS,
  normalizeSleepQuality,
} from '../../models/sleep-quality';

@Component({
  selector: 'app-edit-meal-dialog',
  imports: [FormsModule],
  templateUrl: './edit-meal-dialog.component.html',
  styleUrl: '../create-data-dialog/create-data-dialog.component.scss',
})
export class EditMealDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly deleteConfirmDialog = viewChild.required<ElementRef<HTMLDialogElement>>('deleteConfirmDialog');
  private readonly form = viewChild.required(NgForm);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected selection: DiaryEntrySelection | MedicineSelection | SleepSelection | null = null;
  readonly changed = output<DiaryEntryChange>();
  readonly medicineChanged = output<MedicineChange>();
  readonly sleepChanged = output<SleepChange>();

  protected time = '';
  protected description = '';
  protected diaryEntryType: DiaryEntryType = DEFAULT_DIARY_ENTRY_TYPE;
  protected readonly diaryEntryTypeOptions = [
    { value: DEFAULT_DIARY_ENTRY_TYPE, label: 'Étkezés' },
    { value: ACTIVITY_DIARY_ENTRY_TYPE, label: 'Aktivitás' },
  ] as const;
  protected sleepKind: SleepKind = 'wakeUpTime';
  protected sleepQuality: SleepQuality = DEFAULT_SLEEP_QUALITY;
  protected readonly sleepQualityOptions = SLEEP_QUALITY_OPTIONS;
  protected descriptionError = false;

  open(selection: DiaryEntrySelection | MedicineSelection | SleepSelection): void {
    this.selection = selection;
    const time = 'diaryEntry' in selection
      ? selection.diaryEntry.time
      : 'medicine' in selection
        ? selection.medicine.time
        : selection.time;
    const [hour, minute] = time.split(':');
    this.time = `${hour.padStart(2, '0')}:${minute}`;
    this.description = 'diaryEntry' in selection
      ? selection.diaryEntry.description
      : 'medicine' in selection
        ? selection.medicine.description
        : '';
    this.diaryEntryType = 'diaryEntry' in selection
      ? selection.diaryEntry.type ?? DEFAULT_DIARY_ENTRY_TYPE
      : DEFAULT_DIARY_ENTRY_TYPE;
    this.sleepKind = 'kind' in selection ? selection.kind : 'wakeUpTime';
    this.sleepQuality = normalizeSleepQuality(selection.record.sleep?.quality);
    this.descriptionError = false;
    this.form().resetForm({
      time: this.time,
      description: this.description,
      diaryEntryType: this.diaryEntryType,
      sleepKind: this.sleepKind,
      sleepQuality: this.sleepQuality,
    });
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected save(form: NgForm): void {
    if (!this.selection) {
      return;
    }
    this.descriptionError = !this.isSleepSelection(this.selection) && !this.description.trim();
    if (form.invalid || this.descriptionError) {
      return;
    }
    const selection = this.selection;
    if (this.isSleepSelection(selection)) {
      this.sleepChanged.emit({
        selection,
        sleep: this.sleepKind === 'wakeUpTime'
          ? { kind: this.sleepKind, time: this.time, quality: this.sleepQuality }
          : { kind: this.sleepKind, time: this.time },
      });
    } else if ('diaryEntry' in selection) {
      const fields = { time: this.time, description: this.description.trim(), type: this.diaryEntryType };
      this.changed.emit({ selection, diaryEntry: { ...selection.diaryEntry, ...fields } });
    } else {
      const fields = { time: this.time, description: this.description.trim() };
      this.medicineChanged.emit({ selection, medicine: { ...selection.medicine, ...fields } });
    }
    this.close();
  }

  protected delete(): void {
    this.deleteConfirmDialog().nativeElement.showModal();
  }

  protected confirmDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
    if (!this.selection) {
      this.close();
      return;
    }
    const selection = this.selection;
    if (this.isSleepSelection(selection)) {
      this.sleepChanged.emit({ selection, sleep: null });
    } else if ('diaryEntry' in selection) {
      this.changed.emit({ selection, diaryEntry: null });
    } else {
      this.medicineChanged.emit({ selection, medicine: null });
    }
    this.close();
  }

  protected cancelDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
  }

  protected isSleepSelection(
    selection: DiaryEntrySelection | MedicineSelection | SleepSelection | null,
  ): selection is SleepSelection {
    return !!selection && 'kind' in selection;
  }

  protected isDiaryEntrySelection(
    selection: DiaryEntrySelection | MedicineSelection | SleepSelection | null,
  ): selection is DiaryEntrySelection {
    return !!selection && 'diaryEntry' in selection;
  }
}
