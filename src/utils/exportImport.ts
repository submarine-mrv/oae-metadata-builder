import type { JSONSchema } from "@/components/schemaUtils";
import type {
  DatasetRecord,
  DraftProject,
  ExperimentRecord,
  ExportContainer,
  ImportResult,
} from "@/types/forms";
import { trackEvent } from "@/utils/analytics";
import { migrateDataset, migrateExperiment, migrateProject } from "@/utils/migrations";
import { parseDataset, parseExperiment, parseProject } from "@/utils/parseEntity";
import { getBaseSchema, getProtocolVersion, getSchemaVersion } from "./schemaViews";
import { withoutVariableUuids } from "./variableUuid";

/** Defensive record coercion for entries of imported arrays. */
function asImportRecord(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

/**
 * Options for exporting metadata
 */
export interface ExportOptions {
  /** Which sections to include in the export. Defaults to all sections. */
  selectedSections?: string[];
  /** Record ids to include; omitted means every record. */
  experimentIds?: string[];
  datasetIds?: string[];
}

/**
 * Builds project, experiment, and dataset data wrapped in a Container object
 * with protocol, schema and builder versions.
 *
 * Container structure matches the JSON Schema:
 * - project: single Project object
 * - experiments: array of Experiment objects (top-level, not nested in project)
 * - datasets: array of Dataset objects (top-level)
 *
 * @param projectData - Project form data
 * @param allExperiments - Array of experiment states
 * @param allDatasets - Array of dataset states
 * @param options - Export options including section selection
 */
export function buildMetadataDocument(
  projectData: DraftProject,
  allExperiments: ExperimentRecord[],
  allDatasets: DatasetRecord[],
  options?: ExportOptions,
): ExportContainer {
  // Determine which sections to include (default to all)
  const selectedSections = options?.selectedSections || ["project", "experiment", "dataset"];
  const includeProject = selectedSections.includes("project");
  const includeExperiments = selectedSections.includes("experiment");
  const includeDatasets = selectedSections.includes("dataset");

  const cleanedProjectData = includeProject ? projectData : {};
  const experimentIds = options?.experimentIds;
  const datasetIds = options?.datasetIds;
  const experiments = experimentIds
    ? allExperiments.filter((experiment) => experimentIds.includes(experiment.id))
    : allExperiments;
  const datasets = datasetIds
    ? allDatasets.filter((dataset) => datasetIds.includes(dataset.id))
    : allDatasets;

  // Build Container object matching schema structure
  return {
    protocol_version: getProtocolVersion(),
    schema_version: getSchemaVersion(),
    metadata_builder_version: import.meta.env.VITE_BUILDER_VERSION ?? "",
    project: cleanedProjectData,
    experiments: includeExperiments ? experiments.map((exp) => exp.formData) : [],
    // Variable UUIDs are draft identity only; the protocol doesn't define them.
    datasets: includeDatasets ? datasets.map((ds) => withoutVariableUuids(ds.formData)) : [],
  };
}

/** The protocol's recommended name: the project ID followed by `_metadata`. */
export function metadataFilename(projectData: DraftProject): string {
  return `${projectData.project_id || "project"}_metadata.json`;
}

export function exportMetadata(
  projectData: DraftProject,
  experiments: ExperimentRecord[],
  datasets: DatasetRecord[],
  options?: ExportOptions,
): void {
  const exportData = buildMetadataDocument(projectData, experiments, datasets, options);

  // Create blob and download
  const blob = new Blob([JSON.stringify(exportData, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;

  link.download = metadataFilename(projectData);

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  // Counts only, never field values.
  trackEvent("metadata_export", {
    sections: (options?.selectedSections ?? ["project", "experiment", "dataset"]).join(","),
    experiments: exportData.experiments?.length ?? 0,
    datasets: exportData.datasets?.length ?? 0,
  });
}

/**
 * Imports project, experiment, and dataset data from a JSON file in Container format.
 * Returns an object with project data, experiments array, and datasets array.
 *
 * Supports both formats for backwards compatibility:
 * - New format: experiments and datasets at top level of Container
 * - Old format: experiments nested inside project object
 */
export async function importMetadata(file: File): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const data = JSON.parse(content);

        // Extract project data
        const projectDataRaw = data.project || {};

        // Handle experiments - check top level first (new format), then nested (old format)
        // Raw, untrusted entries — parseExperiment/parseDataset establish types.
        let experimentsData: unknown[] = [];
        if (Array.isArray(data.experiments) && data.experiments.length > 0) {
          // New format: experiments at top level
          experimentsData = data.experiments;
        } else if (Array.isArray(projectDataRaw.experiments)) {
          // Old format: experiments nested in project
          experimentsData = projectDataRaw.experiments;
        }

        // Handle datasets - only exists in new format
        const datasetsData: unknown[] = Array.isArray(data.datasets) ? data.datasets : [];

        // Remove experiments from project data (in case of old format), then
        // migrate legacy bounding box format (W S E N → S W N E) and parse at
        // the import boundary so stored data always carries the entity
        // invariants (model exclusivity, type-scoped fields, clean variables).
        const { experiments: _, ...rawProjectData } = migrateProject(projectDataRaw);
        const projectData = parseProject(rawProjectData);

        // Convert experiment data to ExperimentRecords
        const experiments: ExperimentRecord[] = experimentsData.map(
          (raw: unknown, index: number) => {
            const expData = parseExperiment(migrateExperiment(asImportRecord(raw)));
            return {
              id: crypto.randomUUID(),
              name:
                (expData.name as string) ||
                (expData.experiment_id as string) ||
                `Experiment ${index + 1}`,
              formData: expData,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
          },
        );

        // Convert dataset data to DatasetRecords
        const datasets: DatasetRecord[] = datasetsData.map((raw: unknown, index: number) => {
          const dsData = parseDataset(
            migrateDataset(asImportRecord(raw)),
            getBaseSchema() as JSONSchema,
          );
          return {
            id: crypto.randomUUID(),
            name: (dsData.name as string) || `Dataset ${index + 1}`,
            formData: dsData,
            linking: {
              linkedExperimentInternalId: null,
            },
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
        });

        resolve({ projectData, experiments, datasets });
      } catch (error) {
        reject(new Error(`Failed to parse JSON file: ${error}`));
      }
    };

    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };

    reader.readAsText(file);
  });
}
