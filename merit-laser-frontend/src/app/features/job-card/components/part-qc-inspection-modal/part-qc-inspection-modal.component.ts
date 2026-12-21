import { ChangeDetectionStrategy, Component, OnChanges, SimpleChanges, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WorkflowPart } from '../../services/part-workflow.service';
import { resolveFileUrl } from '../../../../core/utils/file-url.util';

export interface PartQcSubmitPayload {
  qualityCheck: Record<string, unknown>;
  inspection: Record<string, unknown>;
}

@Component({
  selector: 'app-part-qc-inspection-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open() && part(); as p) {
      <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" (click)="close.emit()">
        <div class="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-gray-200 shadow-2xl p-6 space-y-5" (click)="$event.stopPropagation()">
          <!-- Header -->
          <div class="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
            <div class="flex items-center gap-3">
              @if (p.preview_image_path) {
                <img [src]="previewUrl(p.preview_image_path)" [alt]="p.part_file_name" class="w-16 h-12 object-contain rounded-lg border border-gray-200 bg-white p-1" />
              }
              <div>
                <h3 class="text-lg font-bold text-gray-900">
                  {{ stage() === 'cutting-qc' ? 'Cutting QC' : 'Bending QC' }} — Quality &amp; Inspection
                </h3>
                <p class="text-xs text-gray-500 mt-0.5">
                  <span class="font-bold text-gray-800">{{ p.part_file_name }}</span>
                  <span> · {{ p.job_number || ('JC #' + p.job_card_id) }}</span>
                  <span> · {{ p.material_name || 'Material' }} {{ p.thickness_mm != null ? p.thickness_mm + 'mm' : '' }}</span>
                  <span> · Qty: <strong>{{ p.placed_qty || p.required_qty || 0 }}</strong></span>
                  <span> · Bends: <strong>{{ p.no_of_bends || 0 }}</strong></span>
                </p>
              </div>
            </div>
            <button type="button" (click)="close.emit()" class="text-gray-400 hover:text-gray-700 text-xl font-bold leading-none">×</button>
          </div>

          <!-- Section 1: Quality Check Parameters -->
          <div class="rounded-xl border border-gray-200 p-4 space-y-3 bg-gray-50/50">
            <h4 class="text-xs font-bold uppercase tracking-wider text-gray-700">1. Quality Check Report Parameters</h4>

            @if (stage() === 'cutting-qc') {
              <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Material</label>
                  <input type="text" [(ngModel)]="materialName" class="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5" />
                </div>
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Thickness (mm)</label>
                  <input type="number" step="0.01" [(ngModel)]="thicknessMm" class="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5" />
                </div>
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Expected Qty</label>
                  <input type="number" [value]="expectedQty" disabled class="w-full rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-gray-600" />
                </div>
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Actual Qty *</label>
                  <input type="number" min="0" [(ngModel)]="actualQty" class="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5" />
                </div>
              </div>
            } @else {
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Expected Strokes (Qty × Bends)</label>
                  <input type="number" [value]="expectedStrokes" disabled class="w-full rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-gray-600" />
                </div>
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Actual Strokes *</label>
                  <input type="number" min="0" [(ngModel)]="actualStrokes" class="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5" />
                </div>
                <div>
                  <label class="block text-gray-500 font-semibold mb-1">Bends / Part</label>
                  <input type="number" [value]="p.no_of_bends || 0" disabled class="w-full rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-gray-600" />
                </div>
              </div>
            }

            @if (hasQtyDeviation()) {
              <div class="text-xs">
                <label class="block text-amber-700 font-semibold mb-1">Deviation Reason *</label>
                <input type="text" [(ngModel)]="deviationReason" placeholder="Explain quantity/stroke mismatch" class="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5" />
              </div>
            }
          </div>

          <!-- Section 2: Inspection Report Parameters -->
          <div class="rounded-xl border border-gray-200 p-4 space-y-4">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold uppercase tracking-wider text-gray-700">2. Inspection Report Parameters</h4>
              <button type="button" (click)="markAllVisualOk()" class="text-xs font-semibold text-emerald-700 hover:underline">
                Mark Visual Checks OK
              </button>
            </div>

            <!-- Dimensional Check -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-gray-600">Dimensional Inspection</span>
                <button type="button" (click)="addDimensionRow()" class="text-[11px] font-semibold text-emerald-700 hover:underline">+ Add Dimension</button>
              </div>
              <div class="space-y-2">
                @for (row of dimensionalRows; track $index) {
                  <div class="grid grid-cols-12 gap-2 text-xs items-center">
                    <input type="text" [(ngModel)]="row.dimension" placeholder="Dimension (e.g. Length)" class="col-span-4 rounded-lg border border-gray-300 px-2 py-1.5" />
                    <input type="text" [(ngModel)]="row.tolerance" placeholder="Tol (±0.2)" class="col-span-3 rounded-lg border border-gray-300 px-2 py-1.5" />
                    <input type="text" [(ngModel)]="row.instrument" placeholder="Instrument" class="col-span-2 rounded-lg border border-gray-300 px-2 py-1.5" />
                    <input type="text" [(ngModel)]="row.measured" placeholder="Measured" class="col-span-2 rounded-lg border border-gray-300 px-2 py-1.5" />
                    <button type="button" (click)="removeDimensionRow($index)" class="col-span-1 text-rose-500 hover:text-rose-700 font-bold text-center">×</button>
                  </div>
                }
              </div>
            </div>

            <!-- Visual Inspection -->
            <div class="space-y-2">
              <span class="text-xs font-semibold text-gray-600 block">Visual Inspection</span>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                @for (item of visualFields; track item.key) {
                  <div class="rounded-lg border border-gray-200 p-2 bg-gray-50/60">
                    <label class="block text-[11px] font-medium text-gray-700 mb-1">{{ item.label }}</label>
                    <select [(ngModel)]="visualChecks[item.key]" class="w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs">
                      <option value="NO">NO (OK)</option>
                      <option value="YES">YES</option>
                      <option value="N/A">N/A</option>
                    </select>
                  </div>
                }
              </div>
            </div>

            <!-- Accepted / Rework / Remarks -->
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label class="block text-gray-500 font-semibold mb-1">Accepted Qty</label>
                <input type="number" min="0" [(ngModel)]="acceptedQty" class="w-full rounded-lg border border-gray-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label class="block text-gray-500 font-semibold mb-1">Rejected Qty</label>
                <input type="number" min="0" [(ngModel)]="rejectedQty" class="w-full rounded-lg border border-gray-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label class="block text-gray-500 font-semibold mb-1">Rework Qty</label>
                <input type="number" min="0" [(ngModel)]="reworkQty" class="w-full rounded-lg border border-gray-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label class="block text-gray-500 font-semibold mb-1">Remarks</label>
                <input type="text" [(ngModel)]="remarks" placeholder="Optional inspection note" class="w-full rounded-lg border border-gray-300 px-2.5 py-1.5" />
              </div>
            </div>
          </div>

          @if (errorMsg()) {
            <p class="text-xs font-semibold text-rose-600">{{ errorMsg() }}</p>
          }

          <!-- Footer -->
          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
            <div class="text-xs text-gray-600">
              @if (stage() === 'cutting-qc') {
                @if ((p.no_of_bends || 0) > 0) {
                  Next stage: <strong class="text-indigo-700">Bending Operator</strong> ({{ p.no_of_bends }} bends)
                } @else {
                  0 bends — <strong class="text-amber-700">skips Bending</strong> &amp; moves to <strong>Charges</strong>
                }
              } @else {
                Next stage: <strong class="text-amber-700">Charges</strong>
              }
            </div>
            <div class="flex items-center gap-2">
              <button type="button" [disabled]="loading()" (click)="close.emit()" class="px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700">
                Cancel
              </button>
              <button type="button" [disabled]="loading()" (click)="submit()" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50">
                {{ loading() ? 'Saving...' : 'Pass QC & Save Inspection' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class PartQcInspectionModalComponent implements OnChanges {
  readonly open = input<boolean>(false);
  readonly part = input<WorkflowPart | null>(null);
  readonly stage = input<'cutting-qc' | 'bending-qc'>('cutting-qc');
  readonly loading = input<boolean>(false);

  readonly close = output<void>();
  readonly confirm = output<PartQcSubmitPayload>();

  readonly errorMsg = signal<string>('');

  materialName = '';
  thicknessMm: number | null = null;
  expectedQty = 0;
  actualQty = 0;
  expectedStrokes = 0;
  actualStrokes = 0;
  deviationReason = '';

  dimensionalRows: Array<{ dimension: string; tolerance: string; instrument: string; measured: string }> = [];
  visualChecks: Record<string, string> = {};
  acceptedQty = 0;
  rejectedQty = 0;
  reworkQty = 0;
  remarks = '';

  readonly visualFields = [
    { key: 'dentScratch', label: 'Dent / Scratch' },
    { key: 'fod', label: 'FOD' },
    { key: 'rust', label: 'Rust' },
    { key: 'burr', label: 'Burr' },
    { key: 'markingVerified', label: 'Marking Verified' },
    { key: 'uncleanUnderfill', label: 'Unclean / Underfill' },
    { key: 'protectionProvided', label: 'Protection Provided' },
  ];

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['open'] || changes['part']) && this.open() && this.part()) {
      const p = this.part()!;
      const qty = Number(p.placed_qty || p.required_qty || 0);
      const bends = Number(p.no_of_bends || 0);
      this.errorMsg.set('');
      this.materialName = p.material_name || '';
      this.thicknessMm = p.thickness_mm ?? null;
      this.expectedQty = qty;
      this.actualQty = qty;
      this.expectedStrokes = qty * bends;
      this.actualStrokes = qty * bends;
      this.deviationReason = '';
      this.acceptedQty = qty;
      this.rejectedQty = 0;
      this.reworkQty = 0;
      this.remarks = '';
      this.dimensionalRows = [
        { dimension: 'Overall Size', tolerance: '±0.2', instrument: 'Vernier', measured: '' },
      ];
      this.markAllVisualOk();
    }
  }

  previewUrl(path?: string | null): string {
    return path ? resolveFileUrl(path) : '';
  }

  hasQtyDeviation(): boolean {
    return this.stage() === 'cutting-qc'
      ? Number(this.actualQty) !== Number(this.expectedQty)
      : Number(this.actualStrokes) !== Number(this.expectedStrokes);
  }

  markAllVisualOk(): void {
    this.visualChecks = {
      dentScratch: 'NO',
      fod: 'NO',
      rust: 'NO',
      burr: 'NO',
      markingVerified: 'YES',
      uncleanUnderfill: 'NO',
      protectionProvided: 'YES',
    };
  }

  addDimensionRow(): void {
    this.dimensionalRows.push({ dimension: '', tolerance: '±0.2', instrument: 'Vernier', measured: '' });
  }

  removeDimensionRow(idx: number): void {
    this.dimensionalRows.splice(idx, 1);
  }

  submit(): void {
    if (this.hasQtyDeviation() && !this.deviationReason.trim()) {
      this.errorMsg.set('Please enter a deviation reason for the quantity/stroke mismatch.');
      return;
    }
    this.errorMsg.set('');

    const qualityCheck = this.stage() === 'cutting-qc'
      ? {
          material_name: this.materialName,
          thickness_mm: this.thicknessMm,
          expected_qty: this.expectedQty,
          actual_qty: Number(this.actualQty),
          deviation_reason: this.deviationReason.trim() || null,
        }
      : {
          expected_strokes: this.expectedStrokes,
          actual_strokes: Number(this.actualStrokes),
          deviation_reason: this.deviationReason.trim() || null,
        };

    const inspection = {
      accepted_qty: Number(this.acceptedQty) || 0,
      rejected_qty: Number(this.rejectedQty) || 0,
      rework_qty: Number(this.reworkQty) || 0,
      remarks: this.remarks.trim() || null,
      dimensional_inspection: this.dimensionalRows.map((r) => ({
        dimension: r.dimension,
        tolerance: r.tolerance,
        instrument: r.instrument,
        samples: r.measured ? [r.measured] : [],
      })),
      visual_inspection: { ...this.visualChecks },
    };

    this.confirm.emit({ qualityCheck, inspection });
  }
}
