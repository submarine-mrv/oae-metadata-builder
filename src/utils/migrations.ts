/**
 * Form data migrations — normalize data from older app versions on load.
 *
 * Each migration function handles one specific format change for one entity.
 * `migrateProject`, `migrateExperiment` and `migrateDataset` run them in order
 * at load boundaries (workspace load, project load, file import), not on every
 * form change.
 *
 * Migrations detect the old shape instead of checking a version: stored
 * projects carry no protocol version, and a file's `version` can be wrong.
 * Gate a migration on version only if its old shape is also valid today.
 *
 * When adding a new migration:
 *   1. Write a pure function: (data) => data (return same ref if no change)
 *   2. Add it to the entity's list below (PROJECT_, EXPERIMENT_ or DATASET_MIGRATIONS)
 *   3. Add tests in __tests__/migrations.test.ts
 */

import nvsUriKeys from "@/schema/nvsUriKeys.json";
import schema from "@/schema/schema.bundled.json";
import { migrateFormDataBoxStrings } from "./spatialUtils";

const ID_PATTERN = new RegExp(schema.$defs.Project.properties.project_id.pattern, "u");
const ID_MAX_LENGTH = 64;

/** Turns a free-text ID into one the 0.8.0 pattern accepts: "Café Run/1" → "Cafe_Run_1". */
export function sanitizeId(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .replace(/^[_-]+/, "")
    .slice(0, ID_MAX_LENGTH);
}

/**
 * Schema 0.8.0 restricted project_id and experiment_id. Invalid IDs are
 * cleaned rather than dropped, and the same input always gives the same ID, so
 * a dataset's experiment_id still matches its experiment.
 */
export function migrateIds(data: Record<string, any>): Record<string, any> {
  let result = data;
  for (const key of ["project_id", "experiment_id"]) {
    const value = result?.[key];
    if (typeof value !== "string" || value === "" || ID_PATTERN.test(value)) continue;
    result = { ...result, [key]: sanitizeId(value) };
  }
  return result;
}

/**
 * Protocol 0.4.0 turned `public_comments` from one free-text string into a list
 * of `{ url, comment_type, description }`. The old text was filenames, not
 * links, so it is kept whole as the description of a single entry rather than
 * guessed into URLs. `url` is left empty and required, which flags the entry
 * for the user to complete.
 */
export function migratePublicComments(data: Record<string, any>): Record<string, any> {
  const value = data?.public_comments;

  // An interim shape from the same release cycle used `filename` where the
  // schema now has `url`. The filename was never a link, so it becomes the
  // description and the entry is left for the user to complete.
  if (Array.isArray(value)) {
    let changed = false;
    const entries = value.map((entry) => {
      if (!entry || typeof entry !== "object" || !("filename" in entry)) return entry;
      changed = true;
      const { filename, ...rest } = entry as Record<string, unknown>;
      return { ...rest, description: rest.description ?? filename };
    });
    return changed ? { ...data, public_comments: entries } : data;
  }

  if (typeof value !== "string") return data;

  const text = value.trim();
  if (!text) {
    const { public_comments: _dropped, ...rest } = data;
    return rest;
  }
  return { ...data, public_comments: [{ description: text, comment_type: "other" }] };
}

/**
 * Protocol 0.6.0 renamed the project's `research_project` to `name`. An existing
 * non-empty `name` wins.
 */
export function migrateResearchProject(data: Record<string, any>): Record<string, any> {
  if (!data || !("research_project" in data)) return data;
  const { research_project, ...rest } = data;
  const hasName = typeof rest.name === "string" && rest.name.trim() !== "";
  return hasName ? rest : { ...rest, name: research_project };
}

const DYE_FIELDS = ["dye_purified", "correction_for_unpurified_dye", "dye_correction_method"];

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function migratePHCalibration(cal: Record<string, any>): Record<string, any> {
  let result = cal;
  if ("dye_type_and_manufacturer" in cal) {
    const { dye_type_and_manufacturer, ...rest } = cal;
    result = hasValue(rest.standard_type_and_production)
      ? rest
      : { ...rest, standard_type_and_production: dye_type_and_manufacturer };
  }
  const usedDye =
    hasValue(cal.dye_type_and_manufacturer) || DYE_FIELDS.some((key) => hasValue(cal[key]));
  if (usedDye && !hasValue(result.standard_used)) {
    result = { ...result, standard_used: "dye" };
  }
  return result;
}

/**
 * Protocol 0.6.0 added `standard_used` to pH calibration and renamed
 * `dye_type_and_manufacturer` to `standard_type_and_production`. A calibration
 * with any dye field filled in gets `standard_used: "dye"`, since the dye
 * fields are hidden until that standard is picked.
 */
