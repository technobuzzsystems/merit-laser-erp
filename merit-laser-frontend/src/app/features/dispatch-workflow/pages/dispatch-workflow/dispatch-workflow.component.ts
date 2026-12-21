import { Component, OnDestroy, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, forkJoin, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { DialogService } from '../../../../core/services/dialog.service';
import { ChallanPrintComponent } from '../../components/challan-print/challan-print.component';
import { DispatchWorkflowService } from '../../services/dispatch-workflow.service';
import { PartWorkflowService, WorkflowPart } from '../../../job-card/services/part-workflow.service';
import { PartWorkflowTableComponent } from '../../../job-card/components/part-workflow-table/part-workflow-table.component';
import {
  DISPATCH_TABS,
  DispatchTab,
  challanNumber,
  customerLabel,
  dispatchedDate,
  dispatchStatusLabel,
  invoiceAmount,
  invoiceDate,
  invoiceNumber,
} from '../../constants/dispatch-workflow.config';
import {
  currentMonthDateRange,
  isCurrentMonthDateRange,
} from '../../../job-card/models/job-card.model';

@Component({
  selector: 'app-dispatch-workflow',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ChallanPrintComponent, PartWorkflowTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .print-only { display: none; }
    @media print {
      .no-print { display: none !important; }
      .print-only { display: block !important; }
    }
  `],
  templateUrl: './dispatch-workflow.component.html',
  styleUrl: './dispatch-workflow.component.scss',
})
export class DispatchWorkflowComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly workflowService = inject(DispatchWorkflowService);
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);
  private readonly dialogs = inject(DialogService);
  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<void>();

  readonly tabs = DISPATCH_TABS;
  readonly customerLabel = customerLabel;
  readonly invoiceNumber = invoiceNumber;
  readonly invoiceDate = invoiceDate;
  readonly invoiceAmount = invoiceAmount;
  readonly challanNumber = challanNumber;
  readonly dispatchStatusLabel = dispatchStatusLabel;
  readonly dispatchedDate = dispatchedDate;

  activeTab = signal<DispatchTab>('ready_for_dispatch');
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

  showChallanDialog = signal(false);
  challanTargetJob = signal<any | null>(null);
  autoGenerateChallan = true;
  challanNumberInput = '';
  challanDate = new Date().toISOString().slice(0, 10);
  vehicleNumber = '';
  driverName = '';
  transporterName = '';
  lrNumber = '';
  challanRemarks = '';

  showChallanPrintDialog = signal(false);
  challanPrintTargetJob = signal<any | null>(null);

  showDispatchConfirmDialog = signal(false);
  dispatchTargetJob = signal<any | null>(null);

  showAssignDialog = signal(false);
  assignTargetJob = signal<any | null>(null);
  dispatchUsers = signal<Array<{ id: number; full_name?: string; username?: string; role?: string | null }>>([]);
  selectedDispatchUserId: number | '' = '';
  loadingDispatchUsers = signal(false);

  ngOnInit(): void {
    const initialTab = this.route.snapshot.data['dispatchTab'] as DispatchTab | undefined;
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
            parts: this.partWorkflow.getParts('dispatch', this.activeTab(), params),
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
          this.limit.set(res.limit ?? 10);
          this.totalPages.set(Math.max(1, Math.ceil(Math.max(res.total ?? 0, parts.total ?? 0) / (res.limit || 25))));
          this.loading.set(false);
        },
        error: (err: { error?: { error?: string } }) => {
          this.loading.set(false);
          this.notification.error(err?.error?.error || 'Failed to load dispatch jobs.');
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
        const dispatchTab = data['dispatchTab'] as DispatchTab | undefined;
        if (dispatchTab && dispatchTab !== this.activeTab()) {
          this.activeTab.set(dispatchTab);
          this.page.set(1);
          this.searchQuery = '';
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
    return this.auth.hasPermission('production.dispatch.manage');
  }

  canAssign(): boolean {
    return this.auth.hasPermission('production.dispatch.assign')
      || this.auth.hasPermission('jobcards.view_all');
  }

  isAssignedToCurrentUser(job: any): boolean {
    const userId = this.auth.currentUser()?.id;
    return Boolean(userId && Number(job?.dispatch_user_id) === Number(userId));
  }

  canCreateChallan(job: any): boolean {
    if (!this.canManage() || !job?.dispatch_user_id) return false;
    return this.isAssignedToCurrentUser(job) || this.auth.hasPermission('jobcards.view_all');
  }

  assignedDispatchLabel(job: any): string {
    return job?.dispatchUser?.full_name
      || job?.dispatch_user
      || 'Unassigned';
  }

  pageTitle(): string {
    const config = this.tabConfig(this.activeTab());
    if (!config) return 'Dispatch';
    if (this.activeTab() === 'ready_for_dispatch' && this.isAssignOnlyUser()) {
      return config.assignLabel || config.label;
    }
    return config.label;
  }

  pageSubtitle(): string {
    const config = this.tabConfig(this.activeTab());
    if (!config) return '';
    if (this.activeTab() === 'ready_for_dispatch' && this.isAssignOnlyUser()) {
      return config.assignSubtitle || config.subtitle;
    }
    return config.subtitle;
  }

  isAssignOnlyUser(): boolean {
    return this.canAssign()
      && !this.auth.hasPermission('production.dispatch.view')
      && !this.auth.hasPermission('production.dispatch.manage');
  }

  tabConfig(tab: DispatchTab) {
    return this.tabs.find((item) => item.key === tab);
  }

  currentRoute(): string {
    return this.router.url.split('?')[0];
  }

  onSearchChange(): void {
    this.search$.next();
  }

  showDateFilter(): boolean {
    return this.activeTab() === 'dispatched';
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

  onPartAction(event: { part: WorkflowPart; action: string }): void {
    const { part, action } = event;
    if (action === 'assign_dispatch') {
      this.openAssignDialogForPart(part);
      return;
    }
    if (action === 'create_challan') {
      this.openChallanDialogForPart(part);
      return;
    }
    this.dialogs.confirm({
      title: 'Mark part dispatched',
      message: `Mark part ${part.part_file_name} as dispatched?`,
      confirmText: 'Mark Dispatched',
      tone: 'success',
    }).subscribe((ok) => {
      if (!ok) return;
      this.actionLoading.set(true);
      this.partWorkflow.runAction(part.job_card_id, part.id, action).subscribe({
        next: () => {
          this.notification.success('Part marked as dispatched.');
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

  assignTargetPart = signal<WorkflowPart | null>(null);
  challanTargetPart = signal<WorkflowPart | null>(null);

  openAssignDialogForPart(part: WorkflowPart): void {
    this.assignTargetPart.set(part);
    this.assignTargetJob.set({ id: part.job_card_id, job_number: `${part.job_number || ''} (${part.part_file_name})` });
    this.selectedDispatchUserId = part.dispatch_user_id || '';
    this.showAssignDialog.set(true);
    this.loadingDispatchUsers.set(true);
    this.workflowService.getDispatchUsers().subscribe({
      next: (res) => {
        this.dispatchUsers.set(res.operators ?? []);
        this.loadingDispatchUsers.set(false);
      },
      error: (err: { error?: { error?: string } }) => {
        this.loadingDispatchUsers.set(false);
        this.notification.error(err?.error?.error || 'Failed to load dispatch users.');
      },
    });
  }

  openChallanDialogForPart(part: WorkflowPart): void {
    this.challanTargetPart.set(part);
    this.challanTargetJob.set({ id: part.job_card_id, job_number: `${part.job_number || ''} (${part.part_file_name})` });
    this.autoGenerateChallan = true;
    this.challanNumberInput = '';
    this.challanDate = new Date().toISOString().slice(0, 10);
    this.vehicleNumber = '';
    this.driverName = '';
    this.transporterName = '';
    this.lrNumber = '';
    this.challanRemarks = '';
    this.showChallanDialog.set(true);
  }

  openChallanDialog(job: any): void {
    this.challanTargetPart.set(null);
    this.challanTargetJob.set(job);
    this.autoGenerateChallan = true;
    this.challanNumberInput = '';
    this.challanDate = new Date().toISOString().slice(0, 10);
    this.vehicleNumber = '';
    this.driverName = '';
    this.transporterName = '';
    this.lrNumber = '';
    this.challanRemarks = '';
    this.showChallanDialog.set(true);
  }

  closeChallanDialog(): void {
    this.showChallanDialog.set(false);
    this.challanTargetJob.set(null);
    this.challanTargetPart.set(null);
  }

  saveChallan(): void {
    const targetPart = this.challanTargetPart();
    const job = this.challanTargetJob();
    if (!job && !targetPart) return;

    if (!this.autoGenerateChallan && !this.challanNumberInput.trim()) {
      this.notification.error('Enter a challan number or enable auto-generate.');
      return;
    }
    if (!this.challanDate || !this.vehicleNumber.trim() || !this.driverName.trim() || !this.transporterName.trim()) {
      this.notification.error('Please fill all required challan fields.');
      return;
    }

    this.actionLoading.set(true);
    const challanPayload = {
      auto_generate: this.autoGenerateChallan,
      auto_generate_challan: this.autoGenerateChallan,
      challan_number: this.autoGenerateChallan ? undefined : this.challanNumberInput.trim(),
      challan_date: this.challanDate,
      vehicle_number: this.vehicleNumber.trim(),
      driver_name: this.driverName.trim(),
      transporter_name: this.transporterName.trim(),
      lr_number: this.lrNumber.trim() || null,
      challan_remarks: this.challanRemarks.trim() || null,
      remarks: this.challanRemarks.trim() || null,
    };

    if (targetPart) {
      this.partWorkflow.runAction(targetPart.job_card_id, targetPart.id, 'create_challan', challanPayload).subscribe({
        next: () => {
          this.notification.success(`Challan created for ${targetPart.part_file_name}. Moved to Ready to Dispatch.`);
          this.actionLoading.set(false);
          this.closeChallanDialog();
          this.reload$.next();
        },
        error: (err: { error?: { error?: string } }) => {
          this.actionLoading.set(false);
          this.notification.error(err?.error?.error || 'Failed to save challan.');
        },
      });
      return;
    }

    this.workflowService.createChallan(job.id, challanPayload).subscribe({
      next: () => {
        this.notification.success('Delivery challan saved. Job moved to Ready to Dispatch.');
        this.actionLoading.set(false);
        this.closeChallanDialog();
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to save challan.');
      },
    });
  }

  openChallanPrintDialog(job: any): void {
    const challanInvoice = job?.invoices?.find((i: any) => i.invoice_type === 'Delivery Challan');
    this.router.navigate(['/print-challan', job.id], {
      queryParams: challanInvoice ? { invoice: challanInvoice.invoice_number } : {}
    });
  }

  closeChallanPrintDialog(): void {
    this.showChallanPrintDialog.set(false);
    this.challanPrintTargetJob.set(null);
  }

  canMarkDispatched(job: any): boolean {
    if (!this.canManage()) return false;
    return this.isAssignedToCurrentUser(job) || this.auth.hasPermission('jobcards.view_all');
  }

  openAssignDialog(job: any): void {
    this.assignTargetPart.set(null);
    this.assignTargetJob.set(job);
    this.selectedDispatchUserId = job?.dispatch_user_id || '';
    this.showAssignDialog.set(true);
    this.loadingDispatchUsers.set(true);
    this.workflowService.getDispatchUsers().subscribe({
      next: (res) => {
        this.dispatchUsers.set(res.operators ?? []);
        this.loadingDispatchUsers.set(false);
      },
      error: (err: { error?: { error?: string } }) => {
        this.loadingDispatchUsers.set(false);
        this.notification.error(err?.error?.error || 'Failed to load dispatch users.');
      },
    });
  }

  closeAssignDialog(): void {
    this.showAssignDialog.set(false);
    this.assignTargetJob.set(null);
    this.assignTargetPart.set(null);
    this.selectedDispatchUserId = '';
  }

  saveDispatchAssignment(): void {
    const targetPart = this.assignTargetPart();
    const job = this.assignTargetJob();
    if (!job && !targetPart) return;
    if (!this.selectedDispatchUserId) {
      this.notification.error('Select a dispatch user.');
      return;
    }

    this.actionLoading.set(true);
    if (targetPart) {
      this.partWorkflow.runAction(targetPart.job_card_id, targetPart.id, 'assign_dispatch', {
        dispatch_user_id: Number(this.selectedDispatchUserId),
      }).subscribe({
        next: () => {
          this.notification.success(`${targetPart.part_file_name} assigned to dispatch user.`);
          this.actionLoading.set(false);
          this.closeAssignDialog();
          this.reload$.next();
        },
        error: (err: { error?: { error?: string } }) => {
          this.actionLoading.set(false);
          this.notification.error(err?.error?.error || 'Failed to assign dispatch user.');
        },
      });
      return;
    }

    this.workflowService.assignDispatch(job.id, Number(this.selectedDispatchUserId)).subscribe({
      next: () => {
        this.notification.success('Job assigned to the dispatch user.');
        this.actionLoading.set(false);
        this.closeAssignDialog();
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to assign dispatch user.');
      },
    });
  }

  openDispatchConfirmDialog(job: any): void {
    this.dispatchTargetJob.set(job);
    this.showDispatchConfirmDialog.set(true);
  }

  closeDispatchConfirmDialog(): void {
    this.showDispatchConfirmDialog.set(false);
    this.dispatchTargetJob.set(null);
  }

  confirmMarkDispatched(): void {
    const job = this.dispatchTargetJob();
    if (!job) return;

    this.actionLoading.set(true);
    this.workflowService.markDispatched(job.id).subscribe({
      next: () => {
        this.notification.success('Job marked as dispatched and moved to Completed.');
        this.actionLoading.set(false);
        this.closeDispatchConfirmDialog();
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to mark job as dispatched.');
      },
    });
  }

  printChallan(): void {
    this.printActiveDialog('challan-print-area');
  }

  private printActiveDialog(elementId: string): void {
    const element = document.getElementById(elementId);
    if (!element) return;

    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      this.notification.error('Unable to open print window. Check popup blocker.');
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Print</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #111; }
            h1 { font-size: 20px; margin-bottom: 8px; }
            h2 { font-size: 16px; margin: 16px 0 8px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            td { padding: 6px 0; vertical-align: top; }
            .label { color: #555; width: 180px; }
            .value { font-weight: 600; }
            hr { border: none; border-top: 1px solid #ddd; margin: 16px 0; }
          </style>
        </head>
        <body>${element.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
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
