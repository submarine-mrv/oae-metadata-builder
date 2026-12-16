import type { DatasetRecord, ExperimentRecord } from "@/types/forms";

/** What an export includes, by record id. */
export interface ExportSelection {
  project: boolean;
  experimentIds: string[];
  datasetIds: string[];
}

/** The page Export was opened from, which sets the default selection. */
export type ExportScope =
  | { page: "all" }
  | { page: "experiment"; id: string }
  | { page: "dataset"; id: string };

/**
 * The scope for the page at `pathname`, from the record id in the URL. The selection atoms
 * fall back to the first record when the URL's record is gone, so they can't be used here.
 */
export function exportScopeFromPath(pathname: string): ExportScope {
  const match = /\/(experiments|datasets)\/([^/]+)/.exec(pathname);
  if (!match) return { page: "all" };
  const id = decodeURIComponent(match[2]);
  return match[1] === "experiments" ? { page: "experiment", id } : { page: "dataset", id };
}

/** linking.linkedExperimentInternalId first, then a match on the experiment_id string. */
export function linkedExperiment(
  dataset: DatasetRecord,
  experiments: ExperimentRecord[],
): ExperimentRecord | undefined {
  const internalId = dataset.linking?.linkedExperimentInternalId;
  if (internalId) return experiments.find((experiment) => experiment.id === internalId);
  const experimentId = dataset.formData.experiment_id;
  if (!experimentId) return undefined;
  return experiments.find((experiment) => experiment.formData.experiment_id === experimentId);
}

export function defaultExportSelection(
  scope: ExportScope,
  experiments: ExperimentRecord[],
  datasets: DatasetRecord[],
): ExportSelection {
  if (scope.page === "experiment" && experiments.some((e) => e.id === scope.id)) {
    return {
      project: true,
      experimentIds: [scope.id],
      datasetIds: datasets
        .filter((dataset) => linkedExperiment(dataset, experiments)?.id === scope.id)
        .map((dataset) => dataset.id),
    };
  }
  const dataset = scope.page === "dataset" ? datasets.find((d) => d.id === scope.id) : undefined;
  if (dataset) {
    const parent = linkedExperiment(dataset, experiments);
    return { project: true, experimentIds: parent ? [parent.id] : [], datasetIds: [dataset.id] };
  }
  return {
    project: true,
    experimentIds: experiments.map((experiment) => experiment.id),
    datasetIds: datasets.map((d) => d.id),
  };
}

const selectedDatasets = (selection: ExportSelection, datasets: DatasetRecord[]) =>
  datasets.filter((dataset) => selection.datasetIds.includes(dataset.id));

/** Ticked datasets whose linked experiment exists and isn't ticked. */
export function orphanedDatasets(
  selection: ExportSelection,
  experiments: ExperimentRecord[],
  datasets: DatasetRecord[],
): DatasetRecord[] {
  return selectedDatasets(selection, datasets).filter((dataset) => {
    const parent = linkedExperiment(dataset, experiments);
    return parent !== undefined && !selection.experimentIds.includes(parent.id);
  });
}

/** Ticked datasets with no linked experiment. */
export function unlinkedDatasets(
  selection: ExportSelection,
  experiments: ExperimentRecord[],
  datasets: DatasetRecord[],
): DatasetRecord[] {
  return selectedDatasets(selection, datasets).filter(
    (dataset) => linkedExperiment(dataset, experiments) === undefined,
  );
}
