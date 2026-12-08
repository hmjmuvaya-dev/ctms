// Idempotent per-tenant seeder for CTMS Module Inventory & System Audit catalog
// Seeds ALL 8 Phases, ALL 66 Modules, ALL 998 Submodules, 16 core dependencies,
// 34 financial calculation test case definitions, and default audit configuration.

import crypto from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  MASTER_AUDIT_CATALOG,
  MASTER_CATALOG_VERSION,
  type MasterPhaseSpec,
} from '../../config/masterAuditCatalog';
import {
  CORE_INTEGRATION_DEPENDENCIES,
  MODULE_TECHNICAL_MAP,
} from '../../config/moduleTechnicalMap';
import { FINANCIAL_CALC_TEST_DEFINITIONS } from './financialCalcAuditor';

export interface SeedResult {
  seededPhases: number;
  seededModules: number;
  seededSubmodules: number;
  seededDependencies: number;
  seededTestCases: number;
  alreadyComplete: boolean;
}

export function ensureAuditCatalogSeeded(
  db: DatabaseSync,
  tenantId: string,
  actorId: string | null = null,
  customCatalog?: MasterPhaseSpec[],
  customCatalogVersion?: string
): SeedResult {
  const catalog = customCatalog ?? MASTER_AUDIT_CATALOG;
  const catalogVersion = customCatalogVersion ?? MASTER_CATALOG_VERSION;

  const expectedPhases = catalog.length;
  const expectedModules = catalog.reduce((s, p) => s + p.modules.length, 0);
  const expectedSubmodules = catalog.reduce(
    (s, p) => s + p.modules.reduce((ms, m) => ms + m.submodules.length, 0),
    0
  );

  // Fast-path check when using default catalog
  if (!customCatalog) {
    const existingPhases = (
      db.prepare('SELECT COUNT(*) as c FROM audit_phases WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    const existingMods = (
      db.prepare('SELECT COUNT(*) as c FROM audit_modules WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    const existingSubs = (
      db.prepare('SELECT COUNT(*) as c FROM audit_submodules WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    const existingDeps = (
      db.prepare('SELECT COUNT(*) as c FROM audit_dependencies WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    const existingTests = (
      db.prepare('SELECT COUNT(*) as c FROM audit_test_cases WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    const existingCfg = (
      db.prepare('SELECT COUNT(*) as c FROM audit_configurations WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;

    if (
      existingPhases >= expectedPhases &&
      existingMods >= expectedModules &&
      existingSubs >= expectedSubmodules &&
      existingDeps >= CORE_INTEGRATION_DEPENDENCIES.length &&
      existingTests >= FINANCIAL_CALC_TEST_DEFINITIONS.length &&
      existingCfg >= 1
    ) {
      return {
        seededPhases: 0,
        seededModules: 0,
        seededSubmodules: 0,
        seededDependencies: 0,
        seededTestCases: 0,
        alreadyComplete: true,
      };
    }
  }

  let seededPhases = 0;
  let seededModules = 0;
  let seededSubmodules = 0;
  let seededDependencies = 0;
  let seededTestCases = 0;

  const now = new Date().toISOString();

  const findPhase = db.prepare('SELECT id FROM audit_phases WHERE tenant_id = ? AND phase_number = ?');
  const insertPhase = db.prepare(`
    INSERT INTO audit_phases (id, tenant_id, phase_number, code, name, description, sort_order, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updatePhaseMeta = db.prepare(`
    UPDATE audit_phases SET name = ?, description = ?, updated_at = ?, updated_by = ? WHERE id = ?
  `);

  const findModule = db.prepare('SELECT id FROM audit_modules WHERE tenant_id = ? AND module_number = ?');
  const insertModule = db.prepare(`
    INSERT INTO audit_modules (
      id, tenant_id, phase_id, phase_number, module_number, code, name, description, priority,
      frontend_location, route_path, components_json, api_endpoints_json, db_tables_json,
      migrations_json, dependencies_json, required_permissions_json,
      created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const findSubmodule = db.prepare(
    'SELECT id FROM audit_submodules WHERE tenant_id = ? AND module_id = ? AND submodule_order = ?'
  );
  const insertSubmodule = db.prepare(`
    INSERT INTO audit_submodules (
      id, tenant_id, phase_id, module_id, phase_number, module_number, submodule_order,
      code, group_name, name, description, priority,
      frontend_location, route_path, components_json, api_endpoints_json, db_tables_json,
      migrations_json, dependencies_json, required_permissions_json,
      created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDep = db.prepare(`
    INSERT OR IGNORE INTO audit_dependencies (
      id, tenant_id, code, source_module_number, source_module_name,
      target_module_number, target_module_name, data_flow_label, flow_type,
      status, created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'NOT_VERIFIED', ?, ?, ?, ?)
  `);

  const insertTestCase = db.prepare(`
    INSERT OR IGNORE INTO audit_test_cases (
      id, tenant_id, code, category, formula_name, module_number, engine_function,
      description, input_json, expected_output_json, tolerance, status,
      created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, 'FINANCIAL_CALC', ?, ?, ?, ?, ?, ?, ?, 'NOT_TESTED', ?, ?, ?, ?)
  `);

  const insertCfg = db.prepare(`
    INSERT OR IGNORE INTO audit_configurations (
      id, tenant_id, config_key, catalog_version, created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, 'DEFAULT', ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    insertCfg.run(crypto.randomUUID(), tenantId, catalogVersion, now, now, actorId, actorId);

    for (const phase of catalog) {
      const existingP = findPhase.get(tenantId, phase.phaseNumber) as { id: string } | undefined;
      let phaseId: string;
      if (existingP) {
        phaseId = existingP.id;
        if (customCatalog) {
          updatePhaseMeta.run(phase.name, phase.description || '', now, actorId, phaseId);
        }
      } else {
        phaseId = crypto.randomUUID();
        insertPhase.run(
          phaseId,
          tenantId,
          phase.phaseNumber,
          phase.code || `P${phase.phaseNumber}`,
          phase.name,
          phase.description || '',
          phase.phaseNumber,
          now,
          now,
          actorId,
          actorId
        );
        seededPhases += 1;
      }

      for (const mod of phase.modules) {
        const tech = MODULE_TECHNICAL_MAP[mod.moduleNumber];
        const priority = tech?.priority ?? 'MEDIUM';
        const frontendLoc = tech?.frontendFiles.join(', ') ?? '';
        const routePath = tech?.routePath ?? '';
        const componentsJson = JSON.stringify(tech?.components ?? []);
        const apiJson = JSON.stringify(tech?.apiEndpoints ?? []);
        const dbTablesJson = JSON.stringify(tech?.dbTables ?? []);
        const migrationsJson = JSON.stringify(tech?.migrations ?? []);
        const depsJson = JSON.stringify(
          (tech?.dependencies ?? []).map((n) => `M${String(n).padStart(2, '0')}`)
        );
        const permsJson = JSON.stringify(tech?.requiredPermissions ?? []);

        const existingM = findModule.get(tenantId, mod.moduleNumber) as { id: string } | undefined;
        let moduleId: string;
        if (existingM) {
          moduleId = existingM.id;
        } else {
          moduleId = crypto.randomUUID();
          insertModule.run(
            moduleId,
            tenantId,
            phaseId,
            phase.phaseNumber,
            mod.moduleNumber,
            mod.code || `M${String(mod.moduleNumber).padStart(2, '0')}`,
            mod.name,
            mod.description || '',
            priority,
            frontendLoc,
            routePath,
            componentsJson,
            apiJson,
            dbTablesJson,
            migrationsJson,
            depsJson,
            permsJson,
            now,
            now,
            actorId,
            actorId
          );
          seededModules += 1;
        }

        for (const sub of mod.submodules) {
          const existingS = findSubmodule.get(tenantId, moduleId, sub.order) as { id: string } | undefined;
          if (!existingS) {
            insertSubmodule.run(
              crypto.randomUUID(),
              tenantId,
              phaseId,
              moduleId,
              phase.phaseNumber,
              mod.moduleNumber,
              sub.order,
              sub.code || `M${String(mod.moduleNumber).padStart(2, '0')}.${String(sub.order).padStart(2, '0')}`,
              sub.groupName || '',
              sub.name,
              `${sub.name} — bagian dari modul ${mod.name} (Phase ${phase.phaseNumber}).`,
              priority === 'CRITICAL' ? 'HIGH' : priority,
              frontendLoc,
              routePath,
              componentsJson,
              apiJson,
              dbTablesJson,
              migrationsJson,
              depsJson,
              permsJson,
              now,
              now,
              actorId,
              actorId
            );
            seededSubmodules += 1;
          }
        }
      }
    }

    for (const dep of CORE_INTEGRATION_DEPENDENCIES) {
      const r = insertDep.run(
        crypto.randomUUID(),
        tenantId,
        dep.code,
        dep.sourceModuleNumber,
        dep.sourceModuleName,
        dep.targetModuleNumber,
        dep.targetModuleName,
        dep.dataFlowLabel,
        dep.flowType,
        now,
        now,
        actorId,
        actorId
      );
      if (Number(r.changes) > 0) seededDependencies += 1;
    }

    for (const tc of FINANCIAL_CALC_TEST_DEFINITIONS) {
      const r = insertTestCase.run(
        crypto.randomUUID(),
        tenantId,
        tc.code,
        tc.formulaName,
        tc.moduleNumber,
        tc.engineFunction,
        tc.description,
        JSON.stringify(tc.inputSample),
        JSON.stringify(tc.expectedSample),
        tc.tolerance,
        now,
        now,
        actorId,
        actorId
      );
      if (Number(r.changes) > 0) seededTestCases += 1;
    }

    if (customCatalog) {
      db.prepare(
        `UPDATE audit_configurations SET catalog_version = ?, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND config_key = 'DEFAULT'`
      ).run(catalogVersion, now, actorId, tenantId);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    seededPhases,
    seededModules,
    seededSubmodules,
    seededDependencies,
    seededTestCases,
    alreadyComplete: false,
  };
}
