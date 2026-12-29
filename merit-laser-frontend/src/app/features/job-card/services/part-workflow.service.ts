import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export type PartWorkflowStage = 'cutting-qc' | 'bending' | 'bending-qc' | 'extra-processes' | 'charges' | 'dispatch';

export interface ProcessMasterItem {
  id: number;
  name: string;
  default_rate: number;
  rate_type: 'per_unit' | 'fixed';
  is_system: boolean;
}

export interface PartProcessItem {
  id?: number;
  job_card_part_id?: number;
  process_master_id?: number | null;
  process_name: string;
  sequence_order: number;
  status: 'Pending' | 'In Progress' | 'Completed';
  rate: number;
  rate_type: 'per_unit' | 'fixed';
  amount: number;
  remarks?: string | null;
}

export interface WorkflowPart {
  id: number;
  job_card_id: number;
  part_file_name: string;
  preview_image_path?: string | null;
  part_index?: number;
  required_qty?: number;
  placed_qty?: number;
  no_of_bends?: number;
  skip_bending?: boolean;
  material_name?: string | null;
  thickness_mm?: number | null;
  status: string;
  cutting_qc_status?: string | null;
  cutting_qc_reject_reason?: string | null;
  bending_qc_status?: string | null;
  bending_qc_reject_reason?: string | null;
  job_number?: string | null;
  job_status?: string | null;
  customer_name?: string | null;
  nc_file?: string | null;
  order_no?: string | null;
  with_material?: boolean;
  dispatch_status?: string | null;
  dispatch_user_id?: number | null;
  dispatch_user?: string | null;
  challan_number?: string | null;
  challan_date?: string | null;
  extraProcesses?: PartProcessItem[];
  costBreakdown?: {
    qty: number;
    totalWeightKg: number;
    materialRate: number;
    materialCost: number;
    totalCutLenMm: number;
    cuttingRate: number;
    cuttingCost: number;
    totalPierces: number;
    punchCost: number;
    bendingCost: number;
    extraProcessCost?: number;
    extraProcesses?: PartProcessItem[];
    totalCharges: number;
    suggestedUnitPrice: number;
  };
}

export interface PartWorkflowResponse {
  stage: PartWorkflowStage;
  tab: string;
  total: number;
  page: number;
  limit: number;
  parts: WorkflowPart[];
}

@Injectable({ providedIn: 'root' })
export class PartWorkflowService {
  private readonly api = inject(ApiService);

  getParts(
    stage: PartWorkflowStage,
    tab: string,
    params: Record<string, string | number> = {}
  ): Observable<PartWorkflowResponse> {
    return this.api.get<PartWorkflowResponse>('job-cards/parts/workflow', {
      stage,
      tab,
      ...params,
    });
  }

  runAction(
    jobCardId: number,
    partId: number,
    action: string,
    payload: Record<string, unknown> = {}
  ): Observable<WorkflowPart> {
    return this.api.post<WorkflowPart>(`job-cards/${jobCardId}/parts/${partId}/action`, { action, ...payload });
  }

  runBulkAction(
    partIds: number[],
    action: string,
    payload: Record<string, unknown> = {}
  ): Observable<{ total: number; succeeded: number; failed: number }> {
    return this.api.post<{ total: number; succeeded: number; failed: number }>('job-cards/parts/bulk-action', {
      part_ids: partIds,
      action,
      ...payload,
    });
  }

  listProcessMasters(): Observable<{ processes: ProcessMasterItem[] }> {
    return this.api.get<{ processes: ProcessMasterItem[] }>('job-cards/process-masters');
  }

  createProcessMaster(payload: { name: string; default_rate?: number; rate_type?: 'per_unit' | 'fixed' }): Observable<{ process: ProcessMasterItem }> {
    return this.api.post<{ process: ProcessMasterItem }>('job-cards/process-masters', payload);
  }

  savePartFlow(
    jobCardId: number,
    partId: number,
    processes: Array<{
      id?: number;
      process_master_id?: number | null;
      process_name: string;
      rate: number;
      rate_type: 'per_unit' | 'fixed';
      remarks?: string | null;
    }>,
    skipBending?: boolean
  ): Observable<{ extraProcesses: PartProcessItem[]; parts: WorkflowPart[] }> {
    return this.api.put<{ extraProcesses: PartProcessItem[]; parts: WorkflowPart[] }>(
      `job-cards/${jobCardId}/parts/${partId}/flow`,
      { processes, skip_bending: skipBending }
    );
  }
}
