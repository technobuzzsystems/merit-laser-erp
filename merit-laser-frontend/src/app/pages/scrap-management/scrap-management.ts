import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { NotificationService } from '../../core/services/notification.service';

interface ScrapStockItem {
  id: number;
  material_name: string;
  thickness_mm: number;
  ownership_type: 'company' | 'customer';
  customer_id: number | null;
  weight_kg: number;
  total_in_kg: number;
  total_out_kg: number;
  customer?: { id: number; company_name: string; customer_code?: string } | null;
}

interface ScrapSummary {
  company_available_kg: number;
  customer_available_kg: number;
  total_in_kg: number;
  total_out_kg: number;
  total_sale_amount: number;
}

interface ScrapLedgerEntry {
  id: number;
  scrap_weight_stock_id: number;
  ownership_type: 'company' | 'customer';
  customer_id: number | null;
  transaction_type: 'IN' | 'OUT';
  source_type: string;
  weight_kg: number;
  rate_per_kg: number | null;
  total_amount: number | null;
  buyer_name: string | null;
  job_card_id: number | null;
  job_number: string | null;
  reference_no: string | null;
  transaction_date: string;
  remarks: string | null;
  is_reversed: boolean;
  stock?: { id: number; material_name: string; thickness_mm: number; ownership_type: string } | null;
  customer?: { id: number; company_name: string; customer_code?: string } | null;
  createdByUser?: { id: number; username: string; full_name?: string } | null;
}

