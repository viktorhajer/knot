import { ChangeDetectorRef, Component, ElementRef, inject, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { DiaryEntryChange, DiaryEntrySelection, MedicineChange, MedicineSelection } from '../../models/daily-record.model';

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
  private selection!: DiaryEntrySelection | MedicineSelection;
  readonly changed = output<DiaryEntryChange>();
  readonly medicineChanged = output<MedicineChange>();

  protected time = '';
  protected description = '';
  protected descriptionError = false;

  open(selection: DiaryEntrySelection | MedicineSelection): void {
    this.selection = selection;
    const entry = 'diaryEntry' in selection ? selection.diaryEntry : selection.medicine;
    const [hour, minute] = entry.time.split(':');
    this.time = `${hour.padStart(2, '0')}:${minute}`;
    this.description = entry.description;
    this.descriptionError = false;
    this.form().resetForm({ time: this.time, description: this.description });
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected save(form: NgForm): void {
    this.descriptionError = !this.description.trim();
    if (form.invalid || this.descriptionError) {
      return;
    }
    const selection = this.selection;
    const fields = { time: this.time, description: this.description.trim() };
    if ('diaryEntry' in selection) {
      this.changed.emit({ selection, diaryEntry: { ...selection.diaryEntry, ...fields } });
    } else {
      this.medicineChanged.emit({ selection, medicine: { ...selection.medicine, ...fields } });
    }
    this.close();
  }

  protected delete(): void {
    this.deleteConfirmDialog().nativeElement.showModal();
  }

  protected confirmDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
    const selection = this.selection;
    if ('diaryEntry' in selection) {
      this.changed.emit({ selection, diaryEntry: null });
    } else {
      this.medicineChanged.emit({ selection, medicine: null });
    }
    this.close();
  }

  protected cancelDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
  }
}
