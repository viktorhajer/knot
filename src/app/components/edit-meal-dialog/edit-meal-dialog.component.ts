import { ChangeDetectorRef, Component, ElementRef, inject, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MealChange, MealSelection, MedicineChange, MedicineSelection } from '../../models/daily-record.model';

@Component({
  selector: 'app-edit-meal-dialog',
  imports: [FormsModule],
  templateUrl: './edit-meal-dialog.component.html',
  styleUrl: '../create-data-dialog/create-data-dialog.component.scss',
})
export class EditMealDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly form = viewChild.required(NgForm);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private selection!: MealSelection | MedicineSelection;
  readonly changed = output<MealChange>();
  readonly medicineChanged = output<MedicineChange>();

  protected time = '';
  protected description = '';
  protected descriptionError = false;

  open(selection: MealSelection | MedicineSelection): void {
    this.selection = selection;
    const entry = 'meal' in selection ? selection.meal : selection.medicine;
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
    if ('meal' in selection) {
      this.changed.emit({ selection, meal: { ...selection.meal, ...fields } });
    } else {
      this.medicineChanged.emit({ selection, medicine: { ...selection.medicine, ...fields } });
    }
    this.close();
  }

  protected delete(): void {
    const selection = this.selection;
    if ('meal' in selection) {
      this.changed.emit({ selection, meal: null });
    } else {
      this.medicineChanged.emit({ selection, medicine: null });
    }
    this.close();
  }
}
