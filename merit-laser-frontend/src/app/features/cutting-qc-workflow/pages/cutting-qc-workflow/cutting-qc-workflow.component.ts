import { Component, OnDestroy, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, forkJoin, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { DialogService } from '../../../../core/services/dialog.service';
import { ApiService } from '../../../../core/services/api.service';
import { CuttingQcWorkflowService } from '../../services/cutting-qc-workflow.service';
import { PartWorkflowService, WorkflowPart } from '../../../job-card/services/part-workflow.service';
import { PartWorkflowTableComponent } from '../../../job-card/components/part-workflow-table/part-workflow-table.component';
import { PartQcInspectionModalComponent, PartQcSubmitPayload } from '../../../job-card/components/part-qc-inspection-modal/part-qc-inspection-modal.component';
import {
  CUTTING_QC_TABS,
  CuttingQcTab,
  customerLabel,
  passedStatusLabel,
  rejectReasonLabel,
} from '../../constants/cutting-qc-workflow.config';
import { drawingLabel } from '../../../cutting-workflow/constants/cutting-workflow.config';
import {
  currentMonthDateRange,
  cuttingOperatorName,
  isCurrentMonthDateRange,
  machineDisplayName,
  qcInspectionState,
  qcReportState,
  needsNewCuttingQualityReport,
  QcStepState,
} from '../../../job-card/models/job-card.model';

@Component({
  selector: 'app-cutting-qc-workflow',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PartWorkflowTableComponent, PartQcInspectionModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cutting-qc-workflow.component.html',
  styleUrl: './cutting-qc-workflow.component.scss',
})
export class CuttingQcWorkflowComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly workflowService = inject(CuttingQcWorkflowService);
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);
  private readonly dialogs = inject(DialogService);
  private readonly api = inject(ApiService);
  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<void>();

  readonly tabs = CUTTING_QC_TABS;
  readonly customerLabel = customerLabel;
  readonly drawingLabel = drawingLabel;
  readonly rejectReasonLabel = rejectReasonLabel;
  readonly passedStatusLabel = passedStatusLabel;
  readonly machineDisplayName = machineDisplayName;
  readonly cuttingOperatorName = cuttingOperatorName;

  activeTab = signal<CuttingQcTab>('pending');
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

  showInspectionMenu = signal(false);
  selectedJob = signal<any | null>(null);
  menuLoading = signal(false);
  qualityCheckState = signal<QcStepState>('pending');
  cuttingInspectionState = signal<QcStepState>('pending');

  ngOnInit(): void {
    const initialTab = this.route.snapshot.data['qcTab'] as CuttingQcTab | undefined;
    if (initialTab) {
      this.activeTab.set(initialTab);
    }

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          const params = this.buildQueryParams();
          return forkJoin({
            jobs: this.workflowService.getJobs(this.activeTab(), params),
            parts: this.partWorkflow.getParts('cutting-qc', this.activeTab(), params),
          });
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: ({ jobs: res, parts }) => {
          this.jobCards.set(res.jobCards ?? []);
          this.parts.set(parts.parts ?? []);
          const combinedTotal = (res.total ?? 0) + (parts.total ?? 0);
          this.total.set(combinedTotal);
          this.page.set(res.page ?? 1);
          this.limit.set(res.limit ?? 12);
          this.totalPages.set(Math.max(1, Math.ceil(Math.max(res.total ?? 0, parts.total ?? 0) / (res.limit || 25))));
          this.loading.set(false);
          
          // Check for auto-open inspection modal
          const inspectJobId = this.route.snapshot.queryParamMap.get('inspectJob');
          if (inspectJobId) {
            const job = (res.jobCards ?? []).find((j: any) => j.id == inspectJobId);
            if (job) {
              // Defer to allow UI to render first
              setTimeout(() => this.openInspectionMenu(job), 100);
            }
            // Clear the query parameter so it doesn't trigger again on reload
            this.router.navigate([], { queryParams: { inspectJob: null }, queryParamsHandling: 'merge', replaceUrl: true });
          }
        },
        error: (err: { error?: { error?: string } }) => {
          this.loading.set(false);
          this.notification.error(err?.error?.error || 'Failed to load cutting QC jobs.');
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
        const qcTab = data['qcTab'] as CuttingQcTab | undefined;
        if (qcTab && qcTab !== this.activeTab()) {
          this.activeTab.set(qcTab);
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

  canManage(): boolean {
    return this.auth.hasPermission('production.cutting_qc.manage');
  }

  pageTitle(): string {
    return this.tabConfig(this.activeTab())?.label ?? 'Cutting QC';
  }

  tabConfig(tab: CuttingQcTab) {
    return this.tabs.find((item) => item.key === tab);
  }

  currentRoute(): string {
    return this.router.url.split('?')[0];
  }

  jobStatusClass(status: string): string {
    const map: Record<string, string> = {
      Pending: 'bg-slate-500/10 text-gray-500 border-slate-500/20',
      Cutting: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
      'Cutting QC': 'bg-sky-500/10 text-sky-400 border-sky-500/20',
      Bending: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
      'Bending QC': 'bg-violet-500/10 text-violet-400 border-violet-500/20',
      Invoicing: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      Dispatch: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
      Completed: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    };
    return map[status] ?? 'bg-slate-500/10 text-gray-500 border-slate-500/20';
  }

  qcTabLabel(): string {
    switch (this.activeTab()) {
      case 'pending': return 'Pending Inspection';
      case 'passed': return 'Passed';
      case 'rejected': return 'Rejected';
      default: return '';
    }
  }

  onSearchChange(): void {
    this.search$.next();
  }

  showDateFilter(): boolean {
    return this.activeTab() === 'passed';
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

  openInspectionMenu(job: any): void {
    this.selectedJob.set(job);
    this.showInspectionMenu.set(true);
    this.menuLoading.set(true);
    this.qualityCheckState.set(qcReportState(job, 'cutting'));

    this.api.get<any>(`job-cards/${job.id}`).subscribe({
      next: (fullJob) => {
        const current = fullJob || job;
        this.selectedJob.set(current);
        this.qualityCheckState.set(qcReportState(current, 'cutting'));
        this.api.get<any[]>(`job-cards/${job.id}/qc-inspections`).subscribe({
          next: (inspections) => {
            const cuttingInspection = (inspections || []).find((item) => item.inspection_type === 'Cutting');
            this.cuttingInspectionState.set(qcInspectionState(current, 'cutting', cuttingInspection));
            this.menuLoading.set(false);
          },
          error: () => {
            this.cuttingInspectionState.set(qcInspectionState(current, 'cutting', null));
            this.menuLoading.set(false);
          },
        });
      },
      error: () => {
        this.api.get<any[]>(`job-cards/${job.id}/qc-inspections`).subscribe({
          next: (inspections) => {
            const cuttingInspection = (inspections || []).find((item) => item.inspection_type === 'Cutting');
            this.cuttingInspectionState.set(qcInspectionState(job, 'cutting', cuttingInspection));
            this.menuLoading.set(false);
          },
          error: () => {
            this.cuttingInspectionState.set(qcInspectionState(job, 'cutting', null));
            this.menuLoading.set(false);
          },
        });
      },
    });
  }

  qcStateClass(state: QcStepState): string {
    if (state === 'done') return 'bg-emerald-100 text-emerald-700';
    if (state === 'rejected') return 'bg-rose-100 text-rose-700';
    return 'bg-amber-100 text-amber-800';
  }

  qcStateLabel(state: QcStepState): string {
    if (state === 'done') return 'Done';
    if (state === 'rejected') return 'Reject';
    return 'Pending';
  }

  closeInspectionMenu(): void {
    this.showInspectionMenu.set(false);
    this.selectedJob.set(null);
  }

  startQualityCheck(): void {
    const job = this.selectedJob();
    if (!job) return;
    const remaining = needsNewCuttingQualityReport(job);
    this.closeInspectionMenu();
    this.router.navigate(
      ['/production/job-cards', job.id, 'cutting-quality-check'],
      remaining ? { queryParams: { round: 'new' } } : {},
    );
  }

  startPreviousQualityReport(): void {
    const job = this.selectedJob();
    if (!job) return;
    this.closeInspectionMenu();
    this.router.navigate(['/production/job-cards', job.id, 'cutting-quality-check']);
  }

  startRemainingQualityReport(): void {
    const job = this.selectedJob();
    if (!job) return;
    this.closeInspectionMenu();
    this.router.navigate(
      ['/production/job-cards', job.id, 'cutting-quality-check'],
      { queryParams: { round: 'new' } },
    );
  }

  hasPreviousQualityReport(): boolean {
    return Boolean(this.selectedJob()?.cutting_qc_quality_check_at);
  }

  hasRemainingQualityReport(): boolean {
    return needsNewCuttingQualityReport(this.selectedJob());
  }

  startCuttingInspection(): void {
    const job = this.selectedJob();
    if (!job) return;
    this.closeInspectionMenu();
    this.router.navigate(['/production/job-cards', job.id, 'cutting-qc']);
  }

  showPartQcModal = signal(false);
  selectedPartForQc = signal<WorkflowPart | null>(null);

  onPartAction(event: { part: WorkflowPart; action: string }): void {
    const { part, action } = event;
    const isReject = action === 'reject_cutting_qc';
    if (isReject) {
      this.dialogs.prompt({
        title: 'Reject part',
        message: `Enter a rejection reason for ${part.part_file_name}. Other parts stay unchanged.`,
        confirmText: 'Reject',
        tone: 'danger',
        promptLabel: 'Rejection reason',
        promptPlaceholder: 'Why is this part rejected?',
        promptRequired: true,
      }).subscribe((reason) => {
        if (!reason?.trim()) return;
        this.submitPartAction(part, action, { reason: reason.trim() }, 'Part rejected.');
      });
      return;
    }
    this.selectedPartForQc.set(part);
    this.showPartQcModal.set(true);
  }

  closePartQcModal(): void {
    if (this.actionLoading()) return;
    this.showPartQcModal.set(false);
    this.selectedPartForQc.set(null);
  }

  submitPartQcInspection(payload: PartQcSubmitPayload): void {
    const part = this.selectedPartForQc();
    if (!part || this.actionLoading()) return;
    this.actionLoading.set(true);
    this.partWorkflow.runAction(part.job_card_id, part.id, 'pass_cutting_qc', {
      qualityCheck: payload.qualityCheck,
      inspection: payload.inspection,
    }).subscribe({
      next: () => {
        const nextMsg = (part.no_of_bends || 0) > 0
          ? `${part.part_file_name} passed Cutting QC and moved to Bending.`
          : `${part.part_file_name} passed Cutting QC and moved to Charges (0 bends).`;
        this.notification.success(nextMsg);
        this.actionLoading.set(false);
        this.showPartQcModal.set(false);
        this.selectedPartForQc.set(null);
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to save Cutting QC inspection.');
      },
    });
  }

  private submitPartAction(
    part: WorkflowPart,
    action: string,
    payload: Record<string, unknown>,
    successMessage: string
  ): void {
    this.actionLoading.set(true);
    this.partWorkflow.runAction(part.job_card_id, part.id, action, payload).subscribe({
      next: () => {
        this.notification.success(successMessage);
        this.actionLoading.set(false);
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Part action failed.');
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
