// Auto-merged verbatim Master Prompt Induk Architecture (52 Modules, 193 Groups, 1353 Submodules)
// Preserves full compatibility with existing MASTER_AUDIT_CATALOG (8 Phases, 66 Modules, 998 Submodules)

export type MasterPromptStatus =
  | "COMPLETE"
  | "PARTIAL"
  | "UI_ONLY"
  | "BACKEND_ONLY"
  | "BROKEN"
  | "NOT_AVAILABLE"
  | "NEEDS_VERIFICATION";

export interface MasterPromptSubmoduleGroup {
  title: string;
  items: string[];
}

export interface MasterPromptModuleSpec {
  moduleNumber: number;
  code: string;
  name: string;
  phaseCode: "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "SHARED";
  phaseLabel: string;
  merged: string[];
  tab: string;
  status: MasterPromptStatus;
  ui: string;
  api: string;
  db: string;
  test: string;
  note: string;
  groupCount: number;
  itemCount: number;
  groups: MasterPromptSubmoduleGroup[];
}

export const MASTER_PROMPT_52_COUNTS = {
  modules: 52,
  groups: 193,
  submodules: 1353,
  dashboards: 18,
  charts: 40,
  globalFilters: 15,
  crossModuleFlows: 19,
  businessRules: 20,
} as const;

