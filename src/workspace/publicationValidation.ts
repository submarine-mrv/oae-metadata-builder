import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import { validateDataset, validateExperiment, validateProject } from "@/utils/validation";
import type { ProjectRecord } from "./types";

type JsonRecord = Record<string, unknown>;

function isJsonRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${field} is required before publication.`);
  }
  return value;
}

function requiredPersonNames(value: unknown, field: string) {
  if (!Array.isArray(value)) {
    throw new Error(`${field} are required before publication.`);
  }
  value.forEach((person, index) => {
    if (!isJsonRecord(person)) {
      throw new Error(`${field} must have valid names before publication.`);
    }
    requiredString(person.name, `${field} ${index + 1} name`);
  });
}

function requiredSpatialBox(value: unknown, field: string) {
  if (!isJsonRecord(value) || !isJsonRecord(value.geo)) {
    throw new Error(`${field} is required before publication.`);
  }
  requiredString(value.geo.box, field);
}

function assertValid(
  label: string,
  validation: { isValid: boolean; errors: Array<{ property?: string; message?: string }> },
) {
  if (!validation.isValid) {
    const details = validation.errors
      .map((error) => `${error.property ?? ""} ${error.message ?? "is invalid"}`.trim())
      .join("; ");
    throw new Error(`${label} is not valid for publication: ${details || "validation failed"}`);
  }
}

function requireTimestamp(value: unknown, field: string) {
  const input = requiredString(value, field);
  const parsed = new Date(input);
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error(`${field} must be a valid date and time before publication.`);
  }
}

function validateExperimentForPublication(projectId: string, experiment: ExperimentRecord) {
  const data = experiment.formData;
  assertValid(`Experiment "${experiment.name}"`, validateExperiment(data));
  requiredString(data.name, "Experiment name");
  const experimentId = requiredString(data.experiment_id, "Experiment ID");
  if (data.project_id !== projectId) {
    throw new Error(`Experiment "${experimentId}" must link to project "${projectId}".`);
  }
  if (data.spatial_coverage != null) {
    requiredSpatialBox(data.spatial_coverage, `Experiment "${experimentId}" spatial coverage`);
  }
  requiredPersonNames(data.experiment_leads, `Experiment "${experimentId}" leads`);
  requiredString(data.description, `Experiment "${experimentId}" description`);
  requireTimestamp(data.start_datetime, `Experiment "${experimentId}" start date`);
  if (data.end_datetime != null) {
    requireTimestamp(data.end_datetime, `Experiment "${experimentId}" end date`);
  }
  return experimentId;
}

function validateDatasetForPublication(
  projectId: string,
  dataset: DatasetRecord,
  experimentIds: Set<string>,
) {
  const data = dataset.formData;
  assertValid(`Dataset "${dataset.name}"`, validateDataset(data, { hasExperiments: true }));
  const name = requiredString(data.name, "Dataset name");
  const experimentId = requiredString(data.experiment_id, `Dataset "${name}" experiment ID`);
  if (data.project_id !== projectId || !experimentIds.has(experimentId)) {
    throw new Error(`Dataset "${name}" must link to an experiment in project "${projectId}".`);
  }
  requiredString(data.description, `Dataset "${name}" description`);
  const submitter = data.data_submitter;
  if (!isJsonRecord(submitter)) {
    throw new Error(`Dataset "${name}" submitter is required before publication.`);
  }
  requiredString(submitter.name, `Dataset "${name}" submitter name`);
}

export function validateProjectForPublication(project: ProjectRecord): void {
  const { projectData, experiments, datasets } = project.state;
  assertValid("Project", validateProject(projectData));
  requiredString(projectData.name, "Project name");
  const projectId = requiredString(projectData.project_id, "Project ID");
  requiredPersonNames(projectData.project_leads, "Project leads");
  requiredSpatialBox(projectData.spatial_coverage, "Project spatial coverage");
  const experimentIds = new Set(
    experiments.map((experiment) => validateExperimentForPublication(projectId, experiment)),
  );
  if (new Set([...experimentIds].map((id) => id.toLowerCase())).size !== experiments.length) {
    throw new Error("Experiment IDs must be unique before publication.");
  }
  requiredString(projectData.description, "Project description");
  requiredString(projectData.temporal_coverage, "Project temporal coverage");
  requiredString(projectData.mcdr_pathway, "Project MCDR pathway");
  for (const dataset of datasets) validateDatasetForPublication(projectId, dataset, experimentIds);
}
