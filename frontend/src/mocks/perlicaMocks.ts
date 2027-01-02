import type {
  AgentTraceEvent,
  AiProviderSettings,
  AuditLogEntry,
  CashflowInsight,
  CategoryDriver,
  EpisodicRule,
  JournalEntryGroup,
  PendingAction,
  TransactionRow,
  UploadBatchSummary,
  UserProfile,
  WhatIfSimulationResult,
} from '../types/contracts'

/**
 * Domain role labels mapped to the strict UserRole union in contracts.ts.
 * Used by governance views for UD Berkah Jaya Distribusi.
 */
export const DEMO_USER_ROLE_LABELS: Record<string, string> = {
  'usr-owner-01': 'Owner',
  'usr-ops-02': 'Ops Manager',
  'usr-fin-03': 'Finance Staff',
  'usr-fld-04': 'Field Staff',
}

export const demoUsers: UserProfile[] = [
  {
    id: 'usr-owner-01',
    email: 'hendra.wijaya@berkahjayadistribusi.co.id',
    displayName: 'Hendra Wijaya (Owner)',
    role: 'owner',
    createdAt: '2026-01-10T08:00:00+07:00',
  },
  {
    id: 'usr-ops-02',
    email: 'siti.rahmawati@berkahjayadistribusi.co.id',
    displayName: 'Siti Rahmawati (Ops Manager)',
    role: 'ops_manager',
    createdAt: '2026-01-12T09:15:00+07:00',
  },
  {
    id: 'usr-fin-03',
    email: 'budi.santoso@berkahjayadistribusi.co.id',
    displayName: 'Budi Santoso (Finance Staff)',
    role: 'finance_staff',
    createdAt: '2026-01-15T08:30:00+07:00',
  },
  {
    id: 'usr-fld-04',
    email: 'agus.pratama@berkahjayadistribusi.co.id',
    displayName: 'Agus Pratama (Field Staff)',
    role: 'field_staff',
    createdAt: '2026-02-01T10:00:00+07:00',
  },
]

/**
 * Six-month cashflow insights (Jul to Dec 2026).
 * Every month satisfies inflow - outflow === net.
 * Jul-Nov show steady growth; Dec 2026 drops sharply due to fleet fuel spikes and warehouse overtime.
 */