export const MASTER_PROMPT_52_MODULES: MasterPromptModuleSpec[] = [
  {
    "moduleNumber": 1,
    "code": "MP-01",
    "name": "AUTHENTICATION & USER MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "1.1 Authentication",
        "items": [
          "User Registration",
          "User Login",
          "User Logout",
          "Email Verification",
          "Password Reset",
          "Password Change",
          "Session Management",
          "Refresh Token Management",
          "Multi-Factor Authentication",
          "Account Lockout",
          "Login Attempt Monitoring",
          "Device and Session Management"
        ]
      },
      {
        "title": "1.2 User Management",
        "items": [
          "User Directory",
          "Create User",
          "Edit User",
          "Deactivate User",
          "Reactivate User",
          "User Profile",
          "User Status",
          "User Invitation",
          "User Assignment",
          "User Activity History"
        ]
      },
      {
        "title": "1.3 Role-Based Access Control",
        "items": [
          "Role Management",
          "Permission Management",
          "Role Assignment",
          "Module Permission",
          "Menu Permission",
          "Page Permission",
          "Action Permission",
          "Read Permission",
          "Create Permission",
          "Update Permission",
          "Delete Permission",
          "Approve Permission",
          "Export Permission"
        ]
      },
      {
        "title": "1.4 Access Governance",
        "items": [
          "Super Administrator",
          "Group Administrator",
          "Company Administrator",
          "Finance Manager",
          "Treasury Manager",
          "Financial Controller",
          "Finance Staff",
          "Auditor",
          "Read-only User",
          "Custom Role"
        ]
      }
    ],
    "merged": [
      "M02"
    ],
    "tab": "governance",
    "status": "PARTIAL",
    "ui": "AuthGate.tsx, GovernanceView.tsx",
    "api": "/api/auth/*, /api/governance/users, /api/governance/rbac",
    "db": "users, user_sessions, roles, permissions, memberships, password_reset_tokens",
    "test": "pinAuthIntegration, apiSecurityIntegration, phase1CompleteIntegration",
    "note": "Login email/PIN, reset token, 15 role + override dinamis & lockout aktif; MFA OTP/Supabase Auth cloud menunggu kredensial eksternal.",
    "groupCount": 4,
    "itemCount": 45
  },
  {
    "moduleNumber": 2,
    "code": "MP-02",
    "name": "ORGANIZATION & ENTITY MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "2.1 Corporate Structure",
        "items": [
          "Corporate Group",
          "Holding Company",
          "Subsidiary",
          "Legal Entity",
          "Business Unit",
          "Division",
          "Branch",
          "Department",
          "Cost Center",
          "Project"
        ]
      },
      {
        "title": "2.2 Organization Hierarchy",
        "items": [
          "Organization Tree",
          "Parent-Child Entity",
          "Entity Relationship",
          "Entity Consolidation",
          "Entity Activation",
          "Entity Deactivation",
          "Entity Assignment"
        ]
      },
      {
        "title": "2.3 Company Configuration",
        "items": [
          "Company Profile",
          "Company Address",
          "Tax Identification",
          "Business Registration",
          "Industry Classification",
          "Fiscal Year",
          "Reporting Period",
          "Base Currency",
          "Functional Currency",
          "Reporting Currency",
          "Time Zone"
        ]
      },
      {
        "title": "2.4 Multi-Entity Management",
        "items": [
          "Entity-specific Data",
          "Intercompany Relationships",
          "Entity-level Permissions",
          "Entity-level Reporting",
          "Group-level Reporting",
          "Consolidated Financial View"
        ]
      }
    ],
    "merged": [
      "M01"
    ],
    "tab": "governance",
    "status": "COMPLETE",
    "ui": "GovernanceView.tsx, EnterpriseSharedModulesView.tsx",
    "api": "/api/org/*, /api/corporate-groups, /api/companies, /api/enterprise/intercompany-matrix",
    "db": "tenants, corporate_groups, companies, branches, departments, business_units, cost_centers, intercompany_relationships",
    "test": "e2eWorkflow, phase1CompleteIntegration, masterModulesAndDashboards",
    "note": "Hierarki korporasi lengkap + matriks relasi kepemilikan intercompany permanen terintegrasi.",
    "groupCount": 4,
    "itemCount": 34
  },
  {
    "moduleNumber": 3,
    "code": "MP-03",
    "name": "MASTER DATA MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "3.1 Financial Master Data",
        "items": [
          "Chart of Accounts",
          "Account Categories",
          "Account Groups",
          "Financial Statement Mapping",
          "Cash Flow Categories",
          "Transaction Categories",
          "Revenue Categories",
          "Expense Categories",
          "Asset Categories",
          "Liability Categories",
          "Equity Categories"
        ]
      },
      {
        "title": "3.2 Business Master Data",
        "items": [
          "Customer Master",
          "Supplier Master",
          "Vendor Master",
          "Employee Master",
          "Department Master",
          "Project Master",
          "Cost Center Master",
          "Business Unit Master"
        ]
      },
      {
        "title": "3.3 Treasury Master Data",
        "items": [
          "Bank Master",
          "Bank Branch",
          "Bank Account",
          "Bank Account Type",
          "Bank Account Currency",
          "Payment Method",
          "Collection Method",
          "Financial Institution"
        ]
      },
      {
        "title": "3.4 Reference Data",
        "items": [
          "Currency Master",
          "Exchange Rate Type",
          "Exchange Rate Source",
          "Country Master",
          "Industry Master",
          "Tax Code",
          "Payment Terms",
          "Transaction Status",
          "Approval Status"
        ]
      },
      {
        "title": "3.5 Data Governance",
        "items": [
          "Master Data Validation",
          "Duplicate Detection",
          "Data Import",
          "Data Export",
          "Data Change History",
          "Master Data Approval",
          "Data Quality Monitoring"
        ]
      }
    ],
    "merged": [
      "M03"
    ],
    "tab": "governance",
    "status": "COMPLETE",
    "ui": "GovernanceView.tsx, EnterpriseDataInputView.tsx",
    "api": "/api/master-data/reference, /api/master-data/coa, /api/master-data/counterparties",
    "db": "chart_of_accounts, currencies, bank_master, cash_flow_categories, payment_methods, customers, vendors, exchange_rates",
    "test": "phase1CompleteIntegration, dataInputModule",
    "note": "COA hierarkis, counterparty, bank, kurs, kategori & validasi duplikasi aktif dengan audit trail.",
    "groupCount": 5,
    "itemCount": 43
  },
  {
    "moduleNumber": 4,
    "code": "MP-04",
    "name": "TRANSACTION MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "4.1 Transaction Input",
        "items": [
          "Manual Transaction Entry",
          "Bulk Transaction Entry",
          "Transaction Import",
          "Transaction Editing",
          "Transaction Cancellation",
          "Transaction Reversal",
          "Transaction Validation"
        ]
      },
      {
        "title": "4.2 Transaction Classification",
        "items": [
          "Cash Inflow",
          "Cash Outflow",
          "Operating Transaction",
          "Investing Transaction",
          "Financing Transaction",
          "Intercompany Transaction",
          "Non-Cash Transaction"
        ]
      },
      {
        "title": "4.3 Transaction Details",
        "items": [
          "Transaction Date",
          "Value Date",
          "Due Date",
          "Posting Date",
          "Transaction Reference",
          "Description",
          "Account",
          "Entity",
          "Department",
          "Cost Center",
          "Project",
          "Currency",
          "Amount",
          "Exchange Rate",
          "Base Currency Amount",
          "Supporting Document"
        ]
      },
      {
        "title": "4.4 Transaction Workflow",
        "items": [
          "Draft",
          "Submitted",
          "Under Review",
          "Approved",
          "Rejected",
          "Posted",
          "Cancelled",
          "Reversed"
        ]
      },
      {
        "title": "4.5 Transaction Audit",
        "items": [
          "Transaction History",
          "User Activity",
          "Modification History",
          "Approval History",
          "Supporting Attachments"
        ]
      }
    ],
    "merged": [
      "M05"
    ],
    "tab": "cash",
    "status": "COMPLETE",
    "ui": "CashManagementView.tsx, EnterpriseDataInputView.tsx",
    "api": "/api/cash/transactions*, /api/cash/transfers, /api/data-input/*",
    "db": "cash_transactions, transaction_transfer_links, transaction_attachments",
    "test": "e2eWorkflow, phase1CompleteIntegration, dataInputModule",
    "note": "Lifecycle penuh DRAFT->SUBMIT->APPROVE->POST->REVERSE/CANCEL, batch entry, CSV import & lampiran SHA-256.",
    "groupCount": 5,
    "itemCount": 43
  },
  {
    "moduleNumber": 5,
    "code": "MP-05",
    "name": "BANK ACCOUNT MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "5.1 Bank Account Registry",
        "items": [
          "Bank Account Directory",
          "Account Number",
          "Account Name",
          "Bank Name",
          "Branch",
          "Account Type",
          "Currency",
          "Entity Ownership",
          "Account Status"
        ]
      },
      {
        "title": "5.2 Bank Balance Management",
        "items": [
          "Opening Balance",
          "Closing Balance",
          "Available Balance",
          "Ledger Balance",
          "Restricted Balance",
          "Minimum Balance",
          "Overdraft Limit"
        ]
      },
      {
        "title": "5.3 Bank Account Monitoring",
        "items": [
          "Daily Balance",
          "Historical Balance",
          "Account Activity",
          "Cash Concentration",
          "Bank Exposure",
          "Account Utilization"
        ]
      },
      {
        "title": "5.4 Bank Connectivity",
        "items": [
          "Bank Statement Import",
          "Bank API Integration",
          "Bank File Integration",
          "Statement Mapping",
          "Import Monitoring"
        ]
      }
    ],
    "merged": [
      "M04"
    ],
    "tab": "cash",
    "status": "COMPLETE",
    "ui": "CashManagementView.tsx, TreasuryView.tsx",
    "api": "/api/cash/accounts*, /api/phase2/treasury/statements/import",
    "db": "bank_accounts, bank_account_balances, bank_transactions",
    "test": "apiSecurityIntegration, phase2Comprehensive",
    "note": "Enkripsi AES-256-GCM nomor rekening, masking, saldo tersedia/terbatas/minimum, & impor rekening koran CSV/XLSX.",
    "groupCount": 4,
    "itemCount": 27
  },
  {
    "moduleNumber": 6,
    "code": "MP-06",
    "name": "CASH POSITION MANAGEMENT",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "6.1 Cash Position",
        "items": [
          "Opening Cash Position",
          "Closing Cash Position",
          "Total Cash Balance",
          "Available Cash",
          "Restricted Cash",
          "Cash Equivalents",
          "Bank Cash",
          "Petty Cash"
        ]
      },
      {
        "title": "6.2 Cash Position Analysis",
        "items": [
          "Cash by Company",
          "Cash by Entity",
          "Cash by Bank",
          "Cash by Account",
          "Cash by Currency",
          "Cash by Country",
          "Cash Concentration"
        ]
      },
      {
        "title": "6.3 Cash Position Monitoring",
        "items": [
          "Daily Cash Position",
          "Weekly Cash Position",
          "Monthly Cash Position",
          "Historical Cash Position",
          "Minimum Cash Threshold",
          "Excess Cash",
          "Cash Deficit"
        ]
      },
      {
        "title": "6.4 Cash Position Forecast",
        "items": [
          "Expected Closing Cash",
          "Projected Inflow",
          "Projected Outflow",
          "Forecast Cash Balance",
          "Minimum Forecast Balance"
        ]
      }
    ],
    "merged": [
      "M06",
      "M46"
    ],
    "tab": "cash-position",
    "status": "COMPLETE",
    "ui": "CashAndTreasuryVisuals.tsx, CashManagementView.tsx",
    "api": "/api/cash/position, /api/cash/snapshots, /api/dashboard/visual-bundle",
    "db": "bank_accounts, cash_position_snapshots",
    "test": "financialEngine, visualDashboardAudit",
    "note": "Posisi kas harian/historis per perusahaan, bank, rekening & mata uang plus heatmap konsentrasi.",
    "groupCount": 4,
    "itemCount": 27
  },
  {
    "moduleNumber": 7,
    "code": "MP-07",
    "name": "AUDIT TRAIL & SYSTEM LOGGING",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "7.1 Audit Trail",
        "items": [
          "User Activity Log",
          "Transaction Audit Log",
          "Data Modification Log",
          "Approval Log",
          "Login History",
          "Access History"
        ]
      },
      {
        "title": "7.2 System Logging",
        "items": [
          "Application Logs",
          "API Logs",
          "Error Logs",
          "Integration Logs",
          "Authentication Logs",
          "Security Logs"
        ]
      },
      {
        "title": "7.3 Audit Monitoring",
        "items": [
          "Suspicious Activity",
          "Unauthorized Access",
          "Failed Login",
          "Unusual Transaction",
          "Data Modification Monitoring"
        ]
      }
    ],
    "merged": [
      "M07"
    ],
    "tab": "governance",
    "status": "COMPLETE",
    "ui": "GovernanceView.tsx, EnterpriseExtendedVisuals.tsx",
    "api": "/api/governance/audit-logs, /api/governance/audit-logs/search, /api/dashboard/extended-visuals",
    "db": "audit_logs (append-only triggers SQLite 0011 & Postgres 0013)",
    "test": "phase1CompleteIntegration, apiSecurityIntegration",
    "note": "Append-only ditegakkan pada level database trigger dengan redaksi field sensitif.",
    "groupCount": 3,
    "itemCount": 17
  },
  {
    "moduleNumber": 8,
    "code": "MP-08",
    "name": "DATABASE & PLATFORM FOUNDATION",
    "phaseCode": "P1",
    "phaseLabel": "PHASE 1 — CORE PLATFORM",
    "groups": [
      {
        "title": "8.1 Database Management",
        "items": [
          "Supabase PostgreSQL",
          "Database Schema",
          "Table Relationships",
          "Foreign Keys",
          "Constraints",
          "Indexes",
          "Views",
          "Functions",
          "Triggers"
        ]
      },
      {
        "title": "8.2 Database Migrations",
        "items": [
          "Versioned Migrations",
          "Schema Migration",
          "Data Migration",
          "Rollback Strategy",
          "Migration Validation"
        ]
      },
      {
        "title": "8.3 Storage Management",
        "items": [
          "Document Storage",
          "Attachment Storage",
          "Report Storage",
          "Import Files",
          "Export Files"
        ]
      },
      {
        "title": "8.4 Platform Configuration",
        "items": [
          "Environment Configuration",
          "Application Settings",
          "Feature Flags",
          "System Parameters",
          "Integration Configuration"
        ]
      }
    ],
    "merged": [
      "M08"
    ],
    "tab": "system-monitoring",
    "status": "PARTIAL",
    "ui": "EnterpriseExtendedVisuals.tsx, GovernanceView.tsx",
    "api": "/api/health, /api/ready, /api/enterprise/preferences",
    "db": "18 migrasi SQLite + 41 migrasi Supabase PostgreSQL (RLS aktif)",
    "test": "databaseSchema, phase4And6Complete",
    "note": "41 skrip migrasi Supabase & RLS lengkap; runtime lokal aktif memakai SQLite dengan pemulihan otomatis WAL.",
    "groupCount": 4,
    "itemCount": 24
  },
  {
    "moduleNumber": 9,
    "code": "MP-09",
    "name": "CASH FLOW MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "9.1 Cash Flow Transaction Management",
        "items": [
          "Cash Inflow",
          "Cash Outflow",
          "Net Cash Flow",
          "Operating Cash Flow",
          "Investing Cash Flow",
          "Financing Cash Flow",
          "Intercompany Cash Flow",
          "Non-Operating Cash Flow"
        ]
      },
      {
        "title": "9.2 Direct Cash Flow Method",
        "items": [
          "Customer Collections",
          "Supplier Payments",
          "Employee Payments",
          "Tax Payments",
          "Interest Payments",
          "Loan Disbursement",
          "Loan Repayment",
          "Capital Expenditure",
          "Other Cash Receipts",
          "Other Cash Payments"
        ]
      },
      {
        "title": "9.3 Indirect Cash Flow Method",
        "items": [
          "Net Income",
          "Non-Cash Adjustments",
          "Depreciation",
          "Amortization",
          "Working Capital Changes",
          "Receivable Changes",
          "Inventory Changes",
          "Payable Changes",
          "Other Operating Adjustments"
        ]
      },
      {
        "title": "9.4 Cash Flow Classification",
        "items": [
          "Operating Activities",
          "Investing Activities",
          "Financing Activities",
          "Cash Flow Categories",
          "Account Mapping",
          "Financial Statement Mapping"
        ]
      },
      {
        "title": "9.5 Cash Flow Reporting",
        "items": [
          "Daily Cash Flow",
          "Weekly Cash Flow",
          "Monthly Cash Flow",
          "Quarterly Cash Flow",
          "Annual Cash Flow",
          "Cash Flow by Entity",
          "Cash Flow by Department",
          "Cash Flow by Category",
          "Cash Flow by Currency"
        ]
      },
      {
        "title": "9.6 Cash Flow Analysis",
        "items": [
          "Cash Flow Trend",
          "Cash Flow Composition",
          "Inflow vs Outflow",
          "Net Cash Flow",
          "Cash Flow Variance",
          "Cash Flow Growth",
          "Cash Flow Concentration"
        ]
      },
      {
        "title": "9.7 Cash Flow Reconciliation",
        "items": [
          "Cash Flow to Bank",
          "Cash Flow to Ledger",
          "Cash Flow to Transactions",
          "Cash Flow to Financial Reports"
        ]
      }
    ],
    "merged": [
      "M09",
      "M47"
    ],
    "tab": "cash-flow",
    "status": "COMPLETE",
    "ui": "CashAndTreasuryVisuals.tsx, CashManagementView.tsx",
    "api": "/api/cash/cash-flow-report, /api/analytics/overview, /api/dashboard/visual-bundle",
    "db": "cash_transactions, cash_flow_categories, coa_statement_mappings",
    "test": "financialEngine, phase2FinancialEngine, visualDashboardAudit",
    "note": "Metode Direct & Indirect, rekonsiliasi varians, waterfall, dan diagram Sankey arus kas.",
    "groupCount": 7,
    "itemCount": 53
  },
  {
    "moduleNumber": 10,
    "code": "MP-10",
    "name": "CASH FLOW FORECASTING",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "10.1 Direct Cash Forecast",
        "items": [
          "Expected Customer Collection",
          "Expected Supplier Payment",
          "Expected Payroll",
          "Expected Tax",
          "Expected Debt Service",
          "Expected Capital Expenditure",
          "Other Expected Receipts",
          "Other Expected Payments"
        ]
      },
      {
        "title": "10.2 Indirect Cash Forecast",
        "items": [
          "Revenue Forecast",
          "Expense Forecast",
          "Profit Forecast",
          "Working Capital Forecast",
          "AR Forecast",
          "AP Forecast",
          "Inventory Forecast",
          "Non-Cash Adjustments"
        ]
      },
      {
        "title": "10.3 Hybrid Forecast",
        "items": [
          "Direct Forecast Integration",
          "Indirect Forecast Integration",
          "Forecast Reconciliation",
          "Forecast Adjustment",
          "Forecast Consolidation"
        ]
      },
      {
        "title": "10.4 Forecast Parameters",
        "items": [
          "Forecast Period",
          "Forecast Horizon",
          "Forecast Frequency",
          "Historical Data",
          "Assumptions",
          "Forecast Method",
          "Manual Adjustment"
        ]
      },
      {
        "title": "10.5 Forecast Monitoring",
        "items": [
          "Forecast vs Actual",
          "Forecast Variance",
          "Forecast Accuracy",
          "Forecast Version",
          "Forecast History",
          "Forecast Confidence"
        ]
      }
    ],
    "merged": [
      "M10",
      "M52"
    ],
    "tab": "forecast",
    "status": "COMPLETE",
    "ui": "ForecastScenarioStressVisuals.tsx, PlanningAndScenariosView.tsx",
    "api": "/api/phase2/forecasting/*, /api/dashboard/visual-bundle",
    "db": "forecast_models, forecast_versions, forecast_periods",
    "test": "phase2Comprehensive, phase3Phase4Complete",
    "note": "Direct, Indirect & Hybrid forecast 9 metode dengan confidence breakdown & Forecast vs Actual.",
    "groupCount": 5,
    "itemCount": 34
  },
  {
    "moduleNumber": 11,
    "code": "MP-11",
    "name": "CASH CALENDAR MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "11.1 Cash Calendar",
        "items": [
          "Daily Cash Calendar",
          "Weekly Cash Calendar",
          "Monthly Cash Calendar",
          "Payment Calendar",
          "Collection Calendar"
        ]
      },
      {
        "title": "11.2 Cash Event Management",
        "items": [
          "Customer Collection Due",
          "Supplier Payment Due",
          "Payroll Due",
          "Tax Due",
          "Loan Repayment Due",
          "Interest Payment Due",
          "Capital Expenditure Due",
          "Other Cash Events"
        ]
      },
      {
        "title": "11.3 Cash Calendar Monitoring",
        "items": [
          "Upcoming Payments",
          "Upcoming Collections",
          "Overdue Payments",
          "Overdue Collections",
          "Daily Cash Gap",
          "Cash Shortfall Warning"
        ]
      }
    ],
    "merged": [
      "M11"
    ],
    "tab": "cash",
    "status": "COMPLETE",
    "ui": "CashCalendarView.tsx",
    "api": "/api/phase2/cash-calendar/*",
    "db": "cash_calendar_events, cash_event_reminders, recurring_cash_events",
    "test": "phase2Comprehensive",
    "note": "Agregasi AR, AP, pinjaman, deposito & aturan kas berulang harian/mingguan/bulanan/tahunan.",
    "groupCount": 3,
    "itemCount": 19
  },
  {
    "moduleNumber": 12,
    "code": "MP-12",
    "name": "ACCOUNTS RECEIVABLE MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "12.1 AR Master",
        "items": [
          "Customer Information",
          "Customer Credit Terms",
          "Credit Limit",
          "Payment Terms",
          "Collection Method"
        ]
      },
      {
        "title": "12.2 AR Transactions",
        "items": [
          "Customer Invoice",
          "Credit Note",
          "Debit Note",
          "Customer Receipt",
          "Partial Payment",
          "Outstanding Receivable"
        ]
      },
      {
        "title": "12.3 AR Aging",
        "items": [
          "Current",
          "1–30 Days",
          "31–60 Days",
          "61–90 Days",
          "Over 90 Days",
          "Custom Aging Bucket"
        ]
      },
      {
        "title": "12.4 Collection Management",
        "items": [
          "Collection Forecast",
          "Collection Schedule",
          "Collection Follow-up",
          "Collection Status",
          "Collection Performance",
          "Overdue Monitoring"
        ]
      },
      {
        "title": "12.5 AR Analytics",
        "items": [
          "Total Receivable",
          "Outstanding Receivable",
          "Overdue Receivable",
          "DSO",
          "Collection Efficiency",
          "Customer Concentration",
          "Bad Debt Exposure"
        ]
      }
    ],
    "merged": [
      "M12"
    ],
    "tab": "wc-ops",
    "status": "COMPLETE",
    "ui": "WorkingCapitalView.tsx, BudgetWcRatiosVisuals.tsx",
    "api": "/api/phase2/wc/customers, /api/phase2/wc/ar-*",
    "db": "customers, customer_invoices, customer_receipts, customer_credit_notes",
    "test": "phase2Integration, phase2Comprehensive",
    "note": "Faktur AR, penerimaan parsial/advance, nota kredit, aging bucket & DSO aman pembagian nol.",
    "groupCount": 5,
    "itemCount": 30
  },
  {
    "moduleNumber": 13,
    "code": "MP-13",
    "name": "ACCOUNTS PAYABLE MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "13.1 AP Master",
        "items": [
          "Supplier Information",
          "Supplier Payment Terms",
          "Payment Method",
          "Supplier Bank Account"
        ]
      },
      {
        "title": "13.2 AP Transactions",
        "items": [
          "Supplier Invoice",
          "Credit Note",
          "Debit Note",
          "Payment Request",
          "Partial Payment",
          "Outstanding Payable"
        ]
      },
      {
        "title": "13.3 AP Aging",
        "items": [
          "Current",
          "1–30 Days",
          "31–60 Days",
          "61–90 Days",
          "Over 90 Days",
          "Custom Aging Bucket"
        ]
      },
      {
        "title": "13.4 Payment Management",
        "items": [
          "Payment Schedule",
          "Payment Proposal",
          "Payment Approval",
          "Payment Execution Tracking",
          "Payment Status",
          "Payment Prioritization"
        ]
      },
      {
        "title": "13.5 AP Analytics",
        "items": [
          "Total Payable",
          "Outstanding Payable",
          "Overdue Payable",
          "DPO",
          "Supplier Concentration",
          "Payment Performance"
        ]
      }
    ],
    "merged": [
      "M13"
    ],
    "tab": "wc-ops",
    "status": "COMPLETE",
    "ui": "WorkingCapitalView.tsx, BudgetWcRatiosVisuals.tsx",
    "api": "/api/phase2/wc/vendors, /api/phase2/wc/ap-*, /api/phase2/wc/payment-plans/*",
    "db": "vendors, vendor_invoices, vendor_payments, vendor_credit_notes, payment_plans",
    "test": "phase2Integration, phase2Comprehensive",
    "note": "Faktur AP, jadwal pembayaran, nota kredit, aging & DPO terintegrasi ke proyeksi arus kas keluar.",
    "groupCount": 5,
    "itemCount": 28
  },
  {
    "moduleNumber": 14,
    "code": "MP-14",
    "name": "LIQUIDITY MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "14.1 Liquidity Position",
        "items": [
          "Available Liquidity",
          "Total Liquidity",
          "Restricted Liquidity",
          "Minimum Liquidity",
          "Excess Liquidity",
          "Liquidity Deficit"
        ]
      },
      {
        "title": "14.2 Liquidity Forecast",
        "items": [
          "Daily Liquidity Forecast",
          "Weekly Liquidity Forecast",
          "Monthly Liquidity Forecast",
          "Liquidity Gap",
          "Funding Requirement"
        ]
      },
      {
        "title": "14.3 Liquidity Planning",
        "items": [
          "Minimum Cash Requirement",
          "Liquidity Buffer",
          "Cash Reserve",
          "Short-Term Funding",
          "Excess Cash Allocation"
        ]
      },
      {
        "title": "14.4 Liquidity Analysis",
        "items": [
          "Current Ratio",
          "Quick Ratio",
          "Cash Ratio",
          "Liquidity Coverage",
          "Cash Runway",
          "Liquidity Risk"
        ]
      },
      {
        "title": "14.5 Liquidity Monitoring",
        "items": [
          "Liquidity Threshold",
          "Early Warning",
          "Cash Deficit Alert",
          "Excess Cash Alert"
        ]
      }
    ],
    "merged": [
      "M14",
      "M17",
      "M48"
    ],
    "tab": "treasury",
    "status": "COMPLETE",
    "ui": "CashAndTreasuryVisuals.tsx, TreasuryView.tsx",
    "api": "/api/phase2/liquidity/*, /api/phase2/treasury/*",
    "db": "minimum_cash_rules, liquidity_snapshots, liquidity_alerts, cash_pooling_rules, cash_pooling_executions",
    "test": "phase2Comprehensive",
    "note": "Pemisahan ketat Available vs Restricted vs Undrawn Facility, cash runway & atomic zero-balance sweep.",
    "groupCount": 5,
    "itemCount": 26
  },
  {
    "moduleNumber": 15,
    "code": "MP-15",
    "name": "DEBT MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "15.1 Debt Registry",
        "items": [
          "Loan Master",
          "Lender",
          "Principal Amount",
          "Interest Rate",
          "Currency",
          "Loan Type",
          "Loan Agreement",
          "Facility Limit"
        ]
      },
      {
        "title": "15.2 Debt Transactions",
        "items": [
          "Loan Drawdown",
          "Principal Repayment",
          "Interest Payment",
          "Fees",
          "Refinancing",
          "Debt Restructuring"
        ]
      },
      {
        "title": "15.3 Debt Schedule",
        "items": [
          "Repayment Schedule",
          "Interest Schedule",
          "Maturity Date",
          "Installment",
          "Balloon Payment"
        ]
      },
      {
        "title": "15.4 Debt Monitoring",
        "items": [
          "Outstanding Debt",
          "Debt Maturity",
          "Debt Exposure",
          "Interest Expense",
          "Debt Utilization"
        ]
      },
      {
        "title": "15.5 Debt Analytics",
        "items": [
          "Debt to Equity",
          "Debt Ratio",
          "Interest Coverage",
          "DSCR",
          "Debt Maturity Profile",
          "Debt Service Forecast"
        ]
      }
    ],
    "merged": [
      "M15"
    ],
    "tab": "treasury-ops",
    "status": "COMPLETE",
    "ui": "TreasuryView.tsx, CashAndTreasuryVisuals.tsx",
    "api": "/api/phase2/treasury/credit-facilities, /api/phase2/treasury/loans*",
    "db": "credit_facilities, loans, loan_drawdowns, loan_repayments, loan_schedules, interest_rate_histories",
    "test": "phase2FinancialEngine, phase2Comprehensive",
    "note": "5 metode amortisasi, drawdown bertahap, floating rate reset otomatis, & jadwal jatuh tempo.",
    "groupCount": 5,
    "itemCount": 30
  },
  {
    "moduleNumber": 16,
    "code": "MP-16",
    "name": "BANK RECONCILIATION MANAGEMENT",
    "phaseCode": "P2",
    "phaseLabel": "PHASE 2 — CASH FLOW & TREASURY MANAGEMENT",
    "groups": [
      {
        "title": "16.1 Statement Management",
        "items": [
          "Bank Statement Import",
          "Statement Validation",
          "Statement Mapping",
          "Statement History"
        ]
      },
      {
        "title": "16.2 Reconciliation",
        "items": [
          "Automatic Matching",
          "Manual Matching",
          "Partial Matching",
          "Unmatched Transactions",
          "Duplicate Detection",
          "Reconciliation Adjustment"
        ]
      },
      {
        "title": "16.3 Reconciliation Rules",
        "items": [
          "Amount Matching",
          "Date Matching",
          "Reference Matching",
          "Bank Account Matching",
          "Tolerance Rules"
        ]
      },
      {
        "title": "16.4 Reconciliation Reporting",
        "items": [
          "Reconciliation Status",
          "Unmatched Bank Items",
          "Unmatched Book Items",
          "Reconciliation Difference",
          "Reconciliation History"
        ]
      }
    ],
    "merged": [
      "M16"
    ],
    "tab": "treasury-ops",
    "status": "COMPLETE",
    "ui": "TreasuryView.tsx",
    "api": "/api/phase2/treasury/statements/import, /reconciliations/*, /reconciliation-exceptions",
    "db": "bank_transactions, bank_reconciliations, bank_reconciliation_exceptions",
    "test": "phase2Comprehensive",
    "note": "Impor CSV/XLSX, auto-matching + confidence score, deteksi ambigu, exception workflow & reopen audit.",
    "groupCount": 4,
    "itemCount": 20
  },
  {
    "moduleNumber": 17,
    "code": "MP-17",
    "name": "BUDGET MANAGEMENT",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "17.1 Budget Planning",
        "items": [
          "Annual Budget",
          "Quarterly Budget",
          "Monthly Budget",
          "Department Budget",
          "Entity Budget",
          "Cost Center Budget",
          "Project Budget"
        ]
      },
      {
        "title": "17.2 Budget Structure",
        "items": [
          "Revenue Budget",
          "Operating Expense Budget",
          "Capital Expenditure Budget",
          "Payroll Budget",
          "Treasury Budget",
          "Cash Flow Budget"
        ]
      },
      {
        "title": "17.3 Budget Workflow",
        "items": [
          "Budget Draft",
          "Budget Submission",
          "Budget Review",
          "Budget Approval",
          "Budget Revision",
          "Budget Versioning"
        ]
      },
      {
        "title": "17.4 Budget Control",
        "items": [
          "Budget Allocation",
          "Budget Utilization",
          "Remaining Budget",
          "Budget Commitment",
          "Budget Availability",
          "Budget Threshold"
        ]
      },
      {
        "title": "17.5 Budget Analysis",
        "items": [
          "Budget vs Actual",
          "Budget Variance",
          "Favorable Variance",
          "Unfavorable Variance",
          "Budget Utilization Rate",
          "Department Performance",
          "Cost Center Performance"
        ]
      },
      {
        "title": "17.6 Budget Forecast",
        "items": [
          "Revised Budget",
          "Rolling Budget",
          "Forecast at Completion",
          "Budget Reforecast"
        ]
      }
    ],
    "merged": [
      "M18",
      "M49"
    ],
    "tab": "budget",
    "status": "COMPLETE",
    "ui": "BudgetWcRatiosVisuals.tsx, PlanningAndScenariosView.tsx",
    "api": "/api/phase2/budgeting/*",
    "db": "budgets, budget_versions, budget_allocations, budget_revision_histories, capex_plans, opex_plans, revenue_plans",
    "test": "phase2Comprehensive, visualDashboardAudit",
    "note": "Anggaran berversi multi-dimensi, sync aktual otomatis, CAPEX/OPEX/Revenue CRUD & alert overspending.",
    "groupCount": 6,
    "itemCount": 36
  },
  {
    "moduleNumber": 18,
    "code": "MP-18",
    "name": "WORKING CAPITAL MANAGEMENT",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "18.1 Working Capital Position",
        "items": [
          "Current Assets",
          "Current Liabilities",
          "Net Working Capital",
          "Operating Working Capital",
          "Working Capital Requirement"
        ]
      },
      {
        "title": "18.2 Receivable Analysis",
        "items": [
          "AR Balance",
          "AR Aging",
          "DSO",
          "Collection Efficiency",
          "Customer Concentration"
        ]
      },
      {
        "title": "18.3 Payable Analysis",
        "items": [
          "AP Balance",
          "AP Aging",
          "DPO",
          "Payment Efficiency",
          "Supplier Concentration"
        ]
      },
      {
        "title": "18.4 Inventory Analysis",
        "items": [
          "Inventory Value",
          "Inventory Turnover",
          "DIO",
          "Slow-moving Inventory",
          "Obsolete Inventory",
          "Inventory Days"
        ]
      },
      {
        "title": "18.5 Cash Conversion Cycle",
        "items": [
          "DSO",
          "DIO",
          "DPO",
          "Cash Conversion Cycle",
          "CCC Trend",
          "CCC Optimization"
        ]
      },
      {
        "title": "18.6 Working Capital Forecast",
        "items": [
          "AR Forecast",
          "AP Forecast",
          "Inventory Forecast",
          "Working Capital Requirement Forecast"
        ]
      }
    ],
    "merged": [
      "M20",
      "M50"
    ],
    "tab": "working-capital",
    "status": "COMPLETE",
    "ui": "BudgetWcRatiosVisuals.tsx, WorkingCapitalView.tsx",
    "api": "/api/phase2/wc/overview, /api/phase2/wc/inventory/*",
    "db": "inventory_items, inventory_movements, customer_invoices, vendor_invoices",
    "test": "phase2FinancialEngine, phase2Comprehensive",
    "note": "NWC, DSO, DIO, DPO, Cash Conversion Cycle (CCC) & valuasi persediaan terpadu.",
    "groupCount": 6,
    "itemCount": 31
  },
  {
    "moduleNumber": 19,
    "code": "MP-19",
    "name": "FINANCIAL RATIOS & PERFORMANCE ANALYSIS",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "19.1 Liquidity Ratios",
        "items": [
          "Current Ratio",
          "Quick Ratio",
          "Cash Ratio"
        ]
      },
      {
        "title": "19.2 Solvency Ratios",
        "items": [
          "Debt to Equity",
          "Debt Ratio",
          "Equity Ratio",
          "Interest Coverage",
          "Debt Service Coverage Ratio"
        ]
      },
      {
        "title": "19.3 Profitability Ratios",
        "items": [
          "Gross Profit Margin",
          "Operating Profit Margin",
          "Net Profit Margin",
          "Return on Assets",
          "Return on Equity"
        ]
      },
      {
        "title": "19.4 Efficiency Ratios",
        "items": [
          "Asset Turnover",
          "Inventory Turnover",
          "Receivable Turnover",
          "Payable Turnover"
        ]
      },
      {
        "title": "19.5 Cash Flow Ratios",
        "items": [
          "Operating Cash Flow Ratio",
          "Cash Flow to Debt",
          "Cash Interest Coverage",
          "Cash Flow Margin"
        ]
      },
      {
        "title": "19.6 Ratio Analytics",
        "items": [
          "Ratio Calculation",
          "Ratio Trend",
          "Ratio Comparison",
          "Ratio Benchmark",
          "Financial Health Score",
          "Financial Performance Monitoring"
        ]
      }
    ],
    "merged": [
      "M21",
      "M51"
    ],
    "tab": "financial-ratios",
    "status": "COMPLETE",
    "ui": "BudgetWcRatiosVisuals.tsx",
    "api": "/api/phase3/ratios/comprehensive, /api/phase3/governance/formulas",
    "db": "coa_statement_mappings, calculation_definitions, calculation_versions",
    "test": "phase3Phase4Complete, moduleInventoryAudit",
    "note": "16 rasio keuangan teraudit + 34 formula registry terversi dengan penanganan N/A untuk pembagian nol.",
    "groupCount": 6,
    "itemCount": 27
  },
  {
    "moduleNumber": 20,
    "code": "MP-20",
    "name": "FINANCIAL FORECAST ENGINE",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "20.1 Forecast Engine",
        "items": [
          "Cash Forecast",
          "Revenue Forecast",
          "Expense Forecast",
          "Profit Forecast",
          "Balance Sheet Forecast",
          "Working Capital Forecast",
          "Debt Forecast",
          "Liquidity Forecast"
        ]
      },
      {
        "title": "20.2 Forecast Methods",
        "items": [
          "Historical Trend",
          "Moving Average",
          "Weighted Moving Average",
          "Exponential Smoothing",
          "Regression",
          "Driver-Based Forecast",
          "Rule-Based Forecast",
          "Scenario-Based Forecast"
        ]
      },
      {
        "title": "20.3 Forecast Configuration",
        "items": [
          "Forecast Horizon",
          "Forecast Frequency",
          "Forecast Variables",
          "Forecast Drivers",
          "Forecast Assumptions",
          "Model Version",
          "Manual Adjustment"
        ]
      },
      {
        "title": "20.4 Forecast Validation",
        "items": [
          "Forecast vs Actual",
          "Forecast Error",
          "MAE",
          "RMSE",
          "MAPE",
          "Bias",
          "Forecast Accuracy"
        ]
      },
      {
        "title": "20.5 Forecast Governance",
        "items": [
          "Forecast Approval",
          "Forecast Versioning",
          "Forecast Snapshot",
          "Forecast Audit Trail",
          "Forecast Recalculation"
        ]
      }
    ],
    "merged": [
      "M22",
      "M52"
    ],
    "tab": "forecast",
    "status": "COMPLETE",
    "ui": "ForecastScenarioStressVisuals.tsx, PlanningAndScenariosView.tsx",
    "api": "/api/phase2/forecasting/generate",
    "db": "forecast_models, forecast_versions, forecast_periods",
    "test": "phase3Phase4Complete, financialEngine",
    "note": "9 metode proyeksi deterministik & statistik plus metrik validasi MAE, RMSE, MAPE, WAPE & versi.",
    "groupCount": 5,
    "itemCount": 35
  },
  {
    "moduleNumber": 21,
    "code": "MP-21",
    "name": "SCENARIO MANAGEMENT ENGINE",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "21.1 Scenario Types",
        "items": [
          "Base Scenario",
          "Optimistic Scenario",
          "Pessimistic Scenario",
          "Management Scenario",
          "Custom Scenario",
          "Stress Scenario"
        ]
      },
      {
        "title": "21.2 Scenario Variables",
        "items": [
          "Revenue Growth",
          "Sales Volume",
          "Selling Price",
          "Operating Cost",
          "Payroll Cost",
          "Collection Period",
          "Payment Period",
          "Inventory Level",
          "Exchange Rate",
          "Interest Rate",
          "Commodity Price",
          "Inflation"
        ]
      },
      {
        "title": "21.3 Scenario Operations",
        "items": [
          "Create Scenario",
          "Edit Scenario",
          "Clone Scenario",
          "Delete Scenario",
          "Recalculate Scenario",
          "Compare Scenario",
          "Save Scenario",
          "Export Scenario"
        ]
      },
      {
        "title": "21.4 Scenario Results",
        "items": [
          "Cash Flow Impact",
          "Liquidity Impact",
          "Profit Impact",
          "Working Capital Impact",
          "Debt Impact",
          "Budget Impact",
          "Financial Risk Impact"
        ]
      }
    ],
    "merged": [
      "M23",
      "M53"
    ],
    "tab": "scenarios",
    "status": "COMPLETE",
    "ui": "ForecastScenarioStressVisuals.tsx, PlanningAndScenariosView.tsx",
    "api": "/api/phase2/scenarios/*, /api/phase3/scenarios/compare",
    "db": "scenarios, scenario_assumptions, scenario_runs, scenario_comparisons",
    "test": "phase3Phase4Complete, visualDashboardAudit",
    "note": "Base/Optimistic/Pessimistic/Custom/Stress, clone, recalculate, & perbandingan multi-skenario.",
    "groupCount": 4,
    "itemCount": 33
  },
  {
    "moduleNumber": 22,
    "code": "MP-22",
    "name": "FINANCIAL STRESS TESTING",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "22.1 Stress Test Configuration",
        "items": [
          "Revenue Shock",
          "Cost Shock",
          "Collection Delay",
          "Payment Acceleration",
          "FX Shock",
          "Interest Rate Shock",
          "Commodity Price Shock",
          "Inflation Shock",
          "Combined Shock"
        ]
      },
      {
        "title": "22.2 Stress Test Analysis",
        "items": [
          "Liquidity Stress",
          "Cash Flow Stress",
          "Debt Service Stress",
          "Working Capital Stress",
          "Profitability Stress",
          "Solvency Stress"
        ]
      },
      {
        "title": "22.3 Stress Test Results",
        "items": [
          "Baseline Result",
          "Stressed Result",
          "Variance",
          "Liquidity Gap",
          "Cash Runway",
          "Financial Impact",
          "Recovery Requirement"
        ]
      },
      {
        "title": "22.4 Stress Test Governance",
        "items": [
          "Assumption Approval",
          "Stress Test Version",
          "Test History",
          "Result Comparison",
          "Audit Trail"
        ]
      }
    ],
    "merged": [
      "M24",
      "M54"
    ],
    "tab": "stress-testing",
    "status": "COMPLETE",
    "ui": "ForecastScenarioStressVisuals.tsx, RiskManagementView.tsx",
    "api": "/api/phase3/stress-tests, /api/phase3/stress-tests/run",
    "db": "stress_test_runs",
    "test": "phase3Phase4Complete",
    "note": "12 tipe shock (revenue, cost, AR delay, AP accel, FX, IR, komoditas, inflasi & kombinasi).",
    "groupCount": 4,
    "itemCount": 27
  },
  {
    "moduleNumber": 23,
    "code": "MP-23",
    "name": "EXECUTIVE DASHBOARD & FINANCIAL PERFORMANCE",
    "phaseCode": "P3",
    "phaseLabel": "PHASE 3 — FINANCIAL INTELLIGENCE",
    "groups": [
      {
        "title": "23.1 Executive Overview",
        "items": [
          "Total Cash Position",
          "Available Cash",
          "Total Inflow",
          "Total Outflow",
          "Net Cash Flow",
          "Liquidity Ratio",
          "Working Capital",
          "Budget Utilization",
          "Forecast Closing Cash",
          "Total Debt",
          "Financial Risk Score",
          "Cash Runway"
        ]
      },
      {
        "title": "23.2 Financial Performance",
        "items": [
          "Revenue Performance",
          "Expense Performance",
          "Profitability",
          "Cash Flow Performance",
          "Budget Performance",
          "Liquidity Performance"
        ]
      },
      {
        "title": "23.3 Group Performance",
        "items": [
          "Group Cash Position",
          "Company Comparison",
          "Entity Performance",
          "Branch Performance",
          "Department Performance",
          "Consolidated Performance"
        ]
      },
      {
        "title": "23.4 Executive Insights",
        "items": [
          "Significant Cash Movement",
          "Liquidity Deterioration",
          "Budget Deviation",
          "Forecast Deviation",
          "Debt Maturity Warning",
          "Working Capital Warning",
          "Financial Risk Alert"
        ]
      }
    ],
    "merged": [
      "M19",
      "M45"
    ],
    "tab": "executive",
    "status": "COMPLETE",
    "ui": "ExecutiveOverviewVisual.tsx, ExecutiveDashboardView.tsx",
    "api": "/api/analytics/overview, /api/phase3/executive/integrated-overview, /api/dashboard/visual-bundle",
    "db": "cash_transactions, bank_accounts, budgets, loans, ar_ap_items",
    "test": "visualDashboardAudit, phase3Phase4Complete",
    "note": "12 KPI eksekutif, 11+ chart interaktif ECharts, cross-filtering, drill-down & personalisasi widget.",
    "groupCount": 4,
    "itemCount": 31
  },
  {
    "moduleNumber": 24,
    "code": "MP-24",
    "name": "MACROECONOMIC DATA MANAGEMENT",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "24.1 Macro Data Sources",
        "items": [
          "Central Bank Data",
          "Government Data",
          "Statistics Agencies",
          "International Institutions",
          "Financial Market Data",
          "Commodity Market Data",
          "Licensed Data Providers"
        ]
      },
      {
        "title": "24.2 Macro Indicators",
        "items": [
          "GDP Growth",
          "Inflation",
          "Interest Rate",
          "Exchange Rate",
          "Unemployment",
          "Trade Balance",
          "Industrial Production",
          "Consumer Confidence",
          "Purchasing Managers' Index",
          "Government Bond Yield"
        ]
      },
      {
        "title": "24.3 Macro Data Processing",
        "items": [
          "Data Ingestion",
          "Data Normalization",
          "Data Validation",
          "Historical Data",
          "Data Versioning",
          "Data Source Tracking",
          "Update Monitoring"
        ]
      },
      {
        "title": "24.4 Macro Data Governance",
        "items": [
          "Source Reliability",
          "Publication Date",
          "Observation Date",
          "Last Updated",
          "Data Quality",
          "Data Completeness"
        ]
      }
    ],
    "merged": [
      "M25",
      "M55"
    ],
    "tab": "macro-intelligence",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, MacroAndAiView.tsx",
    "api": "/api/macro/dashboard, /api/macro/sync-official",
    "db": "macro_intelligence_items, macro_observations, macro_observation_revisions",
    "test": "phase3Phase4Complete",
    "note": "Integrasi World Bank API resmi, histori revisi observasi & penandaan data kedaluwarsa.",
    "groupCount": 4,
    "itemCount": 30
  },
  {
    "moduleNumber": 25,
    "code": "MP-25",
    "name": "EXCHANGE RATE & FX INTELLIGENCE",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "25.1 FX Data",
        "items": [
          "Currency Pair",
          "Spot Rate",
          "Historical Rate",
          "Average Rate",
          "Closing Rate",
          "Forecast Rate",
          "FX Source"
        ]
      },
      {
        "title": "25.2 FX Exposure",
        "items": [
          "Foreign Currency Cash",
          "Foreign Currency Receivable",
          "Foreign Currency Payable",
          "Foreign Currency Debt",
          "Net FX Exposure"
        ]
      },
      {
        "title": "25.3 FX Risk Analysis",
        "items": [
          "Exchange Rate Sensitivity",
          "Currency Risk",
          "FX Gain/Loss Exposure",
          "FX Shock Simulation",
          "FX Scenario Analysis"
        ]
      },
      {
        "title": "25.4 FX Monitoring",
        "items": [
          "FX Trend",
          "FX Threshold",
          "Currency Alert",
          "FX Forecast Deviation"
        ]
      }
    ],
    "merged": [
      "M25",
      "M59"
    ],
    "tab": "macro-intelligence",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, TreasuryView.tsx",
    "api": "/api/macro/sync-fx-frankfurter, /api/phase2/treasury/fx",
    "db": "exchange_rates, fx_exposures",
    "test": "phase3Phase4Complete, phase2Comprehensive",
    "note": "Sinkronisasi kurs live Frankfurter/ECB, eksposur FX bersih, hedge ratio & simulasi shock kurs.",
    "groupCount": 4,
    "itemCount": 21
  },
  {
    "moduleNumber": 26,
    "code": "MP-26",
    "name": "INTEREST RATE & MONETARY INTELLIGENCE",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "26.1 Interest Rate Data",
        "items": [
          "Policy Rate",
          "Deposit Rate",
          "Lending Rate",
          "Market Interest Rate",
          "Bond Yield",
          "Reference Rate"
        ]
      },
      {
        "title": "26.2 Interest Exposure",
        "items": [
          "Floating Rate Debt",
          "Fixed Rate Debt",
          "Interest Expense",
          "Refinancing Exposure",
          "Interest Reset Schedule"
        ]
      },
      {
        "title": "26.3 Interest Sensitivity",
        "items": [
          "Rate Shock",
          "Interest Expense Impact",
          "Debt Service Impact",
          "Liquidity Impact",
          "Scenario Comparison"
        ]
      }
    ],
    "merged": [
      "M25",
      "M15"
    ],
    "tab": "macro-intelligence",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, TreasuryView.tsx",
    "api": "/api/macro/dashboard, /api/phase2/treasury/loans/:id/rate-reset",
    "db": "macro_observations, interest_rate_histories, loans",
    "test": "phase2Comprehensive, phase3Phase4Complete",
    "note": "Pemantauan suku bunga, pemisahan utang fixed vs floating & sensitivitas beban bunga.",
    "groupCount": 3,
    "itemCount": 16
  },
  {
    "moduleNumber": 27,
    "code": "MP-27",
    "name": "INFLATION & ECONOMIC INTELLIGENCE",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "27.1 Inflation Indicators",
        "items": [
          "Consumer Price Index",
          "Producer Price Index",
          "Core Inflation",
          "Food Inflation",
          "Energy Inflation"
        ]
      },
      {
        "title": "27.2 Economic Indicators",
        "items": [
          "Economic Growth",
          "Industrial Activity",
          "Consumer Demand",
          "Trade Activity",
          "Labor Market"
        ]
      },
      {
        "title": "27.3 Financial Impact",
        "items": [
          "Operating Cost Impact",
          "Procurement Cost Impact",
          "Payroll Impact",
          "Revenue Impact",
          "Margin Impact",
          "Cash Flow Impact"
        ]
      }
    ],
    "merged": [
      "M25"
    ],
    "tab": "macro-intelligence",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, MacroAndAiView.tsx",
    "api": "/api/macro/dashboard, /api/phase3/sensitivity/analyses",
    "db": "macro_observations, sensitivity_analyses",
    "test": "phase3Phase4Complete",
    "note": "Indikator inflasi & ekonomi makro terhubung ke estimator dampak biaya operasional & margin.",
    "groupCount": 3,
    "itemCount": 16
  },
  {
    "moduleNumber": 28,
    "code": "MP-28",
    "name": "NEWS AGGREGATION & INTELLIGENCE",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "28.1 News Sources",
        "items": [
          "Official Government News",
          "Central Bank Announcements",
          "Economic News",
          "Industry News",
          "Financial Market News",
          "Commodity News",
          "Regulatory Announcements"
        ]
      },
      {
        "title": "28.2 News Processing",
        "items": [
          "News Aggregation",
          "Duplicate Detection",
          "News Classification",
          "Entity Recognition",
          "Keyword Extraction",
          "Sentiment Analysis",
          "Event Detection",
          "Source Attribution"
        ]
      },
      {
        "title": "28.3 News Classification",
        "items": [
          "Macroeconomic",
          "Monetary Policy",
          "Fiscal Policy",
          "Regulatory",
          "Exchange Rate",
          "Interest Rate",
          "Commodity",
          "Geopolitical",
          "Industry",
          "Supply Chain"
        ]
      },
      {
        "title": "28.4 News Monitoring",
        "items": [
          "Breaking News",
          "Important Events",
          "Relevant News",
          "News Timeline",
          "Source Reliability",
          "Publication Timestamp"
        ]
      }
    ],
    "merged": [
      "M27"
    ],
    "tab": "macro-ai",
    "status": "COMPLETE",
    "ui": "MacroAndAiView.tsx, MacroIndustryCommodityVisuals.tsx",
    "api": "/api/macro/dashboard, /api/macro/sync-official",
    "db": "macro_news",
    "test": "phase3Phase4Complete",
    "note": "Agregasi berita ANTARA RSS, deduplikasi, klasifikasi 12 topik, sentimen & atribusi sumber.",
    "groupCount": 4,
    "itemCount": 31
  },
  {
    "moduleNumber": 29,
    "code": "MP-29",
    "name": "MACRO IMPACT SCORING ENGINE",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "29.1 Impact Assessment",
        "items": [
          "Business Exposure",
          "Event Probability",
          "Impact Severity",
          "Urgency",
          "Duration",
          "Industry Relevance"
        ]
      },
      {
        "title": "29.2 Scoring Model",
        "items": [
          "Exposure: 25%",
          "Probability: 20%",
          "Severity: 20%",
          "Urgency: 10%",
          "Duration: 10%",
          "Industry Relevance: 15%"
        ]
      },
      {
        "title": "29.3 Impact Classification",
        "items": [
          "Very Low",
          "Low",
          "Moderate",
          "High",
          "Critical"
        ]
      },
      {
        "title": "29.4 Impact Dimensions",
        "items": [
          "Revenue Impact",
          "Cost Impact",
          "Cash Flow Impact",
          "Liquidity Impact",
          "FX Impact",
          "Interest Expense Impact",
          "Commodity Cost Impact",
          "Working Capital Impact"
        ]
      },
      {
        "title": "29.5 Impact Governance",
        "items": [
          "Impact Explanation",
          "Scoring Evidence",
          "Source Attribution",
          "Analyst Review",
          "Manual Override",
          "Review History",
          "Confidence Level"
        ]
      }
    ],
    "merged": [
      "M28"
    ],
    "tab": "macro-intelligence",
    "status": "COMPLETE",
    "ui": "MacroAndAiView.tsx, EnterpriseSharedModulesView.tsx",
    "api": "/api/macro/assessments/:id/override, /api/enterprise/preferences",
    "db": "macro_impact_assessments, system_preferences",
    "test": "phase3Phase4Complete, masterModulesAndDashboards",
    "note": "Model bobot 6 faktor (25/20/20/10/10/15 = 100%) dapat dikonfigurasi + override manual teraudit.",
    "groupCount": 5,
    "itemCount": 32
  },
  {
    "moduleNumber": 30,
    "code": "MP-30",
    "name": "INDUSTRY INTELLIGENCE MANAGEMENT",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "30.1 Industry Classification",
        "items": [
          "Manufacturing",
          "Trading",
          "Distribution",
          "Retail",
          "Construction",
          "Property",
          "Mining",
          "Plantation",
          "Agriculture",
          "Logistics",
          "Healthcare",
          "Hospitality",
          "Energy",
          "Services"
        ]
      },
      {
        "title": "30.2 Industry KPI Templates",
        "items": [
          "Manufacturing: Raw Material Cost",
          "Manufacturing: Production Cost",
          "Manufacturing: Inventory Value",
          "Manufacturing: Working Capital",
          "Manufacturing: Production Volume",
          "Manufacturing: Operating Margin",
          "Trading: Inventory Turnover",
          "Trading: Supplier Exposure",
          "Trading: Customer Receivables",
          "Trading: Gross Margin",
          "Trading: Cash Conversion Cycle",
          "Distribution: Inventory Movement",
          "Distribution: Distribution Cost",
          "Distribution: Logistics Cost",
          "Distribution: Customer Collection",
          "Distribution: Supplier Payment",
          "Retail: Sales Performance",
          "Retail: Store Performance",
          "Retail: Inventory Turnover",
          "Retail: Gross Margin",
          "Retail: Operating Expense",
          "Construction: Project Cash Flow",
          "Construction: Contract Value",
          "Construction: Project Cost",
          "Construction: Progress Billing",
          "Construction: Retention Receivable",
          "Construction: Project Working Capital",
          "Property: Project Sales",
          "Property: Construction Cost",
          "Property: Inventory Property",
          "Property: Customer Collection",
          "Property: Project Cash Flow",
          "Mining: Commodity Price",
          "Mining: Production Volume",
          "Mining: Operating Cost",
          "Mining: Capital Expenditure",
          "Mining: FX Exposure",
          "Mining: Cash Cost",
          "Plantation: Commodity Price",
          "Plantation: Production Volume",
          "Plantation: Harvest Cost",
          "Plantation: Operating Cost",
          "Plantation: Weather Exposure jika tersedia",
          "Agriculture: Commodity Price",
          "Agriculture: Production Yield",
          "Agriculture: Input Cost",
          "Agriculture: Seasonal Cash Flow",
          "Agriculture: Inventory Exposure",
          "Logistics: Fuel Cost",
          "Logistics: Fleet Utilization",
          "Logistics: Operating Cost",
          "Logistics: Receivable Days",
          "Logistics: Working Capital",
          "Healthcare: Patient Revenue",
          "Healthcare: Receivable Collection",
          "Healthcare: Operating Cost",
          "Healthcare: Medical Inventory",
          "Healthcare: Cash Flow",
          "Hospitality: Occupancy",
          "Hospitality: Revenue",
          "Hospitality: Operating Cost",
          "Hospitality: Seasonal Cash Flow",
          "Hospitality: Working Capital",
          "Energy: Energy Price",
          "Energy: Production Volume",
          "Energy: Operating Cost",
          "Energy: Capital Expenditure",
          "Energy: Commodity Exposure",
          "Services: Revenue per Contract",
          "Services: Payroll Cost",
          "Services: Operating Margin",
          "Services: Receivable Collection",
          "Services: Project Cash Flow"
        ]
      },
      {
        "title": "30.3 Industry Template Management",
        "items": [
          "Template Creation",
          "Template Editing",
          "Industry KPI Mapping",
          "Industry Ratio Mapping",
          "Industry Assumptions",
          "Industry Benchmark Source",
          "Template Versioning"
        ]
      }
    ],
    "merged": [
      "M29",
      "M30",
      "M56"
    ],
    "tab": "industry-intelligence",
    "status": "COMPLETE",
    "ui": "IndustryTemplatesView.tsx, MacroIndustryCommodityVisuals.tsx",
    "api": "/api/phase2/industries/*",
    "db": "industries, industry_templates, industry_kpi_definitions, company_industry_assignments",
    "test": "phase3Phase4Complete",
    "note": "19 template sektor (mencakup seluruh 14 sektor prompt), KPI, driver & profil perusahaan.",
    "groupCount": 3,
    "itemCount": 94
  },
  {
    "moduleNumber": 31,
    "code": "MP-31",
    "name": "COMMODITY PRICE & EXPOSURE MANAGEMENT",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "31.1 Commodity Data",
        "items": [
          "Commodity Master",
          "Commodity Price",
          "Historical Price",
          "Reference Market",
          "Price Currency",
          "Measurement Unit"
        ]
      },
      {
        "title": "31.2 Commodity Categories",
        "items": [
          "Energy",
          "Metals",
          "Agriculture",
          "Plantation",
          "Industrial Materials"
        ]
      },
      {
        "title": "31.3 Commodity Exposure",
        "items": [
          "Purchase Exposure",
          "Sales Exposure",
          "Inventory Exposure",
          "Contract Exposure",
          "Hedged Exposure",
          "Unhedged Exposure",
          "Net Exposure"
        ]
      },
      {
        "title": "31.4 Commodity Risk",
        "items": [
          "Price Volatility",
          "Price Sensitivity",
          "Price Shock",
          "Exposure Concentration",
          "Commodity Correlation"
        ]
      },
      {
        "title": "31.5 Commodity Forecast",
        "items": [
          "Commodity Price Trend",
          "Price Assumptions",
          "Forecast Scenario",
          "Price Impact"
        ]
      }
    ],
    "merged": [
      "M31",
      "M57"
    ],
    "tab": "commodity-exposure",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, RiskManagementView.tsx",
    "api": "/api/phase3/commodities/*",
    "db": "commodity_master, commodity_prices, commodity_exposures",
    "test": "phase3Phase4Complete",
    "note": "Pemisahan lapisan eksposur fisik/kontrak/forecast/hedge tanpa double counting & treemap.",
    "groupCount": 5,
    "itemCount": 27
  },
  {
    "moduleNumber": 32,
    "code": "MP-32",
    "name": "FINANCIAL SENSITIVITY & EXPOSURE ANALYSIS",
    "phaseCode": "P4",
    "phaseLabel": "PHASE 4 — MACRO & INDUSTRY INTELLIGENCE",
    "groups": [
      {
        "title": "32.1 Sensitivity Variables",
        "items": [
          "Foreign Exchange",
          "Interest Rate",
          "Inflation",
          "Commodity Price",
          "Revenue",
          "Sales Volume",
          "Operating Cost",
          "Collection Period",
          "Payment Period"
        ]
      },
      {
        "title": "32.2 Sensitivity Analysis",
        "items": [
          "One-Variable Sensitivity",
          "Multi-Variable Sensitivity",
          "Scenario Sensitivity",
          "Break-Even Analysis",
          "Margin Sensitivity",
          "Cash Flow Sensitivity",
          "Liquidity Sensitivity"
        ]
      },
      {
        "title": "32.3 Sensitivity Results",
        "items": [
          "Baseline",
          "Upside",
          "Downside",
          "Variance",
          "Financial Impact",
          "Risk Exposure",
          "Sensitivity Ranking"
        ]
      },
      {
        "title": "32.4 Analytical Visualization",
        "items": [
          "Tornado Chart",
          "Sensitivity Matrix",
          "Heatmap",
          "Waterfall",
          "Scenario Comparison",
          "Exposure Breakdown"
        ]
      }
    ],
    "merged": [
      "M32",
      "M58"
    ],
    "tab": "sensitivity",
    "status": "COMPLETE",
    "ui": "MacroIndustryCommodityVisuals.tsx, PlanningAndScenariosView.tsx",
    "api": "/api/phase3/sensitivity/analyses, /api/phase3/integration/apply-macro-drivers",
    "db": "sensitivity_analyses",
    "test": "phase3Phase4Complete",
    "note": "Analisis sensitivitas 4-domain berlabel ESTIMATE_ONLY dengan Tornado Chart, Matrix & Waterfall.",
    "groupCount": 4,
    "itemCount": 29
  },
  {
    "moduleNumber": 33,
    "code": "MP-33",
    "name": "GEMINI FINANCIAL ANALYST",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "33.1 AI Financial Assistant",
        "items": [
          "Financial Question Answering",
          "Cash Flow Analysis",
          "Treasury Analysis",
          "Budget Analysis",
          "Working Capital Analysis",
          "Liquidity Analysis",
          "Debt Analysis",
          "Financial Ratio Interpretation"
        ]
      },
      {
        "title": "33.2 AI Data Analysis",
        "items": [
          "Financial Data Summarization",
          "Trend Explanation",
          "Variance Explanation",
          "Anomaly Identification",
          "Pattern Detection",
          "Risk Explanation"
        ]
      },
      {
        "title": "33.3 AI Context",
        "items": [
          "Organization Context",
          "Entity Context",
          "Reporting Period",
          "Currency Context",
          "User Permission Context",
          "Financial Data Context"
        ]
      },
      {
        "title": "33.4 AI Governance",
        "items": [
          "Source References",
          "Calculation References",
          "Confidence and Limitations",
          "Human Review",
          "AI Activity Log",
          "Sensitive Data Protection"
        ]
      }
    ],
    "merged": [
      "M33"
    ],
    "tab": "ai-intelligence",
    "status": "PARTIAL",
    "ui": "EnterpriseExtendedVisuals.tsx, MacroAndAiView.tsx",
    "api": "/api/ai/status, /api/ai/analyze, /api/ai/history",
    "db": "ai_analysis_logs, ai_action_items",
    "test": "phase4And6Complete",
    "note": "Integrasi Google Gemini grounded Zod schema & proteksi read-only siap; panggilan live membutuhkan GEMINI_API_KEY.",
    "groupCount": 4,
    "itemCount": 26
  },
  {
    "moduleNumber": 34,
    "code": "MP-34",
    "name": "AI VARIANCE EXPLANATION",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "34.1 Variance Detection",
        "items": [
          "Budget Variance",
          "Actual vs Forecast",
          "Cash Flow Variance",
          "Revenue Variance",
          "Expense Variance",
          "Working Capital Variance"
        ]
      },
      {
        "title": "34.2 AI Explanation",
        "items": [
          "Root Cause Hypothesis",
          "Significant Contributors",
          "Trend Explanation",
          "Period Comparison",
          "Entity Comparison",
          "Department Comparison"
        ]
      },
      {
        "title": "34.3 Explanation Governance",
        "items": [
          "Evidence",
          "Source Data",
          "Calculation Reference",
          "Human Verification",
          "Explanation History"
        ]
      }
    ],
    "merged": [
      "M34"
    ],
    "tab": "ai-intelligence",
    "status": "COMPLETE",
    "ui": "EnterpriseExtendedVisuals.tsx, MacroAndAiView.tsx",
    "api": "/api/ai/analyze, /api/dashboard/extended-visuals",
    "db": "ai_analysis_logs, budgets, forecast_periods",
    "test": "phase4And6Complete, masterModulesAndDashboards",
    "note": "Deteksi varians budget/forecast/arus kas otomatis dengan bukti data sumber & verifikasi manusia.",
    "groupCount": 3,
    "itemCount": 17
  },
  {
    "moduleNumber": 35,
    "code": "MP-35",
    "name": "FINANCIAL RECOMMENDATION ENGINE",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "35.1 Recommendation Categories",
        "items": [
          "Cash Optimization",
          "Liquidity Improvement",
          "Collection Improvement",
          "Payment Optimization",
          "Working Capital Optimization",
          "Debt Management",
          "Budget Control",
          "FX Risk Mitigation",
          "Cost Efficiency"
        ]
      },
      {
        "title": "35.2 Recommendation Evaluation",
        "items": [
          "Financial Impact",
          "Implementation Cost",
          "Urgency",
          "Feasibility",
          "Risk",
          "Expected Benefit"
        ]
      },
      {
        "title": "35.3 Recommendation Workflow",
        "items": [
          "AI Recommendation",
          "Human Review",
          "Management Approval",
          "Action Assignment",
          "Implementation Tracking",
          "Outcome Measurement"
        ]
      }
    ],
    "merged": [
      "M35"
    ],
    "tab": "ai-intelligence",
    "status": "COMPLETE",
    "ui": "EnterpriseExtendedVisuals.tsx, MacroAndAiView.tsx",
    "api": "/api/ai/action-items, /api/ai/review, /api/ai/feedback",
    "db": "ai_action_items, ai_analysis_logs",
    "test": "phase4And6Complete",
    "note": "Rekomendasi berbasis prioritas, review manusia, persetujuan manajemen & pelacakan implementasi.",
    "groupCount": 3,
    "itemCount": 21
  },
  {
    "moduleNumber": 36,
    "code": "MP-36",
    "name": "EARLY WARNING SYSTEM",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "36.1 Financial Warning",
        "items": [
          "Low Cash Balance",
          "Liquidity Shortfall",
          "Cash Flow Deficit",
          "Overdue Receivable",
          "Overdue Payable",
          "Debt Maturity",
          "Budget Overrun",
          "Working Capital Deterioration"
        ]
      },
      {
        "title": "36.2 Macro Warning",
        "items": [
          "FX Volatility",
          "Interest Rate Change",
          "Inflation Shock",
          "Commodity Price Shock",
          "Regulatory Event",
          "Industry Risk"
        ]
      },
      {
        "title": "36.3 Alert Management",
        "items": [
          "Alert Rules",
          "Alert Threshold",
          "Alert Severity",
          "Alert Recipient",
          "Alert Status",
          "Alert Acknowledgement",
          "Escalation"
        ]
      },
      {
        "title": "36.4 Alert History",
        "items": [
          "Triggered Alerts",
          "Resolved Alerts",
          "False Positive Review",
          "Alert Performance"
        ]
      }
    ],
    "merged": [
      "M36"
    ],
    "tab": "risk",
    "status": "COMPLETE",
    "ui": "RiskManagementView.tsx, EnterpriseExtendedVisuals.tsx",
    "api": "/api/phase3/ews/*",
    "db": "early_warning_rules, early_warning_alerts",
    "test": "phase3IntegrationSecurityE2E",
    "note": "Aturan ambang batas keuangan & makro, cooldown, acknowledgement & histori peringatan dini.",
    "groupCount": 4,
    "itemCount": 25
  },
  {
    "moduleNumber": 37,
    "code": "MP-37",
    "name": "AUTOMATED REPORTING",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "37.1 Report Generation",
        "items": [
          "Daily Treasury Report",
          "Weekly Cash Report",
          "Monthly Cash Flow Report",
          "Budget Report",
          "Liquidity Report",
          "Debt Report",
          "Working Capital Report",
          "Financial Performance Report",
          "Macro Intelligence Report",
          "Executive Report"
        ]
      },
      {
        "title": "37.2 Report Scheduling",
        "items": [
          "Daily",
          "Weekly",
          "Monthly",
          "Quarterly",
          "Annual",
          "Custom Schedule"
        ]
      },
      {
        "title": "37.3 Report Output",
        "items": [
          "PDF",
          "Excel",
          "CSV",
          "Dashboard Snapshot"
        ]
      },
      {
        "title": "37.4 Report Governance",
        "items": [
          "Report Template",
          "Report Version",
          "Report Approval",
          "Report Distribution",
          "Report History"
        ]
      }
    ],
    "merged": [
      "M37"
    ],
    "tab": "enterprise-hub",
    "status": "COMPLETE",
    "ui": "ReportsCenterView.tsx, EnterpriseSharedModulesView.tsx",
    "api": "/api/phase2/reports/export?format=pdf|xlsx|csv, /api/enterprise/scheduled-reports*",
    "db": "report_definitions, saved_report_filters, scheduled_reports, scheduled_report_runs",
    "test": "phase3IntegrationSecurityE2E, masterModulesAndDashboards",
    "note": "30 laporan kanonis, ekspor PDF 1.4/XLSX/CSV server-side, penjadwalan berkala & riwayat checksum SHA-256.",
    "groupCount": 4,
    "itemCount": 25
  },
  {
    "moduleNumber": 38,
    "code": "MP-38",
    "name": "NOTIFICATION & AUTOMATION",
    "phaseCode": "P5",
    "phaseLabel": "PHASE 5 — AI & AUTOMATION",
    "groups": [
      {
        "title": "38.1 Notification Channels",
        "items": [
          "In-App Notification",
          "Email Notification",
          "Push Notification jika didukung",
          "Webhook Integration"
        ]
      },
      {
        "title": "38.2 Notification Types",
        "items": [
          "Approval Request",
          "Approval Result",
          "Cash Warning",
          "Liquidity Alert",
          "Payment Reminder",
          "Collection Reminder",
          "Debt Maturity Reminder",
          "Forecast Deviation",
          "Macro Risk Alert"
        ]
      },
      {
        "title": "38.3 Automation Rules",
        "items": [
          "Trigger Conditions",
          "Scheduled Jobs",
          "Threshold-Based Actions",
          "Notification Routing",
          "Escalation Rules",
          "Job Monitoring"
        ]
      },
      {
        "title": "38.4 Automation Governance",
        "items": [
          "Automation Log",
          "Execution Status",
          "Retry Management",
          "Failure Alert",
          "Manual Override"
        ]
      }
    ],
    "merged": [
      "M38",
      "M64"
    ],
    "tab": "enterprise-hub",
    "status": "PARTIAL",
    "ui": "EnterpriseSharedModulesView.tsx, App.tsx (Notifikasi)",
    "api": "/api/enterprise/automation-rules*, /api/dashboard/visual-bundle",
    "db": "notification_automation_rules, audit_logs",
    "test": "masterModulesAndDashboards",
    "note": "Aturan routing In-App/Email/Webhook (SSRF-guarded) & dry-run aktif; pengiriman SMTP keluar menunggu SMTP_HOST.",
    "groupCount": 4,
    "itemCount": 24
  },
  {
    "moduleNumber": 39,
    "code": "MP-39",
    "name": "SECURITY MANAGEMENT",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "39.1 Application Security",
        "items": [
          "Secure Authentication",
          "Session Security",
          "Authorization",
          "Input Validation",
          "Output Encoding",
          "Rate Limiting",
          "API Protection",
          "Secret Management"
        ]
      },
      {
        "title": "39.2 Database Security",
        "items": [
          "Row Level Security",
          "Table Permissions",
          "Database Roles",
          "Function Permissions",
          "Secure Views",
          "Storage Policies"
        ]
      },
      {
        "title": "39.3 Security Monitoring",
        "items": [
          "Unauthorized Access",
          "Suspicious Login",
          "Failed Authentication",
          "Permission Changes",
          "Sensitive Data Access"
        ]
      },
      {
        "title": "39.4 Security Testing",
        "items": [
          "Authentication Testing",
          "Authorization Testing",
          "RLS Testing",
          "API Security Testing",
          "Input Validation Testing",
          "Dependency Security Testing"
        ]
      }
    ],
    "merged": [
      "M40"
    ],
    "tab": "governance",
    "status": "COMPLETE",
    "ui": "GovernanceView.tsx, UwsaeDashboardView.tsx",
    "api": "/api/auth/*, /api/uwsae/*",
    "db": "users, user_sessions, audit_logs",
    "test": "apiSecurityIntegration, phase4And6Complete, uwsaeAuditEngine",
    "note": "Scrypt, AES-256-GCM, CORS pairing, Zod, SSRF guard, rate limiter Redis/in-memory & security headers.",
    "groupCount": 4,
    "itemCount": 25
  },
  {
    "moduleNumber": 40,
    "code": "MP-40",
    "name": "RLS & DATA GOVERNANCE",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "40.1 Multi-Tenant Isolation",
        "items": [
          "Group Isolation",
          "Company Isolation",
          "Entity Isolation",
          "User Data Scope",
          "Organization Data Scope"
        ]
      },
      {
        "title": "40.2 RLS Policies",
        "items": [
          "Select Policies",
          "Insert Policies",
          "Update Policies",
          "Delete Policies",
          "Approval Policies",
          "Export Policies"
        ]
      },
      {
        "title": "40.3 Data Governance",
        "items": [
          "Data Ownership",
          "Data Classification",
          "Data Retention",
          "Data Access History",
          "Sensitive Data Protection",
          "Data Quality"
        ]
      },
      {
        "title": "40.4 RLS Validation",
        "items": [
          "Cross-Company Access Test",
          "Cross-Entity Access Test",
          "Unauthorized Read Test",
          "Unauthorized Write Test",
          "Role Boundary Test"
        ]
      }
    ],
    "merged": [
      "M40"
    ],
    "tab": "governance",
    "status": "PARTIAL",
    "ui": "GovernanceView.tsx, EnterpriseExtendedVisuals.tsx",
    "api": "/api/ready, /api/governance/rbac",
    "db": "41 migrasi Supabase PostgreSQL (ENABLE RLS + 150+ policy)",
    "test": "phase4And6Complete, apiSecurityIntegration",
    "note": "Isolasi multi-tenant aktif di app layer SQLite; policy RLS PostgreSQL lengkap menunggu instance Supabase cloud.",
    "groupCount": 4,
    "itemCount": 22
  },
  {
    "moduleNumber": 41,
    "code": "MP-41",
    "name": "PERFORMANCE & RELIABILITY",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "41.1 Performance Optimization",
        "items": [
          "Database Query Optimization",
          "Index Optimization",
          "API Optimization",
          "Caching",
          "Pagination",
          "Background Jobs",
          "Frontend Optimization",
          "Chart Rendering Optimization"
        ]
      },
      {
        "title": "41.2 Reliability",
        "items": [
          "Error Handling",
          "Retry Mechanism",
          "Timeout Management",
          "Failure Recovery",
          "Service Health Monitoring"
        ]
      },
      {
        "title": "41.3 Performance Testing",
        "items": [
          "Load Testing",
          "Stress Testing",
          "Concurrent User Testing",
          "Database Performance Testing",
          "API Response Testing"
        ]
      }
    ],
    "merged": [
      "M41",
      "M42"
    ],
    "tab": "system-monitoring",
    "status": "COMPLETE",
    "ui": "EnterpriseExtendedVisuals.tsx, UwsaeDashboardView.tsx",
    "api": "/api/health, /api/ready, /api/dashboard/extended-visuals",
    "db": "Indeks komposit & benchmark 1.000 tx < 100ms",
    "test": "phase3Phase4Complete, uwsaeAuditEngine",
    "note": "Benchmark 1.000 transaksi multi-currency < 60ms, WAL auto-recovery & graceful shutdown.",
    "groupCount": 3,
    "itemCount": 18
  },
  {
    "moduleNumber": 42,
    "code": "MP-42",
    "name": "BACKUP & DISASTER RECOVERY",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "42.1 Backup",
        "items": [
          "Database Backup",
          "File Backup",
          "Configuration Backup",
          "Backup Scheduling",
          "Backup Verification"
        ]
      },
      {
        "title": "42.2 Recovery",
        "items": [
          "Database Restore",
          "File Restore",
          "Recovery Validation",
          "Recovery Point Objective",
          "Recovery Time Objective"
        ]
      },
      {
        "title": "42.3 Disaster Recovery",
        "items": [
          "Disaster Recovery Plan",
          "Recovery Procedures",
          "Incident Escalation",
          "Recovery Testing",
          "Business Continuity"
        ]
      }
    ],
    "merged": [
      "M43"
    ],
    "tab": "governance",
    "status": "COMPLETE",
    "ui": "GovernanceView.tsx, EnterpriseExtendedVisuals.tsx",
    "api": "/api/governance/backups*",
    "db": "backup_snapshots, dr_restore_drills, dr_policies",
    "test": "phase4And6Complete",
    "note": "Online VACUUM INTO, verifikasi SHA-256, uji restore DB terisolasi & SLA RPO/RTO.",
    "groupCount": 3,
    "itemCount": 15
  },
  {
    "moduleNumber": 43,
    "code": "MP-43",
    "name": "AUDIT & COMPLIANCE VALIDATION",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "43.1 Financial Audit",
        "items": [
          "Transaction Audit",
          "Cash Balance Audit",
          "Cash Flow Audit",
          "Budget Audit",
          "Approval Audit",
          "Reconciliation Audit"
        ]
      },
      {
        "title": "43.2 System Audit",
        "items": [
          "Access Audit",
          "Database Audit",
          "API Audit",
          "Security Audit",
          "Configuration Audit"
        ]
      },
      {
        "title": "43.3 Compliance Monitoring",
        "items": [
          "Approval Compliance",
          "Segregation of Duties",
          "Audit Trail Completeness",
          "Data Retention",
          "Policy Validation"
        ]
      }
    ],
    "merged": [
      "M07",
      "M41"
    ],
    "tab": "module-audit",
    "status": "COMPLETE",
    "ui": "ModuleAuditHubView.tsx, UwsaeDashboardView.tsx",
    "api": "/api/module-audit/*, /api/uwsae/*",
    "db": "audit_logs, module_audit_* (0017), uwsae_* (0016)",
    "test": "moduleInventoryAudit, uwsaeAuditEngine",
    "note": "Maker-checker SoD, audit formula 34 metrik, audit inventaris 66 modul/998 submodul & UWSAE.",
    "groupCount": 3,
    "itemCount": 16
  },
  {
    "moduleNumber": 44,
    "code": "MP-44",
    "name": "PRODUCTION DEPLOYMENT & DEVOPS",
    "phaseCode": "P6",
    "phaseLabel": "PHASE 6 — ENTERPRISE HARDENING",
    "groups": [
      {
        "title": "44.1 Deployment",
        "items": [
          "Development Environment",
          "Staging Environment",
          "Production Environment",
          "Deployment Pipeline",
          "Build Validation"
        ]
      },
      {
        "title": "44.2 Configuration",
        "items": [
          "Environment Variables",
          "Supabase Configuration",
          "Gemini API Configuration",
          "Rate Limit Configuration",
          "Session Configuration",
          "Integration Secrets"
        ]
      },
      {
        "title": "44.3 Production Monitoring",
        "items": [
          "Application Health",
          "API Health",
          "Database Health",
          "Background Job Health",
          "Error Monitoring",
          "Uptime Monitoring"
        ]
      },
      {
        "title": "44.4 Release Management",
        "items": [
          "Release Version",
          "Migration Validation",
          "Rollback Plan",
          "Deployment Approval",
          "Release Notes"
        ]
      }
    ],
    "merged": [
      "M44"
    ],
    "tab": "system-monitoring",
    "status": "COMPLETE",
    "ui": "EnterpriseExtendedVisuals.tsx",
    "api": "/api/health, /api/ready, /api/phase3/macro/sync-cron",
    "db": "vercel.json, api/[...route].ts, 18 SQLite + 41 Supabase migrations",
    "test": "networkAndVercelAudit, phase4And6Complete",
    "note": "Siap build produksi Vite SPA + PWA & handler Vercel serverless dengan readiness probe.",
    "groupCount": 4,
    "itemCount": 22
  },
  {
    "moduleNumber": 45,
    "code": "MP-45",
    "name": "APPROVAL WORKFLOW MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Workflow Designer",
          "Approval Matrix",
          "Maker-Checker",
          "Multi-Level Approval",
          "Conditional Approval",
          "Delegation",
          "Escalation",
          "Approval History",
          "Rejection Reason",
          "Approval SLA"
        ]
      }
    ],
    "merged": [
      "M39",
      "M61"
    ],
    "tab": "approval-governance",
    "status": "COMPLETE",
    "ui": "ApprovalCenterView.tsx, EnterpriseExtendedVisuals.tsx, EnterpriseSharedModulesView.tsx",
    "api": "/api/phase3/approvals*, /api/enterprise/approval-delegations*",
    "db": "enterprise_approval_rules, enterprise_approval_workflows, enterprise_approval_history, approval_delegations",
    "test": "phase3IntegrationSecurityE2E, masterModulesAndDashboards",
    "note": "Workflow multi-level, maker-checker, delegasi approver, batas nominal & SLA jam persetujuan.",
    "groupCount": 1,
    "itemCount": 10
  },
  {
    "moduleNumber": 46,
    "code": "MP-46",
    "name": "INTERCOMPANY MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Intercompany Transactions",
          "Intercompany Receivables",
          "Intercompany Payables",
          "Intercompany Loans",
          "Intercompany Settlements",
          "Intercompany Reconciliation",
          "Intercompany Elimination",
          "Intercompany Reporting"
        ]
      }
    ],
    "merged": [
      "M60"
    ],
    "tab": "group-consolidation",
    "status": "COMPLETE",
    "ui": "ConsolidationView.tsx, EnterpriseSharedModulesView.tsx",
    "api": "/api/phase3/consolidation/intercompany, /api/enterprise/intercompany-matrix*",
    "db": "intercompany_transactions, intercompany_relationships, elimination_entries",
    "test": "phase3IntegrationSecurityE2E, masterModulesAndDashboards",
    "note": "Transaksi IC, matriks kepemilikan permanen (%), metode eliminasi & batas kredit antar-entitas.",
    "groupCount": 1,
    "itemCount": 8
  },
  {
    "moduleNumber": 47,
    "code": "MP-47",
    "name": "MULTI-CURRENCY MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Currency Configuration",
          "Base Currency",
          "Functional Currency",
          "Reporting Currency",
          "Exchange Rate Management",
          "Historical Exchange Rate",
          "Currency Conversion",
          "FX Gain/Loss",
          "Multi-Currency Consolidation"
        ]
      }
    ],
    "merged": [
      "M59"
    ],
    "tab": "treasury",
    "status": "COMPLETE",
    "ui": "TreasuryView.tsx, App.tsx (Currency Switcher)",
    "api": "/api/master-data/reference, /api/macro/sync-fx-frankfurter",
    "db": "currencies, exchange_rates, currency_translation_policies, fx_exposures",
    "test": "financialEngine, visualDashboardAudit",
    "note": "8 mata uang dengan IDR default, kurs Closing/Average/Historical, konversi Decimal presisi tinggi.",
    "groupCount": 1,
    "itemCount": 9
  },
  {
    "moduleNumber": 48,
    "code": "MP-48",
    "name": "FINANCIAL CONSOLIDATION",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Entity Consolidation",
          "Group Consolidation",
          "Account Mapping",
          "Currency Translation",
          "Intercompany Elimination",
          "Consolidated Cash Position",
          "Consolidated Cash Flow",
          "Consolidated Budget",
          "Consolidated Financial Reports"
        ]
      }
    ],
    "merged": [
      "M60"
    ],
    "tab": "group-consolidation",
    "status": "COMPLETE",
    "ui": "ConsolidationView.tsx, EnterpriseExtendedVisuals.tsx",
    "api": "/api/phase3/consolidation/*, /api/dashboard/extended-visuals",
    "db": "consolidation_runs, elimination_entries, currency_translation_policies, intercompany_relationships",
    "test": "phase3Engine, phase3IntegrationSecurityE2E",
    "note": "Konsolidasi grup bebas double-counting, eliminasi IC, translasi kurs & riwayat run konsolidasi.",
    "groupCount": 1,
    "itemCount": 9
  },
  {
    "moduleNumber": 49,
    "code": "MP-49",
    "name": "IMPORT & EXPORT MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Excel Import",
          "CSV Import",
          "Bank Statement Import",
          "Transaction Import",
          "Master Data Import",
          "Import Mapping",
          "Data Validation",
          "Import Error Handling",
          "PDF Export",
          "Excel Export",
          "CSV Export",
          "Report Export"
        ]
      }
    ],
    "merged": [
      "M62"
    ],
    "tab": "reports",
    "status": "COMPLETE",
    "ui": "ReportsCenterView.tsx, EnterpriseDataInputView.tsx",
    "api": "/api/phase3/import/*, /api/phase2/reports/export (pdf/xlsx/csv), /api/data-input/*",
    "db": "data_import_jobs, report_definitions",
    "test": "phase3IntegrationSecurityE2E, dataInputModule, masterModulesAndDashboards",
    "note": "Impor CSV/XLSX idempoten, validasi baris & ekspor resmi PDF 1.4, Excel (.xlsx), dan CSV.",
    "groupCount": 1,
    "itemCount": 12
  },
  {
    "moduleNumber": 50,
    "code": "MP-50",
    "name": "DOCUMENT MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Document Upload",
          "Document Classification",
          "Transaction Attachments",
          "Contract Documents",
          "Invoice Documents",
          "Bank Statement Documents",
          "Approval Documents",
          "Document Versioning",
          "Document Access Control",
          "Document Audit"
        ]
      }
    ],
    "merged": [
      "M63"
    ],
    "tab": "enterprise-hub",
    "status": "COMPLETE",
    "ui": "EnterpriseSharedModulesView.tsx, CashManagementView.tsx",
    "api": "/api/enterprise/documents*, /api/cash/transactions/:id/attachments",
    "db": "enterprise_documents, transaction_attachments",
    "test": "phase1CompleteIntegration, masterModulesAndDashboards",
    "note": "Registrasi dokumen lintas kategori (kontrak, faktur, mutasi, polis, pinjaman), versioning, checksum & arsip.",
    "groupCount": 1,
    "itemCount": 10
  },
  {
    "moduleNumber": 51,
    "code": "MP-51",
    "name": "INTEGRATION MANAGEMENT",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Supabase Integration",
          "Gemini Integration",
          "Bank Integration",
          "ERP Integration",
          "Accounting Integration",
          "External Financial Data",
          "Macro Data Connectors",
          "News Data Connectors",
          "Webhook Management",
          "API Key Management",
          "Integration Monitoring"
        ]
      }
    ],
    "merged": [
      "M26",
      "M62"
    ],
    "tab": "governance",
    "status": "PARTIAL",
    "ui": "GovernanceView.tsx (Tab Konektor)",
    "api": "/api/phase3/connectors*",
    "db": "external_connectors, connector_sync_logs",
    "test": "phase4And6Complete",
    "note": "Adapter konektor SSRF-guarded, test probe & webhook HMAC aktif; koneksi bank/ERP live menunggu kredensial mitra.",
    "groupCount": 1,
    "itemCount": 11
  },
  {
    "moduleNumber": 52,
    "code": "MP-52",
    "name": "SEARCH & SYSTEM CONFIGURATION",
    "phaseCode": "SHARED",
    "phaseLabel": "SHARED ENTERPRISE MODULES",
    "groups": [
      {
        "title": "Submodules",
        "items": [
          "Global Search",
          "Transaction Search",
          "Customer Search",
          "Supplier Search",
          "Account Search",
          "Report Search",
          "Notification Search",
          "System Preferences",
          "Organization Settings",
          "User Preferences",
          "Feature Configuration",
          "Localization"
        ]
      }
    ],
    "merged": [
      "M65",
      "M08"
    ],
    "tab": "enterprise-hub",
    "status": "COMPLETE",
    "ui": "GlobalSearchModal (App.tsx), EnterpriseSharedModulesView.tsx",
    "api": "/api/enterprise/global-search, /api/enterprise/preferences",
    "db": "system_preferences (+ pencarian 7 entitas terindeks)",
    "test": "masterModulesAndDashboards",
    "note": "Pencarian global lintas transaksi/bank/pelanggan/pemasok/COA/dokumen/laporan (Ctrl+K) & preferensi sistem.",
    "groupCount": 1,
    "itemCount": 12
  }
];

