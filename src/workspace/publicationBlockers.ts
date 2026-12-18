import { validateDataset, validateExperiment, validateProject } from "@/utils/validation";
import { type ProjectRecord, projectDisplayName } from "./types";

/** A page whose metadata has errors, so the project can't be published yet. */
export interface PublicationBlocker {
  kind: "project" | "experiment" | "dataset";
  /** Experiment or dataset record id; absent for the project. */
  id?: string;
  name: string;
  errorCount: number;
}

/** Pages with validation errors, project first, then experiments, then datasets. */
export function publicationBlockers(record: ProjectRecord): PublicationBlocker[] {
  const { projectData, experiments, datasets } = record.state;
  const hasExperiments = experiments.length > 0;
  const blockers: PublicationBlocker[] = [
    {
      kind: "project",
      name: projectDisplayName(record.state),
      errorCount: validateProject(projectData).errorCount,
    },
    ...experiments.map((experiment) => ({
      kind: "experiment" as const,
      id: experiment.id,
      name: experiment.name,
      errorCount: validateExperiment(experiment.formData).errorCount,
    })),
    ...datasets.map((dataset) => ({
      kind: "dataset" as const,
      id: dataset.id,
      name: dataset.name,
      errorCount: validateDataset(dataset.formData, { hasExperiments }).errorCount,
    })),
  ];
  return blockers.filter((blocker) => blocker.errorCount > 0);
}