export function migratePHCalibrationStandard(data: Record<string, any>): Record<string, any> {
  const variables = data?.variables;
  if (!Array.isArray(variables)) return data;
  let changed = false;
  const next = variables.map((variable) => {
    const cal = variable?.analyzing_instrument?.calibration;
    if (!cal || typeof cal !== "object") return variable;
    const migrated = migratePHCalibration(cal);
    if (migrated === cal) return variable;
    changed = true;
    return {
      ...variable,
      analyzing_instrument: { ...variable.analyzing_instrument, calibration: migrated },
    };
  });
  return changed ? { ...data, variables: next } : data;
}

/** The key for a NERC URI, or the value unchanged. Accepts https and a missing trailing slash. */
function nvsKey(keys: Record<string, string>, value: unknown): unknown {
  if (typeof value !== "string" || !value.includes("vocab.nerc.ac.uk")) return value;
  const uri = `${value.replace(/^https:/, "http:").replace(/\/$/, "")}/`;
  return keys[uri] ?? value;
}

/** Protocol 0.8.0 stores sea names as keys (`north_atlantic_ocean`), not NERC C16 URIs. */
export function migrateSeaNameUris(data: Record<string, any>): Record<string, any> {
  const names = data?.sea_names;
  if (!Array.isArray(names)) return data;
  const next = names.map((name) => nvsKey(nvsUriKeys.SeaNames, name));
  return next.some((name, i) => name !== names[i]) ? { ...data, sea_names: next } : data;
}

/** Protocol 0.8.0 stores the platform type as a key (`research_vessel`), not a NERC L06 URI. */
export function migratePlatformTypeUri(data: Record<string, any>): Record<string, any> {
  const platform = data?.platform_info;
  if (!platform || typeof platform !== "object") return data;
  const key = nvsKey(nvsUriKeys.PlatformType, platform.platform_type);
  if (key === platform.platform_type) return data;
  return { ...data, platform_info: { ...platform, platform_type: key } };
}

/**
 * Protocol 0.8.0 dropped the `ysi` instrument type, which named a manufacturer.
 * It becomes `other` with "YSI" as the custom type.
 */
export function migrateYsiInstrumentType(data: Record<string, any>): Record<string, any> {
  const variables = data?.variables;
  if (!Array.isArray(variables)) return data;
  let changed = false;
  const next = variables.map((variable) => {
    const instrument = variable?.analyzing_instrument;
    if (instrument?.instrument_type !== "ysi") return variable;
    changed = true;
    return {
      ...variable,
      analyzing_instrument: {
        ...instrument,
        instrument_type: "other",
        instrument_type_custom: instrument.instrument_type_custom || "YSI",
      },
    };
  });
  return changed ? { ...data, variables: next } : data;
}

type Migration = (data: Record<string, any>) => Record<string, any>;

// Each entity runs only its own migrations, in order. Return the same reference
// when nothing changes, so callers can tell whether to write back.
const PROJECT_MIGRATIONS: Migration[] = [
  migrateFormDataBoxStrings, // v0: W S E N → S W N E (SOSO format)
  migrateResearchProject, // 0.6.0: research_project → name
  migrateIds, // 0.8.0: project_id pattern
  migrateSeaNameUris, // 0.8.0: NERC C16 URIs → keys
];
const EXPERIMENT_MIGRATIONS: Migration[] = [
  migrateFormDataBoxStrings, // v0: W S E N → S W N E (SOSO format)
  migratePublicComments, // 0.4.0: old text → one [{ description, comment_type }]
  migrateIds, // 0.8.0: project_id, experiment_id pattern
];
const DATASET_MIGRATIONS: Migration[] = [
  migratePHCalibrationStandard, // 0.6.0: pH calibration standard_used, dye type rename
  migrateIds, // 0.8.0: project_id, experiment_id pattern
  migratePlatformTypeUri, // 0.8.0: NERC L06 URI → key
  migrateYsiInstrumentType, // 0.8.0: ysi → other, custom "YSI"
];

function runMigrations<T extends Record<string, any>>(migrations: Migration[], data: T): T {
  if (!data || typeof data !== "object") return data;
  return migrations.reduce<Record<string, any>>((result, migrate) => migrate(result), data) as T;
}

export const migrateProject = <T extends Record<string, any>>(data: T): T =>
  runMigrations(PROJECT_MIGRATIONS, data);
export const migrateExperiment = <T extends Record<string, any>>(data: T): T =>
  runMigrations(EXPERIMENT_MIGRATIONS, data);
export const migrateDataset = <T extends Record<string, any>>(data: T): T =>
  runMigrations(DATASET_MIGRATIONS, data);