export interface DashboardCatalogItem {
  number: number;
  id: string;
  name: string;
  domain: string;
  tab: string;
  component: string;
  status: "COMPLETE" | "PARTIAL";
  isNewlyAdded?: boolean;
  metricsSummary: string;
}

export const DASHBOARD_18_CATALOG: DashboardCatalogItem[] = [
  { number: 1, id: "executive", name: "Executive Overview", domain: "Eksekutif", tab: "executive", component: "ExecutiveOverviewVisual.tsx", status: "COMPLETE", metricsSummary: "12 KPI utama, Cash Trend, Inflow vs Outflow, Budget vs Actual, Health Radar, Risk Heatmap" },
  { number: 2, id: "cash-position", name: "Cash Position", domain: "Kas & Treasury", tab: "cash-position", component: "CashAndTreasuryVisuals.tsx", status: "COMPLETE", metricsSummary: "Total/Available/Restricted Cash, per Bank/Entitas/Mata Uang, Waterfall, Concentration Heatmap" },
  { number: 3, id: "cash-flow", name: "Cash Flow Analytics", domain: "Kas & Treasury", tab: "cash-flow", component: "CashAndTreasuryVisuals.tsx", status: "COMPLETE", metricsSummary: "Direct vs Indirect OCF, Investing, Financing, Cash Flow Waterfall, Sankey, Actual vs Forecast" },
  { number: 4, id: "treasury", name: "Treasury Management", domain: "Kas & Treasury", tab: "treasury", component: "CashAndTreasuryVisuals.tsx", status: "COMPLETE", metricsSummary: "Available Liquidity, Buffer/Gap, Debt Maturity, Bank Concentration, Payment Calendar, Cash Pooling" },
  { number: 5, id: "budget", name: "Budget & Performance", domain: "Kinerja & Rasio", tab: "budget", component: "BudgetWcRatiosVisuals.tsx", status: "COMPLETE", metricsSummary: "Approved Budget, Actual Spending, Remaining, Utilization %, Favorable/Unfavorable Variance" },
  { number: 6, id: "working-capital", name: "Working Capital", domain: "Kinerja & Rasio", tab: "working-capital", component: "BudgetWcRatiosVisuals.tsx", status: "COMPLETE", metricsSummary: "NWC, DSO, DPO, DIO, CCC, AR/AP Aging, Customer/Vendor Concentration, Inventory Composition" },
  { number: 7, id: "financial-ratios", name: "Financial Ratios (16)", domain: "Kinerja & Rasio", tab: "financial-ratios", component: "BudgetWcRatiosVisuals.tsx", status: "COMPLETE", metricsSummary: "Likuiditas, Solvabilitas, Profitabilitas, Efisiensi, Arus Kas, Health Radar & Trend" },
  { number: 8, id: "forecast", name: "Financial Forecast", domain: "Proyeksi & Risiko", tab: "forecast", component: "ForecastScenarioStressVisuals.tsx", status: "COMPLETE", metricsSummary: "Forecast Closing Cash, Confidence Band, 9 Metode, Accuracy MAE/RMSE/MAPE, Deviation" },
  { number: 9, id: "scenarios", name: "Scenario Analysis", domain: "Proyeksi & Risiko", tab: "scenarios", component: "ForecastScenarioStressVisuals.tsx", status: "COMPLETE", metricsSummary: "Base vs Optimistic vs Pessimistic vs Custom, Variance, Cash Runway & Risk Comparison" },
  { number: 10, id: "stress-testing", name: "Stress Testing", domain: "Proyeksi & Risiko", tab: "stress-testing", component: "ForecastScenarioStressVisuals.tsx", status: "COMPLETE", metricsSummary: "12 Tipe Shock, Baseline vs Stressed, Liquidity Gap, Stress Waterfall & Sensitivity Matrix" },
  { number: 11, id: "macro-intelligence", name: "Macro Intelligence", domain: "Intelijen Pasar", tab: "macro-intelligence", component: "MacroIndustryCommodityVisuals.tsx", status: "COMPLETE", metricsSummary: "Macro Risk Score, FX/IR/Inflation Movement, News Timeline, Country Exposure & Impact Ranking" },
  { number: 12, id: "industry-intelligence", name: "Industry Intelligence", domain: "Intelijen Pasar", tab: "industry-intelligence", component: "MacroIndustryCommodityVisuals.tsx", status: "COMPLETE", metricsSummary: "19 Template Sektor (14 Sektor Inti), KPI Industri, Cost Exposure, Risk & Cash Flow" },
  { number: 13, id: "commodity-exposure", name: "Commodity Exposure", domain: "Intelijen Pasar", tab: "commodity-exposure", component: "MacroIndustryCommodityVisuals.tsx", status: "COMPLETE", metricsSummary: "Purchase/Sales/Hedged/Unhedged Net Exposure, Price Trend, Treemap & Correlation" },
  { number: 14, id: "sensitivity", name: "Financial Sensitivity", domain: "Intelijen Pasar", tab: "sensitivity", component: "MacroIndustryCommodityVisuals.tsx", status: "COMPLETE", metricsSummary: "FX/IR/Inflation/Commodity/Revenue/Cost Sensitivity, Tornado Chart, Matrix & Waterfall" },
  { number: 15, id: "ai-intelligence", name: "AI Financial Intelligence", domain: "Analitik Lanjutan", tab: "ai-intelligence", component: "EnterpriseExtendedVisuals.tsx", status: "COMPLETE", isNewlyAdded: true, metricsSummary: "AI Summary, Variance Explanation, Action Items Workflow, Anomaly/EWS & Macro Evidence" },
  { number: 16, id: "group-consolidation", name: "Group Consolidation", domain: "Analitik Lanjutan", tab: "group-consolidation", component: "EnterpriseExtendedVisuals.tsx", status: "COMPLETE", isNewlyAdded: true, metricsSummary: "Group Cash, Entity Comparison, Currency Exposure, IC Network Graph, Eliminations & Runs" },
  { number: 17, id: "approval-governance", name: "Approval & Governance", domain: "Analitik Lanjutan", tab: "approval-governance", component: "EnterpriseExtendedVisuals.tsx", status: "COMPLETE", isNewlyAdded: true, metricsSummary: "Pending Approvals, Approval Funnel, Rejected Rate, SLA & Delegations, Maker-Checker Audit" },
  { number: 18, id: "system-monitoring", name: "System Monitoring", domain: "Analitik Lanjutan", tab: "system-monitoring", component: "EnterpriseExtendedVisuals.tsx", status: "COMPLETE", isNewlyAdded: true, metricsSummary: "App/DB/API Health, 18 SQLite & 41 Supabase RLS, Connectors, Scheduled Jobs, Backup & Security" },
];