export const cashflowInsights: CashflowInsight[] = [
  {
    id: 'cf-2026-07-in',
    title: 'July 2026 Inflow',
    summary: 'Wholesale staple distribution collections across Jabodetabek retail partners.',
    periodStart: '2026-07-01',
    periodEnd: '2026-07-31',
    direction: 'inflow',
    amount: 420_000_000,
  },
  {
    id: 'cf-2026-07-out',
    title: 'July 2026 Outflow',
    summary: 'Routine inventory restocking, warehouse rent, and scheduled fleet diesel.',
    periodStart: '2026-07-01',
    periodEnd: '2026-07-31',
    direction: 'outflow',
    amount: 315_000_000,
  },
  {
    id: 'cf-2026-07-net',
    title: 'July 2026 Net Cashflow',
    summary: 'Healthy baseline operating margin at 25.0% of gross inflow.',
    periodStart: '2026-07-01',
    periodEnd: '2026-07-31',
    direction: 'net',
    amount: 105_000_000,
  },
  {
    id: 'cf-2026-08-in',
    title: 'August 2026 Inflow',
    summary: 'Increased dry-goods volume from three new minimarket accounts.',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-31',
    direction: 'inflow',
    amount: 445_000_000,
  },
  {
    id: 'cf-2026-08-out',
    title: 'August 2026 Outflow',
    summary: 'Controlled procurement and standard two-shift warehouse payroll.',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-31',
    direction: 'outflow',
    amount: 330_000_000,
  },
  {
    id: 'cf-2026-08-net',
    title: 'August 2026 Net Cashflow',
    summary: 'Net surplus grew by IDR 10,000,000 (+9.5%) month over month.',
    periodStart: '2026-08-01',
    periodEnd: '2026-08-31',
    direction: 'net',
    amount: 115_000_000,
  },
  {
    id: 'cf-2026-09-in',
    title: 'September 2026 Inflow',
    summary: 'Steady B2B invoice settlements and faster 14-day receivable turnaround.',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-30',
    direction: 'inflow',
    amount: 470_000_000,
  },
  {
    id: 'cf-2026-09-out',
    title: 'September 2026 Outflow',
    summary: 'Bulk rice and cooking oil purchase with early-payment supplier rebate.',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-30',
    direction: 'outflow',
    amount: 342_000_000,
  },
  {
    id: 'cf-2026-09-net',
    title: 'September 2026 Net Cashflow',
    summary: 'Net surplus rose to IDR 128,000,000 on tighter route scheduling.',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-30',
    direction: 'net',
    amount: 128_000_000,
  },
  {
    id: 'cf-2026-10-in',
    title: 'October 2026 Inflow',
    summary: 'Q4 retail restocking orders expanded average ticket size.',
    periodStart: '2026-10-01',
    periodEnd: '2026-10-31',
    direction: 'inflow',
    amount: 495_000_000,
  },
  {
    id: 'cf-2026-10-out',
    title: 'October 2026 Outflow',
    summary: 'Higher stock intake offset by consolidated Bekasi-Bogor delivery loops.',
    periodStart: '2026-10-01',
    periodEnd: '2026-10-31',
    direction: 'outflow',
    amount: 355_000_000,
  },
  {
    id: 'cf-2026-10-net',
    title: 'October 2026 Net Cashflow',
    summary: 'Fourth consecutive month of margin expansion to IDR 140,000,000.',
    periodStart: '2026-10-01',
    periodEnd: '2026-10-31',
    direction: 'net',
    amount: 140_000_000,
  },
  {
    id: 'cf-2026-11-in',
    title: 'November 2026 Inflow',
    summary: 'Peak pre-holiday wholesale volume across all 18 distribution zones.',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    direction: 'inflow',
    amount: 525_000_000,
  },
  {
    id: 'cf-2026-11-out',
    title: 'November 2026 Outflow',
    summary: 'Standard fleet diesel (IDR 42M) and baseline warehouse overtime (IDR 28M).',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    direction: 'outflow',
    amount: 370_000_000,
  },
  {
    id: 'cf-2026-11-net',
    title: 'November 2026 Net Cashflow',
    summary: 'Highest monthly net cashflow of H2 2026 at IDR 155,000,000.',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    direction: 'net',
    amount: 155_000_000,
  },
  {
    id: 'cf-2026-12-in',
    title: 'December 2026 Inflow',
    summary: 'Delayed year-end retailer settlements reduced cash collections vs November.',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    direction: 'inflow',
    amount: 465_000_000,
  },
  {
    id: 'cf-2026-12-out',
    title: 'December 2026 Outflow',
    summary: 'Fleet fuel spikes (IDR 94M) and warehouse overtime (IDR 62M) drove total outflow to IDR 492M.',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    direction: 'outflow',
    amount: 492_000_000,
  },
  {
    id: 'cf-2026-12-net',
    title: 'December 2026 Net Cashflow',
    summary: 'Sharp downturn of -IDR 27,000,000 caused by fleet fuel cost spikes (+123.8%) and warehouse overtime (+121.4%).',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    direction: 'net',
    amount: -27_000_000,
  },
]

/**
 * December vs November 2026 expense category breakdown.
 * Sum of previousAmount === 370,000,000 (Nov outflow).
 * Sum of currentAmount === 492,000,000 (Dec outflow).
 */
export const decemberCategoryDrivers: CategoryDriver[] = [
  {
    category: 'Fleet Fuel & Diesel',
    currentAmount: 94_000_000,
    previousAmount: 42_000_000,
    changeRatio: 52_000_000 / 42_000_000,
  },
  {
    category: 'Warehouse Overtime',
    currentAmount: 62_000_000,
    previousAmount: 28_000_000,
    changeRatio: 34_000_000 / 28_000_000,
  },
  {
    category: 'Wholesale Inventory',
    currentAmount: 248_000_000,
    previousAmount: 215_000_000,
    changeRatio: 33_000_000 / 215_000_000,
  },
  {
    category: 'Packaging & Supplies',
    currentAmount: 38_000_000,
    previousAmount: 35_000_000,
    changeRatio: 3_000_000 / 35_000_000,
  },
  {
    category: 'Utilities & Warehouse Rent',
    currentAmount: 50_000_000,
    previousAmount: 50_000_000,
    changeRatio: 0,
  },
]

export const sampleUploadBatches: UploadBatchSummary[] = [
  {
    id: 'batch-2026-12-a',
    fileName: 'bca_statement_dec_2026_w4.csv',
    status: 'completed',
    totalRows: 142,
    acceptedRows: 136,
    rejectedRows: 6,
    uploadedAt: '2026-12-29T16:40:00+07:00',
    issueSummary: '4 duplicate POS settlements and 2 unparsed ATM memo rows flagged.',
  },
  {
    id: 'batch-2026-12-b',
    fileName: 'fleet_fuel_reimbursement_dec.csv',
    status: 'completed',
    totalRows: 38,
    acceptedRows: 35,
    rejectedRows: 3,
    uploadedAt: '2026-12-30T11:20:00+07:00',
    issueSummary: '3 receipts missing vehicle plate numbers routed for clarification.',
  },
]

