import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NotificationService } from '../../../../core/services/notification.service';
import { PartProcessItem, PartWorkflowService, ProcessMasterItem } from '../../services/part-workflow.service';

export interface FlowTargetPart {
  id: number;
  job_card_id: number;
  part_file_name: string;
  placed_qty?: number;
  required_qty?: number;
  no_of_bends?: number;
  skip_bending?: boolean;
  status: string;
  extraProcesses?: PartProcessItem[];
}

@Component({
  selector: 'app-part-flow-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" (click)="closeModal()">
      <div class="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden" (click)="$event.stopPropagation()">
        <div class="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-slate-50">
          <div>
            <h3 class="text-sm font-bold text-gray-900">Configure Part Flow — {{ part().part_file_name }}</h3>
            <p class="text-[11px] text-gray-500 mt-0.5">
              Qty: {{ partQty() }} · Bends: {{ part().no_of_bends || 0 }} · Current: {{ part().status }}
            </p>
          </div>
          <button type="button" (click)="closeModal()" class="text-gray-400 hover:text-gray-700 text-xl font-bold leading-none">×</button>
        </div>

        <div class="p-5 overflow-y-auto space-y-5 flex-1">
          <!-- Visual Flow Preview -->
          <div class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5">
            <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Active Pipeline For This Part</div>
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Cutting QC</span>
              <span class="text-gray-400">→</span>
              @if ((part().no_of_bends || 0) > 0 && !skipBending()) {
                <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Bending</span>
                <span class="text-gray-400">→</span>
                <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Bending QC</span>
                <span class="text-gray-400">→</span>
              }
              @for (proc of selectedProcesses(); track $index) {
                <span class="px-2 py-0.5 rounded bg-indigo-600 text-white">{{ proc.process_name }}</span>
                <span class="text-gray-400">→</span>
              }
              <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Charges</span>
              <span class="text-gray-400">→</span>
              <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Invoicing</span>
              <span class="text-gray-400">→</span>
              <span class="px-2 py-0.5 rounded bg-white border border-emerald-200 text-gray-700">Dispatch</span>
            </div>
          </div>

          @if ((part().no_of_bends || 0) > 0) {
            <label class="flex items-center gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/50 text-xs font-semibold text-amber-900 cursor-pointer">
              <input type="checkbox"
                     [ngModel]="skipBending()"
                     (ngModelChange)="skipBending.set(!!$event)"
                     class="w-4 h-4 accent-amber-600 rounded" />
              <span>Skip Bending &amp; Bending QC for this part (not required)</span>
            </label>
          }

          <!-- Available Processes -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label class="text-xs font-bold text-gray-800">Select Extra / Secondary Processes</label>
              <button type="button" (click)="showCustomForm.set(!showCustomForm())"
                      class="text-xs font-bold text-emerald-700 hover:text-emerald-800">
                {{ showCustomForm() ? 'Cancel Custom' : '+ Add Custom Process' }}
              </button>
            </div>

            @if (showCustomForm()) {
              <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                <div class="sm:col-span-2">
                  <label class="block text-[10px] font-semibold text-gray-600 mb-1">Custom Process Name *</label>
                  <input type="text" [(ngModel)]="newProcessName" placeholder="e.g. Anodizing, Threading..."
                         class="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white outline-none focus:border-emerald-500" />
                </div>
                <div>
                  <label class="block text-[10px] font-semibold text-gray-600 mb-1">Default Rate (₹)</label>
                  <input type="number" min="0" step="0.01" [(ngModel)]="newProcessRate"
                         class="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white outline-none focus:border-emerald-500" />
                </div>
                <div class="flex gap-1.5">
                  <select [(ngModel)]="newProcessRateType"
                          class="px-2 py-1.5 rounded-lg border border-gray-200 text-xs bg-white outline-none">
                    <option value="per_unit">/ Qty</option>
                    <option value="fixed">Fixed</option>
                  </select>
                  <button type="button" [disabled]="creatingCustom()" (click)="createCustomProcess()"
                          class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50">
                    Add
                  </button>
                </div>
              </div>
            }

            @if (loadingMasters()) {
              <p class="text-xs text-gray-500">Loading processes...</p>
            } @else {
              <div class="flex flex-wrap gap-2">
                @for (master of masters(); track master.id) {
                  <button type="button"
                          (click)="toggleMaster(master)"
                          class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors"
                          [ngClass]="isMasterSelected(master.name)
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-gray-700 border-gray-200 hover:border-indigo-400'">
                    {{ isMasterSelected(master.name) ? '✓ ' : '+ ' }}{{ master.name }}
                  </button>
                }
              </div>
            }
          </div>

          <!-- Selected Process Sequence & Charges -->
          <div class="space-y-2">
            <label class="text-xs font-bold text-gray-800">Selected Process Order & Charges</label>
            @if (!selectedProcesses().length) {
              <p class="text-xs text-gray-400 py-3 text-center border border-dashed border-gray-200 rounded-xl">
                No extra processes selected — this part will follow the default flow.
              </p>
            } @else {
              <div class="border border-gray-200 rounded-xl overflow-hidden">
                <table class="w-full text-left text-xs">
                  <thead class="bg-gray-50 text-gray-500 border-b border-gray-200">
                    <tr>
                      <th class="px-3 py-2 w-10">#</th>
                      <th class="px-3 py-2">Process</th>
                      <th class="px-3 py-2 w-28">Rate (₹)</th>
                      <th class="px-3 py-2 w-28">Basis</th>
                      <th class="px-3 py-2 text-right w-24">Amount</th>
                      <th class="px-3 py-2 text-right w-24">Order</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-gray-100">
                    @for (proc of selectedProcesses(); track $index) {
                      <tr>
                        <td class="px-3 py-2 font-mono text-gray-500">{{ $index + 1 }}</td>
                        <td class="px-3 py-2">
                          <div class="font-semibold text-gray-900">{{ proc.process_name }}</div>
                          @if (proc.status === 'Completed') {
                            <span class="text-[10px] font-bold text-emerald-700">Completed</span>
                          } @else if (proc.status === 'In Progress') {
                            <span class="text-[10px] font-bold text-amber-700">In Progress</span>
                          }
                        </td>
                        <td class="px-3 py-2">
                          <input type="number" min="0" step="0.01"
                                 [ngModel]="proc.rate"
                                 (ngModelChange)="updateProcRate($index, $event)"
                                 class="w-full px-2 py-1 rounded border border-gray-200 text-xs text-right" />
                        </td>
                        <td class="px-3 py-2">
                          <select [ngModel]="proc.rate_type"
                                  (ngModelChange)="updateProcRateType($index, $event)"
                                  class="w-full px-2 py-1 rounded border border-gray-200 text-xs bg-white">
                            <option value="per_unit">Per Qty</option>
                            <option value="fixed">Fixed</option>
                          </select>
                        </td>
                        <td class="px-3 py-2 text-right font-semibold text-gray-900">
                          ₹{{ computeAmount(proc) | number:'1.2-2' }}
                        </td>
                        <td class="px-3 py-2 text-right">
                          <div class="inline-flex items-center gap-1">
                            <button type="button" (click)="move($index, -1)" [disabled]="$index === 0"
                                    class="px-1.5 py-0.5 rounded border border-gray-200 text-[11px] disabled:opacity-40">↑</button>
                            <button type="button" (click)="move($index, 1)" [disabled]="$index === selectedProcesses().length - 1"
                                    class="px-1.5 py-0.5 rounded border border-gray-200 text-[11px] disabled:opacity-40">↓</button>
                            <button type="button" (click)="removeAt($index)" [disabled]="proc.status === 'Completed'"
                                    class="px-1.5 py-0.5 rounded border border-rose-200 text-rose-600 text-[11px] disabled:opacity-40">×</button>
                          </div>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <div class="text-right text-xs font-bold text-gray-800">
                Total Extra Process Charges: ₹{{ totalExtraCharges() | number:'1.2-2' }}
              </div>
            }
          </div>
        </div>

        <div class="px-5 py-3.5 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-2">
          <button type="button" [disabled]="saving()" (click)="closeModal()"
                  class="px-4 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700">
            Cancel
          </button>
          <button type="button" [disabled]="saving()" (click)="saveFlow()"
                  class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50">
            {{ saving() ? 'Saving...' : 'Save Flow' }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class PartFlowModalComponent implements OnInit {
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);

  readonly part = input.required<FlowTargetPart>();
  readonly closed = output<void>();
  readonly saved = output<PartProcessItem[]>();

  readonly masters = signal<ProcessMasterItem[]>([]);
  readonly loadingMasters = signal(false);
  readonly selectedProcesses = signal<PartProcessItem[]>([]);
  readonly showCustomForm = signal(false);
  readonly creatingCustom = signal(false);
  readonly saving = signal(false);
  readonly skipBending = signal(false);

  newProcessName = '';
  newProcessRate = 0;
  newProcessRateType: 'per_unit' | 'fixed' = 'per_unit';

  ngOnInit(): void {
    const existing = (this.part().extraProcesses ?? []).map((p, idx) => ({
      ...p,
      sequence_order: p.sequence_order || idx + 1,
      rate: Number(p.rate || 0),
      rate_type: p.rate_type === 'fixed' ? 'fixed' : 'per_unit' as 'per_unit' | 'fixed',
      amount: Number(p.amount || 0),
    }));
    this.selectedProcesses.set(existing);
    this.skipBending.set(Boolean(this.part().skip_bending));
    this.loadMasters();
  }

  partQty(): number {
    return Number(this.part().placed_qty || this.part().required_qty || 1);
  }

  loadMasters(): void {
    this.loadingMasters.set(true);
    this.partWorkflow.listProcessMasters().subscribe({
      next: (res) => {
        this.masters.set(res.processes ?? []);
        this.loadingMasters.set(false);
      },
      error: () => {
        this.loadingMasters.set(false);
        this.notification.error('Failed to load process list.');
      },
    });
  }

  isMasterSelected(name: string): boolean {
    const lower = name.trim().toLowerCase();
    return this.selectedProcesses().some((p) => p.process_name.trim().toLowerCase() === lower);
  }

  toggleMaster(master: ProcessMasterItem): void {
    const lower = master.name.trim().toLowerCase();
    const current = this.selectedProcesses();
    const idx = current.findIndex((p) => p.process_name.trim().toLowerCase() === lower);
    if (idx >= 0) {
      if (current[idx].status === 'Completed') {
        this.notification.warning(`${master.name} is already completed and cannot be removed.`);
        return;
      }
      this.selectedProcesses.set(current.filter((_, i) => i !== idx));
      return;
    }
    const rate = Number(master.default_rate || 0);
    const rateType = master.rate_type === 'fixed' ? 'fixed' : 'per_unit';
    this.selectedProcesses.set([
      ...current,
      {
        process_master_id: master.id,
        process_name: master.name,
        sequence_order: current.length + 1,
        status: 'Pending',
        rate,
        rate_type: rateType,
        amount: rateType === 'fixed' ? rate : Math.round(rate * this.partQty() * 100) / 100,
      },
    ]);
  }

  createCustomProcess(): void {
    const name = this.newProcessName.trim();
    if (!name) {
      this.notification.warning('Enter a custom process name.');
      return;
    }
    this.creatingCustom.set(true);
    this.partWorkflow.createProcessMaster({
      name,
      default_rate: Number(this.newProcessRate || 0),
      rate_type: this.newProcessRateType,
    }).subscribe({
      next: ({ process }) => {
        this.masters.update((list) => [...list, process]);
        this.toggleMaster(process);
        this.newProcessName = '';
        this.newProcessRate = 0;
        this.newProcessRateType = 'per_unit';
        this.showCustomForm.set(false);
        this.creatingCustom.set(false);
        this.notification.success(`Added custom process "${process.name}".`);
      },
      error: (err: { error?: { error?: string } }) => {
        this.creatingCustom.set(false);
        this.notification.error(err?.error?.error || 'Could not add custom process.');
      },
    });
  }

  updateProcRate(index: number, raw: number | string): void {
    const rate = Math.max(0, Number(raw || 0));
    this.selectedProcesses.update((list) =>
      list.map((p, i) => (i === index ? { ...p, rate } : p))
    );
  }

  updateProcRateType(index: number, rateType: 'per_unit' | 'fixed'): void {
    this.selectedProcesses.update((list) =>
      list.map((p, i) => (i === index ? { ...p, rate_type: rateType } : p))
    );
  }

  computeAmount(proc: PartProcessItem): number {
    const rate = Math.max(0, Number(proc.rate || 0));
    return proc.rate_type === 'fixed' ? rate : Math.round(rate * this.partQty() * 100) / 100;
  }

  totalExtraCharges(): number {
    return Math.round(
      this.selectedProcesses().reduce((sum, p) => sum + this.computeAmount(p), 0) * 100
    ) / 100;
  }

  move(index: number, delta: number): void {
    const nextIdx = index + delta;
    const list = [...this.selectedProcesses()];
    if (nextIdx < 0 || nextIdx >= list.length) return;
    const [item] = list.splice(index, 1);
    list.splice(nextIdx, 0, item);
    this.selectedProcesses.set(list);
  }

  removeAt(index: number): void {
    const item = this.selectedProcesses()[index];
    if (item?.status === 'Completed') return;
    this.selectedProcesses.update((list) => list.filter((_, i) => i !== index));
  }

  saveFlow(): void {
    if (this.saving()) return;
    this.saving.set(true);
    const payload = this.selectedProcesses().map((p) => ({
      id: p.id,
      process_master_id: p.process_master_id || null,
      process_name: p.process_name,
      rate: Math.max(0, Number(p.rate || 0)),
      rate_type: p.rate_type,
      remarks: p.remarks || null,
    }));
    this.partWorkflow.savePartFlow(this.part().job_card_id, this.part().id, payload, this.skipBending()).subscribe({
      next: (res) => {
        this.part().skip_bending = this.skipBending();
        this.saving.set(false);
        this.notification.success(`Saved flow for ${this.part().part_file_name}.`);
        this.saved.emit(res.extraProcesses ?? []);
      },
      error: (err: { error?: { error?: string } }) => {
        this.saving.set(false);
        this.notification.error(err?.error?.error || 'Failed to save part flow.');
      },
    });
  }

  closeModal(): void {
    if (this.saving()) return;
    this.closed.emit();
  }
}
