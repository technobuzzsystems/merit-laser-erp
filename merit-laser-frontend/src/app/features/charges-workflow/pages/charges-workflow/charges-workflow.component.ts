import { Component, OnDestroy, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, debounceTime, forkJoin, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ChargesWorkflowService } from '../../services/charges-workflow.service';
import { PartWorkflowService, WorkflowPart } from '../../../job-card/services/part-workflow.service';
import { PartWorkflowTableComponent } from '../../../job-card/components/part-workflow-table/part-workflow-table.component';
import { cuttingOperatorName, machineDisplayName } from '../../../job-card/models/job-card.model';

@Component({
  selector: 'app-charges-workflow',
  standalone: true,
  imports: [CommonModule, FormsModule, PartWorkflowTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './charges-workflow.component.html',
  styleUrl: './charges-workflow.component.scss',
})
export class ChargesWorkflowComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly workflowService = inject(ChargesWorkflowService);
  private readonly partWorkflow = inject(PartWorkflowService);
  private readonly notification = inject(NotificationService);
  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<void>();

  jobCards = signal<any[]>([]);
  parts = signal<WorkflowPart[]>([]);
  partsTotal = signal(0);
  actionLoading = signal(false);
  showPartChargesModal = signal(false);
  selectedPart = signal<WorkflowPart | null>(null);
  partBendingCost = 0;
  partUnitPrice = 0;
  loading = signal(false);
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

  ngOnInit(): void {
    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          const params = this.buildQueryParams();
          return forkJoin({
            jobs: this.workflowService.getJobs(params),
            parts: this.partWorkflow.getParts('charges', 'pending', params),
          });
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: ({ jobs, parts }) => {
          this.jobCards.set(jobs.jobCards ?? []);
          this.total.set(jobs.total ?? 0);
          this.page.set(jobs.page ?? 1);
          this.limit.set(jobs.limit ?? 12);
          this.totalPages.set(Math.max(1, Math.ceil((jobs.total ?? 0) / (jobs.limit || 25))));
          this.parts.set(parts.parts ?? []);
          this.partsTotal.set(parts.total ?? 0);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.notification.error('Failed to load jobs awaiting charges.');
        },
      });

    this.search$
      .pipe(debounceTime(300), takeUntil(this.destroy$))
      .subscribe(() => {
        this.page.set(1);
        this.reload$.next();
      });

    this.reload$.next();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  canManage(): boolean {
    return this.auth.hasPermission('production.charges.manage')
      || this.auth.hasPermission('production.invoicing.manage');
  }

  readonly machineDisplayName = machineDisplayName;
  readonly cuttingOperatorName = cuttingOperatorName;

  openMarkCharges(job: { id: number }): void {
    this.router.navigate(['/job-cards', job.id], { queryParams: { returnTo: '/production/charges' } });
  }

  onPartAction(event: { part: WorkflowPart; action: string }): void {
    const part = event.part;
    this.selectedPart.set(part);
    this.partBendingCost = Number(part.costBreakdown?.bendingCost || 0);
    this.partUnitPrice = Number(part.costBreakdown?.suggestedUnitPrice ?? 0);
    this.showPartChargesModal.set(true);
  }

  onBendingCostChange(): void {
    const p = this.selectedPart();
    if (!p?.costBreakdown) return;
    const base = Number(p.costBreakdown.materialCost || 0)
      + Number(p.costBreakdown.cuttingCost || 0)
      + Number(p.costBreakdown.punchCost || 0)
      + Number(p.costBreakdown.extraProcessCost || 0);
    const total = Math.round((base + Math.max(0, Number(this.partBendingCost || 0))) * 100) / 100;
    const qty = Number(p.placed_qty || p.required_qty || 1);
    this.partUnitPrice = qty > 0 ? Math.round((total / qty) * 100) / 100 : total;
  }

  partTotalCharges(): number {
    const p = this.selectedPart();
    const qty = Number(p?.placed_qty || p?.required_qty || 1);
    return Math.round(qty * Math.max(0, Number(this.partUnitPrice || 0)) * 100) / 100;
  }

  closePartChargesModal(): void {
    if (this.actionLoading()) return;
    this.showPartChargesModal.set(false);
    this.selectedPart.set(null);
  }

  submitPartCharges(): void {
    const part = this.selectedPart();
    if (!part || this.actionLoading()) return;
    const unitPrice = Number(this.partUnitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      this.notification.warning('Enter a valid unit price.');
      return;
    }
    this.actionLoading.set(true);
    this.partWorkflow.runAction(part.job_card_id, part.id, 'mark_charges', {
      unit_price: unitPrice,
    }).subscribe({
      next: () => {
        this.notification.success(`${part.part_file_name} charges saved and sent to Invoicing.`);
        this.actionLoading.set(false);
        this.showPartChargesModal.set(false);
        this.selectedPart.set(null);
        this.reload$.next();
      },
      error: (err: { error?: { error?: string } }) => {
        this.actionLoading.set(false);
        this.notification.error(err?.error?.error || 'Failed to save part charges.');
      },
    });
  }

  onSearchChange(): void {
    this.search$.next();
  }

  goToPage(nextPage: number): void {
    if (nextPage < 1 || nextPage > this.totalPages()) return;
    this.page.set(nextPage);
    this.reload$.next();
  }

  customerLabel(job: { customer?: { company_name?: string; name?: string } | null }): string {
    return job.customer?.company_name || job.customer?.name || 'N/A';
  }

  private buildQueryParams(): Record<string, string | number> {
    const params: Record<string, string | number> = {
      page: this.page(),
      limit: this.limit(),
    };
    if (this.searchQuery.trim()) {
      params['search'] = this.searchQuery.trim();
    }
    return params;
  }
}
