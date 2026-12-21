import { Component, OnInit, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../../../core/services/api.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { extractListItems } from '../../../../core/utils/api-response.helper';
import { ProductionReportService } from '../../services/production-report.service';

interface ParsedPartRow {
  no: number;
  partFileName: string;
  sizeX: number;
  sizeY: number;
  material: string;
  thicknessMm: number;
  requiredQty: number;
  placedQty: number;
  weightKg: number;
  cuttingLengthMm: number;
  markingLengthMm: number;
  pierces: number;
  totalProcessLengthMm: number;
  noOfBends: number;
  selected: boolean;
}

interface ParsedBatchFile {
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  sourceFilePath: string;
  parsingMethod: string | null;
  report: any;
  header: any;
  subNests: any[];
  parts: ParsedPartRow[];
  pureMaterial: any;
  matchedMachine: { id: number; machine_code: string; machine_name: string } | null;
  machine_no: number | null;
}

@Component({
  selector: 'app-production-pdf-batch-import',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6 pb-12">
      <!-- Top Bar -->
      <div class="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
        <div>
          <div class="flex items-center gap-2 text-xs font-semibold text-emerald-700 uppercase tracking-wider">
            <a routerLink="/job-cards" class="hover:underline flex items-center gap-1">
              <span class="material-symbols-outlined text-[16px]">arrow_back</span>
              Job Cards
            </a>
            <span>/</span>
            <span>Production PDF Import</span>
          </div>
            <h1 class="text-xl font-bold text-gray-900 mt-1">Attach Merit Laser Production PDF</h1>
          <p class="text-sm text-gray-500">
            Upload the nesting Production PDF onto an existing Job Card. All extracted parts stay inside that one Job Card.
          </p>
        </div>

        <label class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer shadow-sm transition-colors">
          <span class="material-symbols-outlined text-[18px]">upload_file</span>
          <span>{{ parsing() ? 'Parsing PDF...' : 'Select Production PDF(s)' }}</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            multiple
            class="hidden"
            [disabled]="parsing() || confirming()"
            (change)="onFilesSelected($event)"
          />
        </label>
      </div>

      <!-- Created Result Banner -->
      <div *ngIf="createdResult()" class="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-3">
          <div class="flex items-center gap-2 text-emerald-800 font-bold text-base">
            <span class="material-symbols-outlined">check_circle</span>
            <span>Attached {{ createdResult().partCount }} parts to Job Card {{ createdResult().jobNumber }}</span>
          </div>
          <a [routerLink]="['/job-cards', createdResult().jobCardId]" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-emerald-500">
            Open Job Card
          </a>
        </div>
        <div class="bg-white rounded-xl p-3 border border-emerald-100">
          <div class="text-xs font-semibold text-gray-600 mb-2">
            Report: <span class="text-gray-900">{{ createdResult().reportCode }}</span>
            <span *ngIf="createdResult().orderNo"> · Order: {{ createdResult().orderNo }}</span>
            <span *ngIf="createdResult().ncFile"> · NC File: {{ createdResult().ncFile }}</span>
          </div>
          <div class="flex flex-wrap gap-2">
            <span *ngFor="let part of createdResult().parts"
               class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 border border-gray-200 text-xs font-medium text-gray-800">
              <span>{{ part.part_file_name }}</span>
              <span class="text-gray-400">(Qty: {{ part.placed_qty }}, Bends: {{ part.no_of_bends }})</span>
            </span>
          </div>
        </div>
      </div>

      <!-- Assignment Controls -->
      <div *ngIf="batches().length > 0" class="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-gray-600 uppercase mb-1">Existing Job Card *</label>
            <select [(ngModel)]="selectedJobCardId" class="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500">
              <option [ngValue]="null">-- Select Job Card --</option>
              <option *ngFor="let job of jobCards()" [ngValue]="job.id">
                {{ job.job_number }} · {{ job.customer?.company_name || job.customer?.name || 'Customer' }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Parsed Batches -->
      <div *ngFor="let batch of batches(); let bIdx = index" class="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <!-- Batch Header -->
        <div class="p-5 border-b border-gray-100 bg-gray-50/70 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-bold">
                Order: {{ batch.header?.orderNo || 'N/A' }}
              </span>
              <span class="text-sm font-bold text-gray-900">{{ batch.originalFilename }}</span>
              <span *ngIf="batch.subNests[0]?.ncFile" class="text-xs text-gray-500">
                NC: <strong class="text-gray-800">{{ batch.subNests[0].ncFile }}</strong>
              </span>
            </div>
            <div class="flex flex-wrap gap-4 mt-2 text-xs text-gray-600">
              <span>Machine: <strong>{{ batch.header?.machine || '—' }}</strong></span>
              <span>Efficiency: <strong>{{ batch.header?.efficiencyPct ?? '—' }}%</strong></span>
              <span>Total Parts: <strong>{{ batch.header?.totalPlacedParts ?? '—' }}</strong></span>
              <span>Cut Length: <strong>{{ batch.header?.totalCuttingLengthMm ?? '—' }} mm</strong></span>
              <span>Piercing: <strong>{{ batch.header?.totalPiercing ?? '—' }}</strong></span>
              <span>Time: <strong>{{ batch.header?.totalTimeFormatted || '—' }}</strong></span>
            </div>
            <div *ngIf="batch.pureMaterial" class="flex flex-wrap gap-4 mt-1 text-xs text-gray-600">
              <span>Material: <strong>{{ batch.pureMaterial.material }} {{ batch.pureMaterial.thicknessMm }}mm</strong></span>
              <span>Part Wt: <strong>{{ batch.pureMaterial.partWeightKg }} kg</strong></span>
              <span>Scrap/Left Wt: <strong>{{ batch.pureMaterial.leftWeightKg }} kg ({{ batch.pureMaterial.skeletonPct }}%)</strong></span>
              <span>Total Wt: <strong>{{ batch.pureMaterial.totalWeightKg }} kg</strong></span>
            </div>
          </div>

          <div class="flex items-center gap-3">
            <div>
              <label class="block text-[10px] font-semibold text-gray-500 uppercase">Machine</label>
              <select [(ngModel)]="batch.machine_no" class="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs">
                <option [ngValue]="null">-- Auto / None --</option>
                <option *ngFor="let m of machines()" [ngValue]="m.id">{{ m.machine_code }} - {{ m.name || m.machine_name }}</option>
              </select>
            </div>
            <button type="button" (click)="removeBatch(bIdx)" class="text-xs text-red-600 hover:underline font-medium">
              Remove
            </button>
          </div>
        </div>

        <!-- Extracted Parts Table -->
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-gray-200 text-xs">
            <thead class="bg-gray-50 text-gray-600 uppercase font-semibold">
              <tr>
                <th class="px-3 py-2.5 text-left">
                  <input type="checkbox" [checked]="isAllSelected(batch)" (change)="toggleAll(batch, $event)" />
                </th>
                <th class="px-3 py-2.5 text-left">#</th>
                <th class="px-3 py-2.5 text-left">Part File Name</th>
                <th class="px-3 py-2.5 text-right">Size X × Y</th>
                <th class="px-3 py-2.5 text-left">Material / Thk</th>
                <th class="px-3 py-2.5 text-right">Req Qty</th>
                <th class="px-3 py-2.5 text-right">Placed Qty</th>
                <th class="px-3 py-2.5 text-right">Wt (KG)</th>
                <th class="px-3 py-2.5 text-right">Cut Len</th>
                <th class="px-3 py-2.5 text-right">Mark Len</th>
                <th class="px-3 py-2.5 text-right">Pierces</th>
                <th class="px-3 py-2.5 text-right">Bends</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr *ngFor="let part of batch.parts" class="hover:bg-gray-50">
                <td class="px-3 py-2">
                  <input type="checkbox" [(ngModel)]="part.selected" />
                </td>
                <td class="px-3 py-2 text-gray-500">{{ part.no }}</td>
                <td class="px-3 py-2 font-semibold text-gray-900">
                  <input type="text" [(ngModel)]="part.partFileName" class="border border-gray-200 rounded px-2 py-1 text-xs w-44" />
                </td>
                <td class="px-3 py-2 text-right text-gray-700">{{ part.sizeX }} × {{ part.sizeY }}</td>
                <td class="px-3 py-2 text-gray-700">{{ part.material }} {{ part.thicknessMm }}mm</td>
                <td class="px-3 py-2 text-right text-gray-600">{{ part.requiredQty }}</td>
                <td class="px-3 py-2 text-right">
                  <input type="number" min="1" [(ngModel)]="part.placedQty" class="border border-gray-200 rounded px-2 py-1 text-xs w-16 text-right" />
                </td>
                <td class="px-3 py-2 text-right text-gray-700">{{ part.weightKg }}</td>
                <td class="px-3 py-2 text-right text-gray-700">{{ part.cuttingLengthMm }}</td>
                <td class="px-3 py-2 text-right text-gray-700">{{ part.markingLengthMm }}</td>
                <td class="px-3 py-2 text-right text-gray-700">{{ part.pierces }}</td>
                <td class="px-3 py-2 text-right">
                  <input type="number" min="0" [(ngModel)]="part.noOfBends" class="border border-gray-200 rounded px-2 py-1 text-xs w-14 text-right" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Footer Action Bar -->
      <div *ngIf="batches().length > 0" class="flex items-center justify-between bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
        <div class="text-sm text-gray-700">
          Selected parts to attach to the Job Card:
          <strong class="text-emerald-700">{{ totalSelectedParts() }}</strong>
        </div>
        <button
          type="button"
          [disabled]="confirming() || totalSelectedParts() === 0 || !selectedJobCardId"
          (click)="confirmAndCreate()"
          class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors">
          {{ confirming() ? 'Attaching PDF...' : 'Confirm & Attach ' + totalSelectedParts() + ' Parts' }}
        </button>
      </div>
    </div>
  `,
})
export class ProductionPdfBatchImportComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly reportService = inject(ProductionReportService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);

  readonly parsing = signal(false);
  readonly confirming = signal(false);
  readonly batches = signal<ParsedBatchFile[]>([]);
  readonly jobCards = signal<any[]>([]);
  readonly machines = signal<any[]>([]);
  readonly createdResult = signal<any>(null);

  selectedJobCardId: number | null = null;

  readonly totalSelectedParts = computed(() =>
    this.batches().reduce(
      (sum, b) => sum + b.parts.filter((p) => p.selected).length,
      0
    )
  );

  ngOnInit(): void {
    this.api.get<any>('job-cards', { status: 'Pending', limit: 100 }).subscribe({
      next: (res) => this.jobCards.set(res.jobCards || extractListItems(res)),
      error: () => {},
    });
    this.api.get<any>('machines?limit=100').subscribe({
      next: (res) => this.machines.set(extractListItems(res)),
      error: () => {},
    });
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    if (!files.length) return;

    this.parsing.set(true);
    this.createdResult.set(null);
    this.reportService.parseBatch(files).subscribe({
      next: (res) => {
        const parsedFiles: ParsedBatchFile[] = (res?.files || []).map((f: any) => ({
          ...f,
          machine_no: f.matchedMachine?.id || null,
          parts: (f.parts || []).map((p: any) => ({ ...p, selected: true })),
        }));
        this.batches.update((prev) => [...prev, ...parsedFiles]);
        this.parsing.set(false);
        this.notify.success(`Extracted ${parsedFiles.length} PDF report(s).`);
        input.value = '';
      },
      error: (err) => {
        this.parsing.set(false);
        this.notify.error(err?.error?.error || 'Failed to parse Production PDF.');
        input.value = '';
      },
    });
  }

  isAllSelected(batch: ParsedBatchFile): boolean {
    return batch.parts.length > 0 && batch.parts.every((p) => p.selected);
  }

  toggleAll(batch: ParsedBatchFile, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    batch.parts.forEach((p) => (p.selected = checked));
  }

  removeBatch(index: number): void {
    this.batches.update((prev) => prev.filter((_, i) => i !== index));
  }

  confirmAndCreate(): void {
    if (!this.selectedJobCardId) {
      this.notify.warning('Please select an existing Job Card first.');
      return;
    }

    this.confirming.set(true);
    const payload = {
      job_card_id: this.selectedJobCardId,
      batches: this.batches(),
    };

    this.reportService.confirmBatch(payload).subscribe({
      next: (res) => {
        this.confirming.set(false);
        this.createdResult.set(res);
        this.batches.set([]);
        this.notify.success(`Attached ${res.partCount} parts to ${res.jobNumber}.`);
      },
      error: (err) => {
        this.confirming.set(false);
        this.notify.error(err?.error?.error || 'Failed to attach Production PDF.');
      },
    });
  }
}