export const sampleTransactions: TransactionRow[] = [
  {
    id: 'tx-cleaned-01',
    transactionDate: '2026-12-28',
    description: 'Invoice #INV-2026-1842 settlement - Toko Sembako Makmur',
    amount: 48_500_000,
    direction: 'income',
    category: 'Wholesale Sales',
    status: 'processed',
    source: 'BCA Corporate Statement',
  },
  {
    id: 'tx-cleaned-02',
    transactionDate: '2026-12-28',
    description: 'Pertamina Dex bulk fleet refill - Depot Cibitung (6 trucks)',
    amount: 18_750_000,
    direction: 'expense',
    category: 'Fleet Fuel & Diesel',
    status: 'processed',
    source: 'Fleet Card Export',
  },
  {
    id: 'tx-cleaned-03',
    transactionDate: '2026-12-29',
    description: 'PT Wilmar Nabati Indonesia - Cooking Oil 2L Carton Restock',
    amount: 64_200_000,
    direction: 'expense',
    category: 'Wholesale Inventory',
    status: 'processed',
    source: 'BCA Corporate Statement',
  },
  {
    id: 'tx-messy-04',
    transactionDate: '2026-12-29',
    description: 'TRF E-BANKING DB 2912/FTSCY/WS95011 ?? PAK DARMA',
    amount: 7_450_000,
    direction: 'expense',
    category: null,
    status: 'needs_review',
    source: 'BCA Corporate Statement',
  },
  {
    id: 'tx-messy-05',
    transactionDate: '2026-12-30',
    description: 'QRIS SETTLEMENT BATCH #8821 - UNMAPPED OUTLET',
    amount: 12_300_000,
    direction: 'income',
    category: null,
    status: 'needs_review',
    source: 'QRIS Merchant Export',
  },
  {
    id: 'tx-dup-06',
    transactionDate: '2026-12-28',
    description: 'DUPLICATE: Pertamina Dex bulk fleet refill - Depot Cibitung',
    amount: 18_750_000,
    direction: 'expense',
    category: 'Fleet Fuel & Diesel',
    status: 'rejected',
    source: 'Manual Petty Cash CSV',
  },
  {
    id: 'tx-dup-07',
    transactionDate: '2026-12-27',
    description: 'DUPLICATE: Transfer masuk Toko Sinar Pagi (re-exported row)',
    amount: 21_000_000,
    direction: 'income',
    category: 'Wholesale Sales',
    status: 'rejected',
    source: 'BCA Corporate Statement',
  },
  {
    id: 'tx-ambig-08',
    transactionDate: '2026-12-30',
    description: 'Night-shift warehouse overtime & emergency cold-storage generator fuel',
    amount: 19_800_000,
    direction: 'expense',
    category: 'Warehouse Overtime',
    status: 'pending_approval',
    source: 'HR & Ops Timesheet',
  },
]

/**
 * Balanced double-entry journal groups.
 * Every group satisfies sum(debit) === sum(credit).
 */
