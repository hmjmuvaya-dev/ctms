// Auto-generated verbatim from CTMS Master Architecture Prompt (Section 5)
// Exact catalog counts: 8 Phases, 66 Modules, 998 Submodules
// DO NOT drop, rename, or merge any phase, module, or submodule.

export interface MasterSubmoduleSpec {
  order: number;
  code: string;
  groupName: string;
  name: string;
}

export interface MasterModuleSpec {
  moduleNumber: number;
  code: string;
  name: string;
  description: string;
  submodules: MasterSubmoduleSpec[];
}

export interface MasterPhaseSpec {
  phaseNumber: number;
  code: string;
  name: string;
  description: string;
  modules: MasterModuleSpec[];
}

export const MASTER_CATALOG_VERSION = "master-2026-8p-66m-998s";
export const MASTER_CATALOG_COUNTS = {
  phases: 8,
  modules: 66,
  submodules: 998,
} as const;

export const MASTER_AUDIT_CATALOG: MasterPhaseSpec[] = [
  {
    "phaseNumber": 1,
    "code": "P1",
    "name": "CORE PLATFORM & FOUNDATION",
    "description": "Fondasi utama sistem, pengelolaan organisasi, keamanan, master data, dan transaksi keuangan.",
    "modules": [
      {
        "moduleNumber": 1,
        "code": "M01",
        "name": "Organization & Entity Management",
        "description": "Pengelolaan struktur perusahaan dan grup usaha.",
        "submodules": [
          {
            "order": 1,
            "code": "M01.01",
            "groupName": "",
            "name": "Corporate Group Management"
          },
          {
            "order": 2,
            "code": "M01.02",
            "groupName": "",
            "name": "Organization Management"
          },
          {
            "order": 3,
            "code": "M01.03",
            "groupName": "",
            "name": "Company Management"
          },
          {
            "order": 4,
            "code": "M01.04",
            "groupName": "",
            "name": "Legal Entity Management"
          },
          {
            "order": 5,
            "code": "M01.05",
            "groupName": "",
            "name": "Business Unit Management"
          },
          {
            "order": 6,
            "code": "M01.06",
            "groupName": "",
            "name": "Branch Management"
          },
          {
            "order": 7,
            "code": "M01.07",
            "groupName": "",
            "name": "Department Management"
          },
          {
            "order": 8,
            "code": "M01.08",
            "groupName": "",
            "name": "Cost Center Management"
          },
          {
            "order": 9,
            "code": "M01.09",
            "groupName": "",
            "name": "Project Management"
          },
          {
            "order": 10,
            "code": "M01.10",
            "groupName": "",
            "name": "Subsidiary Management"
          },
          {
            "order": 11,
            "code": "M01.11",
            "groupName": "",
            "name": "Organization Hierarchy"
          },
          {
            "order": 12,
            "code": "M01.12",
            "groupName": "",
            "name": "Intercompany Relationship"
          },
          {
            "order": 13,
            "code": "M01.13",
            "groupName": "",
            "name": "Consolidation Structure"
          },
          {
            "order": 14,
            "code": "M01.14",
            "groupName": "",
            "name": "Organization Configuration"
          }
        ]
      },
      {
        "moduleNumber": 2,
        "code": "M02",
        "name": "User & Access Management",
        "description": "Pengelolaan pengguna dan hak akses.",
        "submodules": [
          {
            "order": 1,
            "code": "M02.01",
            "groupName": "",
            "name": "User Management"
          },
          {
            "order": 2,
            "code": "M02.02",
            "groupName": "",
            "name": "User Invitation"
          },
          {
            "order": 3,
            "code": "M02.03",
            "groupName": "",
            "name": "User Activation & Deactivation"
          },
          {
            "order": 4,
            "code": "M02.04",
            "groupName": "",
            "name": "Role-Based Access Control (RBAC)"
          },
          {
            "order": 5,
            "code": "M02.05",
            "groupName": "",
            "name": "Permission Management"
          },
          {
            "order": 6,
            "code": "M02.06",
            "groupName": "",
            "name": "Role Assignment"
          },
          {
            "order": 7,
            "code": "M02.07",
            "groupName": "",
            "name": "Organization Access"
          },
          {
            "order": 8,
            "code": "M02.08",
            "groupName": "",
            "name": "Entity-Level Access"
          },
          {
            "order": 9,
            "code": "M02.09",
            "groupName": "",
            "name": "Branch-Level Access"
          },
          {
            "order": 10,
            "code": "M02.10",
            "groupName": "",
            "name": "Module-Level Access"
          },
          {
            "order": 11,
            "code": "M02.11",
            "groupName": "",
            "name": "Data-Level Permission"
          },
          {
            "order": 12,
            "code": "M02.12",
            "groupName": "",
            "name": "Session Management"
          },
          {
            "order": 13,
            "code": "M02.13",
            "groupName": "",
            "name": "Login History"
          },
          {
            "order": 14,
            "code": "M02.14",
            "groupName": "",
            "name": "Password & Authentication Policy"
          },
          {
            "order": 15,
            "code": "M02.15",
            "groupName": "",
            "name": "Multi-Factor Authentication (MFA), jika didukung"
          },
          {
            "order": 16,
            "code": "M02.16",
            "groupName": "",
            "name": "User Activity Monitoring"
          }
        ]
      },
      {
        "moduleNumber": 3,
        "code": "M03",
        "name": "Master Data Management",
        "description": "Pengelolaan seluruh data referensi utama.",
        "submodules": [
          {
            "order": 1,
            "code": "M03.01",
            "groupName": "",
            "name": "Chart of Accounts (COA)"
          },
          {
            "order": 2,
            "code": "M03.02",
            "groupName": "",
            "name": "Account Categories"
          },
          {
            "order": 3,
            "code": "M03.03",
            "groupName": "",
            "name": "Account Mapping"
          },
          {
            "order": 4,
            "code": "M03.04",
            "groupName": "",
            "name": "Financial Categories"
          },
          {
            "order": 5,
            "code": "M03.05",
            "groupName": "",
            "name": "Transaction Categories"
          },
          {
            "order": 6,
            "code": "M03.06",
            "groupName": "",
            "name": "Cash Flow Categories"
          },
          {
            "order": 7,
            "code": "M03.07",
            "groupName": "",
            "name": "Bank Master"
          },
          {
            "order": 8,
            "code": "M03.08",
            "groupName": "",
            "name": "Bank Branch Master"
          },
          {
            "order": 9,
            "code": "M03.09",
            "groupName": "",
            "name": "Bank Account Master"
          },
          {
            "order": 10,
            "code": "M03.10",
            "groupName": "",
            "name": "Currency Master"
          },
          {
            "order": 11,
            "code": "M03.11",
            "groupName": "",
            "name": "Exchange Rate Master"
          },
          {
            "order": 12,
            "code": "M03.12",
            "groupName": "",
            "name": "Customer Master"
          },
          {
            "order": 13,
            "code": "M03.13",
            "groupName": "",
            "name": "Supplier / Vendor Master"
          },
          {
            "order": 14,
            "code": "M03.14",
            "groupName": "",
            "name": "Employee Master"
          },
          {
            "order": 15,
            "code": "M03.15",
            "groupName": "",
            "name": "Department Master"
          },
          {
            "order": 16,
            "code": "M03.16",
            "groupName": "",
            "name": "Cost Center Master"
          },
          {
            "order": 17,
            "code": "M03.17",
            "groupName": "",
            "name": "Project Master"
          },
          {
            "order": 18,
            "code": "M03.18",
            "groupName": "",
            "name": "Industry Classification"
          },
          {
            "order": 19,
            "code": "M03.19",
            "groupName": "",
            "name": "Tax Master"
          },
          {
            "order": 20,
            "code": "M03.20",
            "groupName": "",
            "name": "Payment Method"
          },
          {
            "order": 21,
            "code": "M03.21",
            "groupName": "",
            "name": "Transaction Type"
          },
          {
            "order": 22,
            "code": "M03.22",
            "groupName": "",
            "name": "Unit of Measurement"
          },
          {
            "order": 23,
            "code": "M03.23",
            "groupName": "",
            "name": "Financial Period"
          },
          {
            "order": 24,
            "code": "M03.24",
            "groupName": "",
            "name": "Calendar & Holiday Master"
          }
        ]
      },
      {
        "moduleNumber": 4,
        "code": "M04",
        "name": "Bank Account Management",
        "description": "Pengelolaan rekening bank perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M04.01",
            "groupName": "",
            "name": "Bank Account Registration"
          },
          {
            "order": 2,
            "code": "M04.02",
            "groupName": "",
            "name": "Bank Account Information"
          },
          {
            "order": 3,
            "code": "M04.03",
            "groupName": "",
            "name": "Bank Account Ownership"
          },
          {
            "order": 4,
            "code": "M04.04",
            "groupName": "",
            "name": "Account by Company"
          },
          {
            "order": 5,
            "code": "M04.05",
            "groupName": "",
            "name": "Account by Entity"
          },
          {
            "order": 6,
            "code": "M04.06",
            "groupName": "",
            "name": "Account by Currency"
          },
          {
            "order": 7,
            "code": "M04.07",
            "groupName": "",
            "name": "Account Classification"
          },
          {
            "order": 8,
            "code": "M04.08",
            "groupName": "",
            "name": "Opening Balance"
          },
          {
            "order": 9,
            "code": "M04.09",
            "groupName": "",
            "name": "Minimum Balance"
          },
          {
            "order": 10,
            "code": "M04.10",
            "groupName": "",
            "name": "Restricted Account"
          },
          {
            "order": 11,
            "code": "M04.11",
            "groupName": "",
            "name": "Bank Account Status"
          },
          {
            "order": 12,
            "code": "M04.12",
            "groupName": "",
            "name": "Bank Account Monitoring"
          },
          {
            "order": 13,
            "code": "M04.13",
            "groupName": "",
            "name": "Bank Account History"
          },
          {
            "order": 14,
            "code": "M04.14",
            "groupName": "",
            "name": "Bank Account Authorization"
          }
        ]
      },
      {
        "moduleNumber": 5,
        "code": "M05",
        "name": "Financial Transaction Management",
        "description": "Pengelolaan transaksi keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M05.01",
            "groupName": "",
            "name": "Cash Receipt"
          },
          {
            "order": 2,
            "code": "M05.02",
            "groupName": "",
            "name": "Cash Disbursement"
          },
          {
            "order": 3,
            "code": "M05.03",
            "groupName": "",
            "name": "Bank Receipt"
          },
          {
            "order": 4,
            "code": "M05.04",
            "groupName": "",
            "name": "Bank Payment"
          },
          {
            "order": 5,
            "code": "M05.05",
            "groupName": "",
            "name": "Journal Entry"
          },
          {
            "order": 6,
            "code": "M05.06",
            "groupName": "",
            "name": "Intercompany Transaction"
          },
          {
            "order": 7,
            "code": "M05.07",
            "groupName": "",
            "name": "Transfer Between Accounts"
          },
          {
            "order": 8,
            "code": "M05.08",
            "groupName": "",
            "name": "Fund Transfer"
          },
          {
            "order": 9,
            "code": "M05.09",
            "groupName": "",
            "name": "Transaction Classification"
          },
          {
            "order": 10,
            "code": "M05.10",
            "groupName": "",
            "name": "Transaction Attachment"
          },
          {
            "order": 11,
            "code": "M05.11",
            "groupName": "",
            "name": "Transaction Validation"
          },
          {
            "order": 12,
            "code": "M05.12",
            "groupName": "",
            "name": "Transaction Approval"
          },
          {
            "order": 13,
            "code": "M05.13",
            "groupName": "",
            "name": "Transaction Reversal"
          },
          {
            "order": 14,
            "code": "M05.14",
            "groupName": "",
            "name": "Transaction Correction"
          },
          {
            "order": 15,
            "code": "M05.15",
            "groupName": "",
            "name": "Transaction History"
          },
          {
            "order": 16,
            "code": "M05.16",
            "groupName": "",
            "name": "Transaction Import"
          },
          {
            "order": 17,
            "code": "M05.17",
            "groupName": "",
            "name": "Transaction Export"
          },
          {
            "order": 18,
            "code": "M05.18",
            "groupName": "",
            "name": "Transaction Search"
          }
        ]
      },
      {
        "moduleNumber": 6,
        "code": "M06",
        "name": "Cash Position Management",
        "description": "Pengelolaan posisi kas perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M06.01",
            "groupName": "",
            "name": "Opening Cash Balance"
          },
          {
            "order": 2,
            "code": "M06.02",
            "groupName": "",
            "name": "Closing Cash Balance"
          },
          {
            "order": 3,
            "code": "M06.03",
            "groupName": "",
            "name": "Available Cash"
          },
          {
            "order": 4,
            "code": "M06.04",
            "groupName": "",
            "name": "Restricted Cash"
          },
          {
            "order": 5,
            "code": "M06.05",
            "groupName": "",
            "name": "Bank Cash Position"
          },
          {
            "order": 6,
            "code": "M06.06",
            "groupName": "",
            "name": "Cash Position by Company"
          },
          {
            "order": 7,
            "code": "M06.07",
            "groupName": "",
            "name": "Cash Position by Entity"
          },
          {
            "order": 8,
            "code": "M06.08",
            "groupName": "",
            "name": "Cash Position by Branch"
          },
          {
            "order": 9,
            "code": "M06.09",
            "groupName": "",
            "name": "Cash Position by Currency"
          },
          {
            "order": 10,
            "code": "M06.10",
            "groupName": "",
            "name": "Consolidated Cash Position"
          },
          {
            "order": 11,
            "code": "M06.11",
            "groupName": "",
            "name": "Daily Cash Position"
          },
          {
            "order": 12,
            "code": "M06.12",
            "groupName": "",
            "name": "Historical Cash Position"
          },
          {
            "order": 13,
            "code": "M06.13",
            "groupName": "",
            "name": "Cash Position Monitoring"
          },
          {
            "order": 14,
            "code": "M06.14",
            "groupName": "",
            "name": "Cash Position Summary"
          }
        ]
      },
      {
        "moduleNumber": 7,
        "code": "M07",
        "name": "Audit Trail & System Governance",
        "description": "Pengawasan aktivitas dan perubahan data.",
        "submodules": [
          {
            "order": 1,
            "code": "M07.01",
            "groupName": "",
            "name": "User Activity Log"
          },
          {
            "order": 2,
            "code": "M07.02",
            "groupName": "",
            "name": "Transaction Audit Log"
          },
          {
            "order": 3,
            "code": "M07.03",
            "groupName": "",
            "name": "Data Change History"
          },
          {
            "order": 4,
            "code": "M07.04",
            "groupName": "",
            "name": "Login Audit"
          },
          {
            "order": 5,
            "code": "M07.05",
            "groupName": "",
            "name": "Approval History"
          },
          {
            "order": 6,
            "code": "M07.06",
            "groupName": "",
            "name": "Configuration Change Log"
          },
          {
            "order": 7,
            "code": "M07.07",
            "groupName": "",
            "name": "Access Audit"
          },
          {
            "order": 8,
            "code": "M07.08",
            "groupName": "",
            "name": "Financial Data Audit"
          },
          {
            "order": 9,
            "code": "M07.09",
            "groupName": "",
            "name": "Audit Search"
          },
          {
            "order": 10,
            "code": "M07.10",
            "groupName": "",
            "name": "Audit Export"
          },
          {
            "order": 11,
            "code": "M07.11",
            "groupName": "",
            "name": "Audit Retention Policy"
          }
        ]
      },
      {
        "moduleNumber": 8,
        "code": "M08",
        "name": "System Configuration & Database Management",
        "description": "Konfigurasi teknis dan operasional platform.",
        "submodules": [
          {
            "order": 1,
            "code": "M08.01",
            "groupName": "",
            "name": "General Configuration"
          },
          {
            "order": 2,
            "code": "M08.02",
            "groupName": "",
            "name": "Company Configuration"
          },
          {
            "order": 3,
            "code": "M08.03",
            "groupName": "",
            "name": "Financial Configuration"
          },
          {
            "order": 4,
            "code": "M08.04",
            "groupName": "",
            "name": "Currency Configuration"
          },
          {
            "order": 5,
            "code": "M08.05",
            "groupName": "",
            "name": "Fiscal Year Configuration"
          },
          {
            "order": 6,
            "code": "M08.06",
            "groupName": "",
            "name": "Reporting Period Configuration"
          },
          {
            "order": 7,
            "code": "M08.07",
            "groupName": "",
            "name": "Numbering Configuration"
          },
          {
            "order": 8,
            "code": "M08.08",
            "groupName": "",
            "name": "Workflow Configuration"
          },
          {
            "order": 9,
            "code": "M08.09",
            "groupName": "",
            "name": "Database Migration Management"
          },
          {
            "order": 10,
            "code": "M08.10",
            "groupName": "",
            "name": "Database Health Monitoring"
          },
          {
            "order": 11,
            "code": "M08.11",
            "groupName": "",
            "name": "API Configuration"
          },
          {
            "order": 12,
            "code": "M08.12",
            "groupName": "",
            "name": "Integration Configuration"
          },
          {
            "order": 13,
            "code": "M08.13",
            "groupName": "",
            "name": "System Parameter Management"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 2,
    "code": "P2",
    "name": "CASH FLOW MANAGEMENT & TREASURY",
    "description": "Modul inti pengelolaan arus kas, penerimaan, pembayaran, likuiditas, utang, dan rekonsiliasi.",
    "modules": [
      {
        "moduleNumber": 9,
        "code": "M09",
        "name": "Cash Flow Management",
        "description": "Pengelolaan seluruh arus kas aktual dan proyeksi.",
        "submodules": [
          {
            "order": 1,
            "code": "M09.01",
            "groupName": "",
            "name": "Cash Flow Overview"
          },
          {
            "order": 2,
            "code": "M09.02",
            "groupName": "",
            "name": "Cash Flow Actual"
          },
          {
            "order": 3,
            "code": "M09.03",
            "groupName": "",
            "name": "Cash Flow Forecast"
          },
          {
            "order": 4,
            "code": "M09.04",
            "groupName": "",
            "name": "Cash Inflow Management"
          },
          {
            "order": 5,
            "code": "M09.05",
            "groupName": "",
            "name": "Cash Outflow Management"
          },
          {
            "order": 6,
            "code": "M09.06",
            "groupName": "",
            "name": "Operating Cash Flow"
          },
          {
            "order": 7,
            "code": "M09.07",
            "groupName": "",
            "name": "Investing Cash Flow"
          },
          {
            "order": 8,
            "code": "M09.08",
            "groupName": "",
            "name": "Financing Cash Flow"
          },
          {
            "order": 9,
            "code": "M09.09",
            "groupName": "",
            "name": "Direct Cash Flow Method"
          },
          {
            "order": 10,
            "code": "M09.10",
            "groupName": "",
            "name": "Indirect Cash Flow Method"
          },
          {
            "order": 11,
            "code": "M09.11",
            "groupName": "",
            "name": "Cash Flow Classification"
          },
          {
            "order": 12,
            "code": "M09.12",
            "groupName": "",
            "name": "Cash Flow by Category"
          },
          {
            "order": 13,
            "code": "M09.13",
            "groupName": "",
            "name": "Cash Flow by Account"
          },
          {
            "order": 14,
            "code": "M09.14",
            "groupName": "",
            "name": "Cash Flow by Company"
          },
          {
            "order": 15,
            "code": "M09.15",
            "groupName": "",
            "name": "Cash Flow by Entity"
          },
          {
            "order": 16,
            "code": "M09.16",
            "groupName": "",
            "name": "Cash Flow by Branch"
          },
          {
            "order": 17,
            "code": "M09.17",
            "groupName": "",
            "name": "Cash Flow by Currency"
          },
          {
            "order": 18,
            "code": "M09.18",
            "groupName": "",
            "name": "Daily Cash Flow"
          },
          {
            "order": 19,
            "code": "M09.19",
            "groupName": "",
            "name": "Weekly Cash Flow"
          },
          {
            "order": 20,
            "code": "M09.20",
            "groupName": "",
            "name": "Monthly Cash Flow"
          },
          {
            "order": 21,
            "code": "M09.21",
            "groupName": "",
            "name": "Quarterly Cash Flow"
          },
          {
            "order": 22,
            "code": "M09.22",
            "groupName": "",
            "name": "Annual Cash Flow"
          },
          {
            "order": 23,
            "code": "M09.23",
            "groupName": "",
            "name": "Historical Cash Flow"
          },
          {
            "order": 24,
            "code": "M09.24",
            "groupName": "",
            "name": "Cash Flow Comparison"
          },
          {
            "order": 25,
            "code": "M09.25",
            "groupName": "",
            "name": "Cash Flow Variance Analysis"
          },
          {
            "order": 26,
            "code": "M09.26",
            "groupName": "",
            "name": "Net Cash Flow Analysis"
          },
          {
            "order": 27,
            "code": "M09.27",
            "groupName": "",
            "name": "Cash Flow Consolidation"
          },
          {
            "order": 28,
            "code": "M09.28",
            "groupName": "",
            "name": "Cash Flow Reporting"
          }
        ]
      },
      {
        "moduleNumber": 10,
        "code": "M10",
        "name": "Cash Flow Forecasting",
        "description": "Proyeksi arus kas berdasarkan transaksi dan asumsi.",
        "submodules": [
          {
            "order": 1,
            "code": "M10.01",
            "groupName": "",
            "name": "Daily Cash Forecast"
          },
          {
            "order": 2,
            "code": "M10.02",
            "groupName": "",
            "name": "Weekly Cash Forecast"
          },
          {
            "order": 3,
            "code": "M10.03",
            "groupName": "",
            "name": "Monthly Cash Forecast"
          },
          {
            "order": 4,
            "code": "M10.04",
            "groupName": "",
            "name": "Quarterly Cash Forecast"
          },
          {
            "order": 5,
            "code": "M10.05",
            "groupName": "",
            "name": "Annual Cash Forecast"
          },
          {
            "order": 6,
            "code": "M10.06",
            "groupName": "",
            "name": "Short-Term Forecast"
          },
          {
            "order": 7,
            "code": "M10.07",
            "groupName": "",
            "name": "Medium-Term Forecast"
          },
          {
            "order": 8,
            "code": "M10.08",
            "groupName": "",
            "name": "Long-Term Forecast"
          },
          {
            "order": 9,
            "code": "M10.09",
            "groupName": "",
            "name": "Expected Inflow Forecast"
          },
          {
            "order": 10,
            "code": "M10.10",
            "groupName": "",
            "name": "Expected Outflow Forecast"
          },
          {
            "order": 11,
            "code": "M10.11",
            "groupName": "",
            "name": "Recurring Transaction Forecast"
          },
          {
            "order": 12,
            "code": "M10.12",
            "groupName": "",
            "name": "Contract-Based Forecast"
          },
          {
            "order": 13,
            "code": "M10.13",
            "groupName": "",
            "name": "Manual Assumption Forecast"
          },
          {
            "order": 14,
            "code": "M10.14",
            "groupName": "",
            "name": "Forecast Adjustment"
          },
          {
            "order": 15,
            "code": "M10.15",
            "groupName": "",
            "name": "Forecast Version Management"
          },
          {
            "order": 16,
            "code": "M10.16",
            "groupName": "",
            "name": "Forecast Accuracy Analysis"
          },
          {
            "order": 17,
            "code": "M10.17",
            "groupName": "",
            "name": "Forecast Variance Analysis"
          },
          {
            "order": 18,
            "code": "M10.18",
            "groupName": "",
            "name": "Forecast Scenario Comparison"
          }
        ]
      },
      {
        "moduleNumber": 11,
        "code": "M11",
        "name": "Cash Calendar Management",
        "description": "Pengelolaan jadwal penerimaan dan pembayaran.",
        "submodules": [
          {
            "order": 1,
            "code": "M11.01",
            "groupName": "",
            "name": "Daily Cash Calendar"
          },
          {
            "order": 2,
            "code": "M11.02",
            "groupName": "",
            "name": "Weekly Cash Calendar"
          },
          {
            "order": 3,
            "code": "M11.03",
            "groupName": "",
            "name": "Monthly Cash Calendar"
          },
          {
            "order": 4,
            "code": "M11.04",
            "groupName": "",
            "name": "Payment Schedule"
          },
          {
            "order": 5,
            "code": "M11.05",
            "groupName": "",
            "name": "Collection Schedule"
          },
          {
            "order": 6,
            "code": "M11.06",
            "groupName": "",
            "name": "Debt Payment Schedule"
          },
          {
            "order": 7,
            "code": "M11.07",
            "groupName": "",
            "name": "Interest Payment Schedule"
          },
          {
            "order": 8,
            "code": "M11.08",
            "groupName": "",
            "name": "Payroll Schedule"
          },
          {
            "order": 9,
            "code": "M11.09",
            "groupName": "",
            "name": "Tax Payment Schedule"
          },
          {
            "order": 10,
            "code": "M11.10",
            "groupName": "",
            "name": "Recurring Payment"
          },
          {
            "order": 11,
            "code": "M11.11",
            "groupName": "",
            "name": "Recurring Collection"
          },
          {
            "order": 12,
            "code": "M11.12",
            "groupName": "",
            "name": "Payment Due Date"
          },
          {
            "order": 13,
            "code": "M11.13",
            "groupName": "",
            "name": "Cash Event Calendar"
          },
          {
            "order": 14,
            "code": "M11.14",
            "groupName": "",
            "name": "Holiday Adjustment"
          },
          {
            "order": 15,
            "code": "M11.15",
            "groupName": "",
            "name": "Cash Calendar Alerts"
          }
        ]
      },
      {
        "moduleNumber": 12,
        "code": "M12",
        "name": "Accounts Receivable (AR) Management",
        "description": "Pengelolaan piutang usaha.",
        "submodules": [
          {
            "order": 1,
            "code": "M12.01",
            "groupName": "",
            "name": "Customer Receivables"
          },
          {
            "order": 2,
            "code": "M12.02",
            "groupName": "",
            "name": "Invoice Management"
          },
          {
            "order": 3,
            "code": "M12.03",
            "groupName": "",
            "name": "Invoice Registration"
          },
          {
            "order": 4,
            "code": "M12.04",
            "groupName": "",
            "name": "Invoice Due Date"
          },
          {
            "order": 5,
            "code": "M12.05",
            "groupName": "",
            "name": "Customer Payment Tracking"
          },
          {
            "order": 6,
            "code": "M12.06",
            "groupName": "",
            "name": "Collection Management"
          },
          {
            "order": 7,
            "code": "M12.07",
            "groupName": "",
            "name": "Collection Forecast"
          },
          {
            "order": 8,
            "code": "M12.08",
            "groupName": "",
            "name": "Receivable Aging"
          },
          {
            "order": 9,
            "code": "M12.09",
            "groupName": "",
            "name": "Overdue Receivables"
          },
          {
            "order": 10,
            "code": "M12.10",
            "groupName": "",
            "name": "Bad Debt Monitoring"
          },
          {
            "order": 11,
            "code": "M12.11",
            "groupName": "",
            "name": "Customer Credit Exposure"
          },
          {
            "order": 12,
            "code": "M12.12",
            "groupName": "",
            "name": "Receivable Reconciliation"
          },
          {
            "order": 13,
            "code": "M12.13",
            "groupName": "",
            "name": "Receivable Write-Off"
          },
          {
            "order": 14,
            "code": "M12.14",
            "groupName": "",
            "name": "Collection Performance"
          },
          {
            "order": 15,
            "code": "M12.15",
            "groupName": "",
            "name": "DSO Analysis"
          },
          {
            "order": 16,
            "code": "M12.16",
            "groupName": "",
            "name": "AR Reporting"
          }
        ]
      },
      {
        "moduleNumber": 13,
        "code": "M13",
        "name": "Accounts Payable (AP) Management",
        "description": "Pengelolaan utang usaha.",
        "submodules": [
          {
            "order": 1,
            "code": "M13.01",
            "groupName": "",
            "name": "Supplier Payables"
          },
          {
            "order": 2,
            "code": "M13.02",
            "groupName": "",
            "name": "Vendor Invoice Management"
          },
          {
            "order": 3,
            "code": "M13.03",
            "groupName": "",
            "name": "Invoice Registration"
          },
          {
            "order": 4,
            "code": "M13.04",
            "groupName": "",
            "name": "Invoice Verification"
          },
          {
            "order": 5,
            "code": "M13.05",
            "groupName": "",
            "name": "Payment Scheduling"
          },
          {
            "order": 6,
            "code": "M13.06",
            "groupName": "",
            "name": "Payment Processing"
          },
          {
            "order": 7,
            "code": "M13.07",
            "groupName": "",
            "name": "Payment Approval"
          },
          {
            "order": 8,
            "code": "M13.08",
            "groupName": "",
            "name": "Payment Forecast"
          },
          {
            "order": 9,
            "code": "M13.09",
            "groupName": "",
            "name": "Payable Aging"
          },
          {
            "order": 10,
            "code": "M13.10",
            "groupName": "",
            "name": "Overdue Payables"
          },
          {
            "order": 11,
            "code": "M13.11",
            "groupName": "",
            "name": "Supplier Payment Tracking"
          },
          {
            "order": 12,
            "code": "M13.12",
            "groupName": "",
            "name": "Supplier Exposure"
          },
          {
            "order": 13,
            "code": "M13.13",
            "groupName": "",
            "name": "Payment Prioritization"
          },
          {
            "order": 14,
            "code": "M13.14",
            "groupName": "",
            "name": "AP Reconciliation"
          },
          {
            "order": 15,
            "code": "M13.15",
            "groupName": "",
            "name": "DPO Analysis"
          },
          {
            "order": 16,
            "code": "M13.16",
            "groupName": "",
            "name": "AP Reporting"
          }
        ]
      },
      {
        "moduleNumber": 14,
        "code": "M14",
        "name": "Liquidity Management",
        "description": "Pengelolaan kemampuan perusahaan memenuhi kewajiban keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M14.01",
            "groupName": "",
            "name": "Liquidity Position"
          },
          {
            "order": 2,
            "code": "M14.02",
            "groupName": "",
            "name": "Available Liquidity"
          },
          {
            "order": 3,
            "code": "M14.03",
            "groupName": "",
            "name": "Liquidity Forecast"
          },
          {
            "order": 4,
            "code": "M14.04",
            "groupName": "",
            "name": "Liquidity Gap Analysis"
          },
          {
            "order": 5,
            "code": "M14.05",
            "groupName": "",
            "name": "Minimum Cash Requirement"
          },
          {
            "order": 6,
            "code": "M14.06",
            "groupName": "",
            "name": "Liquidity Buffer"
          },
          {
            "order": 7,
            "code": "M14.07",
            "groupName": "",
            "name": "Liquidity Surplus"
          },
          {
            "order": 8,
            "code": "M14.08",
            "groupName": "",
            "name": "Liquidity Deficit"
          },
          {
            "order": 9,
            "code": "M14.09",
            "groupName": "",
            "name": "Liquidity Ratio Monitoring"
          },
          {
            "order": 10,
            "code": "M14.10",
            "groupName": "",
            "name": "Short-Term Liquidity"
          },
          {
            "order": 11,
            "code": "M14.11",
            "groupName": "",
            "name": "Medium-Term Liquidity"
          },
          {
            "order": 12,
            "code": "M14.12",
            "groupName": "",
            "name": "Long-Term Liquidity"
          },
          {
            "order": 13,
            "code": "M14.13",
            "groupName": "",
            "name": "Liquidity Stress Monitoring"
          },
          {
            "order": 14,
            "code": "M14.14",
            "groupName": "",
            "name": "Liquidity Risk Assessment"
          },
          {
            "order": 15,
            "code": "M14.15",
            "groupName": "",
            "name": "Liquidity Optimization"
          },
          {
            "order": 16,
            "code": "M14.16",
            "groupName": "",
            "name": "Liquidity Reporting"
          }
        ]
      },
      {
        "moduleNumber": 15,
        "code": "M15",
        "name": "Debt & Loan Management",
        "description": "Pengelolaan pinjaman dan kewajiban pendanaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M15.01",
            "groupName": "",
            "name": "Loan Registration"
          },
          {
            "order": 2,
            "code": "M15.02",
            "groupName": "",
            "name": "Loan Facility Management"
          },
          {
            "order": 3,
            "code": "M15.03",
            "groupName": "",
            "name": "Debt Agreement Management"
          },
          {
            "order": 4,
            "code": "M15.04",
            "groupName": "",
            "name": "Principal Management"
          },
          {
            "order": 5,
            "code": "M15.05",
            "groupName": "",
            "name": "Interest Management"
          },
          {
            "order": 6,
            "code": "M15.06",
            "groupName": "",
            "name": "Interest Rate Management"
          },
          {
            "order": 7,
            "code": "M15.07",
            "groupName": "",
            "name": "Fixed Interest Rate"
          },
          {
            "order": 8,
            "code": "M15.08",
            "groupName": "",
            "name": "Floating Interest Rate"
          },
          {
            "order": 9,
            "code": "M15.09",
            "groupName": "",
            "name": "Installment Schedule"
          },
          {
            "order": 10,
            "code": "M15.10",
            "groupName": "",
            "name": "Debt Maturity Schedule"
          },
          {
            "order": 11,
            "code": "M15.11",
            "groupName": "",
            "name": "Debt Repayment"
          },
          {
            "order": 12,
            "code": "M15.12",
            "groupName": "",
            "name": "Loan Drawdown"
          },
          {
            "order": 13,
            "code": "M15.13",
            "groupName": "",
            "name": "Loan Outstanding"
          },
          {
            "order": 14,
            "code": "M15.14",
            "groupName": "",
            "name": "Debt Classification"
          },
          {
            "order": 15,
            "code": "M15.15",
            "groupName": "",
            "name": "Short-Term Debt"
          },
          {
            "order": 16,
            "code": "M15.16",
            "groupName": "",
            "name": "Long-Term Debt"
          },
          {
            "order": 17,
            "code": "M15.17",
            "groupName": "",
            "name": "Debt Covenant Monitoring"
          },
          {
            "order": 18,
            "code": "M15.18",
            "groupName": "",
            "name": "Debt Service Coverage"
          },
          {
            "order": 19,
            "code": "M15.19",
            "groupName": "",
            "name": "Debt Maturity Analysis"
          },
          {
            "order": 20,
            "code": "M15.20",
            "groupName": "",
            "name": "Debt Cost Analysis"
          },
          {
            "order": 21,
            "code": "M15.21",
            "groupName": "",
            "name": "Debt Exposure"
          },
          {
            "order": 22,
            "code": "M15.22",
            "groupName": "",
            "name": "Debt Reporting"
          }
        ]
      },
      {
        "moduleNumber": 16,
        "code": "M16",
        "name": "Bank Reconciliation Management",
        "description": "Pengelolaan rekonsiliasi rekening bank.",
        "submodules": [
          {
            "order": 1,
            "code": "M16.01",
            "groupName": "",
            "name": "Bank Statement Import"
          },
          {
            "order": 2,
            "code": "M16.02",
            "groupName": "",
            "name": "Bank Statement Processing"
          },
          {
            "order": 3,
            "code": "M16.03",
            "groupName": "",
            "name": "Bank Transaction Matching"
          },
          {
            "order": 4,
            "code": "M16.04",
            "groupName": "",
            "name": "Automatic Matching"
          },
          {
            "order": 5,
            "code": "M16.05",
            "groupName": "",
            "name": "Manual Matching"
          },
          {
            "order": 6,
            "code": "M16.06",
            "groupName": "",
            "name": "Unmatched Transaction"
          },
          {
            "order": 7,
            "code": "M16.07",
            "groupName": "",
            "name": "Outstanding Transaction"
          },
          {
            "order": 8,
            "code": "M16.08",
            "groupName": "",
            "name": "Bank Charges Identification"
          },
          {
            "order": 9,
            "code": "M16.09",
            "groupName": "",
            "name": "Bank Interest Identification"
          },
          {
            "order": 10,
            "code": "M16.10",
            "groupName": "",
            "name": "Reconciliation Adjustment"
          },
          {
            "order": 11,
            "code": "M16.11",
            "groupName": "",
            "name": "Reconciliation Approval"
          },
          {
            "order": 12,
            "code": "M16.12",
            "groupName": "",
            "name": "Reconciliation History"
          },
          {
            "order": 13,
            "code": "M16.13",
            "groupName": "",
            "name": "Reconciliation Exception"
          },
          {
            "order": 14,
            "code": "M16.14",
            "groupName": "",
            "name": "Reconciliation Reporting"
          }
        ]
      },
      {
        "moduleNumber": 17,
        "code": "M17",
        "name": "Treasury Management",
        "description": "Pengelolaan operasional treasury secara menyeluruh.",
        "submodules": [
          {
            "order": 1,
            "code": "M17.01",
            "groupName": "",
            "name": "Treasury Overview"
          },
          {
            "order": 2,
            "code": "M17.02",
            "groupName": "",
            "name": "Treasury Position"
          },
          {
            "order": 3,
            "code": "M17.03",
            "groupName": "",
            "name": "Cash Management"
          },
          {
            "order": 4,
            "code": "M17.04",
            "groupName": "",
            "name": "Bank Relationship Management"
          },
          {
            "order": 5,
            "code": "M17.05",
            "groupName": "",
            "name": "Fund Allocation"
          },
          {
            "order": 6,
            "code": "M17.06",
            "groupName": "",
            "name": "Fund Transfer"
          },
          {
            "order": 7,
            "code": "M17.07",
            "groupName": "",
            "name": "Cash Pooling"
          },
          {
            "order": 8,
            "code": "M17.08",
            "groupName": "",
            "name": "Intercompany Funding"
          },
          {
            "order": 9,
            "code": "M17.09",
            "groupName": "",
            "name": "Short-Term Investment Monitoring"
          },
          {
            "order": 10,
            "code": "M17.10",
            "groupName": "",
            "name": "Treasury Exposure"
          },
          {
            "order": 11,
            "code": "M17.11",
            "groupName": "",
            "name": "Treasury Risk"
          },
          {
            "order": 12,
            "code": "M17.12",
            "groupName": "",
            "name": "Treasury Forecast"
          },
          {
            "order": 13,
            "code": "M17.13",
            "groupName": "",
            "name": "Treasury Calendar"
          },
          {
            "order": 14,
            "code": "M17.14",
            "groupName": "",
            "name": "Treasury Approval"
          },
          {
            "order": 15,
            "code": "M17.15",
            "groupName": "",
            "name": "Treasury Reporting"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 3,
    "code": "P3",
    "name": "FINANCIAL INTELLIGENCE & FINANCIAL PLANNING",
    "description": "Modul analisis kinerja keuangan, budgeting, working capital, forecasting, skenario, dan stress testing.",
    "modules": [
      {
        "moduleNumber": 18,
        "code": "M18",
        "name": "Budget Management",
        "description": "Pengelolaan anggaran perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M18.01",
            "groupName": "",
            "name": "Annual Budget"
          },
          {
            "order": 2,
            "code": "M18.02",
            "groupName": "",
            "name": "Monthly Budget"
          },
          {
            "order": 3,
            "code": "M18.03",
            "groupName": "",
            "name": "Quarterly Budget"
          },
          {
            "order": 4,
            "code": "M18.04",
            "groupName": "",
            "name": "Department Budget"
          },
          {
            "order": 5,
            "code": "M18.05",
            "groupName": "",
            "name": "Company Budget"
          },
          {
            "order": 6,
            "code": "M18.06",
            "groupName": "",
            "name": "Entity Budget"
          },
          {
            "order": 7,
            "code": "M18.07",
            "groupName": "",
            "name": "Branch Budget"
          },
          {
            "order": 8,
            "code": "M18.08",
            "groupName": "",
            "name": "Project Budget"
          },
          {
            "order": 9,
            "code": "M18.09",
            "groupName": "",
            "name": "Cost Center Budget"
          },
          {
            "order": 10,
            "code": "M18.10",
            "groupName": "",
            "name": "Revenue Budget"
          },
          {
            "order": 11,
            "code": "M18.11",
            "groupName": "",
            "name": "Expense Budget"
          },
          {
            "order": 12,
            "code": "M18.12",
            "groupName": "",
            "name": "Operating Budget"
          },
          {
            "order": 13,
            "code": "M18.13",
            "groupName": "",
            "name": "Capital Expenditure Budget"
          },
          {
            "order": 14,
            "code": "M18.14",
            "groupName": "",
            "name": "Cash Budget"
          },
          {
            "order": 15,
            "code": "M18.15",
            "groupName": "",
            "name": "Budget Allocation"
          },
          {
            "order": 16,
            "code": "M18.16",
            "groupName": "",
            "name": "Budget Revision"
          },
          {
            "order": 17,
            "code": "M18.17",
            "groupName": "",
            "name": "Budget Versioning"
          },
          {
            "order": 18,
            "code": "M18.18",
            "groupName": "",
            "name": "Budget Approval"
          },
          {
            "order": 19,
            "code": "M18.19",
            "groupName": "",
            "name": "Budget Monitoring"
          },
          {
            "order": 20,
            "code": "M18.20",
            "groupName": "",
            "name": "Budget Utilization"
          },
          {
            "order": 21,
            "code": "M18.21",
            "groupName": "",
            "name": "Budget vs Actual"
          },
          {
            "order": 22,
            "code": "M18.22",
            "groupName": "",
            "name": "Budget Variance Analysis"
          },
          {
            "order": 23,
            "code": "M18.23",
            "groupName": "",
            "name": "Budget Forecast"
          },
          {
            "order": 24,
            "code": "M18.24",
            "groupName": "",
            "name": "Budget Reporting"
          }
        ]
      },
      {
        "moduleNumber": 19,
        "code": "M19",
        "name": "Financial Performance Management",
        "description": "Analisis kinerja keuangan perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M19.01",
            "groupName": "",
            "name": "Financial Performance Overview"
          },
          {
            "order": 2,
            "code": "M19.02",
            "groupName": "",
            "name": "Revenue Analysis"
          },
          {
            "order": 3,
            "code": "M19.03",
            "groupName": "",
            "name": "Expense Analysis"
          },
          {
            "order": 4,
            "code": "M19.04",
            "groupName": "",
            "name": "Operating Profit Analysis"
          },
          {
            "order": 5,
            "code": "M19.05",
            "groupName": "",
            "name": "EBITDA Analysis"
          },
          {
            "order": 6,
            "code": "M19.06",
            "groupName": "",
            "name": "EBIT Analysis"
          },
          {
            "order": 7,
            "code": "M19.07",
            "groupName": "",
            "name": "Net Profit Analysis"
          },
          {
            "order": 8,
            "code": "M19.08",
            "groupName": "",
            "name": "Gross Margin Analysis"
          },
          {
            "order": 9,
            "code": "M19.09",
            "groupName": "",
            "name": "Operating Margin Analysis"
          },
          {
            "order": 10,
            "code": "M19.10",
            "groupName": "",
            "name": "Net Margin Analysis"
          },
          {
            "order": 11,
            "code": "M19.11",
            "groupName": "",
            "name": "Financial Growth Analysis"
          },
          {
            "order": 12,
            "code": "M19.12",
            "groupName": "",
            "name": "Period-over-Period Comparison"
          },
          {
            "order": 13,
            "code": "M19.13",
            "groupName": "",
            "name": "Year-over-Year Comparison"
          },
          {
            "order": 14,
            "code": "M19.14",
            "groupName": "",
            "name": "Actual vs Budget"
          },
          {
            "order": 15,
            "code": "M19.15",
            "groupName": "",
            "name": "Actual vs Forecast"
          },
          {
            "order": 16,
            "code": "M19.16",
            "groupName": "",
            "name": "Financial Performance by Company"
          },
          {
            "order": 17,
            "code": "M19.17",
            "groupName": "",
            "name": "Financial Performance by Entity"
          },
          {
            "order": 18,
            "code": "M19.18",
            "groupName": "",
            "name": "Financial Performance by Department"
          },
          {
            "order": 19,
            "code": "M19.19",
            "groupName": "",
            "name": "Financial Performance by Business Unit"
          },
          {
            "order": 20,
            "code": "M19.20",
            "groupName": "",
            "name": "Financial Performance Reporting"
          }
        ]
      },
      {
        "moduleNumber": 20,
        "code": "M20",
        "name": "Working Capital Management",
        "description": "Pengelolaan modal kerja.",
        "submodules": [
          {
            "order": 1,
            "code": "M20.01",
            "groupName": "",
            "name": "Working Capital Overview"
          },
          {
            "order": 2,
            "code": "M20.02",
            "groupName": "",
            "name": "Net Working Capital"
          },
          {
            "order": 3,
            "code": "M20.03",
            "groupName": "",
            "name": "Current Assets Analysis"
          },
          {
            "order": 4,
            "code": "M20.04",
            "groupName": "",
            "name": "Current Liabilities Analysis"
          },
          {
            "order": 5,
            "code": "M20.05",
            "groupName": "",
            "name": "Accounts Receivable Analysis"
          },
          {
            "order": 6,
            "code": "M20.06",
            "groupName": "",
            "name": "Accounts Payable Analysis"
          },
          {
            "order": 7,
            "code": "M20.07",
            "groupName": "",
            "name": "Inventory Analysis"
          },
          {
            "order": 8,
            "code": "M20.08",
            "groupName": "",
            "name": "DSO Analysis"
          },
          {
            "order": 9,
            "code": "M20.09",
            "groupName": "",
            "name": "DPO Analysis"
          },
          {
            "order": 10,
            "code": "M20.10",
            "groupName": "",
            "name": "DIO Analysis"
          },
          {
            "order": 11,
            "code": "M20.11",
            "groupName": "",
            "name": "Cash Conversion Cycle"
          },
          {
            "order": 12,
            "code": "M20.12",
            "groupName": "",
            "name": "Working Capital Forecast"
          },
          {
            "order": 13,
            "code": "M20.13",
            "groupName": "",
            "name": "Working Capital Optimization"
          },
          {
            "order": 14,
            "code": "M20.14",
            "groupName": "",
            "name": "Working Capital Efficiency"
          },
          {
            "order": 15,
            "code": "M20.15",
            "groupName": "",
            "name": "Working Capital Trend"
          },
          {
            "order": 16,
            "code": "M20.16",
            "groupName": "",
            "name": "Working Capital Risk"
          },
          {
            "order": 17,
            "code": "M20.17",
            "groupName": "",
            "name": "Working Capital Reporting"
          }
        ]
      },
      {
        "moduleNumber": 21,
        "code": "M21",
        "name": "Financial Ratio Analysis",
        "description": "Analisis rasio keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M21.01",
            "groupName": "Liquidity Ratios",
            "name": "Current Ratio"
          },
          {
            "order": 2,
            "code": "M21.02",
            "groupName": "Liquidity Ratios",
            "name": "Quick Ratio"
          },
          {
            "order": 3,
            "code": "M21.03",
            "groupName": "Liquidity Ratios",
            "name": "Cash Ratio"
          },
          {
            "order": 4,
            "code": "M21.04",
            "groupName": "Solvency Ratios",
            "name": "Debt to Equity Ratio"
          },
          {
            "order": 5,
            "code": "M21.05",
            "groupName": "Solvency Ratios",
            "name": "Debt Ratio"
          },
          {
            "order": 6,
            "code": "M21.06",
            "groupName": "Solvency Ratios",
            "name": "Interest Coverage Ratio"
          },
          {
            "order": 7,
            "code": "M21.07",
            "groupName": "Solvency Ratios",
            "name": "Debt Service Coverage Ratio (DSCR)"
          },
          {
            "order": 8,
            "code": "M21.08",
            "groupName": "Profitability Ratios",
            "name": "Gross Profit Margin"
          },
          {
            "order": 9,
            "code": "M21.09",
            "groupName": "Profitability Ratios",
            "name": "Operating Profit Margin"
          },
          {
            "order": 10,
            "code": "M21.10",
            "groupName": "Profitability Ratios",
            "name": "Net Profit Margin"
          },
          {
            "order": 11,
            "code": "M21.11",
            "groupName": "Profitability Ratios",
            "name": "Return on Assets (ROA)"
          },
          {
            "order": 12,
            "code": "M21.12",
            "groupName": "Profitability Ratios",
            "name": "Return on Equity (ROE)"
          },
          {
            "order": 13,
            "code": "M21.13",
            "groupName": "Efficiency Ratios",
            "name": "Asset Turnover"
          },
          {
            "order": 14,
            "code": "M21.14",
            "groupName": "Efficiency Ratios",
            "name": "Inventory Turnover"
          },
          {
            "order": 15,
            "code": "M21.15",
            "groupName": "Efficiency Ratios",
            "name": "Receivable Turnover"
          },
          {
            "order": 16,
            "code": "M21.16",
            "groupName": "Efficiency Ratios",
            "name": "Payable Turnover"
          },
          {
            "order": 17,
            "code": "M21.17",
            "groupName": "Analytical Submodules",
            "name": "Ratio Calculation Engine"
          },
          {
            "order": 18,
            "code": "M21.18",
            "groupName": "Analytical Submodules",
            "name": "Ratio Trend Analysis"
          },
          {
            "order": 19,
            "code": "M21.19",
            "groupName": "Analytical Submodules",
            "name": "Ratio Benchmarking"
          },
          {
            "order": 20,
            "code": "M21.20",
            "groupName": "Analytical Submodules",
            "name": "Ratio Comparison"
          },
          {
            "order": 21,
            "code": "M21.21",
            "groupName": "Analytical Submodules",
            "name": "Financial Health Assessment"
          },
          {
            "order": 22,
            "code": "M21.22",
            "groupName": "Analytical Submodules",
            "name": "Financial Ratio Reporting"
          }
        ]
      },
      {
        "moduleNumber": 22,
        "code": "M22",
        "name": "Financial Forecast Engine",
        "description": "Mesin perhitungan dan proyeksi keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M22.01",
            "groupName": "",
            "name": "Forecast Configuration"
          },
          {
            "order": 2,
            "code": "M22.02",
            "groupName": "",
            "name": "Forecast Assumption Management"
          },
          {
            "order": 3,
            "code": "M22.03",
            "groupName": "",
            "name": "Historical Data Analysis"
          },
          {
            "order": 4,
            "code": "M22.04",
            "groupName": "",
            "name": "Revenue Forecast"
          },
          {
            "order": 5,
            "code": "M22.05",
            "groupName": "",
            "name": "Expense Forecast"
          },
          {
            "order": 6,
            "code": "M22.06",
            "groupName": "",
            "name": "Cash Inflow Forecast"
          },
          {
            "order": 7,
            "code": "M22.07",
            "groupName": "",
            "name": "Cash Outflow Forecast"
          },
          {
            "order": 8,
            "code": "M22.08",
            "groupName": "",
            "name": "Cash Balance Forecast"
          },
          {
            "order": 9,
            "code": "M22.09",
            "groupName": "",
            "name": "Working Capital Forecast"
          },
          {
            "order": 10,
            "code": "M22.10",
            "groupName": "",
            "name": "AR Forecast"
          },
          {
            "order": 11,
            "code": "M22.11",
            "groupName": "",
            "name": "AP Forecast"
          },
          {
            "order": 12,
            "code": "M22.12",
            "groupName": "",
            "name": "Debt Forecast"
          },
          {
            "order": 13,
            "code": "M22.13",
            "groupName": "",
            "name": "Interest Forecast"
          },
          {
            "order": 14,
            "code": "M22.14",
            "groupName": "",
            "name": "Budget Forecast"
          },
          {
            "order": 15,
            "code": "M22.15",
            "groupName": "",
            "name": "Financial Statement Forecast"
          },
          {
            "order": 16,
            "code": "M22.16",
            "groupName": "",
            "name": "Forecast Method Management"
          },
          {
            "order": 17,
            "code": "M22.17",
            "groupName": "",
            "name": "Forecast Versioning"
          },
          {
            "order": 18,
            "code": "M22.18",
            "groupName": "",
            "name": "Forecast Accuracy Measurement"
          },
          {
            "order": 19,
            "code": "M22.19",
            "groupName": "",
            "name": "Forecast Recalculation"
          },
          {
            "order": 20,
            "code": "M22.20",
            "groupName": "",
            "name": "Forecast Audit Trail"
          }
        ]
      },
      {
        "moduleNumber": 23,
        "code": "M23",
        "name": "Scenario Management",
        "description": "Pengelolaan simulasi kondisi keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M23.01",
            "groupName": "",
            "name": "Base Scenario"
          },
          {
            "order": 2,
            "code": "M23.02",
            "groupName": "",
            "name": "Optimistic Scenario"
          },
          {
            "order": 3,
            "code": "M23.03",
            "groupName": "",
            "name": "Pessimistic Scenario"
          },
          {
            "order": 4,
            "code": "M23.04",
            "groupName": "",
            "name": "Custom Scenario"
          },
          {
            "order": 5,
            "code": "M23.05",
            "groupName": "",
            "name": "Management Scenario"
          },
          {
            "order": 6,
            "code": "M23.06",
            "groupName": "",
            "name": "Scenario Builder"
          },
          {
            "order": 7,
            "code": "M23.07",
            "groupName": "",
            "name": "Scenario Assumption"
          },
          {
            "order": 8,
            "code": "M23.08",
            "groupName": "",
            "name": "Scenario Variables"
          },
          {
            "order": 9,
            "code": "M23.09",
            "groupName": "",
            "name": "Scenario Calculation"
          },
          {
            "order": 10,
            "code": "M23.10",
            "groupName": "",
            "name": "Scenario Recalculation"
          },
          {
            "order": 11,
            "code": "M23.11",
            "groupName": "",
            "name": "Scenario Comparison"
          },
          {
            "order": 12,
            "code": "M23.12",
            "groupName": "",
            "name": "Scenario Versioning"
          },
          {
            "order": 13,
            "code": "M23.13",
            "groupName": "",
            "name": "Scenario Snapshot"
          },
          {
            "order": 14,
            "code": "M23.14",
            "groupName": "",
            "name": "Scenario Impact Analysis"
          },
          {
            "order": 15,
            "code": "M23.15",
            "groupName": "",
            "name": "Scenario Cash Flow"
          },
          {
            "order": 16,
            "code": "M23.16",
            "groupName": "",
            "name": "Scenario Liquidity"
          },
          {
            "order": 17,
            "code": "M23.17",
            "groupName": "",
            "name": "Scenario Budget"
          },
          {
            "order": 18,
            "code": "M23.18",
            "groupName": "",
            "name": "Scenario Reporting"
          }
        ]
      },
      {
        "moduleNumber": 24,
        "code": "M24",
        "name": "Financial Stress Testing",
        "description": "Pengujian ketahanan keuangan perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M24.01",
            "groupName": "",
            "name": "Stress Test Configuration"
          },
          {
            "order": 2,
            "code": "M24.02",
            "groupName": "",
            "name": "Stress Test Assumptions"
          },
          {
            "order": 3,
            "code": "M24.03",
            "groupName": "",
            "name": "Liquidity Stress Test"
          },
          {
            "order": 4,
            "code": "M24.04",
            "groupName": "",
            "name": "Cash Flow Stress Test"
          },
          {
            "order": 5,
            "code": "M24.05",
            "groupName": "",
            "name": "Revenue Stress Test"
          },
          {
            "order": 6,
            "code": "M24.06",
            "groupName": "",
            "name": "Expense Stress Test"
          },
          {
            "order": 7,
            "code": "M24.07",
            "groupName": "",
            "name": "Working Capital Stress Test"
          },
          {
            "order": 8,
            "code": "M24.08",
            "groupName": "",
            "name": "Debt Stress Test"
          },
          {
            "order": 9,
            "code": "M24.09",
            "groupName": "",
            "name": "Interest Rate Stress Test"
          },
          {
            "order": 10,
            "code": "M24.10",
            "groupName": "",
            "name": "FX Stress Test"
          },
          {
            "order": 11,
            "code": "M24.11",
            "groupName": "",
            "name": "Commodity Price Stress Test"
          },
          {
            "order": 12,
            "code": "M24.12",
            "groupName": "",
            "name": "Combined Stress Scenario"
          },
          {
            "order": 13,
            "code": "M24.13",
            "groupName": "",
            "name": "Stress Impact Calculation"
          },
          {
            "order": 14,
            "code": "M24.14",
            "groupName": "",
            "name": "Stress Severity Assessment"
          },
          {
            "order": 15,
            "code": "M24.15",
            "groupName": "",
            "name": "Financial Resilience Analysis"
          },
          {
            "order": 16,
            "code": "M24.16",
            "groupName": "",
            "name": "Stress Test Comparison"
          },
          {
            "order": 17,
            "code": "M24.17",
            "groupName": "",
            "name": "Stress Test Reporting"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 4,
    "code": "P4",
    "name": "MACRO & INDUSTRY INTELLIGENCE",
    "description": "Modul pemantauan ekonomi makro, informasi eksternal, dampak industri, komoditas, dan sensitivitas keuangan.",
    "modules": [
      {
        "moduleNumber": 25,
        "code": "M25",
        "name": "Macro Economic Intelligence",
        "description": "Pemantauan kondisi ekonomi makro.",
        "submodules": [
          {
            "order": 1,
            "code": "M25.01",
            "groupName": "",
            "name": "Macro Intelligence Overview"
          },
          {
            "order": 2,
            "code": "M25.02",
            "groupName": "",
            "name": "GDP Monitoring"
          },
          {
            "order": 3,
            "code": "M25.03",
            "groupName": "",
            "name": "Inflation Monitoring"
          },
          {
            "order": 4,
            "code": "M25.04",
            "groupName": "",
            "name": "Interest Rate Monitoring"
          },
          {
            "order": 5,
            "code": "M25.05",
            "groupName": "",
            "name": "Exchange Rate Monitoring"
          },
          {
            "order": 6,
            "code": "M25.06",
            "groupName": "",
            "name": "Central Bank Rate Monitoring"
          },
          {
            "order": 7,
            "code": "M25.07",
            "groupName": "",
            "name": "Government Bond Yield"
          },
          {
            "order": 8,
            "code": "M25.08",
            "groupName": "",
            "name": "Unemployment Indicator"
          },
          {
            "order": 9,
            "code": "M25.09",
            "groupName": "",
            "name": "Economic Growth Indicator"
          },
          {
            "order": 10,
            "code": "M25.10",
            "groupName": "",
            "name": "Purchasing Managers' Index (PMI)"
          },
          {
            "order": 11,
            "code": "M25.11",
            "groupName": "",
            "name": "Consumer Confidence"
          },
          {
            "order": 12,
            "code": "M25.12",
            "groupName": "",
            "name": "Trade Balance"
          },
          {
            "order": 13,
            "code": "M25.13",
            "groupName": "",
            "name": "Economic Forecast"
          },
          {
            "order": 14,
            "code": "M25.14",
            "groupName": "",
            "name": "Macro Historical Data"
          },
          {
            "order": 15,
            "code": "M25.15",
            "groupName": "",
            "name": "Macro Trend Analysis"
          },
          {
            "order": 16,
            "code": "M25.16",
            "groupName": "",
            "name": "Macro Indicator Comparison"
          },
          {
            "order": 17,
            "code": "M25.17",
            "groupName": "",
            "name": "Macro Data Source Management"
          },
          {
            "order": 18,
            "code": "M25.18",
            "groupName": "",
            "name": "Macro Data Quality Monitoring"
          }
        ]
      },
      {
        "moduleNumber": 26,
        "code": "M26",
        "name": "External Data Connector Management",
        "description": "Integrasi data eksternal.",
        "submodules": [
          {
            "order": 1,
            "code": "M26.01",
            "groupName": "",
            "name": "Economic Data Connector"
          },
          {
            "order": 2,
            "code": "M26.02",
            "groupName": "",
            "name": "Exchange Rate Connector"
          },
          {
            "order": 3,
            "code": "M26.03",
            "groupName": "",
            "name": "Interest Rate Connector"
          },
          {
            "order": 4,
            "code": "M26.04",
            "groupName": "",
            "name": "Commodity Price Connector"
          },
          {
            "order": 5,
            "code": "M26.05",
            "groupName": "",
            "name": "Financial Market Data Connector"
          },
          {
            "order": 6,
            "code": "M26.06",
            "groupName": "",
            "name": "Government Data Connector"
          },
          {
            "order": 7,
            "code": "M26.07",
            "groupName": "",
            "name": "Central Bank Data Connector"
          },
          {
            "order": 8,
            "code": "M26.08",
            "groupName": "",
            "name": "Industry Data Connector"
          },
          {
            "order": 9,
            "code": "M26.09",
            "groupName": "",
            "name": "Weather Data Connector jika relevan"
          },
          {
            "order": 10,
            "code": "M26.10",
            "groupName": "",
            "name": "External API Management"
          },
          {
            "order": 11,
            "code": "M26.11",
            "groupName": "",
            "name": "API Authentication"
          },
          {
            "order": 12,
            "code": "M26.12",
            "groupName": "",
            "name": "Data Mapping"
          },
          {
            "order": 13,
            "code": "M26.13",
            "groupName": "",
            "name": "Data Synchronization"
          },
          {
            "order": 14,
            "code": "M26.14",
            "groupName": "",
            "name": "Scheduled Data Fetching"
          },
          {
            "order": 15,
            "code": "M26.15",
            "groupName": "",
            "name": "Data Validation"
          },
          {
            "order": 16,
            "code": "M26.16",
            "groupName": "",
            "name": "Data Normalization"
          },
          {
            "order": 17,
            "code": "M26.17",
            "groupName": "",
            "name": "Data Freshness Monitoring"
          },
          {
            "order": 18,
            "code": "M26.18",
            "groupName": "",
            "name": "Connector Error Monitoring"
          },
          {
            "order": 19,
            "code": "M26.19",
            "groupName": "",
            "name": "Connector Logs"
          }
        ]
      },
      {
        "moduleNumber": 27,
        "code": "M27",
        "name": "News & Market Intelligence",
        "description": "Pengumpulan dan analisis berita eksternal.",
        "submodules": [
          {
            "order": 1,
            "code": "M27.01",
            "groupName": "",
            "name": "News Aggregation"
          },
          {
            "order": 2,
            "code": "M27.02",
            "groupName": "",
            "name": "Economic News"
          },
          {
            "order": 3,
            "code": "M27.03",
            "groupName": "",
            "name": "Financial News"
          },
          {
            "order": 4,
            "code": "M27.04",
            "groupName": "",
            "name": "Industry News"
          },
          {
            "order": 5,
            "code": "M27.05",
            "groupName": "",
            "name": "Commodity News"
          },
          {
            "order": 6,
            "code": "M27.06",
            "groupName": "",
            "name": "Banking News"
          },
          {
            "order": 7,
            "code": "M27.07",
            "groupName": "",
            "name": "Government Policy News"
          },
          {
            "order": 8,
            "code": "M27.08",
            "groupName": "",
            "name": "Central Bank News"
          },
          {
            "order": 9,
            "code": "M27.09",
            "groupName": "",
            "name": "Geopolitical News"
          },
          {
            "order": 10,
            "code": "M27.10",
            "groupName": "",
            "name": "News Categorization"
          },
          {
            "order": 11,
            "code": "M27.11",
            "groupName": "",
            "name": "News Search"
          },
          {
            "order": 12,
            "code": "M27.12",
            "groupName": "",
            "name": "News Filtering"
          },
          {
            "order": 13,
            "code": "M27.13",
            "groupName": "",
            "name": "News Timeline"
          },
          {
            "order": 14,
            "code": "M27.14",
            "groupName": "",
            "name": "News Source Management"
          },
          {
            "order": 15,
            "code": "M27.15",
            "groupName": "",
            "name": "News Relevance Analysis"
          },
          {
            "order": 16,
            "code": "M27.16",
            "groupName": "",
            "name": "Duplicate News Detection"
          },
          {
            "order": 17,
            "code": "M27.17",
            "groupName": "",
            "name": "News Impact Identification"
          },
          {
            "order": 18,
            "code": "M27.18",
            "groupName": "",
            "name": "News Archive"
          }
        ]
      },
      {
        "moduleNumber": 28,
        "code": "M28",
        "name": "Macro Impact Scoring",
        "description": "Pengukuran dampak ekonomi makro terhadap perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M28.01",
            "groupName": "",
            "name": "Macro Exposure Assessment"
          },
          {
            "order": 2,
            "code": "M28.02",
            "groupName": "",
            "name": "Impact Probability"
          },
          {
            "order": 3,
            "code": "M28.03",
            "groupName": "",
            "name": "Impact Severity"
          },
          {
            "order": 4,
            "code": "M28.04",
            "groupName": "",
            "name": "Impact Urgency"
          },
          {
            "order": 5,
            "code": "M28.05",
            "groupName": "",
            "name": "Impact Duration"
          },
          {
            "order": 6,
            "code": "M28.06",
            "groupName": "",
            "name": "Industry Relevance"
          },
          {
            "order": 7,
            "code": "M28.07",
            "groupName": "",
            "name": "Impact Scoring Engine"
          },
          {
            "order": 8,
            "code": "M28.08",
            "groupName": "",
            "name": "Financial Impact Estimation"
          },
          {
            "order": 9,
            "code": "M28.09",
            "groupName": "",
            "name": "Entity-Level Impact"
          },
          {
            "order": 10,
            "code": "M28.10",
            "groupName": "",
            "name": "Company-Level Impact"
          },
          {
            "order": 11,
            "code": "M28.11",
            "groupName": "",
            "name": "Group-Level Impact"
          },
          {
            "order": 12,
            "code": "M28.12",
            "groupName": "",
            "name": "Macro Risk Classification"
          },
          {
            "order": 13,
            "code": "M28.13",
            "groupName": "",
            "name": "Impact Ranking"
          },
          {
            "order": 14,
            "code": "M28.14",
            "groupName": "",
            "name": "Impact Trend"
          },
          {
            "order": 15,
            "code": "M28.15",
            "groupName": "",
            "name": "Impact Explanation"
          },
          {
            "order": 16,
            "code": "M28.16",
            "groupName": "",
            "name": "Impact Monitoring"
          },
          {
            "order": 17,
            "code": "M28.17",
            "groupName": "",
            "name": "Impact Reporting"
          }
        ]
      },
      {
        "moduleNumber": 29,
        "code": "M29",
        "name": "Industry Intelligence Management",
        "description": "Analisis kondisi industri dan sektor usaha.",
        "submodules": [
          {
            "order": 1,
            "code": "M29.01",
            "groupName": "",
            "name": "Industry Classification"
          },
          {
            "order": 2,
            "code": "M29.02",
            "groupName": "",
            "name": "Industry Profile"
          },
          {
            "order": 3,
            "code": "M29.03",
            "groupName": "",
            "name": "Industry Benchmark"
          },
          {
            "order": 4,
            "code": "M29.04",
            "groupName": "",
            "name": "Industry Economic Indicators"
          },
          {
            "order": 5,
            "code": "M29.05",
            "groupName": "",
            "name": "Industry Financial Indicators"
          },
          {
            "order": 6,
            "code": "M29.06",
            "groupName": "",
            "name": "Industry Growth Analysis"
          },
          {
            "order": 7,
            "code": "M29.07",
            "groupName": "",
            "name": "Industry Cost Structure"
          },
          {
            "order": 8,
            "code": "M29.08",
            "groupName": "",
            "name": "Industry Revenue Drivers"
          },
          {
            "order": 9,
            "code": "M29.09",
            "groupName": "",
            "name": "Industry Risk Factors"
          },
          {
            "order": 10,
            "code": "M29.10",
            "groupName": "",
            "name": "Industry News"
          },
          {
            "order": 11,
            "code": "M29.11",
            "groupName": "",
            "name": "Industry Forecast"
          },
          {
            "order": 12,
            "code": "M29.12",
            "groupName": "",
            "name": "Industry Comparison"
          },
          {
            "order": 13,
            "code": "M29.13",
            "groupName": "",
            "name": "Industry Exposure"
          },
          {
            "order": 14,
            "code": "M29.14",
            "groupName": "",
            "name": "Industry Intelligence Reporting"
          }
        ]
      },
      {
        "moduleNumber": 30,
        "code": "M30",
        "name": "Industry Financial Templates",
        "description": "Template keuangan sesuai karakteristik industri. Setiap template dapat memiliki: - Industry KPI; - Industry Financial Ratios; - Industry Cost Structure; - Industry Revenue Drivers; - Industry Cash Flow Drivers; - Industry Working Capital Indicators; - Industry Risk Indicators; - Industry Forecast Assumptions; - Industry Benchmark;",
        "submodules": [
          {
            "order": 1,
            "code": "M30.01",
            "groupName": "",
            "name": "Manufacturing Template"
          },
          {
            "order": 2,
            "code": "M30.02",
            "groupName": "",
            "name": "Trading Template"
          },
          {
            "order": 3,
            "code": "M30.03",
            "groupName": "",
            "name": "Distribution Template"
          },
          {
            "order": 4,
            "code": "M30.04",
            "groupName": "",
            "name": "Retail Template"
          },
          {
            "order": 5,
            "code": "M30.05",
            "groupName": "",
            "name": "Construction Template"
          },
          {
            "order": 6,
            "code": "M30.06",
            "groupName": "",
            "name": "Property Template"
          },
          {
            "order": 7,
            "code": "M30.07",
            "groupName": "",
            "name": "Mining Template"
          },
          {
            "order": 8,
            "code": "M30.08",
            "groupName": "",
            "name": "Plantation Template"
          },
          {
            "order": 9,
            "code": "M30.09",
            "groupName": "",
            "name": "Agriculture Template"
          },
          {
            "order": 10,
            "code": "M30.10",
            "groupName": "",
            "name": "Logistics Template"
          },
          {
            "order": 11,
            "code": "M30.11",
            "groupName": "",
            "name": "Healthcare Template"
          },
          {
            "order": 12,
            "code": "M30.12",
            "groupName": "",
            "name": "Hospitality Template"
          },
          {
            "order": 13,
            "code": "M30.13",
            "groupName": "",
            "name": "Energy Template"
          },
          {
            "order": 14,
            "code": "M30.14",
            "groupName": "",
            "name": "Services Template"
          }
        ]
      },
      {
        "moduleNumber": 31,
        "code": "M31",
        "name": "Commodity Price Intelligence",
        "description": "Pemantauan harga komoditas dan pengaruhnya terhadap perusahaan.",
        "submodules": [
          {
            "order": 1,
            "code": "M31.01",
            "groupName": "",
            "name": "Commodity Master"
          },
          {
            "order": 2,
            "code": "M31.02",
            "groupName": "",
            "name": "Commodity Price Monitoring"
          },
          {
            "order": 3,
            "code": "M31.03",
            "groupName": "",
            "name": "Commodity Historical Data"
          },
          {
            "order": 4,
            "code": "M31.04",
            "groupName": "",
            "name": "Commodity Price Forecast"
          },
          {
            "order": 5,
            "code": "M31.05",
            "groupName": "",
            "name": "Commodity Price Trend"
          },
          {
            "order": 6,
            "code": "M31.06",
            "groupName": "",
            "name": "Commodity Price Volatility"
          },
          {
            "order": 7,
            "code": "M31.07",
            "groupName": "",
            "name": "Commodity Exposure"
          },
          {
            "order": 8,
            "code": "M31.08",
            "groupName": "",
            "name": "Purchase Exposure"
          },
          {
            "order": 9,
            "code": "M31.09",
            "groupName": "",
            "name": "Sales Exposure"
          },
          {
            "order": 10,
            "code": "M31.10",
            "groupName": "",
            "name": "Hedged Exposure"
          },
          {
            "order": 11,
            "code": "M31.11",
            "groupName": "",
            "name": "Unhedged Exposure"
          },
          {
            "order": 12,
            "code": "M31.12",
            "groupName": "",
            "name": "Commodity Contract Monitoring"
          },
          {
            "order": 13,
            "code": "M31.13",
            "groupName": "",
            "name": "Commodity Correlation"
          },
          {
            "order": 14,
            "code": "M31.14",
            "groupName": "",
            "name": "Commodity Risk Assessment"
          },
          {
            "order": 15,
            "code": "M31.15",
            "groupName": "",
            "name": "Commodity Impact Analysis"
          },
          {
            "order": 16,
            "code": "M31.16",
            "groupName": "",
            "name": "Commodity Reporting"
          }
        ]
      },
      {
        "moduleNumber": 32,
        "code": "M32",
        "name": "Financial Sensitivity Analysis",
        "description": "Analisis sensitivitas terhadap variabel keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M32.01",
            "groupName": "",
            "name": "FX Sensitivity"
          },
          {
            "order": 2,
            "code": "M32.02",
            "groupName": "",
            "name": "Interest Rate Sensitivity"
          },
          {
            "order": 3,
            "code": "M32.03",
            "groupName": "",
            "name": "Inflation Sensitivity"
          },
          {
            "order": 4,
            "code": "M32.04",
            "groupName": "",
            "name": "Commodity Sensitivity"
          },
          {
            "order": 5,
            "code": "M32.05",
            "groupName": "",
            "name": "Revenue Sensitivity"
          },
          {
            "order": 6,
            "code": "M32.06",
            "groupName": "",
            "name": "Operating Cost Sensitivity"
          },
          {
            "order": 7,
            "code": "M32.07",
            "groupName": "",
            "name": "Profit Sensitivity"
          },
          {
            "order": 8,
            "code": "M32.08",
            "groupName": "",
            "name": "Cash Flow Sensitivity"
          },
          {
            "order": 9,
            "code": "M32.09",
            "groupName": "",
            "name": "Liquidity Sensitivity"
          },
          {
            "order": 10,
            "code": "M32.10",
            "groupName": "",
            "name": "Debt Sensitivity"
          },
          {
            "order": 11,
            "code": "M32.11",
            "groupName": "",
            "name": "Sensitivity Assumption"
          },
          {
            "order": 12,
            "code": "M32.12",
            "groupName": "",
            "name": "Sensitivity Matrix"
          },
          {
            "order": 13,
            "code": "M32.13",
            "groupName": "",
            "name": "Tornado Analysis"
          },
          {
            "order": 14,
            "code": "M32.14",
            "groupName": "",
            "name": "Multi-Variable Sensitivity"
          },
          {
            "order": 15,
            "code": "M32.15",
            "groupName": "",
            "name": "Sensitivity Scenario Comparison"
          },
          {
            "order": 16,
            "code": "M32.16",
            "groupName": "",
            "name": "Sensitivity Reporting"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 5,
    "code": "P5",
    "name": "AI & AUTOMATION",
    "description": "Modul kecerdasan buatan, rekomendasi keuangan, otomatisasi laporan, dan peringatan dini.",
    "modules": [
      {
        "moduleNumber": 33,
        "code": "M33",
        "name": "AI Financial Analyst",
        "description": "Asisten analisis keuangan berbasis Gemini.",
        "submodules": [
          {
            "order": 1,
            "code": "M33.01",
            "groupName": "",
            "name": "AI Financial Assistant"
          },
          {
            "order": 2,
            "code": "M33.02",
            "groupName": "",
            "name": "Financial Data Query"
          },
          {
            "order": 3,
            "code": "M33.03",
            "groupName": "",
            "name": "Financial Performance Analysis"
          },
          {
            "order": 4,
            "code": "M33.04",
            "groupName": "",
            "name": "Cash Flow Analysis"
          },
          {
            "order": 5,
            "code": "M33.05",
            "groupName": "",
            "name": "Liquidity Analysis"
          },
          {
            "order": 6,
            "code": "M33.06",
            "groupName": "",
            "name": "Budget Analysis"
          },
          {
            "order": 7,
            "code": "M33.07",
            "groupName": "",
            "name": "Working Capital Analysis"
          },
          {
            "order": 8,
            "code": "M33.08",
            "groupName": "",
            "name": "Debt Analysis"
          },
          {
            "order": 9,
            "code": "M33.09",
            "groupName": "",
            "name": "Financial Ratio Explanation"
          },
          {
            "order": 10,
            "code": "M33.10",
            "groupName": "",
            "name": "Forecast Explanation"
          },
          {
            "order": 11,
            "code": "M33.11",
            "groupName": "",
            "name": "Scenario Explanation"
          },
          {
            "order": 12,
            "code": "M33.12",
            "groupName": "",
            "name": "Stress Test Explanation"
          },
          {
            "order": 13,
            "code": "M33.13",
            "groupName": "",
            "name": "Macro Impact Explanation"
          },
          {
            "order": 14,
            "code": "M33.14",
            "groupName": "",
            "name": "Industry Analysis"
          },
          {
            "order": 15,
            "code": "M33.15",
            "groupName": "",
            "name": "Financial Risk Explanation"
          },
          {
            "order": 16,
            "code": "M33.16",
            "groupName": "",
            "name": "Natural Language Query"
          },
          {
            "order": 17,
            "code": "M33.17",
            "groupName": "",
            "name": "Contextual Financial Chat"
          },
          {
            "order": 18,
            "code": "M33.18",
            "groupName": "",
            "name": "AI Analysis History"
          }
        ]
      },
      {
        "moduleNumber": 34,
        "code": "M34",
        "name": "AI Variance Analysis",
        "description": "Penjelasan otomatis terhadap penyimpangan keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M34.01",
            "groupName": "",
            "name": "Budget Variance Detection"
          },
          {
            "order": 2,
            "code": "M34.02",
            "groupName": "",
            "name": "Cash Flow Variance Detection"
          },
          {
            "order": 3,
            "code": "M34.03",
            "groupName": "",
            "name": "Revenue Variance Analysis"
          },
          {
            "order": 4,
            "code": "M34.04",
            "groupName": "",
            "name": "Expense Variance Analysis"
          },
          {
            "order": 5,
            "code": "M34.05",
            "groupName": "",
            "name": "Forecast Variance Analysis"
          },
          {
            "order": 6,
            "code": "M34.06",
            "groupName": "",
            "name": "Actual vs Budget Explanation"
          },
          {
            "order": 7,
            "code": "M34.07",
            "groupName": "",
            "name": "Actual vs Forecast Explanation"
          },
          {
            "order": 8,
            "code": "M34.08",
            "groupName": "",
            "name": "Root Cause Identification"
          },
          {
            "order": 9,
            "code": "M34.09",
            "groupName": "",
            "name": "Variance Classification"
          },
          {
            "order": 10,
            "code": "M34.10",
            "groupName": "",
            "name": "Variance Impact Assessment"
          },
          {
            "order": 11,
            "code": "M34.11",
            "groupName": "",
            "name": "Variance Summary"
          },
          {
            "order": 12,
            "code": "M34.12",
            "groupName": "",
            "name": "AI Variance Report"
          }
        ]
      },
      {
        "moduleNumber": 35,
        "code": "M35",
        "name": "AI Financial Recommendation",
        "description": "Rekomendasi pengelolaan keuangan. Rekomendasi AI harus bersifat pendukung keputusan, bukan menjalankan transaksi keuangan secara otomatis tanpa otorisasi.",
        "submodules": [
          {
            "order": 1,
            "code": "M35.01",
            "groupName": "",
            "name": "Cash Optimization Recommendation"
          },
          {
            "order": 2,
            "code": "M35.02",
            "groupName": "",
            "name": "Liquidity Optimization"
          },
          {
            "order": 3,
            "code": "M35.03",
            "groupName": "",
            "name": "Working Capital Recommendation"
          },
          {
            "order": 4,
            "code": "M35.04",
            "groupName": "",
            "name": "Collection Improvement"
          },
          {
            "order": 5,
            "code": "M35.05",
            "groupName": "",
            "name": "Payment Optimization"
          },
          {
            "order": 6,
            "code": "M35.06",
            "groupName": "",
            "name": "Debt Management Recommendation"
          },
          {
            "order": 7,
            "code": "M35.07",
            "groupName": "",
            "name": "Budget Optimization"
          },
          {
            "order": 8,
            "code": "M35.08",
            "groupName": "",
            "name": "Cost Efficiency Recommendation"
          },
          {
            "order": 9,
            "code": "M35.09",
            "groupName": "",
            "name": "Funding Recommendation"
          },
          {
            "order": 10,
            "code": "M35.10",
            "groupName": "",
            "name": "Risk Mitigation Recommendation"
          },
          {
            "order": 11,
            "code": "M35.11",
            "groupName": "",
            "name": "Forecast-Based Recommendation"
          },
          {
            "order": 12,
            "code": "M35.12",
            "groupName": "",
            "name": "Recommendation Prioritization"
          },
          {
            "order": 13,
            "code": "M35.13",
            "groupName": "",
            "name": "Recommendation Tracking"
          },
          {
            "order": 14,
            "code": "M35.14",
            "groupName": "",
            "name": "Recommendation Evaluation"
          }
        ]
      },
      {
        "moduleNumber": 36,
        "code": "M36",
        "name": "Early Warning System",
        "description": "Sistem peringatan dini kondisi keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M36.01",
            "groupName": "",
            "name": "Low Cash Warning"
          },
          {
            "order": 2,
            "code": "M36.02",
            "groupName": "",
            "name": "Liquidity Gap Warning"
          },
          {
            "order": 3,
            "code": "M36.03",
            "groupName": "",
            "name": "Cash Flow Deficit Warning"
          },
          {
            "order": 4,
            "code": "M36.04",
            "groupName": "",
            "name": "Overdue Receivable Warning"
          },
          {
            "order": 5,
            "code": "M36.05",
            "groupName": "",
            "name": "Overdue Payable Warning"
          },
          {
            "order": 6,
            "code": "M36.06",
            "groupName": "",
            "name": "Debt Maturity Warning"
          },
          {
            "order": 7,
            "code": "M36.07",
            "groupName": "",
            "name": "Budget Overrun Warning"
          },
          {
            "order": 8,
            "code": "M36.08",
            "groupName": "",
            "name": "Forecast Deviation Warning"
          },
          {
            "order": 9,
            "code": "M36.09",
            "groupName": "",
            "name": "Working Capital Warning"
          },
          {
            "order": 10,
            "code": "M36.10",
            "groupName": "",
            "name": "FX Exposure Warning"
          },
          {
            "order": 11,
            "code": "M36.11",
            "groupName": "",
            "name": "Interest Rate Warning"
          },
          {
            "order": 12,
            "code": "M36.12",
            "groupName": "",
            "name": "Commodity Price Warning"
          },
          {
            "order": 13,
            "code": "M36.13",
            "groupName": "",
            "name": "Macro Risk Warning"
          },
          {
            "order": 14,
            "code": "M36.14",
            "groupName": "",
            "name": "Industry Risk Warning"
          },
          {
            "order": 15,
            "code": "M36.15",
            "groupName": "",
            "name": "Custom Threshold Alert"
          },
          {
            "order": 16,
            "code": "M36.16",
            "groupName": "",
            "name": "Alert Severity"
          },
          {
            "order": 17,
            "code": "M36.17",
            "groupName": "",
            "name": "Alert Escalation"
          },
          {
            "order": 18,
            "code": "M36.18",
            "groupName": "",
            "name": "Alert History"
          }
        ]
      },
      {
        "moduleNumber": 37,
        "code": "M37",
        "name": "Automated Reporting",
        "description": "Otomatisasi penyusunan laporan.",
        "submodules": [
          {
            "order": 1,
            "code": "M37.01",
            "groupName": "",
            "name": "Daily Cash Report"
          },
          {
            "order": 2,
            "code": "M37.02",
            "groupName": "",
            "name": "Weekly Treasury Report"
          },
          {
            "order": 3,
            "code": "M37.03",
            "groupName": "",
            "name": "Monthly Financial Report"
          },
          {
            "order": 4,
            "code": "M37.04",
            "groupName": "",
            "name": "Cash Flow Report"
          },
          {
            "order": 5,
            "code": "M37.05",
            "groupName": "",
            "name": "Liquidity Report"
          },
          {
            "order": 6,
            "code": "M37.06",
            "groupName": "",
            "name": "Budget Performance Report"
          },
          {
            "order": 7,
            "code": "M37.07",
            "groupName": "",
            "name": "Working Capital Report"
          },
          {
            "order": 8,
            "code": "M37.08",
            "groupName": "",
            "name": "Debt Report"
          },
          {
            "order": 9,
            "code": "M37.09",
            "groupName": "",
            "name": "Financial Ratio Report"
          },
          {
            "order": 10,
            "code": "M37.10",
            "groupName": "",
            "name": "Forecast Report"
          },
          {
            "order": 11,
            "code": "M37.11",
            "groupName": "",
            "name": "Scenario Report"
          },
          {
            "order": 12,
            "code": "M37.12",
            "groupName": "",
            "name": "Stress Test Report"
          },
          {
            "order": 13,
            "code": "M37.13",
            "groupName": "",
            "name": "Macro Intelligence Report"
          },
          {
            "order": 14,
            "code": "M37.14",
            "groupName": "",
            "name": "Industry Intelligence Report"
          },
          {
            "order": 15,
            "code": "M37.15",
            "groupName": "",
            "name": "Executive Report"
          },
          {
            "order": 16,
            "code": "M37.16",
            "groupName": "",
            "name": "AI Narrative Report"
          },
          {
            "order": 17,
            "code": "M37.17",
            "groupName": "",
            "name": "Scheduled Report"
          },
          {
            "order": 18,
            "code": "M37.18",
            "groupName": "",
            "name": "Report Distribution"
          },
          {
            "order": 19,
            "code": "M37.19",
            "groupName": "",
            "name": "PDF Export"
          },
          {
            "order": 20,
            "code": "M37.20",
            "groupName": "",
            "name": "Excel Export"
          },
          {
            "order": 21,
            "code": "M37.21",
            "groupName": "",
            "name": "CSV Export"
          }
        ]
      },
      {
        "moduleNumber": 38,
        "code": "M38",
        "name": "Notification & Workflow Automation",
        "description": "Otomatisasi notifikasi dan proses kerja.",
        "submodules": [
          {
            "order": 1,
            "code": "M38.01",
            "groupName": "",
            "name": "In-App Notifications"
          },
          {
            "order": 2,
            "code": "M38.02",
            "groupName": "",
            "name": "Email Notifications"
          },
          {
            "order": 3,
            "code": "M38.03",
            "groupName": "",
            "name": "System Alerts"
          },
          {
            "order": 4,
            "code": "M38.04",
            "groupName": "",
            "name": "Financial Event Notifications"
          },
          {
            "order": 5,
            "code": "M38.05",
            "groupName": "",
            "name": "Cash Position Alerts"
          },
          {
            "order": 6,
            "code": "M38.06",
            "groupName": "",
            "name": "Payment Alerts"
          },
          {
            "order": 7,
            "code": "M38.07",
            "groupName": "",
            "name": "Collection Alerts"
          },
          {
            "order": 8,
            "code": "M38.08",
            "groupName": "",
            "name": "Debt Maturity Alerts"
          },
          {
            "order": 9,
            "code": "M38.09",
            "groupName": "",
            "name": "Budget Alerts"
          },
          {
            "order": 10,
            "code": "M38.10",
            "groupName": "",
            "name": "Forecast Alerts"
          },
          {
            "order": 11,
            "code": "M38.11",
            "groupName": "",
            "name": "Macro Risk Alerts"
          },
          {
            "order": 12,
            "code": "M38.12",
            "groupName": "",
            "name": "Approval Notifications"
          },
          {
            "order": 13,
            "code": "M38.13",
            "groupName": "",
            "name": "Notification Preferences"
          },
          {
            "order": 14,
            "code": "M38.14",
            "groupName": "",
            "name": "Notification Templates"
          },
          {
            "order": 15,
            "code": "M38.15",
            "groupName": "",
            "name": "Scheduled Notifications"
          },
          {
            "order": 16,
            "code": "M38.16",
            "groupName": "",
            "name": "Workflow Triggers"
          },
          {
            "order": 17,
            "code": "M38.17",
            "groupName": "",
            "name": "Escalation Rules"
          },
          {
            "order": 18,
            "code": "M38.18",
            "groupName": "",
            "name": "Notification History"
          }
        ]
      },
      {
        "moduleNumber": 39,
        "code": "M39",
        "name": "Approval & Financial Governance",
        "description": "Pengendalian dan persetujuan aktivitas keuangan.",
        "submodules": [
          {
            "order": 1,
            "code": "M39.01",
            "groupName": "",
            "name": "Approval Workflow"
          },
          {
            "order": 2,
            "code": "M39.02",
            "groupName": "",
            "name": "Maker-Checker"
          },
          {
            "order": 3,
            "code": "M39.03",
            "groupName": "",
            "name": "Multi-Level Approval"
          },
          {
            "order": 4,
            "code": "M39.04",
            "groupName": "",
            "name": "Transaction Approval"
          },
          {
            "order": 5,
            "code": "M39.05",
            "groupName": "",
            "name": "Budget Approval"
          },
          {
            "order": 6,
            "code": "M39.06",
            "groupName": "",
            "name": "Forecast Approval"
          },
          {
            "order": 7,
            "code": "M39.07",
            "groupName": "",
            "name": "Scenario Approval"
          },
          {
            "order": 8,
            "code": "M39.08",
            "groupName": "",
            "name": "Financial Adjustment Approval"
          },
          {
            "order": 9,
            "code": "M39.09",
            "groupName": "",
            "name": "Payment Approval"
          },
          {
            "order": 10,
            "code": "M39.10",
            "groupName": "",
            "name": "Approval Delegation"
          },
          {
            "order": 11,
            "code": "M39.11",
            "groupName": "",
            "name": "Approval Matrix"
          },
          {
            "order": 12,
            "code": "M39.12",
            "groupName": "",
            "name": "Approval Limit"
          },
          {
            "order": 13,
            "code": "M39.13",
            "groupName": "",
            "name": "Approval History"
          },
          {
            "order": 14,
            "code": "M39.14",
            "groupName": "",
            "name": "Rejection Management"
          },
          {
            "order": 15,
            "code": "M39.15",
            "groupName": "",
            "name": "Approval Escalation"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 6,
    "code": "P6",
    "name": "ENTERPRISE HARDENING & PRODUCTION",
    "description": "Modul pengamanan, pengujian, pemeliharaan, pemulihan, dan kesiapan produksi.",
    "modules": [
      {
        "moduleNumber": 40,
        "code": "M40",
        "name": "Security Management",
        "description": "Pengamanan aplikasi dan data.",
        "submodules": [
          {
            "order": 1,
            "code": "M40.01",
            "groupName": "",
            "name": "Authentication Security"
          },
          {
            "order": 2,
            "code": "M40.02",
            "groupName": "",
            "name": "Authorization Security"
          },
          {
            "order": 3,
            "code": "M40.03",
            "groupName": "",
            "name": "RBAC Validation"
          },
          {
            "order": 4,
            "code": "M40.04",
            "groupName": "",
            "name": "Supabase RLS Policy"
          },
          {
            "order": 5,
            "code": "M40.05",
            "groupName": "",
            "name": "Data Isolation"
          },
          {
            "order": 6,
            "code": "M40.06",
            "groupName": "",
            "name": "API Security"
          },
          {
            "order": 7,
            "code": "M40.07",
            "groupName": "",
            "name": "Session Security"
          },
          {
            "order": 8,
            "code": "M40.08",
            "groupName": "",
            "name": "Secret Management"
          },
          {
            "order": 9,
            "code": "M40.09",
            "groupName": "",
            "name": "Encryption at Rest"
          },
          {
            "order": 10,
            "code": "M40.10",
            "groupName": "",
            "name": "Encryption in Transit"
          },
          {
            "order": 11,
            "code": "M40.11",
            "groupName": "",
            "name": "Rate Limiting"
          },
          {
            "order": 12,
            "code": "M40.12",
            "groupName": "",
            "name": "Input Validation"
          },
          {
            "order": 13,
            "code": "M40.13",
            "groupName": "",
            "name": "SQL Injection Protection"
          },
          {
            "order": 14,
            "code": "M40.14",
            "groupName": "",
            "name": "XSS Protection"
          },
          {
            "order": 15,
            "code": "M40.15",
            "groupName": "",
            "name": "CSRF Protection"
          },
          {
            "order": 16,
            "code": "M40.16",
            "groupName": "",
            "name": "Security Audit Log"
          },
          {
            "order": 17,
            "code": "M40.17",
            "groupName": "",
            "name": "Vulnerability Assessment"
          },
          {
            "order": 18,
            "code": "M40.18",
            "groupName": "",
            "name": "Security Incident Monitoring"
          }
        ]
      },
      {
        "moduleNumber": 41,
        "code": "M41",
        "name": "Quality Assurance & Testing",
        "description": "Pengujian kualitas aplikasi.",
        "submodules": [
          {
            "order": 1,
            "code": "M41.01",
            "groupName": "",
            "name": "Unit Testing"
          },
          {
            "order": 2,
            "code": "M41.02",
            "groupName": "",
            "name": "Integration Testing"
          },
          {
            "order": 3,
            "code": "M41.03",
            "groupName": "",
            "name": "API Testing"
          },
          {
            "order": 4,
            "code": "M41.04",
            "groupName": "",
            "name": "Database Testing"
          },
          {
            "order": 5,
            "code": "M41.05",
            "groupName": "",
            "name": "RLS Testing"
          },
          {
            "order": 6,
            "code": "M41.06",
            "groupName": "",
            "name": "Authentication Testing"
          },
          {
            "order": 7,
            "code": "M41.07",
            "groupName": "",
            "name": "Authorization Testing"
          },
          {
            "order": 8,
            "code": "M41.08",
            "groupName": "",
            "name": "Financial Formula Testing"
          },
          {
            "order": 9,
            "code": "M41.09",
            "groupName": "",
            "name": "Forecast Engine Testing"
          },
          {
            "order": 10,
            "code": "M41.10",
            "groupName": "",
            "name": "Scenario Engine Testing"
          },
          {
            "order": 11,
            "code": "M41.11",
            "groupName": "",
            "name": "Chart Data Validation"
          },
          {
            "order": 12,
            "code": "M41.12",
            "groupName": "",
            "name": "UI Testing"
          },
          {
            "order": 13,
            "code": "M41.13",
            "groupName": "",
            "name": "Responsive Testing"
          },
          {
            "order": 14,
            "code": "M41.14",
            "groupName": "",
            "name": "Regression Testing"
          },
          {
            "order": 15,
            "code": "M41.15",
            "groupName": "",
            "name": "End-to-End Testing"
          },
          {
            "order": 16,
            "code": "M41.16",
            "groupName": "",
            "name": "Performance Testing"
          },
          {
            "order": 17,
            "code": "M41.17",
            "groupName": "",
            "name": "Security Testing"
          },
          {
            "order": 18,
            "code": "M41.18",
            "groupName": "",
            "name": "User Acceptance Testing (UAT)"
          }
        ]
      },
      {
        "moduleNumber": 42,
        "code": "M42",
        "name": "Performance & System Monitoring",
        "description": "Monitoring performa aplikasi.",
        "submodules": [
          {
            "order": 1,
            "code": "M42.01",
            "groupName": "",
            "name": "Application Performance Monitoring"
          },
          {
            "order": 2,
            "code": "M42.02",
            "groupName": "",
            "name": "API Performance Monitoring"
          },
          {
            "order": 3,
            "code": "M42.03",
            "groupName": "",
            "name": "Database Performance Monitoring"
          },
          {
            "order": 4,
            "code": "M42.04",
            "groupName": "",
            "name": "Query Performance"
          },
          {
            "order": 5,
            "code": "M42.05",
            "groupName": "",
            "name": "Frontend Performance"
          },
          {
            "order": 6,
            "code": "M42.06",
            "groupName": "",
            "name": "Dashboard Rendering Performance"
          },
          {
            "order": 7,
            "code": "M42.07",
            "groupName": "",
            "name": "Chart Rendering Performance"
          },
          {
            "order": 8,
            "code": "M42.08",
            "groupName": "",
            "name": "Memory Usage Monitoring"
          },
          {
            "order": 9,
            "code": "M42.09",
            "groupName": "",
            "name": "Error Monitoring"
          },
          {
            "order": 10,
            "code": "M42.10",
            "groupName": "",
            "name": "Availability Monitoring"
          },
          {
            "order": 11,
            "code": "M42.11",
            "groupName": "",
            "name": "Background Job Monitoring"
          },
          {
            "order": 12,
            "code": "M42.12",
            "groupName": "",
            "name": "Integration Monitoring"
          },
          {
            "order": 13,
            "code": "M42.13",
            "groupName": "",
            "name": "System Health Dashboard"
          }
        ]
      },
      {
        "moduleNumber": 43,
        "code": "M43",
        "name": "Backup & Disaster Recovery",
        "description": "Pengelolaan pencadangan dan pemulihan.",
        "submodules": [
          {
            "order": 1,
            "code": "M43.01",
            "groupName": "",
            "name": "Database Backup"
          },
          {
            "order": 2,
            "code": "M43.02",
            "groupName": "",
            "name": "Automated Backup"
          },
          {
            "order": 3,
            "code": "M43.03",
            "groupName": "",
            "name": "Manual Backup"
          },
          {
            "order": 4,
            "code": "M43.04",
            "groupName": "",
            "name": "Backup Scheduling"
          },
          {
            "order": 5,
            "code": "M43.05",
            "groupName": "",
            "name": "Backup Verification"
          },
          {
            "order": 6,
            "code": "M43.06",
            "groupName": "",
            "name": "Restore Management"
          },
          {
            "order": 7,
            "code": "M43.07",
            "groupName": "",
            "name": "Disaster Recovery Plan"
          },
          {
            "order": 8,
            "code": "M43.08",
            "groupName": "",
            "name": "Recovery Testing"
          },
          {
            "order": 9,
            "code": "M43.09",
            "groupName": "",
            "name": "Recovery Point Objective (RPO)"
          },
          {
            "order": 10,
            "code": "M43.10",
            "groupName": "",
            "name": "Recovery Time Objective (RTO)"
          },
          {
            "order": 11,
            "code": "M43.11",
            "groupName": "",
            "name": "Data Retention"
          },
          {
            "order": 12,
            "code": "M43.12",
            "groupName": "",
            "name": "Business Continuity Planning"
          }
        ]
      },
      {
        "moduleNumber": 44,
        "code": "M44",
        "name": "Production & Deployment Management",
        "description": "Pengelolaan aplikasi di lingkungan produksi.",
        "submodules": [
          {
            "order": 1,
            "code": "M44.01",
            "groupName": "",
            "name": "Development Environment"
          },
          {
            "order": 2,
            "code": "M44.02",
            "groupName": "",
            "name": "Staging Environment"
          },
          {
            "order": 3,
            "code": "M44.03",
            "groupName": "",
            "name": "Production Environment"
          },
          {
            "order": 4,
            "code": "M44.04",
            "groupName": "",
            "name": "Environment Configuration"
          },
          {
            "order": 5,
            "code": "M44.05",
            "groupName": "",
            "name": "Supabase Migration Deployment"
          },
          {
            "order": 6,
            "code": "M44.06",
            "groupName": "",
            "name": "Vercel Deployment"
          },
          {
            "order": 7,
            "code": "M44.07",
            "groupName": "",
            "name": "Build Validation"
          },
          {
            "order": 8,
            "code": "M44.08",
            "groupName": "",
            "name": "Production Readiness Check"
          },
          {
            "order": 9,
            "code": "M44.09",
            "groupName": "",
            "name": "Environment Variable Validation"
          },
          {
            "order": 10,
            "code": "M44.10",
            "groupName": "",
            "name": "Release Management"
          },
          {
            "order": 11,
            "code": "M44.11",
            "groupName": "",
            "name": "Version Management"
          },
          {
            "order": 12,
            "code": "M44.12",
            "groupName": "",
            "name": "Rollback Management"
          },
          {
            "order": 13,
            "code": "M44.13",
            "groupName": "",
            "name": "Deployment Logs"
          },
          {
            "order": 14,
            "code": "M44.14",
            "groupName": "",
            "name": "Production Health Check"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 7,
    "code": "P7",
    "name": "VISUAL DASHBOARD & ANALYTICS PRESENTATION",
    "description": "Phase ini merupakan lapisan presentasi yang mengintegrasikan seluruh modul di atas. Dashboard bukan sumber data baru; setiap angka harus mengambil data dari modul dan calculation engine terkait.",
    "modules": [
      {
        "moduleNumber": 45,
        "code": "M45",
        "name": "Executive Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M45.01",
            "groupName": "",
            "name": "Executive Overview"
          },
          {
            "order": 2,
            "code": "M45.02",
            "groupName": "",
            "name": "Group Financial Overview"
          },
          {
            "order": 3,
            "code": "M45.03",
            "groupName": "",
            "name": "Cash Position Summary"
          },
          {
            "order": 4,
            "code": "M45.04",
            "groupName": "",
            "name": "Cash Flow Summary"
          },
          {
            "order": 5,
            "code": "M45.05",
            "groupName": "",
            "name": "Liquidity Overview"
          },
          {
            "order": 6,
            "code": "M45.06",
            "groupName": "",
            "name": "Budget Performance"
          },
          {
            "order": 7,
            "code": "M45.07",
            "groupName": "",
            "name": "Working Capital Overview"
          },
          {
            "order": 8,
            "code": "M45.08",
            "groupName": "",
            "name": "Debt Overview"
          },
          {
            "order": 9,
            "code": "M45.09",
            "groupName": "",
            "name": "Forecast Overview"
          },
          {
            "order": 10,
            "code": "M45.10",
            "groupName": "",
            "name": "Financial Risk Overview"
          },
          {
            "order": 11,
            "code": "M45.11",
            "groupName": "",
            "name": "Macro Exposure Overview"
          },
          {
            "order": 12,
            "code": "M45.12",
            "groupName": "",
            "name": "Executive Insights"
          }
        ]
      },
      {
        "moduleNumber": 46,
        "code": "M46",
        "name": "Cash Position Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M46.01",
            "groupName": "",
            "name": "Total Cash Dashboard"
          },
          {
            "order": 2,
            "code": "M46.02",
            "groupName": "",
            "name": "Available Cash Dashboard"
          },
          {
            "order": 3,
            "code": "M46.03",
            "groupName": "",
            "name": "Restricted Cash Dashboard"
          },
          {
            "order": 4,
            "code": "M46.04",
            "groupName": "",
            "name": "Cash by Bank"
          },
          {
            "order": 5,
            "code": "M46.05",
            "groupName": "",
            "name": "Cash by Company"
          },
          {
            "order": 6,
            "code": "M46.06",
            "groupName": "",
            "name": "Cash by Entity"
          },
          {
            "order": 7,
            "code": "M46.07",
            "groupName": "",
            "name": "Cash by Currency"
          },
          {
            "order": 8,
            "code": "M46.08",
            "groupName": "",
            "name": "Daily Cash Balance"
          },
          {
            "order": 9,
            "code": "M46.09",
            "groupName": "",
            "name": "Historical Cash Position"
          },
          {
            "order": 10,
            "code": "M46.10",
            "groupName": "",
            "name": "Cash Concentration Analysis"
          }
        ]
      },
      {
        "moduleNumber": 47,
        "code": "M47",
        "name": "Cash Flow Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M47.01",
            "groupName": "",
            "name": "Cash Inflow Analysis"
          },
          {
            "order": 2,
            "code": "M47.02",
            "groupName": "",
            "name": "Cash Outflow Analysis"
          },
          {
            "order": 3,
            "code": "M47.03",
            "groupName": "",
            "name": "Net Cash Flow Analysis"
          },
          {
            "order": 4,
            "code": "M47.04",
            "groupName": "",
            "name": "Operating Cash Flow"
          },
          {
            "order": 5,
            "code": "M47.05",
            "groupName": "",
            "name": "Investing Cash Flow"
          },
          {
            "order": 6,
            "code": "M47.06",
            "groupName": "",
            "name": "Financing Cash Flow"
          },
          {
            "order": 7,
            "code": "M47.07",
            "groupName": "",
            "name": "Direct vs Indirect Cash Flow"
          },
          {
            "order": 8,
            "code": "M47.08",
            "groupName": "",
            "name": "Actual vs Forecast"
          },
          {
            "order": 9,
            "code": "M47.09",
            "groupName": "",
            "name": "Cash Flow Composition"
          },
          {
            "order": 10,
            "code": "M47.10",
            "groupName": "",
            "name": "Cash Flow Variance"
          }
        ]
      },
      {
        "moduleNumber": 48,
        "code": "M48",
        "name": "Treasury Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M48.01",
            "groupName": "",
            "name": "Treasury Overview"
          },
          {
            "order": 2,
            "code": "M48.02",
            "groupName": "",
            "name": "Liquidity Dashboard"
          },
          {
            "order": 3,
            "code": "M48.03",
            "groupName": "",
            "name": "Cash Pooling Dashboard"
          },
          {
            "order": 4,
            "code": "M48.04",
            "groupName": "",
            "name": "Bank Exposure Dashboard"
          },
          {
            "order": 5,
            "code": "M48.05",
            "groupName": "",
            "name": "Debt Dashboard"
          },
          {
            "order": 6,
            "code": "M48.06",
            "groupName": "",
            "name": "Debt Maturity Dashboard"
          },
          {
            "order": 7,
            "code": "M48.07",
            "groupName": "",
            "name": "Payment Calendar Dashboard"
          },
          {
            "order": 8,
            "code": "M48.08",
            "groupName": "",
            "name": "Fund Allocation Dashboard"
          },
          {
            "order": 9,
            "code": "M48.09",
            "groupName": "",
            "name": "Treasury Risk Dashboard"
          }
        ]
      },
      {
        "moduleNumber": 49,
        "code": "M49",
        "name": "Budget & Performance Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M49.01",
            "groupName": "",
            "name": "Budget Overview"
          },
          {
            "order": 2,
            "code": "M49.02",
            "groupName": "",
            "name": "Budget vs Actual"
          },
          {
            "order": 3,
            "code": "M49.03",
            "groupName": "",
            "name": "Budget Utilization"
          },
          {
            "order": 4,
            "code": "M49.04",
            "groupName": "",
            "name": "Budget Variance"
          },
          {
            "order": 5,
            "code": "M49.05",
            "groupName": "",
            "name": "Revenue Performance"
          },
          {
            "order": 6,
            "code": "M49.06",
            "groupName": "",
            "name": "Expense Performance"
          },
          {
            "order": 7,
            "code": "M49.07",
            "groupName": "",
            "name": "Department Performance"
          },
          {
            "order": 8,
            "code": "M49.08",
            "groupName": "",
            "name": "Cost Center Performance"
          },
          {
            "order": 9,
            "code": "M49.09",
            "groupName": "",
            "name": "Company Performance"
          },
          {
            "order": 10,
            "code": "M49.10",
            "groupName": "",
            "name": "Budget Trend"
          }
        ]
      },
      {
        "moduleNumber": 50,
        "code": "M50",
        "name": "Working Capital Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M50.01",
            "groupName": "",
            "name": "Net Working Capital"
          },
          {
            "order": 2,
            "code": "M50.02",
            "groupName": "",
            "name": "DSO Dashboard"
          },
          {
            "order": 3,
            "code": "M50.03",
            "groupName": "",
            "name": "DPO Dashboard"
          },
          {
            "order": 4,
            "code": "M50.04",
            "groupName": "",
            "name": "DIO Dashboard"
          },
          {
            "order": 5,
            "code": "M50.05",
            "groupName": "",
            "name": "Cash Conversion Cycle"
          },
          {
            "order": 6,
            "code": "M50.06",
            "groupName": "",
            "name": "AR Aging"
          },
          {
            "order": 7,
            "code": "M50.07",
            "groupName": "",
            "name": "AP Aging"
          },
          {
            "order": 8,
            "code": "M50.08",
            "groupName": "",
            "name": "Inventory Analysis"
          },
          {
            "order": 9,
            "code": "M50.09",
            "groupName": "",
            "name": "Customer Exposure"
          },
          {
            "order": 10,
            "code": "M50.10",
            "groupName": "",
            "name": "Supplier Exposure"
          }
        ]
      },
      {
        "moduleNumber": 51,
        "code": "M51",
        "name": "Financial Ratio Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M51.01",
            "groupName": "",
            "name": "Liquidity Ratio Dashboard"
          },
          {
            "order": 2,
            "code": "M51.02",
            "groupName": "",
            "name": "Solvency Ratio Dashboard"
          },
          {
            "order": 3,
            "code": "M51.03",
            "groupName": "",
            "name": "Profitability Ratio Dashboard"
          },
          {
            "order": 4,
            "code": "M51.04",
            "groupName": "",
            "name": "Efficiency Ratio Dashboard"
          },
          {
            "order": 5,
            "code": "M51.05",
            "groupName": "",
            "name": "Financial Health Radar"
          },
          {
            "order": 6,
            "code": "M51.06",
            "groupName": "",
            "name": "Ratio Trend Analysis"
          },
          {
            "order": 7,
            "code": "M51.07",
            "groupName": "",
            "name": "Financial Benchmark Comparison"
          }
        ]
      },
      {
        "moduleNumber": 52,
        "code": "M52",
        "name": "Forecast Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M52.01",
            "groupName": "",
            "name": "Cash Forecast Dashboard"
          },
          {
            "order": 2,
            "code": "M52.02",
            "groupName": "",
            "name": "Inflow Forecast"
          },
          {
            "order": 3,
            "code": "M52.03",
            "groupName": "",
            "name": "Outflow Forecast"
          },
          {
            "order": 4,
            "code": "M52.04",
            "groupName": "",
            "name": "Closing Cash Forecast"
          },
          {
            "order": 5,
            "code": "M52.05",
            "groupName": "",
            "name": "Daily Forecast"
          },
          {
            "order": 6,
            "code": "M52.06",
            "groupName": "",
            "name": "Weekly Forecast"
          },
          {
            "order": 7,
            "code": "M52.07",
            "groupName": "",
            "name": "Monthly Forecast"
          },
          {
            "order": 8,
            "code": "M52.08",
            "groupName": "",
            "name": "Forecast Accuracy"
          },
          {
            "order": 9,
            "code": "M52.09",
            "groupName": "",
            "name": "Forecast Deviation"
          },
          {
            "order": 10,
            "code": "M52.10",
            "groupName": "",
            "name": "Forecast Confidence Visualization"
          }
        ]
      },
      {
        "moduleNumber": 53,
        "code": "M53",
        "name": "Scenario Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M53.01",
            "groupName": "",
            "name": "Base Scenario Dashboard"
          },
          {
            "order": 2,
            "code": "M53.02",
            "groupName": "",
            "name": "Optimistic Scenario Dashboard"
          },
          {
            "order": 3,
            "code": "M53.03",
            "groupName": "",
            "name": "Pessimistic Scenario Dashboard"
          },
          {
            "order": 4,
            "code": "M53.04",
            "groupName": "",
            "name": "Custom Scenario Dashboard"
          },
          {
            "order": 5,
            "code": "M53.05",
            "groupName": "",
            "name": "Scenario Comparison"
          },
          {
            "order": 6,
            "code": "M53.06",
            "groupName": "",
            "name": "Scenario Cash Flow"
          },
          {
            "order": 7,
            "code": "M53.07",
            "groupName": "",
            "name": "Scenario Liquidity"
          },
          {
            "order": 8,
            "code": "M53.08",
            "groupName": "",
            "name": "Scenario Budget"
          },
          {
            "order": 9,
            "code": "M53.09",
            "groupName": "",
            "name": "Scenario Impact"
          }
        ]
      },
      {
        "moduleNumber": 54,
        "code": "M54",
        "name": "Stress Testing Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M54.01",
            "groupName": "",
            "name": "Stress Test Overview"
          },
          {
            "order": 2,
            "code": "M54.02",
            "groupName": "",
            "name": "Liquidity Stress"
          },
          {
            "order": 3,
            "code": "M54.03",
            "groupName": "",
            "name": "Cash Flow Stress"
          },
          {
            "order": 4,
            "code": "M54.04",
            "groupName": "",
            "name": "Revenue Stress"
          },
          {
            "order": 5,
            "code": "M54.05",
            "groupName": "",
            "name": "Expense Stress"
          },
          {
            "order": 6,
            "code": "M54.06",
            "groupName": "",
            "name": "Working Capital Stress"
          },
          {
            "order": 7,
            "code": "M54.07",
            "groupName": "",
            "name": "Debt Stress"
          },
          {
            "order": 8,
            "code": "M54.08",
            "groupName": "",
            "name": "FX Stress"
          },
          {
            "order": 9,
            "code": "M54.09",
            "groupName": "",
            "name": "Interest Rate Stress"
          },
          {
            "order": 10,
            "code": "M54.10",
            "groupName": "",
            "name": "Commodity Stress"
          },
          {
            "order": 11,
            "code": "M54.11",
            "groupName": "",
            "name": "Combined Stress"
          },
          {
            "order": 12,
            "code": "M54.12",
            "groupName": "",
            "name": "Financial Resilience"
          }
        ]
      },
      {
        "moduleNumber": 55,
        "code": "M55",
        "name": "Macro Intelligence Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M55.01",
            "groupName": "",
            "name": "Macro Overview"
          },
          {
            "order": 2,
            "code": "M55.02",
            "groupName": "",
            "name": "GDP Dashboard"
          },
          {
            "order": 3,
            "code": "M55.03",
            "groupName": "",
            "name": "Inflation Dashboard"
          },
          {
            "order": 4,
            "code": "M55.04",
            "groupName": "",
            "name": "Interest Rate Dashboard"
          },
          {
            "order": 5,
            "code": "M55.05",
            "groupName": "",
            "name": "Exchange Rate Dashboard"
          },
          {
            "order": 6,
            "code": "M55.06",
            "groupName": "",
            "name": "Government Bond Yield Dashboard"
          },
          {
            "order": 7,
            "code": "M55.07",
            "groupName": "",
            "name": "Economic Indicator Dashboard"
          },
          {
            "order": 8,
            "code": "M55.08",
            "groupName": "",
            "name": "Macro Trend Dashboard"
          },
          {
            "order": 9,
            "code": "M55.09",
            "groupName": "",
            "name": "Macro Risk Dashboard"
          },
          {
            "order": 10,
            "code": "M55.10",
            "groupName": "",
            "name": "Economic News Dashboard"
          },
          {
            "order": 11,
            "code": "M55.11",
            "groupName": "",
            "name": "News Impact Dashboard"
          },
          {
            "order": 12,
            "code": "M55.12",
            "groupName": "",
            "name": "Macro Exposure Dashboard"
          }
        ]
      },
      {
        "moduleNumber": 56,
        "code": "M56",
        "name": "Industry Intelligence Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M56.01",
            "groupName": "",
            "name": "Industry Overview"
          },
          {
            "order": 2,
            "code": "M56.02",
            "groupName": "",
            "name": "Industry Benchmark"
          },
          {
            "order": 3,
            "code": "M56.03",
            "groupName": "",
            "name": "Industry Financial Performance"
          },
          {
            "order": 4,
            "code": "M56.04",
            "groupName": "",
            "name": "Industry Cost Structure"
          },
          {
            "order": 5,
            "code": "M56.05",
            "groupName": "",
            "name": "Industry Revenue Drivers"
          },
          {
            "order": 6,
            "code": "M56.06",
            "groupName": "",
            "name": "Industry Risk"
          },
          {
            "order": 7,
            "code": "M56.07",
            "groupName": "",
            "name": "Industry Growth"
          },
          {
            "order": 8,
            "code": "M56.08",
            "groupName": "",
            "name": "Industry Forecast"
          },
          {
            "order": 9,
            "code": "M56.09",
            "groupName": "",
            "name": "Industry Comparison"
          },
          {
            "order": 10,
            "code": "M56.10",
            "groupName": "",
            "name": "Industry Exposure"
          }
        ]
      },
      {
        "moduleNumber": 57,
        "code": "M57",
        "name": "Commodity Exposure Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M57.01",
            "groupName": "",
            "name": "Commodity Overview"
          },
          {
            "order": 2,
            "code": "M57.02",
            "groupName": "",
            "name": "Commodity Price Trend"
          },
          {
            "order": 3,
            "code": "M57.03",
            "groupName": "",
            "name": "Commodity Volatility"
          },
          {
            "order": 4,
            "code": "M57.04",
            "groupName": "",
            "name": "Purchase Exposure"
          },
          {
            "order": 5,
            "code": "M57.05",
            "groupName": "",
            "name": "Sales Exposure"
          },
          {
            "order": 6,
            "code": "M57.06",
            "groupName": "",
            "name": "Hedged Exposure"
          },
          {
            "order": 7,
            "code": "M57.07",
            "groupName": "",
            "name": "Unhedged Exposure"
          },
          {
            "order": 8,
            "code": "M57.08",
            "groupName": "",
            "name": "Commodity Correlation"
          },
          {
            "order": 9,
            "code": "M57.09",
            "groupName": "",
            "name": "Commodity Impact"
          },
          {
            "order": 10,
            "code": "M57.10",
            "groupName": "",
            "name": "Commodity Risk"
          }
        ]
      },
      {
        "moduleNumber": 58,
        "code": "M58",
        "name": "Financial Sensitivity Dashboard",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M58.01",
            "groupName": "",
            "name": "FX Sensitivity"
          },
          {
            "order": 2,
            "code": "M58.02",
            "groupName": "",
            "name": "Interest Rate Sensitivity"
          },
          {
            "order": 3,
            "code": "M58.03",
            "groupName": "",
            "name": "Inflation Sensitivity"
          },
          {
            "order": 4,
            "code": "M58.04",
            "groupName": "",
            "name": "Commodity Sensitivity"
          },
          {
            "order": 5,
            "code": "M58.05",
            "groupName": "",
            "name": "Revenue Sensitivity"
          },
          {
            "order": 6,
            "code": "M58.06",
            "groupName": "",
            "name": "Operating Cost Sensitivity"
          },
          {
            "order": 7,
            "code": "M58.07",
            "groupName": "",
            "name": "Profit Sensitivity"
          },
          {
            "order": 8,
            "code": "M58.08",
            "groupName": "",
            "name": "Cash Flow Sensitivity"
          },
          {
            "order": 9,
            "code": "M58.09",
            "groupName": "",
            "name": "Liquidity Sensitivity"
          },
          {
            "order": 10,
            "code": "M58.10",
            "groupName": "",
            "name": "Multi-Variable Sensitivity"
          }
        ]
      }
    ]
  },
  {
    "phaseNumber": 8,
    "code": "P8",
    "name": "SHARED PLATFORM SERVICES",
    "description": "Layanan lintas modul yang digunakan oleh seluruh aplikasi.",
    "modules": [
      {
        "moduleNumber": 59,
        "code": "M59",
        "name": "Multi-Currency Management",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M59.01",
            "groupName": "",
            "name": "Base Currency Configuration"
          },
          {
            "order": 2,
            "code": "M59.02",
            "groupName": "",
            "name": "Transaction Currency"
          },
          {
            "order": 3,
            "code": "M59.03",
            "groupName": "",
            "name": "Functional Currency"
          },
          {
            "order": 4,
            "code": "M59.04",
            "groupName": "",
            "name": "Reporting Currency"
          },
          {
            "order": 5,
            "code": "M59.05",
            "groupName": "",
            "name": "Exchange Rate Management"
          },
          {
            "order": 6,
            "code": "M59.06",
            "groupName": "",
            "name": "Historical Exchange Rate"
          },
          {
            "order": 7,
            "code": "M59.07",
            "groupName": "",
            "name": "Currency Conversion"
          },
          {
            "order": 8,
            "code": "M59.08",
            "groupName": "",
            "name": "Foreign Exchange Gain/Loss"
          },
          {
            "order": 9,
            "code": "M59.09",
            "groupName": "",
            "name": "Currency Revaluation"
          },
          {
            "order": 10,
            "code": "M59.10",
            "groupName": "",
            "name": "Consolidated Currency Reporting"
          }
        ]
      },
      {
        "moduleNumber": 60,
        "code": "M60",
        "name": "Multi-Company Consolidation",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M60.01",
            "groupName": "",
            "name": "Group Consolidation"
          },
          {
            "order": 2,
            "code": "M60.02",
            "groupName": "",
            "name": "Company Consolidation"
          },
          {
            "order": 3,
            "code": "M60.03",
            "groupName": "",
            "name": "Entity Consolidation"
          },
          {
            "order": 4,
            "code": "M60.04",
            "groupName": "",
            "name": "Intercompany Matching"
          },
          {
            "order": 5,
            "code": "M60.05",
            "groupName": "",
            "name": "Intercompany Elimination"
          },
          {
            "order": 6,
            "code": "M60.06",
            "groupName": "",
            "name": "Consolidated Cash Position"
          },
          {
            "order": 7,
            "code": "M60.07",
            "groupName": "",
            "name": "Consolidated Cash Flow"
          },
          {
            "order": 8,
            "code": "M60.08",
            "groupName": "",
            "name": "Consolidated Financial Performance"
          },
          {
            "order": 9,
            "code": "M60.09",
            "groupName": "",
            "name": "Consolidated Budget"
          },
          {
            "order": 10,
            "code": "M60.10",
            "groupName": "",
            "name": "Consolidated Reporting"
          }
        ]
      },
      {
        "moduleNumber": 61,
        "code": "M61",
        "name": "Workflow & Approval Engine",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M61.01",
            "groupName": "",
            "name": "Workflow Builder"
          },
          {
            "order": 2,
            "code": "M61.02",
            "groupName": "",
            "name": "Approval Matrix"
          },
          {
            "order": 3,
            "code": "M61.03",
            "groupName": "",
            "name": "Maker-Checker"
          },
          {
            "order": 4,
            "code": "M61.04",
            "groupName": "",
            "name": "Multi-Level Approval"
          },
          {
            "order": 5,
            "code": "M61.05",
            "groupName": "",
            "name": "Conditional Workflow"
          },
          {
            "order": 6,
            "code": "M61.06",
            "groupName": "",
            "name": "Delegation"
          },
          {
            "order": 7,
            "code": "M61.07",
            "groupName": "",
            "name": "Escalation"
          },
          {
            "order": 8,
            "code": "M61.08",
            "groupName": "",
            "name": "Workflow History"
          },
          {
            "order": 9,
            "code": "M61.09",
            "groupName": "",
            "name": "Workflow Notification"
          },
          {
            "order": 10,
            "code": "M61.10",
            "groupName": "",
            "name": "Workflow Audit"
          }
        ]
      },
      {
        "moduleNumber": 62,
        "code": "M62",
        "name": "Import, Export & Integration",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M62.01",
            "groupName": "",
            "name": "Excel Import"
          },
          {
            "order": 2,
            "code": "M62.02",
            "groupName": "",
            "name": "CSV Import"
          },
          {
            "order": 3,
            "code": "M62.03",
            "groupName": "",
            "name": "Bank Statement Import"
          },
          {
            "order": 4,
            "code": "M62.04",
            "groupName": "",
            "name": "Financial Data Import"
          },
          {
            "order": 5,
            "code": "M62.05",
            "groupName": "",
            "name": "Master Data Import"
          },
          {
            "order": 6,
            "code": "M62.06",
            "groupName": "",
            "name": "Bulk Data Validation"
          },
          {
            "order": 7,
            "code": "M62.07",
            "groupName": "",
            "name": "Import Error Management"
          },
          {
            "order": 8,
            "code": "M62.08",
            "groupName": "",
            "name": "Excel Export"
          },
          {
            "order": 9,
            "code": "M62.09",
            "groupName": "",
            "name": "CSV Export"
          },
          {
            "order": 10,
            "code": "M62.10",
            "groupName": "",
            "name": "PDF Export"
          },
          {
            "order": 11,
            "code": "M62.11",
            "groupName": "",
            "name": "API Integration"
          },
          {
            "order": 12,
            "code": "M62.12",
            "groupName": "",
            "name": "Webhook Integration"
          },
          {
            "order": 13,
            "code": "M62.13",
            "groupName": "",
            "name": "External System Integration"
          },
          {
            "order": 14,
            "code": "M62.14",
            "groupName": "",
            "name": "Integration Monitoring"
          }
        ]
      },
      {
        "moduleNumber": 63,
        "code": "M63",
        "name": "Reporting & Document Management",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M63.01",
            "groupName": "",
            "name": "Financial Report Builder"
          },
          {
            "order": 2,
            "code": "M63.02",
            "groupName": "",
            "name": "Treasury Report"
          },
          {
            "order": 3,
            "code": "M63.03",
            "groupName": "",
            "name": "Cash Flow Report"
          },
          {
            "order": 4,
            "code": "M63.04",
            "groupName": "",
            "name": "Budget Report"
          },
          {
            "order": 5,
            "code": "M63.05",
            "groupName": "",
            "name": "Management Report"
          },
          {
            "order": 6,
            "code": "M63.06",
            "groupName": "",
            "name": "Executive Report"
          },
          {
            "order": 7,
            "code": "M63.07",
            "groupName": "",
            "name": "Consolidated Report"
          },
          {
            "order": 8,
            "code": "M63.08",
            "groupName": "",
            "name": "Scheduled Report"
          },
          {
            "order": 9,
            "code": "M63.09",
            "groupName": "",
            "name": "Report Template"
          },
          {
            "order": 10,
            "code": "M63.10",
            "groupName": "",
            "name": "Document Attachment"
          },
          {
            "order": 11,
            "code": "M63.11",
            "groupName": "",
            "name": "Document Versioning"
          },
          {
            "order": 12,
            "code": "M63.12",
            "groupName": "",
            "name": "Document Archive"
          },
          {
            "order": 13,
            "code": "M63.13",
            "groupName": "",
            "name": "Report Approval"
          },
          {
            "order": 14,
            "code": "M63.14",
            "groupName": "",
            "name": "Report Distribution"
          }
        ]
      },
      {
        "moduleNumber": 64,
        "code": "M64",
        "name": "Notification & Communication Center",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M64.01",
            "groupName": "",
            "name": "In-App Notification"
          },
          {
            "order": 2,
            "code": "M64.02",
            "groupName": "",
            "name": "Email Notification"
          },
          {
            "order": 3,
            "code": "M64.03",
            "groupName": "",
            "name": "Alert Center"
          },
          {
            "order": 4,
            "code": "M64.04",
            "groupName": "",
            "name": "Approval Notification"
          },
          {
            "order": 5,
            "code": "M64.05",
            "groupName": "",
            "name": "Financial Event Notification"
          },
          {
            "order": 6,
            "code": "M64.06",
            "groupName": "",
            "name": "System Notification"
          },
          {
            "order": 7,
            "code": "M64.07",
            "groupName": "",
            "name": "Scheduled Notification"
          },
          {
            "order": 8,
            "code": "M64.08",
            "groupName": "",
            "name": "Notification Rules"
          },
          {
            "order": 9,
            "code": "M64.09",
            "groupName": "",
            "name": "Notification Preferences"
          },
          {
            "order": 10,
            "code": "M64.10",
            "groupName": "",
            "name": "Notification History"
          }
        ]
      },
      {
        "moduleNumber": 65,
        "code": "M65",
        "name": "Dashboard & User Personalization",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M65.01",
            "groupName": "",
            "name": "Dashboard Builder"
          },
          {
            "order": 2,
            "code": "M65.02",
            "groupName": "",
            "name": "Dashboard Widget Library"
          },
          {
            "order": 3,
            "code": "M65.03",
            "groupName": "",
            "name": "Widget Configuration"
          },
          {
            "order": 4,
            "code": "M65.04",
            "groupName": "",
            "name": "Dashboard Layout"
          },
          {
            "order": 5,
            "code": "M65.05",
            "groupName": "",
            "name": "Personal Dashboard"
          },
          {
            "order": 6,
            "code": "M65.06",
            "groupName": "",
            "name": "Role-Based Dashboard"
          },
          {
            "order": 7,
            "code": "M65.07",
            "groupName": "",
            "name": "Dashboard Presets"
          },
          {
            "order": 8,
            "code": "M65.08",
            "groupName": "",
            "name": "Favorite Dashboard"
          },
          {
            "order": 9,
            "code": "M65.09",
            "groupName": "",
            "name": "Dashboard Sharing"
          },
          {
            "order": 10,
            "code": "M65.10",
            "groupName": "",
            "name": "Dashboard Export"
          }
        ]
      },
      {
        "moduleNumber": 66,
        "code": "M66",
        "name": "Advanced Visualization Engine",
        "description": "",
        "submodules": [
          {
            "order": 1,
            "code": "M66.01",
            "groupName": "",
            "name": "KPI Card"
          },
          {
            "order": 2,
            "code": "M66.02",
            "groupName": "",
            "name": "Line Chart"
          },
          {
            "order": 3,
            "code": "M66.03",
            "groupName": "",
            "name": "Area Chart"
          },
          {
            "order": 4,
            "code": "M66.04",
            "groupName": "",
            "name": "Stacked Area Chart"
          },
          {
            "order": 5,
            "code": "M66.05",
            "groupName": "",
            "name": "Bar Chart"
          },
          {
            "order": 6,
            "code": "M66.06",
            "groupName": "",
            "name": "Horizontal Bar Chart"
          },
          {
            "order": 7,
            "code": "M66.07",
            "groupName": "",
            "name": "Stacked Bar Chart"
          },
          {
            "order": 8,
            "code": "M66.08",
            "groupName": "",
            "name": "Grouped Bar Chart"
          },
          {
            "order": 9,
            "code": "M66.09",
            "groupName": "",
            "name": "Donut Chart"
          },
          {
            "order": 10,
            "code": "M66.10",
            "groupName": "",
            "name": "Pie Chart"
          },
          {
            "order": 11,
            "code": "M66.11",
            "groupName": "",
            "name": "Waterfall Chart"
          },
          {
            "order": 12,
            "code": "M66.12",
            "groupName": "",
            "name": "Gauge Chart"
          },
          {
            "order": 13,
            "code": "M66.13",
            "groupName": "",
            "name": "Bullet Chart"
          },
          {
            "order": 14,
            "code": "M66.14",
            "groupName": "",
            "name": "Radar Chart"
          },
          {
            "order": 15,
            "code": "M66.15",
            "groupName": "",
            "name": "Scatter Plot"
          },
          {
            "order": 16,
            "code": "M66.16",
            "groupName": "",
            "name": "Bubble Chart"
          },
          {
            "order": 17,
            "code": "M66.17",
            "groupName": "",
            "name": "Heatmap"
          },
          {
            "order": 18,
            "code": "M66.18",
            "groupName": "",
            "name": "Treemap"
          },
          {
            "order": 19,
            "code": "M66.19",
            "groupName": "",
            "name": "Sankey Diagram"
          },
          {
            "order": 20,
            "code": "M66.20",
            "groupName": "",
            "name": "Funnel Chart"
          },
          {
            "order": 21,
            "code": "M66.21",
            "groupName": "",
            "name": "Timeline"
          },
          {
            "order": 22,
            "code": "M66.22",
            "groupName": "",
            "name": "Calendar Heatmap"
          },
          {
            "order": 23,
            "code": "M66.23",
            "groupName": "",
            "name": "Histogram"
          },
          {
            "order": 24,
            "code": "M66.24",
            "groupName": "",
            "name": "Box Plot"
          },
          {
            "order": 25,
            "code": "M66.25",
            "groupName": "",
            "name": "Density Plot"
          },
          {
            "order": 26,
            "code": "M66.26",
            "groupName": "",
            "name": "Candlestick Chart"
          },
          {
            "order": 27,
            "code": "M66.27",
            "groupName": "",
            "name": "Sunburst"
          },
          {
            "order": 28,
            "code": "M66.28",
            "groupName": "",
            "name": "Network Graph"
          },
          {
            "order": 29,
            "code": "M66.29",
            "groupName": "",
            "name": "Parallel Coordinates"
          },
          {
            "order": 30,
            "code": "M66.30",
            "groupName": "",
            "name": "Tornado Chart"
          },
          {
            "order": 31,
            "code": "M66.31",
            "groupName": "",
            "name": "Range Chart"
          },
          {
            "order": 32,
            "code": "M66.32",
            "groupName": "",
            "name": "Marimekko Chart"
          },
          {
            "order": 33,
            "code": "M66.33",
            "groupName": "",
            "name": "Choropleth Map"
          },
          {
            "order": 34,
            "code": "M66.34",
            "groupName": "",
            "name": "Custom Financial Charts"
          }
        ]
      }
    ]
  }
];
