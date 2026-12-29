import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';

export type CuttingStockDialogMode = 'start' | 'rollback';

export interface CuttingStartConfirm {
  num_of_sheets: number;
  use_scrap: boolean;
  scrap_weight_kg?: number;
}

@Component({
  selector: 'app-stock-start-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (job) {
      <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div class="w-full max-w-md rounded-2xl bg-white border border-gray-200 shadow-2xl p-5 md:p-6 space-y-4">
          @if (mode === 'start') {
            <div>
              <h3 class="text-lg font-bold text-gray-900">{{ isQcRework ? 'Start QC Rework Cutting' : 'Start Cutting' }}</h3>
              <p class="text-xs text-gray-500 mt-1">Job {{ job.job_number }} — {{ isQcRework ? 'cut only the remaining quantity instructed by admin.' : 'enter how many sheets to use.' }}</p>
            </div>

            @if (isQcRework) {
              <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 space-y-2 text-sm">
                <p class="text-[10px] font-bold uppercase tracking-wider text-rose-700">QC Failed — Rework</p>
                <div class="flex justify-between gap-3">
                  <span class="text-rose-800">Remaining pieces</span>
                  <span class="font-black text-rose-900">{{ reworkQtyLabel }}</span>
                </div>
                <div class="flex justify-between gap-3">
                  <span class="text-rose-800">Admin material</span>
                  <span class="font-black text-rose-900">{{ requiredSourceLabel }}</span>
                </div>
                @if (job.qc_rework?.reason) {
                  <p class="text-[11px] text-rose-800 pt-1 border-t border-rose-200">{{ job.qc_rework.reason }}</p>
                }
              </div>
            }

            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 space-y-3 text-sm">
              <div class="flex justify-between gap-3">
                <span class="text-gray-500">Material</span>
                <span class="font-bold text-gray-900">{{ job.material_name }} {{ job.thickness_mm }}mm</span>
              </div>
              @if (isCustomerMaterial) {
                <div class="flex justify-between gap-3">
                  <span class="text-gray-500">Source</span>
                  <span class="font-bold text-sky-700">Customer provided</span>
                </div>
              }
              <div class="flex items-center justify-between gap-3">
                <label class="text-gray-500" for="cutting-sheet-qty">Sheets to use</label>
                <input id="cutting-sheet-qty"
                       type="number"
                       min="1"
                       step="1"
                       [max]="availableSheets || null"
                       [disabled]="useScrap"
                       [(ngModel)]="sheetsToUse"
                       class="w-24 h-9 rounded-lg border border-gray-200 bg-white px-2 text-right text-sm font-bold text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-gray-100 disabled:text-gray-400" />
              </div>
              @if (suggestedSheets > 1 && !useScrap) {
                <p class="text-[11px] text-gray-400 text-right">Nesting report suggested {{ suggestedSheets }}</p>
              }
              <div class="flex justify-between gap-3">
                <span class="text-gray-500">{{ isCustomerMaterial ? 'Customer stock' : 'Available stock' }}</span>
                <span class="font-bold" [class.text-emerald-700]="hasEnoughStock || useScrap" [class.text-rose-700]="!hasEnoughStock && !useScrap">
                  {{ availableSheets }}
                </span>
              </div>
              <label for="use-scrap"
                     class="flex items-start gap-2.5 rounded-lg border px-3 py-2.5"
                     [class.border-gray-200]="!sourceLocked"
                     [class.bg-white]="!sourceLocked"
                     [class.cursor-pointer]="!sourceLocked"
                     [class.border-rose-200]="sourceLocked"
                     [class.bg-rose-50]="sourceLocked"
                     [class.cursor-not-allowed]="sourceLocked">
                <input id="use-scrap"
                       type="checkbox"
                       [(ngModel)]="useScrap"
                       [disabled]="sourceLocked"
                       class="mt-0.5 h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-60" />
                <span>
                  <span class="block font-semibold text-gray-900">Use scrap</span>
                  <span class="block text-[11px] text-gray-500 leading-snug">
                    @if (requiresFreshSheet) {
                      Admin required a fresh sheet. Scrap is not allowed for this rework.
                    } @else if (requiresScrap) {
                      Admin required scrap material. Inventory will not be deducted.
                    } @else {
                      Do not deduct inventory. Use leftover / scrap material instead of a full sheet.
                    }
                  </span>
                </span>
              </label>
            </div>

            @if (requiresFreshSheet && useScrap) {
              <p class="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Admin instructed to use a fresh sheet, not scrap.
              </p>
            } @else if (useScrap) {
              <div class="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-semibold text-sky-900">Available Company Scrap ({{ job.material_name }} {{ job.thickness_mm }}mm)</span>
                  <span class="font-bold text-sky-800">{{ availableScrapKg ?? 0 }} KG</span>
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-sky-900 mb-1">Scrap Weight Used (KG) — optional</label>
                  <input type="number"
                         min="0"
                         step="0.001"
                         [(ngModel)]="scrapWeightUsed"
                         placeholder="e.g. 5.5"
                         class="w-full px-3 py-1.5 rounded-lg border border-sky-200 bg-white text-sm font-semibold text-gray-900" />
                </div>
                @if (hasInvalidScrapWeight) {
                  <p class="text-rose-700 font-semibold">
                    Entered weight ({{ scrapWeightUsed }} KG) exceeds available company scrap ({{ availableScrapKg ?? 0 }} KG).
                  </p>
                } @else {
                  <p class="text-sky-800">
                    Sheet inventory will not be deducted. If you enter KG above, it will be deducted from Company Scrap Stock.
                  </p>
                }
              </div>
            } @else if (!isValidQty) {
              <p class="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Enter at least 1 sheet, or check Use scrap.
              </p>
            } @else if (hasEnoughStock) {
              <p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Accepting this will deduct <span class="font-bold">{{ sheetsToUse }}</span> sheet(s) of
                <span class="font-bold">{{ job.material_name }} {{ job.thickness_mm }}mm</span>
                from {{ isCustomerMaterial ? 'customer inventory' : 'inventory' }}.
                After that this job cannot be stopped or held. An administrator can roll it back if needed.
              </p>
            } @else {
              <p class="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Insufficient {{ isCustomerMaterial ? 'customer' : 'sheet' }} stock. Available {{ availableSheets }}, you entered {{ sheetsToUse }}.
                @if (requiresFreshSheet) {
                  Admin required a fresh sheet, so this job cannot start on scrap. Add matching stock first.
                } @else {
                  Check Use scrap, or add matching material and thickness in {{ isCustomerMaterial ? 'Customer Inventory' : 'Sheet Inventory' }} first.
                }
              </p>
            }
          } @else {
            <div>
              <h3 class="text-lg font-bold text-gray-900">Roll Back Cutting</h3>
              <p class="text-xs text-gray-500 mt-1">Job {{ job.job_number }} — restore deducted sheets and return this job to pending.</p>
            </div>

            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 space-y-2 text-sm">
              <div class="flex justify-between gap-3">
                <span class="text-gray-500">Material</span>
                <span class="font-bold text-gray-900">{{ job.material_name }} {{ job.thickness_mm }}mm</span>
              </div>
              <div class="flex justify-between gap-3">
                <span class="text-gray-500">Sheets to restore</span>
                <span class="font-bold text-gray-900">{{ deductedSheets }}</span>
              </div>
            </div>

            <p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              This returns the job to the cutting queue and puts the deducted sheets back into inventory.
            </p>
          }

          <div class="flex flex-col sm:flex-row gap-2 pt-1">
            <button type="button"
                    [disabled]="loading || (mode === 'start' && !canConfirmStart)"
                    (click)="confirm()"
                    class="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
                    [class.bg-emerald-600]="mode === 'start'"
                    [class.hover:bg-emerald-500]="mode === 'start'"
                    [class.bg-amber-600]="mode === 'rollback'"
                    [class.hover:bg-amber-500]="mode === 'rollback'">
              @if (loading) {
                Please wait...
              } @else if (mode === 'start') {
                Accept & Start
              } @else {
                Roll Back & Restore Stock
              }
            </button>
            <button type="button"
                    [disabled]="loading"
                    (click)="cancelled.emit()"
                    class="flex-1 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-100 text-sm font-semibold text-gray-900 disabled:opacity-50">
              Cancel
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class StockStartDialogComponent implements OnChanges {
  @Input() job: any | null = null;
  @Input() mode: CuttingStockDialogMode = 'start';
  @Input() loading = false;
  @Output() confirmed = new EventEmitter<CuttingStartConfirm>();
  @Output() cancelled = new EventEmitter<void>();

  private api = inject(ApiService);

  sheetsToUse: number | null = 1;
  useScrap = false;
  availableScrapKg: number | null = null;
  scrapWeightUsed: number | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['job'] && this.job) {
      const suggested = this.suggestedSheets;
      const available = this.availableSheets;
      this.sheetsToUse = available > 0 ? Math.min(suggested, available) : suggested;
      this.useScrap = this.requiresScrap;
      this.scrapWeightUsed = null;
      this.availableScrapKg = null;
      if (this.job?.material_name && this.job?.thickness_mm != null) {
        this.api.get<{ available_weight_kg: number }>('scrap-management/availability', {
          material_name: this.job.material_name,
          thickness_mm: this.job.thickness_mm,
        }).subscribe({
          next: (res: any) => {
            const data = res?.data || res;
            this.availableScrapKg = Number(data?.available_weight_kg ?? 0);
          },
          error: () => {
            this.availableScrapKg = 0;
          },
        });
      }
    }
  }

  get isQcRework(): boolean {
    return Boolean(this.job?.qc_rework);
  }

  get requiresFreshSheet(): boolean {
    return this.job?.qc_rework?.material_source === 'Fresh Sheet';
  }

  get requiresScrap(): boolean {
    return this.job?.qc_rework?.material_source === 'Scrap';
  }

  get sourceLocked(): boolean {
    return this.requiresFreshSheet || this.requiresScrap;
  }

  get requiredSourceLabel(): string {
    if (this.requiresScrap) return 'Use scrap (admin)';
    if (this.requiresFreshSheet) return 'Use fresh sheet (admin)';
    return 'Operator choice';
  }

  get reworkQtyLabel(): string {
    const qty = Number(this.job?.qc_rework?.rework_qty) || 0;
    return qty > 0 ? String(qty) : 'As instructed';
  }

  get isCustomerMaterial(): boolean {
    return Boolean(this.job?.with_material || this.job?.sheet_stock?.customer_material);
  }

  get suggestedSheets(): number {
    return Number(this.job?.sheet_stock?.required ?? 1) || 1;
  }

  get availableSheets(): number {
    const available = this.job?.sheet_stock?.available;
    return available == null ? 0 : Number(available);
  }

  get deductedSheets(): number {
    return Number(this.job?.inventory_deducted_qty ?? this.suggestedSheets) || 0;
  }

  get parsedSheets(): number {
    return parseInt(String(this.sheetsToUse ?? ''), 10);
  }

  get isValidQty(): boolean {
    return Number.isInteger(this.parsedSheets) && this.parsedSheets >= 1;
  }

  get hasEnoughStock(): boolean {
    if (this.useScrap) return true;
    if (!this.isValidQty) return false;
    return this.availableSheets >= this.parsedSheets;
  }

  get hasInvalidScrapWeight(): boolean {
    if (!this.useScrap) return false;
    const w = Number(this.scrapWeightUsed || 0);
    if (w <= 0) return false;
    return this.availableScrapKg !== null && w > this.availableScrapKg + 0.0001;
  }

  get canConfirmStart(): boolean {
    if (this.requiresFreshSheet && this.useScrap) return false;
    if (this.hasInvalidScrapWeight) return false;
    if (this.requiresScrap) return true;
    return this.useScrap || (this.isValidQty && this.hasEnoughStock);
  }

  confirm(): void {
    if (this.mode === 'start' && !this.canConfirmStart) return;
    const finalUseScrap = this.requiresScrap ? true : (this.requiresFreshSheet ? false : this.useScrap);
    const parsedScrapKg = Number(this.scrapWeightUsed || 0);
    this.confirmed.emit({
      num_of_sheets: finalUseScrap ? 0 : this.parsedSheets,
      use_scrap: finalUseScrap,
      ...(finalUseScrap && parsedScrapKg > 0 ? { scrap_weight_kg: parsedScrapKg } : {}),
    });
  }
}