export const journalEntryGroups: JournalEntryGroup[] = [
  {
    id: 'je-2026-12-001',
    entryDate: '2026-12-28',
    description: 'Wholesale rice and cooking oil collection from Toko Sembako Makmur',
    reference: 'INV-2026-1842',
    postedAt: '2026-12-28T17:10:00+07:00',
    lines: [
      {
        id: 'jel-001-a',
        journalEntryId: 'je-2026-12-001',
        accountCode: '1101',
        accountName: 'Cash in Bank - BCA Operational',
        debit: 48_500_000,
        credit: 0,
        memo: 'Incoming transfer verified against INV-2026-1842',
        transactionDate: '2026-12-28',
      },
      {
        id: 'jel-001-b',
        journalEntryId: 'je-2026-12-001',
        accountCode: '4101',
        accountName: 'Wholesale Distribution Revenue',
        debit: 0,
        credit: 48_500_000,
        memo: 'Recognized wholesale revenue',
        transactionDate: '2026-12-28',
      },
    ],
  },
  {
    id: 'je-2026-12-002',
    entryDate: '2026-12-28',
    description: 'Fleet diesel refill across 6 delivery trucks at Depot Cibitung',
    reference: 'FUEL-DEC-044',
    postedAt: '2026-12-28T18:05:00+07:00',
    lines: [
      {
        id: 'jel-002-a',
        journalEntryId: 'je-2026-12-002',
        accountCode: '5203',
        accountName: 'Fleet Fuel & Diesel Expense',
        debit: 18_750_000,
        credit: 0,
        memo: 'Pertamina Dex bulk fleet refill',
        transactionDate: '2026-12-28',
      },
      {
        id: 'jel-002-b',
        journalEntryId: 'je-2026-12-002',
        accountCode: '1101',
        accountName: 'Cash in Bank - BCA Operational',
        debit: 0,
        credit: 18_750_000,
        memo: 'Fleet card auto-debit settlement',
        transactionDate: '2026-12-28',
      },
    ],
  },
  {
    id: 'je-2026-12-003',
    entryDate: '2026-12-29',
    description: 'Inventory restock from PT Wilmar Nabati Indonesia with PPN input',
    reference: 'PO-WIL-9031',
    postedAt: '2026-12-29T14:25:00+07:00',
    lines: [
      {
        id: 'jel-003-a',
        journalEntryId: 'je-2026-12-003',
        accountCode: '1301',
        accountName: 'Merchandise Inventory',
        debit: 57_837_838,
        credit: 0,
        memo: 'Net inventory cost for Cooking Oil 2L',
        transactionDate: '2026-12-29',
      },
      {
        id: 'jel-003-b',
        journalEntryId: 'je-2026-12-003',
        accountCode: '1402',
        accountName: 'Prepaid VAT (PPN Masukan)',
        debit: 6_362_162,
        credit: 0,
        memo: '11% VAT on supplier invoice',
        transactionDate: '2026-12-29',
      },
      {
        id: 'jel-003-c',
        journalEntryId: 'je-2026-12-003',
        accountCode: '1101',
        accountName: 'Cash in Bank - BCA Operational',
        debit: 0,
        credit: 64_200_000,
        memo: 'Full payment to PT Wilmar Nabati Indonesia',
        transactionDate: '2026-12-29',
      },
    ],
  },
  {
    id: 'je-2026-12-004',
    entryDate: '2026-12-30',
    description: 'Accrued December night-shift warehouse overtime awaiting final sign-off',
    reference: 'OT-DEC-2026',
    postedAt: null,
    lines: [
      {
        id: 'jel-004-a',
        journalEntryId: 'je-2026-12-004',
        accountCode: '5302',
        accountName: 'Warehouse Overtime Labor',
        debit: 19_800_000,
        credit: 0,
        memo: 'December peak-week overtime hours',
        transactionDate: '2026-12-30',
      },
      {
        id: 'jel-004-b',
        journalEntryId: 'je-2026-12-004',
        accountCode: '2104',
        accountName: 'Accrued Payroll & Overtime Payable',
        debit: 0,
        credit: 19_800_000,
        memo: 'Pending Ops Manager approval',
        transactionDate: '2026-12-30',
      },
    ],
  },
]

export const pendingActions: PendingAction[] = [
  {
    id: 'act-2026-12-01',
    actionType: 'approve_ledger',
    summary: 'Post accrued December warehouse overtime journal (OT-DEC-2026, IDR 19,800,000) to general ledger.',
    requestedBy: 'Budi Santoso (Finance Staff)',
    requestedAt: '2026-12-30T15:10:00+07:00',
    status: 'pending',
  },
  {
    id: 'act-2026-12-02',
    actionType: 'clarify_transaction',
    summary: 'Confirm recipient and expense category for unmapped transfer "TRF E-BANKING DB 2912 ?? PAK DARMA" (IDR 7,450,000).',
    requestedBy: 'Perlica Anomaly Agent',
    requestedAt: '2026-12-30T15:45:00+07:00',
    status: 'pending',
  },
  {
    id: 'act-2026-12-03',
    actionType: 'policy_recommendation',
    summary: 'Cap single-truck diesel reimbursement at IDR 3,200,000 per trip and require plate-number OCR before payout.',
    requestedBy: 'Perlica Governance Agent',
    requestedAt: '2026-12-31T09:05:00+07:00',
    status: 'pending',
  },
  {
    id: 'act-2026-12-04',
    actionType: 'approve_ledger',
    summary: 'Post PT Wilmar Nabati inventory restock journal (PO-WIL-9031, IDR 64,200,000) with 11% PPN split.',
    requestedBy: 'Budi Santoso (Finance Staff)',
    requestedAt: '2026-12-29T14:00:00+07:00',
    status: 'approved',
  },
]

