import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { JobCardDetail } from '../../job-card/models/job-card.model';
import {
  BillableJobCardsResponse,
  CreateInvoicePayload,
  InvoiceDetail,
  InvoiceListResponse,
  MergeJobCardsPayload,
} from '../models/invoice.model';

export interface InvoicingWorkflowResponse {
  total: number;
  page: number;
  limit: number;
  jobCards: any[];
}

@Injectable({ providedIn: 'root' })
export class InvoicingWorkflowService {
  private readonly api = inject(ApiService);

  getJobs(params: Record<string, string | number> = {}): Observable<InvoicingWorkflowResponse> {
    return this.api.get<InvoicingWorkflowResponse>('job-cards', {
      workflow_stage: 'invoicing',
      ...params,
    });
  }

  getJobDetail(id: number): Observable<JobCardDetail> {
    return this.api.get<JobCardDetail>(`job-cards/${id}`);
  }

  listInvoices(params: Record<string, string | number> = {}): Observable<InvoiceListResponse> {
    return this.api.get<InvoiceListResponse>('invoices', params);
  }

  getInvoice(id: number): Observable<InvoiceDetail> {
    return this.api.get<InvoiceDetail>(`invoices/${id}`);
  }

  createInvoice(payload: CreateInvoicePayload): Observable<InvoiceDetail> {
    return this.api.post<InvoiceDetail>('invoices', payload);
  }

  listBillableJobCards(params: Record<string, string | number> = {}): Observable<BillableJobCardsResponse> {
    return this.api.get<BillableJobCardsResponse>('job-cards/billable', params);
  }

  previewMergedInvoice(payload: MergeJobCardsPayload): Observable<InvoiceDetail> {
    return this.api.post<InvoiceDetail>('invoices/merge-job-cards/preview', payload);
  }

  mergeJobCards(payload: MergeJobCardsPayload): Observable<InvoiceDetail> {
    return this.api.post<InvoiceDetail>('invoices/merge-job-cards', payload);
  }

  listInvoiceableParts(params: Record<string, string | number> = {}): Observable<{ total: number; parts: any[] }> {
    return this.api.get<{ total: number; parts: any[] }>('job-cards/parts/invoiceable', params);
  }

  invoiceCombinedParts(payload: {
    part_ids: number[];
    unit_price?: number;
    part_prices?: Record<number, number>;
    tax_rate_pct?: number;
    invoice_type?: string;
  }): Observable<{ invoice: InvoiceDetail; partCount?: number }> {
    return this.api.post<{ invoice: InvoiceDetail; partCount?: number }>('job-cards/parts/invoice-combined', payload);
  }

  combineInvoices(invoiceIds: number[]): Observable<InvoiceDetail> {
    return this.api.post<InvoiceDetail>('invoices/combine', { invoice_ids: invoiceIds });
  }
}