export const GLOBAL_FILTERS_15: Array<{ name: string; status: "ACTIVE" | "SCOPED"; location: string }> = [
  { name: "Corporate Group", status: "ACTIVE", location: "Selector Tenant/Grup global (App.tsx)" },
  { name: "Company", status: "ACTIVE", location: "Selector Entitas Perusahaan global (App.tsx)" },
  { name: "Legal Entity", status: "ACTIVE", location: "Terpadu dalam hierarki perusahaan & konsolidasi" },
  { name: "Business Unit", status: "ACTIVE", location: "Filter dimensi di Budget, Ledger Kas & Input Data" },
  { name: "Branch", status: "ACTIVE", location: "Filter cabang pada Ledger Kas & Organisasi" },
  { name: "Department", status: "ACTIVE", location: "Cross-filter departemen di Budget & Ledger" },
  { name: "Cost Center", status: "ACTIVE", location: "Filter pusat biaya di Budget & Input Transaksi" },
  { name: "Project", status: "ACTIVE", location: "Atribut proyek di Master Data & Transaksi Kas" },
  { name: "Bank Account", status: "ACTIVE", location: "Cross-filter bank/rekening di Cash Position & Ledger" },
  { name: "Currency", status: "ACTIVE", location: "Selector 8 mata uang global (default IDR)" },
  { name: "Reporting Period", status: "ACTIVE", location: "Filter periode fiskal di Visual Bundle & Laporan" },
  { name: "Date Range", status: "ACTIVE", location: "Filter rentang tanggal global (dateFrom–dateTo)" },
  { name: "Industry", status: "ACTIVE", location: "Filter sektor industri di Visual Bundle & Template" },
  { name: "Scenario", status: "ACTIVE", location: "Pemilih skenario di Scenario Analysis & Stress Test" },
  { name: "Actual / Forecast", status: "ACTIVE", location: "Mode tampilan ACTUAL / FORECAST / COMBINED" },
];