export const episodicRules: EpisodicRule[] = [
  {
    id: 'rule-ep-01',
    description: 'Auto-classify Pertamina Dex Cibitung refills with valid fleet plate numbers under 5203 Fleet Fuel & Diesel.',
    sourceActionId: 'act-2026-12-03',
    createdAt: '2026-11-18T10:00:00+07:00',
    updatedAt: '2026-12-20T14:30:00+07:00',
    enabled: true,
  },
  {
    id: 'rule-ep-02',
    description: 'Flag any duplicate amount + vendor on the same transaction date as rejected unless a split-invoice memo is attached.',
    sourceActionId: 'act-2026-12-04',
    createdAt: '2026-10-05T09:20:00+07:00',
    updatedAt: '2026-12-28T11:15:00+07:00',
    enabled: true,
  },
  {
    id: 'rule-ep-03',
    description: 'Route warehouse overtime batches above IDR 15,000,000 per week to Ops Manager for dual sign-off.',
    sourceActionId: 'act-2026-12-01',
    createdAt: '2026-12-30T15:12:00+07:00',
    updatedAt: '2026-12-30T15:12:00+07:00',
    enabled: true,
  },
  {
    id: 'rule-ep-04',
    description: 'Hold unmapped QRIS merchant settlements in needs_review until outlet ID matches master retail directory.',
    sourceActionId: 'act-2026-12-02',
    createdAt: '2026-09-14T08:45:00+07:00',
    updatedAt: '2026-12-01T16:00:00+07:00',
    enabled: false,
  },
]

export const auditLogEntries: AuditLogEntry[] = [
  {
    id: 'aud-001',
    actorId: 'usr-fin-03',
    action: 'upload.batch_imported',
    entityType: 'upload_batch',
    entityId: 'batch-2026-12-a',
    occurredAt: '2026-12-29T16:40:00+07:00',
    metadata: { fileName: 'bca_statement_dec_2026_w4.csv', acceptedRows: 136, rejectedRows: 6 },
  },
  {
    id: 'aud-002',
    actorId: 'usr-ops-02',
    action: 'approval.approved',
    entityType: 'pending_action',
    entityId: 'act-2026-12-04',
    occurredAt: '2026-12-29T14:25:00+07:00',
    metadata: { journalEntryId: 'je-2026-12-003', amountIdr: 64_200_000 },
  },
  {
    id: 'aud-003',
    actorId: null,
    action: 'agent.anomaly_detected',
    entityType: 'cashflow_insight',
    entityId: 'cf-2026-12-net',
    occurredAt: '2026-12-30T15:45:00+07:00',
    metadata: { fuelSpikeRatio: 1.238, overtimeSpikeRatio: 1.214 },
  },
  {
    id: 'aud-004',
    actorId: 'usr-owner-01',
    action: 'settings.ai_provider_verified',
    entityType: 'ai_provider_settings',
    entityId: 'google-gemini-2.5-flash',
    occurredAt: '2026-12-31T08:50:00+07:00',
    metadata: { primaryProvider: 'google', fallbackProvider: 'groq' },
  },
]

/**
 * 3-month recovery simulation starting from December 2026 closing cash balance (IDR 312,000,000).
 * Every period satisfies previousBalance + inflow - outflow === balance.
 */
export const whatIfBaselineResult: WhatIfSimulationResult = {
  openingBalance: 312_000_000,
  closingBalance: 600_000_000,
  periods: [
    {
      period: '2027-01',
      inflow: 500_000_000,
      outflow: 418_000_000,
      balance: 394_000_000,
    },
    {
      period: '2027-02',
      inflow: 515_000_000,
      outflow: 415_000_000,
      balance: 494_000_000,
    },
    {
      period: '2027-03',
      inflow: 530_000_000,
      outflow: 424_000_000,
      balance: 600_000_000,
    },
  ],
  assumptions: [
    'Fleet route consolidation caps monthly diesel spend at IDR 56,000,000 starting January 2027.',
    'Two-shift warehouse scheduling reduces overtime expense by 45% compared to December 2026.',
    'Receivable collection cycle returns to 14-day baseline across Jabodetabek retail partners.',
  ],
}

export const agentTraceEvents: AgentTraceEvent[] = [
  {
    id: 'trc-001',
    runId: 'run-dec-close-2026',
    occurredAt: '2026-12-31T09:00:02+07:00',
    kind: 'agent',
    actor: 'Perlica Orchestrator',
    message: 'Started December 2026 cashflow variance and ledger close check.',
    status: 'started',
  },
  {
    id: 'trc-002',
    runId: 'run-dec-close-2026',
    occurredAt: '2026-12-31T09:00:05+07:00',
    kind: 'tool',
    actor: 'Ledger Reconciliation Tool',
    message: 'Verified 136 cleaned rows and isolated 2 duplicate entries plus 2 unmapped memos.',
    status: 'completed',
  },
  {
    id: 'trc-003',
    runId: 'run-dec-close-2026',
    occurredAt: '2026-12-31T09:00:08+07:00',
    kind: 'approval',
    actor: 'Governance Policy Gate',
    message: 'Queued 3 pending governance actions requiring Owner or Ops Manager sign-off.',
    status: 'waiting',
  },
  {
    id: 'trc-004',
    runId: 'run-dec-close-2026',
    occurredAt: '2026-12-31T09:00:11+07:00',
    kind: 'result',
    actor: 'Cashflow Insight Agent',
    message: 'Generated December downturn brief: -IDR 27,000,000 net driven by fuel and overtime spikes.',
    status: 'completed',
  },
]

