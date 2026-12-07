import { ChangeDetectorRef, Component, ElementRef, inject, output, viewChild } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MeasurementChange, MeasurementSelection } from '../../models/daily-record.model';

@Component({
  selector: 'app-edit-measurement-dialog',
  imports: [FormsModule],
  templateUrl: './edit-measurement-dialog.component.html',
  styleUrl: '../create-data-dialog/create-data-dialog.component.scss',
})
export class EditMeasurementDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly deleteConfirmDialog = viewChild.required<ElementRef<HTMLDialogElement>>('deleteConfirmDialog');
  private readonly form = viewChild.required(NgForm);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private selection!: MeasurementSelection;
  readonly changed = output<MeasurementChange>();

  protected time = '';
  protected glucoseLevel: number | null = null;

  open(selection: MeasurementSelection): void {
    this.selection = selection;
    const [hour, minute] = selection.measurement.time.split(':');
    this.time = `${hour.padStart(2, '0')}:${minute}`;
    this.glucoseLevel = selection.measurement.glucoseLevel;
    this.form().resetForm({ time: this.time, glucoseLevel: this.glucoseLevel });
    this.changeDetector.detectChanges();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected save(form: NgForm): void {
    if (form.invalid || this.glucoseLevel === null) {
      return;
    }
    this.changed.emit({
      selection: this.selection,
      measurement: { ...this.selection.measurement, time: this.time, glucoseLevel: this.glucoseLevel },
    });
    this.close();
  }

  protected delete(): void {
    this.deleteConfirmDialog().nativeElement.showModal();
  }

  protected confirmDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
    this.changed.emit({ selection: this.selection, measurement: null });
    this.close();
  }

  protected cancelDelete(): void {
    this.deleteConfirmDialog().nativeElement.close();
  }
}