export const CROSS_MODULE_FLOWS_19: Array<{ order: number; from: string; to: string; mechanism: string; verified: boolean }> = [
  { order: 1, from: "Transaction Management", to: "Cash Flow Management", mechanism: "Posted cash_transactions -> Direct/Indirect cash flow aggregation", verified: true },
  { order: 2, from: "Bank Account Management", to: "Cash Position Management", mechanism: "bank_accounts + balances -> cash_position_snapshots & total/available/restricted", verified: true },
  { order: 3, from: "Cash Flow Management", to: "Cash Flow Forecast", mechanism: "Historical monthly/daily series -> 9-method forecast generator", verified: true },
  { order: 4, from: "AR Management", to: "Cash Inflow Forecast", mechanism: "Open customer_invoices due dates -> expected collections in forecast & calendar", verified: true },
  { order: 5, from: "AP Management", to: "Cash Outflow Forecast", mechanism: "Open vendor_invoices + payment_plans -> expected payments in forecast & calendar", verified: true },
  { order: 6, from: "Debt Management", to: "Debt Service Forecast", mechanism: "loan_schedules principal + interest -> cash calendar & debt service outflow", verified: true },
  { order: 7, from: "Budget Management", to: "Budget vs Actual", mechanism: "sync-actuals maps posted transactions to budget_versions & variance alerts", verified: true },
  { order: 8, from: "Working Capital", to: "Cash Flow Forecast", mechanism: "DSO/DPO/DIO & CCC adjustments -> indirect working capital cash forecast", verified: true },
  { order: 9, from: "Financial Ratios", to: "Financial Intelligence", mechanism: "16 canonical ratios + COA mappings -> Executive Radar & Health Score", verified: true },
  { order: 10, from: "Forecast Engine", to: "Scenario Analysis", mechanism: "Baseline forecast version -> deterministic Base/Optimistic/Pessimistic runs", verified: true },
  { order: 11, from: "Scenario Engine", to: "Stress Testing", mechanism: "Baseline position & scenarios -> 12 single/combined shock simulations", verified: true },
  { order: 12, from: "Macro Intelligence", to: "Financial Sensitivity", mechanism: "World Bank/ECB FX observations -> apply-macro-drivers & 4-domain estimator", verified: true },
  { order: 13, from: "Industry Intelligence", to: "Financial Impact Analysis", mechanism: "19 sector KPI templates -> exposure weights & industry sensitivity dashboard", verified: true },
  { order: 14, from: "Commodity Exposure", to: "Cost & Cash Flow Forecast", mechanism: "Non-overlapping physical/contract/hedge layers -> cost & scenario shock", verified: true },
  { order: 15, from: "AI Analyst", to: "Financial Insights", mechanism: "Grounded financial payload -> Zod-validated summary, variance & action items", verified: true },
  { order: 16, from: "Early Warning", to: "Notification System", mechanism: "EWS threshold scans -> visual-bundle notifications & automation rules", verified: true },
  { order: 17, from: "Approval Workflow", to: "Transaction Governance", mechanism: "Maker-checker multi-level rules + delegations -> transaction posting gate", verified: true },
  { order: 18, from: "Entity Management", to: "Consolidated Reporting", mechanism: "companies + intercompany_relationships -> group elimination & FX translation", verified: true },
  { order: 19, from: "Audit Trail", to: "All Critical Modules", mechanism: "recordAuditLog() + append-only SQLite/PostgreSQL mutation-blocking triggers", verified: true },
];

