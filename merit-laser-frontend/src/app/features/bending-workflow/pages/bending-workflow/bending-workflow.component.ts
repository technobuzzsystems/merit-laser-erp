import { Component, OnDestroy, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, forkJoin, switchMap, takeUntil } from 'rxjs';
import { NotificationService } from '../../../../core/services/notification.service';
import { DialogService } from '../../../../core/services/dialog.service';
import { BendingWorkflowService } from '../../services/bending-workflow.service';
import { PartWorkflowService, WorkflowPart } from '../../../job-card/services/part-workflow.service';
import { PartWorkflowTableComponent } from '../../../job-card/components/part-workflow-table/part-workflow-table.component';
import {
  BENDING_PAUSE_REASONS,
  BENDING_WORKFLOW_TABS,
  BendingWorkflowTab,
  bendingMachineLabel,
  customerLabel,
  priorityBadgeClass,
  stopReasonLabel,
} from '../../constants/bending-workflow.config';
import {
  currentMonthDateRange,
  isCurrentMonthDateRange,
} from '../../../job-card/models/job-card.model';

@Component({
  selector: 'app-bending-workflow',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PartWorkflowTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bending-workflow.component.html',
  styleUrl: './bending-workflow.component.scss',
})
export class BendingWorkflowComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly workflowService = inject(BendingWorkflowService);
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);
  private readonly dialogs = inject(DialogService);
  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<void>();

  readonly tabs = BENDING_WORKFLOW_TABS;
  readonly pauseReasons = BENDING_PAUSE_REASONS;
  readonly customerLabel = customerLabel;
  readonly priorityBadgeClass = priorityBadgeClass;
  readonly stopReasonLabel = stopReasonLabel;
  readonly bendingMachineLabel = bendingMachineLabel;

  activeTab = signal<BendingWorkflowTab>('pending');
  jobCards = signal<any[]>([]);
  parts = signal<WorkflowPart[]>([]);
  loading = signal(false);
  actionLoading = signal(false);
  total = signal(0);
  page = signal(1);
  limit = signal(25);
  limitOptions = [5, 10, 25, 50];
  Math = Math;

  onLimitChange(newLimit: number | string): void {
    this.limit.set(Number(newLimit));
    this.page.set(1);
    this.reload$.next();
  }
  totalPages = signal(1);
  searchQuery = '';
  filterStartDate = currentMonthDateRange().from;
  filterEndDate = currentMonthDateRange().to;

  showStopDialog = signal(false);
  stopTargetJob = signal<any | null>(null);
  stopReason = '';
  stopReasonNote = '';

  ngOnInit(): void {
    const bendingTab = this.route.snapshot.data['bendingTab'] as BendingWorkflowTab | undefined;
    if (bendingTab) {
      this.activeTab.set(bendingTab);
    }

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          const params = this.buildQueryParams();
          return forkJoin({
            jobs: this.workflowService.getJobs(this.activeTab(), params),
            parts: this.partWorkflow.getParts('bending', this.activeTab(), params),
          });
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: ({ jobs: res, parts }) => {
          this.jobCards.set(res.jobCards ?? []);
          this.parts.set(parts.parts ?? []);
          this.total.set((res.total ?? 0) + (parts.total ?? 0));
          this.page.set(res.page ?? 1);
          this.limit.set(res.limit ?? 12);
          this.totalPages.set(Math.max(1, Math.ceil(Math.max(res.total ?? 0, parts.total ?? 0) / (res.limit || 25))));
          this.loading.set(false);
        },
        error: (err: { error?: { error?: string } }) => {
          this.loading.set(false);
          this.notification.error(err?.error?.error || 'Failed to load bending jobs.');
        },
      });

    this.search$
      .pipe(debounceTime(300), takeUntil(this.destroy$))
      .subscribe(() => {
        this.page.set(1);
        this.reload$.next();
      });

    this.route.data
      .pipe(takeUntil(this.destroy$))
      .subscribe((data) => {
        const bendingTab = data['bendingTab'] as BendingWorkflowTab | undefined;
        if (bendingTab && bendingTab !== this.activeTab()) {
          this.activeTab.set(bendingTab);
          this.page.set(1);
          this.reload$.next();
        }
      });

    this.reload$.next();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  pageTitle(): string {
    return this.tabConfig(this.activeTab())?.label ?? 'Pending Jobs';
  }

  workflowTabLabel(): string {
    switch (this.activeTab()) {
      case 'pending': return 'Pending';
      case 'in_progress': return 'In Progress';
      case 'stopped': return 'Stopped';
      default: return '';
    }
  }

  currentStatusLabel(job: any): string {
    if (job.is_paused) return 'Stopped';
    if (job.bending_started_at) return 'In Progress';
    return 'Pending';
  }

  currentStatusClass(job: any): string {
    if (job.is_paused) return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    if (job.bending_started_at) return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    return 'bg-sky-500/10 text-sky-400 border-sky-500/20';
  }

  onSearchChange(): void {
    this.search$.next();
  }

  showDateFilter(): boolean {
    return this.activeTab() === 'completed';
  }

  isCurrentMonthFilter(): boolean {
    return isCurrentMonthDateRange(this.filterStartDate, this.filterEndDate);
  }

  onDateFilterChange(): void {
    this.page.set(1);
    this.reload$.next();
  }

  resetToCurrentMonth(): void {
    const current = currentMonthDateRange();
    this.filterStartDate = current.from;
    this.filterEndDate = current.to;
    this.page.set(1);
    this.reload$.next();
  }

  goToPage(nextPage: number): void {
    if (nextPage < 1 || nextPage > this.totalPages()) return;
    this.page.set(nextPage);
    this.reload$.next();
  }

  tabConfig(tab: BendingWorkflowTab) {
    return this.tabs.find((item) => item.key === tab);
  }

  currentRoute(): string {
    return this.router.url.split('?')[0];
  }

  confirmStart(job: any): void {
    this.dialogs.confirm({
      title: 'Start bending',
      message: `Start bending job ${job.job_number}?`,
      confirmText: 'Start',
      tone: 'success',
      icon: 'play_circle',
    }).subscribe((ok) => {
      if (!ok) return;
      this.runWorkflow(job, 'start_bending', 'Bending started successfully.');
    });
  }

  openStopDialog(job: any): void {
    this.stopTargetJob.set(job);
    this.stopReason = '';
    this.stopReasonNote = '';
    this.showStopDialog.set(true);
  }

  closeStopDialog(): void {
    this.showStopDialog.set(false);
    this.stopTargetJob.set(null);
    this.stopReason = '';
    this.stopReasonNote = '';
  }

  confirmStop(): void {
    const job = this.stopTargetJob();
    if (!job) return;

    if (!this.stopReason) {
      this.notification.error('Please select a stop reason.');
      return;
    }

    if (this.stopReason === 'Other' && !this.stopReasonNote.trim()) {
      this.notification.error('Please enter details for the stop reason.');
      return;
    }

    this.runWorkflow(
      job,
      'pause_bending',
      'Bending stopped successfully.',
      {
        pause_reason: this.stopReason,
        pause_reason_note: this.stopReason === 'Other' ? this.stopReasonNote.trim() : null,
      },
      () => this.closeStopDialog()
    );
  }

  confirmResume(job: any): void {
    this.dialogs.confirm({
      title: 'Resume bending',
      message: `Resume bending job ${job.job_number}?`,
      confirmText: 'Resume',
      tone: 'success',
      icon: 'play_circle',
    }).subscribe((ok) => {
      if (!ok) return;
      this.runWorkflow(job, 'resume_bending', 'Bending resumed successfully.');
    });
  }

  onPartAction(event: { part: WorkflowPart; action: string }): void {
    const { part, action } = event;
    const isStart = action === 'start_bending';
    this.dialogs.confirm({
      title: isStart ? 'Start bending' : 'Complete bending',
      message: isStart
        ? `Start bending for part ${part.part_file_name}?`
        : `Mark part ${part.part_file_name} as bending complete and send to Bending QC?`,
      confirmText: isStart ? 'Start' : 'Send to QC',
      tone: 'success',
      icon: isStart ? 'play_circle' : 'task_alt',
    }).subscribe((ok) => {
      if (!ok) return;
      this.actionLoading.set(true);
      this.partWorkflow.runAction(part.job_card_id, part.id, action).subscribe({
        next: () => {
          this.notification.success(isStart ? 'Part bending started.' : 'Part sent to Bending QC.');
          this.actionLoading.set(false);
          this.reload$.next();
        },
        error: (err: { error?: { error?: string } }) => {
          this.actionLoading.set(false);
          this.notification.error(err?.error?.error || 'Part action failed.');
        },
      });
    });
  }

  confirmComplete(job: any): void {
    this.dialogs.confirm({
      title: 'Complete bending',
      message: `Mark job ${job.job_number} as bending complete and send to Bending QC?`,
      confirmText: 'Send to QC',
      tone: 'success',
      icon: 'task_alt',
    }).subscribe((ok) => {
      if (!ok) return;
      this.runWorkflow(job, 'complete_bending', 'Job sent to Bending QC for inspection.');
    });
  }

  private runWorkflow(
    job: any,
    action: string,
    successMessage: string,
    payload: Record<string, unknown> = {},
    onSuccess?: () => void
  ): void {
    this.actionLoading.set(true);
    this.workflowService.runAction(job.id, action, payload).subscribe({
      next: () => {
        this.notification.success(successMessage);
        this.actionLoading.set(false);
        onSuccess?.();
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Action failed.');
      },
    });
  }

  private buildQueryParams(): Record<string, string | number> {
    const params: Record<string, string | number> = {
      page: this.page(),
      limit: this.limit(),
    };
    if (this.searchQuery.trim()) {
      params['search'] = this.searchQuery.trim();
    }
    if (this.showDateFilter()) {
      if (this.filterStartDate) params['start_date'] = this.filterStartDate;
      if (this.filterEndDate) params['end_date'] = this.filterEndDate;
    }
    return params;
  }
}
