import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import { type ExportSelection, linkedExperiment } from "./exportSelection";

export type ExportBranch =
  | { kind: "experiment"; experiment: ExperimentRecord; datasets: DatasetRecord[] }
  | { kind: "unlinked"; datasets: DatasetRecord[] };
type ExperimentBranch = ExportBranch & { kind: "experiment" };
export type GroupState = "all" | "some" | "none";

/** Experiments in order, each with its linked datasets, then one "unlinked" branch if any. */
export function buildExportTree(
  experiments: ExperimentRecord[],
  datasets: DatasetRecord[],
): ExportBranch[] {
  const branches: ExportBranch[] = experiments.map((experiment) => ({
    kind: "experiment",
    experiment,
    datasets: datasets.filter((d) => linkedExperiment(d, experiments)?.id === experiment.id),
  }));
  const unlinked = datasets.filter((d) => !linkedExperiment(d, experiments));
  if (unlinked.length) branches.push({ kind: "unlinked", datasets: unlinked });
  return branches;
}

const ticked = (selection: ExportSelection, id: string) => selection.datasetIds.includes(id);

/** Ticked datasets in an experiment branch; more than zero locks its metadata on. */
export function lockCount(branch: ExportBranch, selection: ExportSelection): number {
  return branch.kind === "experiment"
    ? branch.datasets.filter((d) => ticked(selection, d.id)).length
    : 0;
}

export function metadataIncluded(branch: ExperimentBranch, selection: ExportSelection): boolean {
  return selection.experimentIds.includes(branch.experiment.id) || lockCount(branch, selection) > 0;
}

/** Rows in a branch: the experiment's metadata (if any) plus its datasets. */
export function branchCounts(
  branch: ExportBranch,
  selection: ExportSelection,
): { on: number; total: number } {
  const datasetsOn = branch.datasets.filter((d) => ticked(selection, d.id)).length;
  if (branch.kind === "unlinked") return { on: datasetsOn, total: branch.datasets.length };
  return {
    on: datasetsOn + (metadataIncluded(branch, selection) ? 1 : 0),
    total: branch.datasets.length + 1,
  };
}

export function branchState(branch: ExportBranch, selection: ExportSelection): GroupState {
  const { on, total } = branchCounts(branch, selection);
  return on === 0 ? "none" : on === total ? "all" : "some";
}

/** The project metadata is always in, so the root is never empty. */
export function rootState(tree: ExportBranch[], selection: ExportSelection): "all" | "some" {
  return tree.every((branch) => branchState(branch, selection) === "all") ? "all" : "some";
}

function withIds(
  selection: ExportSelection,
  key: keyof ExportSelection,
  ids: string[],
  on: boolean,
): ExportSelection {
  const rest = selection[key].filter((id) => !ids.includes(id));
  return { ...selection, [key]: on ? [...rest, ...ids] : rest };
}

export function toggleBranch(branch: ExportBranch, selection: ExportSelection): ExportSelection {
  const on = branchState(branch, selection) !== "all";
  const next = withIds(
    selection,
    "datasetIds",
    branch.datasets.map((d) => d.id),
    on,
  );
  return branch.kind === "experiment"
    ? withIds(next, "experimentIds", [branch.experiment.id], on)
    : next;
}

/** No change while locked. */
export function toggleExperimentMetadata(
  branch: ExperimentBranch,
  selection: ExportSelection,
): ExportSelection {
  if (lockCount(branch, selection) > 0) return selection;
  const id = branch.experiment.id;
  return withIds(selection, "experimentIds", [id], !selection.experimentIds.includes(id));
}

export function toggleDataset(id: string, selection: ExportSelection): ExportSelection {
  return withIds(selection, "datasetIds", [id], !ticked(selection, id));
}

export function toggleRoot(tree: ExportBranch[], selection: ExportSelection): ExportSelection {
  if (rootState(tree, selection) === "all") return { experimentIds: [], datasetIds: [] };
  return tree.reduce(
    (next, branch) => (branchState(branch, next) === "all" ? next : toggleBranch(branch, next)),
    selection,
  );
}

/** Ids that go in the file: experiments ticked or locked, and ticked datasets. */
export function exportedIds(tree: ExportBranch[], selection: ExportSelection): ExportSelection {
  return {
    experimentIds: tree.flatMap((branch) =>
      branch.kind === "experiment" && metadataIncluded(branch, selection)
        ? [branch.experiment.id]
        : [],
    ),
    datasetIds: tree.flatMap((branch) =>
      branch.datasets.filter((d) => ticked(selection, d.id)).map((d) => d.id),
    ),
  };
}