export const GLOBAL_BUSINESS_RULES_20: Array<{ number: number; rule: string; enforcement: string; status: "ENFORCED" | "CONFIGURABLE" }> = [
  { number: 1, rule: "Setiap transaksi memiliki entity dan sumber data", enforcement: "NOT NULL company_id, tenant_id, maker_id pada cash_transactions", status: "ENFORCED" },
  { number: 2, rule: "Setiap saldo kas dapat ditelusuri ke bank account atau transaksi", enforcement: "FK bank_account_id & bank_account_balances + snapshot audit", status: "ENFORCED" },
  { number: 3, rule: "Setiap cash flow memiliki klasifikasi", enforcement: "CHECK/enum OPERATING, INVESTING, FINANCING & direct_line_type", status: "ENFORCED" },
  { number: 4, rule: "Setiap forecast memiliki asumsi dan versi", enforcement: "forecast_versions + assumptions JSON + lineage metadata", status: "ENFORCED" },
  { number: 5, rule: "Setiap scenario dapat dihitung ulang", enforcement: "runDeterministicScenarioSimulation() terpusat & idempoten", status: "ENFORCED" },
  { number: 6, rule: "Setiap budget memiliki periode dan status persetujuan", enforcement: "budget_versions period_code & workflow status DRAFT/APPROVED", status: "ENFORCED" },
  { number: 7, rule: "Setiap KPI memiliki formula dan definisi", enforcement: "34 formula terdaftar pada formula-registry.ts & calculation_definitions", status: "ENFORCED" },
  { number: 8, rule: "Setiap rasio memiliki data pembentuk yang valid", enforcement: "COA mapping + numerator/denominator transparan + null/N/A saat penyebut 0", status: "ENFORCED" },
  { number: 9, rule: "Konversi mata uang memakai kurs yang dapat ditelusuri", enforcement: "exchange_rates + Frankfurter sync timestamp + Decimal.js", status: "ENFORCED" },
  { number: 10, rule: "Data eksternal memiliki sumber dan timestamp", enforcement: "source, observation_date, fetched_at & stale flag pada macro_observations", status: "ENFORCED" },
  { number: 11, rule: "AI insight memiliki referensi data atau catatan keterbatasan", enforcement: "Zod schema + INSUFFICIENT_DATA guard + read-only AI policy", status: "ENFORCED" },
  { number: 12, rule: "Perubahan data penting tercatat di audit trail", enforcement: "recordAuditLog() before/after + trigger anti-UPDATE/DELETE", status: "ENFORCED" },
  { number: 13, rule: "Transaksi penting mengikuti approval workflow", enforcement: "Maker-checker DRAFT->SUBMIT->APPROVE + enterprise_approval_workflows", status: "ENFORCED" },
  { number: 14, rule: "Setiap modul mengikuti hak akses user (RBAC)", enforcement: "15 role + tenant_role_permissions override + requireAuth middleware", status: "ENFORCED" },
  { number: 15, rule: "Konsolidasi menghindari double counting", enforcement: "Transfer internal 2 sisi dieksklusi + eliminasi intercompany_transactions", status: "ENFORCED" },
  { number: 16, rule: "Actual, forecast, dan scenario dibedakan jelas", enforcement: "DataViewMode + label ESTIMATE_ONLY & seri terpisah di seluruh chart", status: "ENFORCED" },
  { number: 17, rule: "Missing data tidak otomatis dianggap nol", enforcement: "Explicit null / N/A reason pada rasio, DSO/DPO/DIO & confidence band", status: "ENFORCED" },
  { number: 18, rule: "Semua laporan konsisten dengan data sumber", enforcement: "Single canonical engine generateCanonicalReport() untuk UI, CSV, XLSX & PDF", status: "ENFORCED" },
  { number: 19, rule: "Tidak ada data dummy pada production", enforcement: "demoSeeder hanya untuk inisialisasi awal/testing; semua metrik dari DB aktual", status: "CONFIGURABLE" },
  { number: 20, rule: "Tidak ada akses lintas tenant tanpa izin", enforcement: "resolveScopeCompanyIds() + 41 migrasi RLS Supabase PostgreSQL", status: "ENFORCED" },
];
