export type InvoicingTab = 'pending' | 'invoices';

export interface InvoicingTabConfig {
  key: InvoicingTab;
  label: string;
  subtitle: string;
  emptyMessage: string;
  searchPlaceholder: string;
  countLabel: string;
}

export const INVOICING_TAB_ROUTES: Record<InvoicingTab, string> = {
  pending: '/production/invoicing/pending',
  invoices: '/production/invoicing/created',
};

export const INVOICING_TABS: InvoicingTabConfig[] = [
  {
    key: 'pending',
    label: 'Pending Invoicing',
    subtitle: 'Invoice ready parts while other parts stay in production. Jobs without PDF parts still arrive after Add Charges.',
    emptyMessage: 'No jobs or parts waiting for invoicing.',
    searchPlaceholder: 'Search job number, part file, customer, material...',
    countLabel: 'Jobs',
  },
  {
    key: 'invoices',
    label: 'Created Invoices',
    subtitle: 'View and print invoices with full job card details.',
    emptyMessage: 'No invoices created yet.',
    searchPlaceholder: 'Search invoice no, job card, customer...',
    countLabel: 'Invoices',
  },
];

export const INVOICING_PRODUCTION_MENU = [
  {
    label: 'Pending Invoicing',
    path: '/production/invoicing/pending',
    icon: '🧾',
    invoicingTab: 'pending' as InvoicingTab,
    permission: 'production.invoicing.view',
  },
  {
    label: 'Created Invoices',
    path: '/production/invoicing/created',
    icon: '📄',
    invoicingTab: 'invoices' as InvoicingTab,
    permission: 'production.invoicing.view',
  },
];