export const primaryAiProviderSettings: AiProviderSettings = {
  provider: 'google',
  model: 'gemini-2.5-flash',
  isConfigured: true,
  updatedAt: '2026-12-31T08:50:00+07:00',
}

export const fallbackAiProviderSettings: AiProviderSettings = {
  provider: 'custom',
  model: 'groq/llama-3.3-70b-versatile',
  isConfigured: true,
  updatedAt: '2026-12-31T08:50:00+07:00',
}

export interface AiProviderConfigPayload {
  primaryProvider: 'google'
  primaryModel: string
  primaryKeyConfigured: boolean
  fallbackEnabled: boolean
  fallbackProvider: 'groq'
  fallbackModel: string
  fallbackKeyConfigured: boolean
  requestTimeoutSeconds: number
  maxSelfHealingRetries: number
  updatedAt: string | null
}

export interface AiProviderProbeStatus {
  provider: string
  model: string
  reachable: boolean
  latencyMs: number
  message: string
}

export interface AiProviderTestResult {
  checkedAt: string
  primary: AiProviderProbeStatus
  fallback: AiProviderProbeStatus & { enabled: boolean }
}

export const PRIMARY_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
] as const

export const FALLBACK_GROQ_MODELS = [
  'openai/gpt-oss-120b',
] as const

export const aiProviderConfigMock: AiProviderConfigPayload = {
  primaryProvider: 'google',
  primaryModel: 'gemini-2.5-flash',
  primaryKeyConfigured: true,
  fallbackEnabled: true,
  fallbackProvider: 'groq',
  fallbackModel: 'openai/gpt-oss-120b',
  fallbackKeyConfigured: true,
  requestTimeoutSeconds: 25,
  maxSelfHealingRetries: 2,
  updatedAt: '2026-12-31T08:50:00+07:00',
}

export function buildMockAiProviderTestResult(
  config: Pick<
    AiProviderConfigPayload,
    'primaryModel' | 'primaryKeyConfigured' | 'fallbackEnabled' | 'fallbackModel' | 'fallbackKeyConfigured'
  >,
): AiProviderTestResult {
  const primaryReachable = config.primaryKeyConfigured
  const fallbackReachable = config.fallbackEnabled && config.fallbackKeyConfigured

  return {
    checkedAt: new Date().toISOString(),
    primary: {
      provider: 'Google Gemini',
      model: config.primaryModel,
      reachable: primaryReachable,
      latencyMs: primaryReachable ? 318 : 0,
      message: primaryReachable
        ? 'Server API key verified and model responded within guardrail timeout.'
        : 'Server API key is not configured for Google Gemini.',
    },
    fallback: {
      provider: 'Groq',
      model: config.fallbackModel,
      enabled: config.fallbackEnabled,
      reachable: fallbackReachable,
      latencyMs: fallbackReachable ? 142 : 0,
      message: !config.fallbackEnabled
        ? 'Automatic fallback is disabled in workspace settings.'
        : fallbackReachable
          ? 'Low-latency fallback model is reachable.'
          : 'Server API key is not configured for Groq.',
    },
  }
}

export interface ApprovalLedgerLinePreview {
  accountCode: string
  accountName: string
  debit: number
  credit: number
}

export interface ApprovalClarificationDraft {
  rawDescription: string
  amountIdr: number
  suggestedCategory: string
  direction: 'income' | 'expense'
  keyword: string
  saveRuleToEpisodicMemory: boolean
}

export interface ApprovalPolicyDraft {
  targetCategory: string
  thresholdIdr: number
  enforcementRule: string
}

export interface ApprovalInboxItem extends PendingAction {
  reasoningSummary: string
  ledgerLines?: ApprovalLedgerLinePreview[]
  clarificationDraft?: ApprovalClarificationDraft
  policyDraft?: ApprovalPolicyDraft
  rejectionReason?: string
  decidedBy?: string
  decidedAt?: string
}

export interface EpisodicMemoryMapping {
  id: string
  keyword: string
  assignedCategory: string
  direction: 'income' | 'expense'
  sourceActionId: string
  description: string
  createdAt: string
  enabled: boolean
}

export const APPROVAL_CATEGORY_OPTIONS = [
  'Wholesale Sales',
  'Fleet Fuel & Diesel',
  'Warehouse Overtime',
  'Wholesale Inventory',
  'Packaging & Supplies',
  'Utilities & Warehouse Rent',
  'Driver Meal & Toll Allowance',
] as const

