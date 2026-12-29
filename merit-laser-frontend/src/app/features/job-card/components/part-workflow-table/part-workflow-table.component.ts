import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { PartProcessItem, PartWorkflowStage, WorkflowPart } from '../../services/part-workflow.service';
import { PartFlowModalComponent, FlowTargetPart } from '../part-flow-modal/part-flow-modal.component';
import { resolveFileUrl } from '../../../../core/utils/file-url.util';

interface JobCardPartGroup {
  jobCardId: number;
  jobNumber: string;
  customerName: string;
  materialName: string;
  thicknessMm: number | null;
  parts: WorkflowPart[];
}

@Component({
  selector: 'app-part-workflow-table',
  standalone: true,
  imports: [CommonModule, RouterLink, PartFlowModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      @for (group of groupedParts(); track group.jobCardId) {
        <div class="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <!-- Job Card Group Header -->
          <div class="px-5 py-3.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-3">
              <button type="button"
                      (click)="toggleGroup(group.jobCardId)"
                      class="w-7 h-7 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 flex items-center justify-center text-gray-600 transition-colors"
                      [title]="isCollapsed(group.jobCardId) ? 'Expand parts' : 'Collapse parts'">
                <span class="material-symbols-outlined text-[18px]">
                  {{ isCollapsed(group.jobCardId) ? 'chevron_right' : 'expand_more' }}
                </span>
              </button>
              <a [routerLink]="['/job-cards', group.jobCardId]"
                 class="text-sm font-bold text-emerald-700 hover:text-emerald-800 hover:underline">
                {{ group.jobNumber }}
              </a>
              <span class="text-gray-300">•</span>
              <span class="text-xs font-semibold text-gray-800">{{ group.customerName }}</span>
              <span class="text-gray-300">•</span>
              <span class="text-xs text-gray-600">
                {{ group.materialName }}
                @if (group.thicknessMm != null) {
                  <span>({{ group.thicknessMm }}mm)</span>
                }
              </span>
            </div>

            <span class="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              {{ group.parts.length }} {{ group.parts.length === 1 ? 'part' : 'parts' }}
            </span>
          </div>

          @if (!isCollapsed(group.jobCardId)) {
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm whitespace-nowrap">
                <thead class="bg-gray-50/60 text-gray-500 font-medium border-b border-gray-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th class="px-6 py-3">Part File</th>
                    <th class="px-4 py-3">Preview</th>
                    <th class="px-6 py-3">Qty</th>
                    <th class="px-6 py-3">Bends</th>
                    <th class="px-6 py-3">Status</th>
                    <th class="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  @for (part of group.parts; track part.id) {
                    <tr class="hover:bg-gray-50 transition-colors">
                      <td class="px-6 py-3.5 align-middle">
                        <div class="flex flex-col gap-0.5">
                          <span class="font-bold text-gray-900">{{ part.part_file_name }}</span>
                          <span class="text-[11px] text-gray-500">{{ part.nc_file || part.order_no || '—' }}</span>
                        </div>
                      </td>
                      <td class="px-4 py-2.5 align-middle">
                        @if (part.preview_image_path) {
                          <button type="button"
                                  (click)="zoomedPreviewUrl.set(previewUrl(part.preview_image_path))"
                                  title="Click to enlarge preview"
                                  class="p-1 rounded-lg border border-gray-200 bg-white hover:border-emerald-400 transition-colors">
                            <img [src]="previewUrl(part.preview_image_path)"
                                 [alt]="part.part_file_name"
                                 class="w-14 h-10 object-contain" />
                          </button>
                        } @else {
                          <span class="text-xs text-gray-400">—</span>
                        }
                      </td>
                      <td class="px-6 py-3.5 align-middle text-gray-900 font-medium">{{ part.placed_qty || part.required_qty || 0 }}</td>
                      <td class="px-6 py-3.5 align-middle text-gray-900 font-medium">{{ part.no_of_bends || 0 }}</td>
                      <td class="px-6 py-3.5 align-middle">
                        <div class="flex flex-col gap-1">
                          <span class="px-2 py-0.5 text-[10px] font-bold uppercase rounded border bg-sky-50 text-sky-700 border-sky-200 w-fit">
                            {{ partStatusLabel(part) }}
                          </span>
                          @if (partRejectReason(part)) {
                            <span class="text-[11px] text-rose-600 max-w-[220px] whitespace-normal">Reason: {{ partRejectReason(part) }}</span>
                          }
                          @if (stage() === 'dispatch' && part.dispatch_user) {
                            <span class="text-[11px] text-gray-600">User: <strong>{{ part.dispatch_user }}</strong></span>
                          }
                          @if (stage() === 'dispatch' && part.challan_number) {
                            <span class="text-[11px] text-emerald-700 font-semibold">Challan: {{ part.challan_number }}</span>
                          }
                          @if (part.extraProcesses?.length) {
                            <div class="flex flex-wrap gap-1 mt-0.5">
                              @for (proc of part.extraProcesses; track proc.id || $index) {
                                <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold"
                                      [ngClass]="{
                                        'bg-emerald-50 text-emerald-700 border-emerald-200': proc.status === 'Completed',
                                        'bg-amber-50 text-amber-800 border-amber-200': proc.status === 'In Progress',
                                        'bg-slate-50 text-slate-600 border-slate-200': proc.status !== 'Completed' && proc.status !== 'In Progress'
                                      }">
                                  <span>{{ proc.status === 'Completed' ? '✓' : (proc.status === 'In Progress' ? '●' : '○') }}</span>
                                  <span>{{ proc.process_name }}</span>
                                </span>
                              }
                            </div>
                          }
                        </div>
                      </td>
                      <td class="px-6 py-3.5 align-middle text-right">
                        <div class="flex items-center justify-end gap-2">
                          @if (canChangeFlow() && part.status !== 'Completed') {
                            <button type="button"
                                    (click)="openFlowModal(part)"
                                    class="px-2.5 py-1.5 text-xs font-bold rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition-all">
                              Flow{{ part.extraProcesses?.length ? ' (' + part.extraProcesses!.length + ')' : '' }}
                            </button>
                          }
                          @if (canManage()) {
                            @for (btn of actionsFor(part); track btn.action) {
                              <button type="button"
                                      [disabled]="actionLoading()"
                                      (click)="action.emit({ part, action: btn.action })"
                                      class="px-3 py-1.5 text-xs font-bold rounded-lg transition-all shadow-sm disabled:opacity-50"
                                      [ngClass]="btn.className">
                                {{ btn.label }}
                              </button>
                            }
                          }
                          <a [routerLink]="['/job-cards', part.job_card_id]"
                             class="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg transition-all shadow-sm">
                            View
                          </a>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }
    </div>

    @if (zoomedPreviewUrl(); as imgUrl) {
      <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" (click)="zoomedPreviewUrl.set(null)">
        <div class="bg-white rounded-2xl p-4 max-w-md w-full shadow-2xl border border-gray-200 space-y-3" (click)="$event.stopPropagation()">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-gray-600">Part Preview</span>
            <button type="button" (click)="zoomedPreviewUrl.set(null)" class="text-gray-400 hover:text-gray-700 text-lg font-bold leading-none">×</button>
          </div>
          <img [src]="imgUrl" alt="Part Preview" class="w-full max-h-80 object-contain rounded-xl border border-gray-100 bg-gray-50 p-2" />
        </div>
      </div>
    }

    @if (flowTargetPart(); as target) {
      <app-part-flow-modal [part]="target"
                           (closed)="flowTargetPart.set(null)"
                           (saved)="onFlowSaved(target, $event)">
      </app-part-flow-modal>
    }
  `,
})
export class PartWorkflowTableComponent {
  private readonly auth = inject(AuthService);
  readonly parts = input.required<WorkflowPart[]>();
  readonly stage = input.required<PartWorkflowStage>();
  readonly tab = input.required<string>();
  readonly canManage = input(true);
  readonly actionLoading = input(false);
  readonly action = output<{ part: WorkflowPart; action: string }>();
  readonly flowSaved = output<void>();
  readonly zoomedPreviewUrl = signal<string | null>(null);
  readonly flowTargetPart = signal<FlowTargetPart | null>(null);
  readonly collapsedGroups = signal<Record<number, boolean>>({});

  readonly groupedParts = computed<JobCardPartGroup[]>(() => {
    const groups = new Map<number, JobCardPartGroup>();
    for (const part of this.parts()) {
      const id = Number(part.job_card_id);
      let group = groups.get(id);
      if (!group) {
        group = {
          jobCardId: id,
          jobNumber: part.job_number || `#${id}`,
          customerName: part.customer_name || 'N/A',
          materialName: part.material_name || 'N/A',
          thicknessMm: part.thickness_mm ?? null,
          parts: [],
        };
        groups.set(id, group);
      }
      group.parts.push(part);
    }
    return Array.from(groups.values());
  });

  isCollapsed(jobCardId: number): boolean {
    return Boolean(this.collapsedGroups()[jobCardId]);
  }

  toggleGroup(jobCardId: number): void {
    this.collapsedGroups.update((curr) => ({ ...curr, [jobCardId]: !curr[jobCardId] }));
  }

  previewUrl(path?: string | null): string {
    return path ? resolveFileUrl(path) : '';
  }

  actionsFor(part: WorkflowPart): Array<{ action: string; label: string; className: string }> {
    const stage = this.stage();
    const tab = this.tab();
    if (stage === 'cutting-qc' && tab === 'pending' && part.status === 'Cutting QC') {
      return [
        { action: 'pass_cutting_qc', label: 'Pass QC', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
        { action: 'reject_cutting_qc', label: 'Reject', className: 'bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100' },
      ];
    }
    if (stage === 'bending' && tab === 'pending' && part.status === 'Bending' && part.bending_qc_status !== 'in_progress') {
      return [
        { action: 'start_bending', label: 'Start Bending', className: 'bg-indigo-600 hover:bg-indigo-500 text-white' },
      ];
    }
    if (stage === 'bending' && tab === 'in_progress' && part.status === 'Bending' && part.bending_qc_status === 'in_progress') {
      return [
        { action: 'complete_bending', label: 'Complete Bending', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
      ];
    }
    if (stage === 'bending-qc' && tab === 'pending' && part.status === 'Bending QC') {
      return [
        { action: 'pass_bending_qc', label: 'Pass QC', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
        { action: 'reject_bending_qc', label: 'Reject', className: 'bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100' },
      ];
    }
    if (stage === 'extra-processes' && part.status === 'Extra Processes') {
      const active = (part.extraProcesses || []).find((p) => p.status !== 'Completed');
      if (!active) return [];
      if (active.status === 'Pending') {
        return [{ action: 'start_extra_process', label: `Start ${active.process_name}`, className: 'bg-indigo-600 hover:bg-indigo-500 text-white' }];
      }
      return [{ action: 'complete_extra_process', label: `Complete ${active.process_name}`, className: 'bg-emerald-600 hover:bg-emerald-500 text-white' }];
    }
    if (stage === 'charges' && part.status === 'Charges') {
      return [
        { action: 'mark_charges', label: 'Add Charges', className: 'bg-amber-600 hover:bg-amber-500 text-white' },
      ];
    }
    if (stage === 'dispatch' && tab === 'ready_for_dispatch' && part.status === 'Dispatch') {
      return [
        { action: 'assign_dispatch', label: part.dispatch_user_id ? 'Reassign' : 'Assign', className: 'bg-indigo-600 hover:bg-indigo-500 text-white' },
        { action: 'create_challan', label: 'Create Challan', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
      ];
    }
    if (stage === 'dispatch' && tab === 'ready_to_dispatch' && part.status === 'Dispatch') {
      return [
        { action: 'mark_dispatched', label: 'Mark Dispatched', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
      ];
    }
    return [];
  }

  partStatusLabel(part: WorkflowPart): string {
    if (part.status === 'Bending' && part.bending_qc_status === 'in_progress') return 'Bending in progress';
    if (part.status === 'Bending' && part.bending_qc_status === 'rejected') return 'Bending rework';
    if (part.status === 'Cutting QC' && part.cutting_qc_status === 'rejected') return 'Cutting QC rejected';
    if (part.status === 'Extra Processes') {
      const active = (part.extraProcesses || []).find((p) => p.status !== 'Completed');
      return active ? `${active.process_name} (${active.status})` : 'Extra Processes';
    }
    return part.status;
  }

  canChangeFlow(): boolean {
    return this.auth.hasPermission('production.part_flow.manage');
  }

  openFlowModal(part: WorkflowPart): void {
    this.flowTargetPart.set(part);
  }

  onFlowSaved(part: WorkflowPart, updated: PartProcessItem[]): void {
    part.extraProcesses = updated;
    this.flowTargetPart.set(null);
    this.flowSaved.emit();
  }

  extraFlowSummary(part: WorkflowPart): string {
    return (part.extraProcesses || []).map((p) => p.process_name).join(' → ');
  }

  partRejectReason(part: WorkflowPart): string {
    if (part.cutting_qc_status === 'rejected' && part.cutting_qc_reject_reason) return part.cutting_qc_reject_reason;
    if (part.bending_qc_status === 'rejected' && part.bending_qc_reject_reason) return part.bending_qc_reject_reason;
    return '';
  }
}
