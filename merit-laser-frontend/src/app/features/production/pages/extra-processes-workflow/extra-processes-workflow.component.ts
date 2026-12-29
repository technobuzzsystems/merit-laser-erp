import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PartWorkflowService, WorkflowPart } from '../../../job-card/services/part-workflow.service';
import { PartWorkflowTableComponent } from '../../../job-card/components/part-workflow-table/part-workflow-table.component';

@Component({
  selector: 'app-extra-processes-workflow',
  standalone: true,
  imports: [CommonModule, FormsModule, PartWorkflowTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span class="text-xs font-semibold uppercase tracking-wider text-indigo-600">Production Workflow</span>
          <h2 class="text-xl font-bold text-gray-900">Extra / Custom Processes</h2>
          <p class="text-xs text-gray-500 mt-1">
            Parts configured with secondary processes (Tapping, CSK, Powder Coating, Packaging, etc.) before Charges.
          </p>
        </div>
        <span class="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-200 self-start">
          {{ total() }} Parts
        </span>
      </div>

      <div class="p-4 md:p-6 rounded-2xl bg-white border border-gray-200 shadow-sm space-y-4">
        <input type="text"
               [(ngModel)]="searchQuery"
               (ngModelChange)="search$.next()"
               placeholder="Search part file, job number, customer..."
               class="w-full md:max-w-md px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-indigo-500" />

        @if (loading()) {
          <div class="py-10 text-center text-sm text-gray-500">Loading parts...</div>
        } @else if (!parts().length) {
          <div class="py-10 text-center text-sm text-gray-500">No parts waiting in Extra Processes.</div>
        } @else {
          <app-part-workflow-table
            [parts]="parts()"
            stage="extra-processes"
            tab="pending"
            [canManage]="canManage()"
            [actionLoading]="actionLoading()"
            (action)="onPartAction($event)"
            (flowSaved)="reload$.next()" />
        }
      </div>
    </div>
  `,
})
export class ExtraProcessesWorkflowComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);
  private readonly destroy$ = new Subject<void>();

  readonly reload$ = new Subject<void>();
  readonly search$ = new Subject<void>();
  readonly parts = signal<WorkflowPart[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly actionLoading = signal(false);
  searchQuery = '';

  ngOnInit(): void {
    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          const params: Record<string, string | number> = { page: 1, limit: 50 };
          if (this.searchQuery.trim()) params['search'] = this.searchQuery.trim();
          return this.partWorkflow.getParts('extra-processes', 'pending', params);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (res) => {
          this.parts.set(res.parts ?? []);
          this.total.set(res.total ?? 0);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.notification.error('Failed to load extra processes.');
        },
      });

    this.search$.pipe(debounceTime(300), takeUntil(this.destroy$)).subscribe(() => this.reload$.next());
    this.reload$.next();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  canManage(): boolean {
    return this.auth.hasPermission('production.part_flow.manage')
      || this.auth.hasPermission('production.cutting.manage')
      || this.auth.hasPermission('production.bending.manage')
      || this.auth.hasPermission('production.cutting_qc.manage')
      || this.auth.hasPermission('production.bending_qc.manage');
  }

  onPartAction(event: { part: WorkflowPart; action: string }): void {
    if (this.actionLoading()) return;
    this.actionLoading.set(true);
    this.partWorkflow.runAction(event.part.job_card_id, event.part.id, event.action).subscribe({
      next: () => {
        this.actionLoading.set(false);
        this.notification.success(`${event.part.part_file_name} updated.`);
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to update part.');
      },
    });
  }
}