export const approvalInboxItems: ApprovalInboxItem[] = [
  {
    id: 'act-2026-12-01',
    actionType: 'approve_ledger',
    summary: 'Post accrued December warehouse overtime journal (OT-DEC-2026, IDR 19,800,000) to general ledger.',
    requestedBy: 'Perlica Ledger Agent',
    requestedAt: '2026-12-30T15:10:00+07:00',
    status: 'pending',
    reasoningSummary:
      'Matched 42 night-shift biometric attendance logs from Depot Cibitung against December payroll accrual. Total exceeds the IDR 15,000,000 weekly threshold, triggering mandatory HITL sign-off.',
    ledgerLines: [
      {
        accountCode: '5302',
        accountName: 'Warehouse Overtime Labor',
        debit: 19_800_000,
        credit: 0,
      },
      {
        accountCode: '2104',
        accountName: 'Accrued Payroll & Overtime Payable',
        debit: 0,
        credit: 19_800_000,
      },
    ],
  },
  {
    id: 'act-2026-12-02',
    actionType: 'clarify_transaction',
    summary: 'Clarify unmapped bank transfer "TRF E-BANKING DB 2912 ?? PAK DARMA" (IDR 7,450,000).',
    requestedBy: 'Perlica Anomaly Agent',
    requestedAt: '2026-12-30T15:45:00+07:00',
    status: 'pending',
    reasoningSummary:
      'No matching vendor invoice found in December payables. Counterparty memo references "PAK DARMA", which previously appeared on ad-hoc driver toll and fleet repair reimbursements.',
    clarificationDraft: {
      rawDescription: 'TRF E-BANKING DB 2912/FTSCY/WS95011 ?? PAK DARMA',
      amountIdr: 7_450_000,
      suggestedCategory: 'Driver Meal & Toll Allowance',
      direction: 'expense',
      keyword: 'PAK DARMA',
      saveRuleToEpisodicMemory: true,
    },
  },
  {
    id: 'act-2026-12-03',
    actionType: 'policy_recommendation',
    summary: 'Cap single-truck diesel reimbursement at IDR 3,200,000 per trip and require plate-number OCR before payout.',
    requestedBy: 'Perlica Governance Agent',
    requestedAt: '2026-12-31T09:05:00+07:00',
    status: 'pending',
    reasoningSummary:
      'December Fleet Fuel & Diesel spend rose +123.8% (IDR 94,000,000 vs IDR 42,000,000 in November). Three manual petty-cash claims lacked vehicle plate verification.',
    policyDraft: {
      targetCategory: 'Fleet Fuel & Diesel',
      thresholdIdr: 3_200_000,
      enforcementRule: 'Require vehicle plate OCR and cap unapproved single-trip diesel payouts at IDR 3,200,000.',
    },
  },
  {
    id: 'act-2026-12-04',
    actionType: 'approve_ledger',
    summary: 'Post PT Wilmar Nabati inventory restock journal (PO-WIL-9031, IDR 64,200,000) with 11% PPN split.',
    requestedBy: 'Perlica Ledger Agent',
    requestedAt: '2026-12-29T14:00:00+07:00',
    status: 'approved',
    reasoningSummary:
      'Verified tax invoice (Faktur Pajak) against BCA corporate statement debit and split 11% PPN Masukan into account 1402.',
    decidedBy: 'Siti Rahmawati (Ops Manager)',
    decidedAt: '2026-12-29T14:25:00+07:00',
    ledgerLines: [
      {
        accountCode: '1301',
        accountName: 'Merchandise Inventory',
        debit: 57_837_838,
        credit: 0,
      },
      {
        accountCode: '1402',
        accountName: 'Prepaid VAT (PPN Masukan)',
        debit: 6_362_162,
        credit: 0,
      },
      {
        accountCode: '1101',
        accountName: 'Cash in Bank - BCA Operational',
        debit: 0,
        credit: 64_200_000,
      },
    ],
  },
  {
    id: 'act-2026-12-05',
    actionType: 'clarify_transaction',
    summary: 'Reject duplicate petty-cash fuel claim for Depot Cibitung (IDR 18,750,000).',
    requestedBy: 'Perlica Self-Healing Agent',
    requestedAt: '2026-12-28T18:10:00+07:00',
    status: 'rejected',
    reasoningSummary:
      'Detected identical IDR 18,750,000 Pertamina Dex refill already settled via Fleet Card Export on 2026-12-28.',
    rejectionReason: 'Duplicate entry already posted under FUEL-DEC-044 via corporate fleet card.',
    decidedBy: 'Hendra Wijaya (Owner)',
    decidedAt: '2026-12-28T18:35:00+07:00',
    clarificationDraft: {
      rawDescription: 'DUPLICATE: Pertamina Dex bulk fleet refill - Depot Cibitung',
      amountIdr: 18_750_000,
      suggestedCategory: 'Fleet Fuel & Diesel',
      direction: 'expense',
      keyword: 'PERTAMINA DEX CIBITUNG',
      saveRuleToEpisodicMemory: false,
    },
  },
]