@Component({
  selector: 'app-scrap-management',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe],
  template: `
    <div class="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p class="text-[11px] font-bold uppercase tracking-widest text-emerald-600">Inventory & Waste Tracking</p>
          <h1 class="text-2xl font-bold text-gray-900">Scrap Management (KG)</h1>
          <p class="text-sm text-gray-500 mt-0.5">
            Auto-tracked from Production.pdf Left Weight (KG). Customer-provided scrap is kept strictly separate.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button"
                  (click)="openManualModal()"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition-colors">
            + Manual Scrap Entry
          </button>
          <button type="button"
                  (click)="refreshAll()"
                  class="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-sm font-semibold text-gray-700">
            Refresh
          </button>
        </div>
      </div>

      <!-- Summary KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Company Scrap Stock</p>
          <p class="text-2xl font-bold text-emerald-600 mt-1">{{ summary().company_available_kg | number:'1.3-3' }} KG</p>
          <p class="text-[11px] text-gray-400 mt-1">Available for reuse or sale</p>
        </div>
        <div class="bg-white rounded-2xl border border-amber-100 p-4 shadow-sm">
          <p class="text-xs font-semibold text-amber-700 uppercase tracking-wider">Customer Scrap (Separate)</p>
          <p class="text-2xl font-bold text-amber-600 mt-1">{{ summary().customer_available_kg | number:'1.3-3' }} KG</p>
          <p class="text-[11px] text-gray-400 mt-1">Not mixed with company scrap</p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Scrap IN / OUT</p>
          <p class="text-lg font-bold text-gray-900 mt-1">
            <span class="text-emerald-600">+{{ summary().total_in_kg | number:'1.2-2' }}</span>
            <span class="text-gray-300 mx-1">/</span>
            <span class="text-rose-600">-{{ summary().total_out_kg | number:'1.2-2' }} KG</span>
          </p>
          <p class="text-[11px] text-gray-400 mt-1">Cumulative weight movement</p>
        </div>
        <div class="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Scrap Sale Revenue</p>
          <p class="text-2xl font-bold text-gray-900 mt-1">₹{{ summary().total_sale_amount | number:'1.2-2' }}</p>
          <p class="text-[11px] text-gray-400 mt-1">Total realized from scrap sales</p>
        </div>
      </div>

      <!-- Tabs & Search -->
      <div class="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div class="px-4 py-3 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <button type="button"
                    (click)="setTab('company')"
                    class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors"
                    [class.bg-emerald-600]="activeTab() === 'company'"
                    [class.text-white]="activeTab() === 'company'"
                    [class.bg-gray-100]="activeTab() !== 'company'"
                    [class.text-gray-700]="activeTab() !== 'company'">
              Company Scrap ({{ companyStocks().length }})
            </button>
            <button type="button"
                    (click)="setTab('customer')"
                    class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors"
                    [class.bg-amber-600]="activeTab() === 'customer'"
                    [class.text-white]="activeTab() === 'customer'"
                    [class.bg-gray-100]="activeTab() !== 'customer'"
                    [class.text-gray-700]="activeTab() !== 'customer'">
              Customer Scrap ({{ customerStocks().length }})
            </button>
            <button type="button"
                    (click)="setTab('ledger')"
                    class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors"
                    [class.bg-gray-900]="activeTab() === 'ledger'"
                    [class.text-white]="activeTab() === 'ledger'"
                    [class.bg-gray-100]="activeTab() !== 'ledger'"
                    [class.text-gray-700]="activeTab() !== 'ledger'">
              IN / OUT Ledger
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            @if (activeTab() === 'ledger') {
              <select [(ngModel)]="ledgerOwnershipFilter" (ngModelChange)="loadLedgers()"
                      class="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-medium bg-white">
                <option value="">All Ownership</option>
                <option value="company">Company Only</option>
                <option value="customer">Customer Only</option>
              </select>
              <select [(ngModel)]="ledgerTypeFilter" (ngModelChange)="loadLedgers()"
                      class="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-medium bg-white">
                <option value="">All IN / OUT</option>
                <option value="IN">IN Only</option>
                <option value="OUT">OUT Only</option>
              </select>
            }
            <input type="text"
                   [(ngModel)]="searchTerm"
                   (ngModelChange)="onSearchChange()"
                   placeholder="Search material, job #, buyer..."
                   class="px-3 py-1.5 rounded-xl border border-gray-200 text-xs w-56 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
          </div>
        </div>

        <!-- Company Scrap Table -->
        @if (activeTab() === 'company') {
          <div class="overflow-x-auto">
            <table class="w-full text-sm text-left">
              <thead class="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <tr>
                  <th class="px-4 py-3">Material</th>
                  <th class="px-4 py-3">Thickness</th>
                  <th class="px-4 py-3 text-right">Total IN (KG)</th>
                  <th class="px-4 py-3 text-right">Total OUT (KG)</th>
                  <th class="px-4 py-3 text-right">Available (KG)</th>
                  <th class="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                @if (loadingStocks()) {
                  <tr><td colspan="6" class="px-4 py-8 text-center text-gray-400">Loading company scrap stock...</td></tr>
                } @else if (companyStocks().length === 0) {
                  <tr><td colspan="6" class="px-4 py-8 text-center text-gray-400">No company scrap stock recorded yet. It auto-updates when cutting completes.</td></tr>
                } @else {
                  @for (s of companyStocks(); track s.id) {
                    <tr class="hover:bg-gray-50/70">
                      <td class="px-4 py-3 font-semibold text-gray-900">{{ s.material_name }}</td>
                      <td class="px-4 py-3 text-gray-600">{{ s.thickness_mm }} mm</td>
                      <td class="px-4 py-3 text-right text-emerald-700 font-medium">+{{ s.total_in_kg | number:'1.3-3' }}</td>
                      <td class="px-4 py-3 text-right text-rose-600 font-medium">-{{ s.total_out_kg | number:'1.3-3' }}</td>
                      <td class="px-4 py-3 text-right font-bold text-gray-900">{{ s.weight_kg | number:'1.3-3' }} KG</td>
                      <td class="px-4 py-3 text-right space-x-2">
                        <button type="button"
                                [disabled]="s.weight_kg <= 0"
                                (click)="openOutModal(s, 'sale')"
                                class="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold disabled:opacity-40">
                          Sell / OUT
                        </button>
                        <button type="button"
                                (click)="viewStockLedger(s)"
                                class="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold">
                          Ledger
                        </button>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }

        <!-- Customer Scrap Table (Separate) -->
        @if (activeTab() === 'customer') {
          <div class="px-4 py-2.5 bg-amber-50/60 border-b border-amber-100 text-xs text-amber-800">
            Customer-provided material scrap is tracked separately and is never mixed into Company Scrap Stock.
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-sm text-left">
              <thead class="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <tr>
                  <th class="px-4 py-3">Customer</th>
                  <th class="px-4 py-3">Material</th>
                  <th class="px-4 py-3">Thickness</th>
                  <th class="px-4 py-3 text-right">Total IN (KG)</th>
                  <th class="px-4 py-3 text-right">Returned / OUT (KG)</th>
                  <th class="px-4 py-3 text-right">Available (KG)</th>
                  <th class="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                @if (loadingStocks()) {
                  <tr><td colspan="7" class="px-4 py-8 text-center text-gray-400">Loading customer scrap...</td></tr>
                } @else if (customerStocks().length === 0) {
                  <tr><td colspan="7" class="px-4 py-8 text-center text-gray-400">No customer-provided scrap recorded yet.</td></tr>
                } @else {
                  @for (s of customerStocks(); track s.id) {
                    <tr class="hover:bg-gray-50/70">
                      <td class="px-4 py-3 font-semibold text-gray-900">{{ s.customer?.company_name || 'Customer #' + s.customer_id }}</td>
                      <td class="px-4 py-3 text-gray-700">{{ s.material_name }}</td>
                      <td class="px-4 py-3 text-gray-600">{{ s.thickness_mm }} mm</td>
                      <td class="px-4 py-3 text-right text-emerald-700 font-medium">+{{ s.total_in_kg | number:'1.3-3' }}</td>
                      <td class="px-4 py-3 text-right text-rose-600 font-medium">-{{ s.total_out_kg | number:'1.3-3' }}</td>
                      <td class="px-4 py-3 text-right font-bold text-amber-700">{{ s.weight_kg | number:'1.3-3' }} KG</td>
                      <td class="px-4 py-3 text-right space-x-2">
                        <button type="button"
                                [disabled]="s.weight_kg <= 0"
                                (click)="openOutModal(s, 'returned_to_customer')"
                                class="px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold disabled:opacity-40">
                          Return to Customer
                        </button>
                        <button type="button"
                                (click)="viewStockLedger(s)"
                                class="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold">
                          Ledger
                        </button>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }

        <!-- IN / OUT Ledger Table -->
        @if (activeTab() === 'ledger') {
          @if (selectedStockFilterId()) {
            <div class="px-4 py-2 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-xs">
              <span class="text-gray-600 font-medium">Showing ledger for selected stock item</span>
              <button type="button" (click)="clearStockFilter()" class="text-emerald-600 font-semibold hover:underline">Show All</button>
            </div>
          }
          <div class="overflow-x-auto">
            <table class="w-full text-sm text-left">
              <thead class="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <tr>
                  <th class="px-4 py-3">Date</th>
                  <th class="px-4 py-3">Material</th>
                  <th class="px-4 py-3">Ownership</th>
                  <th class="px-4 py-3">Type</th>
                  <th class="px-4 py-3">Source</th>
                  <th class="px-4 py-3 text-right">Weight (KG)</th>
                  <th class="px-4 py-3 text-right">Rate / Amount</th>
                  <th class="px-4 py-3">Job / Buyer / Remarks</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                @if (loadingLedgers()) {
                  <tr><td colspan="8" class="px-4 py-8 text-center text-gray-400">Loading ledger...</td></tr>
                } @else if (ledgers().length === 0) {
                  <tr><td colspan="8" class="px-4 py-8 text-center text-gray-400">No scrap transactions found.</td></tr>
                } @else {
                  @for (row of ledgers(); track row.id) {
                    <tr class="hover:bg-gray-50/70" [class.opacity-50]="row.is_reversed">
                      <td class="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{{ row.transaction_date | date:'dd MMM yyyy, h:mm a' }}</td>
                      <td class="px-4 py-3 font-semibold text-gray-900">
                        {{ row.stock?.material_name || '-' }}
                        <span class="text-xs font-normal text-gray-500">({{ row.stock?.thickness_mm }}mm)</span>
                      </td>
                      <td class="px-4 py-3">
                        @if (row.ownership_type === 'customer') {
                          <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                            Customer{{ row.customer?.company_name ? ': ' + row.customer?.company_name : '' }}
                          </span>
                        } @else {
                          <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">Company</span>
                        }
                      </td>
                      <td class="px-4 py-3">
                        <span class="px-2 py-0.5 rounded-full text-[11px] font-bold"
                              [class.bg-emerald-50]="row.transaction_type === 'IN'"
                              [class.text-emerald-700]="row.transaction_type === 'IN'"
                              [class.bg-rose-50]="row.transaction_type === 'OUT'"
                              [class.text-rose-700]="row.transaction_type === 'OUT'">
                          {{ row.transaction_type }}
                        </span>
                      </td>
                      <td class="px-4 py-3 text-xs font-medium text-gray-700">{{ formatSource(row.source_type) }}</td>
                      <td class="px-4 py-3 text-right font-bold"
                          [class.text-emerald-700]="row.transaction_type === 'IN'"
                          [class.text-rose-600]="row.transaction_type === 'OUT'">
                        {{ row.transaction_type === 'IN' ? '+' : '-' }}{{ row.weight_kg | number:'1.3-3' }}
                      </td>
                      <td class="px-4 py-3 text-right text-xs">
                        @if (row.total_amount != null) {
                          <div class="font-bold text-gray-900">₹{{ row.total_amount | number:'1.2-2' }}</div>
                          <div class="text-gray-400">₹{{ row.rate_per_kg }}/KG</div>
                        } @else {
                          <span class="text-gray-300">—</span>
                        }
                      </td>
                      <td class="px-4 py-3 text-xs text-gray-600 max-w-xs">
                        @if (row.job_number) {
                          <span class="font-semibold text-gray-900 mr-1">{{ row.job_number }}</span>
                        }
                        @if (row.buyer_name) {
                          <span class="font-semibold text-gray-900 mr-1">Buyer: {{ row.buyer_name }}</span>
                        }
                        @if (row.reference_no) {
                          <span class="text-gray-500 mr-1">[{{ row.reference_no }}]</span>
                        }
                        <span>{{ row.remarks || '' }}</span>
                        @if (row.is_reversed) {
                          <span class="ml-1 text-[10px] font-bold uppercase text-amber-700">(Reversed)</span>
                        }
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>

    <!-- Sale / Return OUT Modal -->
    @if (outModalStock()) {
      <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" (click)="closeOutModal()">
        <div class="bg-white rounded-2xl border border-gray-100 max-w-md w-full p-6 shadow-2xl space-y-4" (click)="$event.stopPropagation()">
          <div>
            <h3 class="text-lg font-bold text-gray-900">
              {{ outActionType === 'returned_to_customer' ? 'Return Scrap to Customer' : 'Record Scrap Sale (OUT)' }}
            </h3>
            <p class="text-xs text-gray-500 mt-1">
              {{ outModalStock()!.material_name }} ({{ outModalStock()!.thickness_mm }} mm) —
              Available: <span class="font-bold text-gray-900">{{ outModalStock()!.weight_kg | number:'1.3-3' }} KG</span>
            </p>
          </div>

          <div class="space-y-3 text-sm">
            <div>
              <label class="block text-xs font-semibold text-gray-600 mb-1">Weight (KG) *</label>
              <input type="number" step="0.001" min="0.001" [max]="outModalStock()!.weight_kg"
                     [(ngModel)]="outWeightKg"
                     class="w-full px-3 py-2 rounded-xl border border-gray-200 font-semibold" />
            </div>

            @if (outActionType === 'sale') {
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-gray-600 mb-1">Rate per KG (₹)</label>
                  <input type="number" step="0.01" min="0"
                         [(ngModel)]="outRatePerKg"
                         placeholder="e.g. 32"
                         class="w-full px-3 py-2 rounded-xl border border-gray-200" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-gray-600 mb-1">Total Amount</label>
                  <div class="px-3 py-2 rounded-xl bg-gray-50 border border-gray-100 font-bold text-emerald-700">
                    ₹{{ calculatedSaleTotal() | number:'1.2-2' }}
                  </div>
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Buyer / Scrap Dealer Name</label>
                <input type="text" [(ngModel)]="outBuyerName" placeholder="e.g. Shree Scrap Traders"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200" />
              </div>
            }

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Reference / Slip No</label>
                <input type="text" [(ngModel)]="outReferenceNo" placeholder="Optional"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Date</label>
                <input type="date" [(ngModel)]="outDate"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200" />
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-gray-600 mb-1">Remarks</label>
              <input type="text" [(ngModel)]="outRemarks" placeholder="Optional notes"
                     class="w-full px-3 py-2 rounded-xl border border-gray-200" />
            </div>
          </div>

          <div class="flex gap-2 pt-2">
            <button type="button"
                    [disabled]="submitting()"
                    (click)="submitOut()"
                    class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50">
              {{ submitting() ? 'Saving...' : 'Confirm' }}
            </button>
            <button type="button"
                    [disabled]="submitting()"
                    (click)="closeOutModal()"
                    class="flex-1 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-100 text-sm font-semibold text-gray-700">
              Cancel
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Manual Entry Modal -->
    @if (showManualModal()) {
      <div class="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" (click)="closeManualModal()">
        <div class="bg-white rounded-2xl border border-gray-100 max-w-md w-full p-6 shadow-2xl space-y-4" (click)="$event.stopPropagation()">
          <div>
            <h3 class="text-lg font-bold text-gray-900">Manual Scrap Stock Entry</h3>
            <p class="text-xs text-gray-500 mt-1">Add or adjust Company scrap weight manually.</p>
          </div>
          <div class="space-y-3 text-sm">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Material Name *</label>
                <input type="text" [(ngModel)]="manualMaterial" placeholder="e.g. Steel"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Thickness (mm) *</label>
                <input type="number" step="0.01" min="0.1" [(ngModel)]="manualThickness" placeholder="e.g. 3"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Transaction Type</label>
                <select [(ngModel)]="manualType" class="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white">
                  <option value="IN">IN (Add Scrap)</option>
                  <option value="OUT">OUT (Deduct Scrap)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-gray-600 mb-1">Weight (KG) *</label>
                <input type="number" step="0.001" min="0.001" [(ngModel)]="manualWeightKg"
                       class="w-full px-3 py-2 rounded-xl border border-gray-200 font-semibold" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 mb-1">Remarks</label>
              <input type="text" [(ngModel)]="manualRemarks" placeholder="Reason for manual entry"
                     class="w-full px-3 py-2 rounded-xl border border-gray-200" />
            </div>
          </div>
          <div class="flex gap-2 pt-2">
            <button type="button"
                    [disabled]="submitting()"
                    (click)="submitManual()"
                    class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50">
              {{ submitting() ? 'Saving...' : 'Save Entry' }}
            </button>
            <button type="button"
                    [disabled]="submitting()"
                    (click)="closeManualModal()"
                    class="flex-1 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-100 text-sm font-semibold text-gray-700">
              Cancel
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ScrapManagementComponent implements OnInit {
  private api = inject(ApiService);
  private notification = inject(NotificationService);

  activeTab = signal<'company' | 'customer' | 'ledger'>('company');
  loadingStocks = signal(false);
  loadingLedgers = signal(false);
  submitting = signal(false);

  stocks = signal<ScrapStockItem[]>([]);
  ledgers = signal<ScrapLedgerEntry[]>([]);
  summary = signal<ScrapSummary>({
    company_available_kg: 0,
    customer_available_kg: 0,
    total_in_kg: 0,
    total_out_kg: 0,
    total_sale_amount: 0,
  });

  searchTerm = '';
  ledgerOwnershipFilter = '';
  ledgerTypeFilter = '';
  selectedStockFilterId = signal<number | null>(null);

  companyStocks = computed(() => this.stocks().filter(s => s.ownership_type === 'company'));
  customerStocks = computed(() => this.stocks().filter(s => s.ownership_type === 'customer'));

  // Sale / Return modal state
  outModalStock = signal<ScrapStockItem | null>(null);
  outActionType: 'sale' | 'returned_to_customer' = 'sale';
  outWeightKg: number | null = null;
  outRatePerKg: number | null = null;
  outBuyerName = '';
  outReferenceNo = '';
  outDate = new Date().toISOString().slice(0, 10);
  outRemarks = '';

  // Manual modal state
  showManualModal = signal(false);
  manualMaterial = '';
  manualThickness: number | null = null;
  manualType: 'IN' | 'OUT' = 'IN';
  manualWeightKg: number | null = null;
  manualRemarks = '';

  ngOnInit(): void {
    this.refreshAll();
  }

  refreshAll(): void {
    this.loadStocks();
    this.loadLedgers();
  }

  setTab(tab: 'company' | 'customer' | 'ledger'): void {
    this.activeTab.set(tab);
    if (tab === 'ledger') {
      this.loadLedgers();
    }
  }

  onSearchChange(): void {
    if (this.activeTab() === 'ledger') {
      this.loadLedgers();
    } else {
      this.loadStocks();
    }
  }

  loadStocks(): void {
    this.loadingStocks.set(true);
    const params: Record<string, string> = {};
    if (this.searchTerm.trim()) {
      params['search'] = this.searchTerm.trim();
    }
    this.api.get<{ stocks: ScrapStockItem[]; summary: ScrapSummary }>('scrap-management/stocks', params).subscribe({
      next: (res: any) => {
        const data = res?.data || res;
        this.stocks.set(data?.stocks || []);
        if (data?.summary) {
          this.summary.set(data.summary);
        }
        this.loadingStocks.set(false);
      },
      error: () => {
        this.loadingStocks.set(false);
        this.notification.error('Failed to load scrap stock.');
      },
    });
  }

  loadLedgers(): void {
    this.loadingLedgers.set(true);
    const params: Record<string, string | number> = { limit: 100 };
    if (this.ledgerOwnershipFilter) params['ownership_type'] = this.ledgerOwnershipFilter;
    if (this.ledgerTypeFilter) params['transaction_type'] = this.ledgerTypeFilter;
    if (this.selectedStockFilterId()) params['stock_id'] = this.selectedStockFilterId()!;
    if (this.searchTerm.trim()) params['search'] = this.searchTerm.trim();

    this.api.get<{ ledgers: ScrapLedgerEntry[] }>('scrap-management/ledgers', params).subscribe({
      next: (res: any) => {
        const data = res?.data || res;
        this.ledgers.set(data?.ledgers || []);
        this.loadingLedgers.set(false);
      },
      error: () => {
        this.loadingLedgers.set(false);
        this.notification.error('Failed to load scrap ledger.');
      },
    });
  }

  viewStockLedger(stock: ScrapStockItem): void {
    this.selectedStockFilterId.set(stock.id);
    this.activeTab.set('ledger');
    this.loadLedgers();
  }

  clearStockFilter(): void {
    this.selectedStockFilterId.set(null);
    this.loadLedgers();
  }

  openOutModal(stock: ScrapStockItem, actionType: 'sale' | 'returned_to_customer'): void {
    this.outModalStock.set(stock);
    this.outActionType = actionType;
    this.outWeightKg = stock.weight_kg;
    this.outRatePerKg = null;
    this.outBuyerName = '';
    this.outReferenceNo = '';
    this.outDate = new Date().toISOString().slice(0, 10);
    this.outRemarks = '';
  }

  closeOutModal(): void {
    this.outModalStock.set(null);
  }

  calculatedSaleTotal(): number {
    const w = Number(this.outWeightKg || 0);
    const r = Number(this.outRatePerKg || 0);
    return w > 0 && r > 0 ? w * r : 0;
  }

  submitOut(): void {
    const stock = this.outModalStock();
    if (!stock) return;
    const weight = Number(this.outWeightKg || 0);
    if (!Number.isFinite(weight) || weight <= 0) {
      this.notification.error('Enter a valid weight in KG.');
      return;
    }
    if (weight > Number(stock.weight_kg) + 0.0001) {
      this.notification.error(`Available weight is only ${stock.weight_kg} KG.`);
      return;
    }

    this.submitting.set(true);
    this.api.post('scrap-management/sale', {
      stock_id: stock.id,
      weight_kg: weight,
      rate_per_kg: this.outActionType === 'sale' ? this.outRatePerKg : null,
      buyer_name: this.outActionType === 'sale' ? this.outBuyerName : null,
      reference_no: this.outReferenceNo || null,
      transaction_date: this.outDate || null,
      remarks: this.outRemarks || null,
      action_type: this.outActionType,
    }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.closeOutModal();
        this.notification.success(
          this.outActionType === 'returned_to_customer'
            ? 'Customer scrap return recorded.'
            : 'Scrap sale recorded.'
        );
        this.refreshAll();
      },
      error: (err: any) => {
        this.submitting.set(false);
        this.notification.error(err?.error?.message || 'Failed to record scrap transaction.');
      },
    });
  }

  openManualModal(): void {
    this.manualMaterial = '';
    this.manualThickness = null;
    this.manualType = 'IN';
    this.manualWeightKg = null;
    this.manualRemarks = '';
    this.showManualModal.set(true);
  }

  closeManualModal(): void {
    this.showManualModal.set(false);
  }

  submitManual(): void {
    if (!this.manualMaterial.trim() || !this.manualThickness || !this.manualWeightKg || this.manualWeightKg <= 0) {
      this.notification.error('Material, thickness, and weight (KG) are required.');
      return;
    }
    this.submitting.set(true);
    this.api.post('scrap-management/adjust', {
      material_name: this.manualMaterial.trim(),
      thickness_mm: this.manualThickness,
      ownership_type: 'company',
      transaction_type: this.manualType,
      weight_kg: this.manualWeightKg,
      remarks: this.manualRemarks || null,
    }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.closeManualModal();
        this.notification.success('Scrap stock updated.');
        this.refreshAll();
      },
      error: (err: any) => {
        this.submitting.set(false);
        this.notification.error(err?.error?.message || 'Failed to update scrap stock.');
      },
    });
  }

  formatSource(source: string): string {
    switch (source) {
      case 'job_card_cutting': return 'Cutting Leftover';
      case 'cutting_reuse': return 'Reused in Cutting';
      case 'cutting_rollback': return 'Cutting Rollback';
      case 'sale': return 'Scrap Sale';
      case 'returned_to_customer': return 'Returned to Customer';
      case 'manual_adjustment': return 'Manual Entry';
      default: return source;
    }
  }
}