export const episodicMemoryMappings: EpisodicMemoryMapping[] = [
  {
    id: 'epm-01',
    keyword: 'PERTAMINA DEX CIBITUNG',
    assignedCategory: 'Fleet Fuel & Diesel',
    direction: 'expense',
    sourceActionId: 'act-2026-12-03',
    description: 'Auto-classify Pertamina Dex Cibitung refills with valid plate numbers under 5203 Fleet Fuel & Diesel.',
    createdAt: '2026-11-18T10:00:00+07:00',
    enabled: true,
  },
  {
    id: 'epm-02',
    keyword: 'PT WILMAR NABATI',
    assignedCategory: 'Wholesale Inventory',
    direction: 'expense',
    sourceActionId: 'act-2026-12-04',
    description: 'Map PT Wilmar Nabati cooking oil invoices to Merchandise Inventory with 11% PPN Masukan split.',
    createdAt: '2026-10-05T09:20:00+07:00',
    enabled: true,
  },
  {
    id: 'epm-03',
    keyword: 'TOKO SEMBAKO MAKMUR',
    assignedCategory: 'Wholesale Sales',
    direction: 'income',
    sourceActionId: 'act-2026-11-19',
    description: 'Recognize incoming BCA transfers from Toko Sembako Makmur as Wholesale Distribution Revenue.',
    createdAt: '2026-11-19T13:40:00+07:00',
    enabled: true,
  },
  {
    id: 'epm-04',
    keyword: 'QRIS BATCH UNMAPPED',
    assignedCategory: 'Wholesale Sales',
    direction: 'income',
    sourceActionId: 'act-2026-12-02',
    description: 'Hold unmapped QRIS merchant settlements in needs_review until outlet ID matches retail directory.',
    createdAt: '2026-12-01T16:00:00+07:00',
    enabled: false,
  },
]

export const auditTrailEntries: AuditLogEntry[] = [
  {
    id: 'aud-hitl-01',
    actorId: null,
    action: 'SELF_HEALING_COMPLETED',
    entityType: 'upload_batch',
    entityId: 'batch-2026-12-a',
    occurredAt: '2026-12-29T16:41:12+07:00',
    metadata: {
      actorKind: 'AI Agent',
      agentName: 'Perlica Self-Healing Agent',
      repairedRows: 4,
      isolatedDuplicates: 2,
    },
  },
  {
    id: 'aud-hitl-02',
    actorId: 'usr-ops-02',
    action: 'ACTION_APPROVED',
    entityType: 'pending_action',
    entityId: 'act-2026-12-04',
    occurredAt: '2026-12-29T14:25:00+07:00',
    metadata: {
      actorKind: 'Human',
      role: 'Ops Manager',
      journalEntryId: 'je-2026-12-003',
      amountIdr: 64_200_000,
    },
  },
  {
    id: 'aud-hitl-03',
    actorId: 'usr-owner-01',
    action: 'ACTION_REJECTED',
    entityType: 'pending_action',
    entityId: 'act-2026-12-05',
    occurredAt: '2026-12-28T18:35:00+07:00',
    metadata: {
      actorKind: 'Human',
      role: 'Owner',
      reason: 'Duplicate entry already posted under FUEL-DEC-044.',
    },
  },
  {
    id: 'aud-hitl-04',
    actorId: null,
    action: 'ANOMALY_FLAGGED',
    entityType: 'cashflow_insight',
    entityId: 'cf-2026-12-net',
    occurredAt: '2026-12-30T15:45:00+07:00',
    metadata: {
      actorKind: 'AI Agent',
      agentName: 'Perlica Anomaly Agent',
      fuelSpikeRatio: 1.238,
      overtimeSpikeRatio: 1.214,
    },
  },
  {
    id: 'aud-hitl-05',
    actorId: 'usr-owner-01',
    action: 'AI_PROVIDER_VERIFIED',
    entityType: 'ai_provider_settings',
    entityId: 'google-gemini-2.5-flash',
    occurredAt: '2026-12-31T08:50:00+07:00',
    metadata: {
      actorKind: 'Human',
      role: 'Owner',
      primaryProvider: 'google',
      fallbackProvider: 'groq',
    },
  },
]
