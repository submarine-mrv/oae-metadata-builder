import { useCallback, useMemo, useState } from "react";
import type { DatasetRecord, DraftProject, ExperimentRecord } from "@/types/forms";
import { exportMetadata } from "@/utils/exportImport";
import {
  defaultExportSelection,
  type ExportScope,
  type ExportSelection,
} from "@/utils/exportSelection";
import {
  buildExportTree,
  type ExportBranch,
  exportedIds,
  toggleBranch as toggleBranchIn,
  toggleDataset as toggleDatasetIn,
  toggleExperimentMetadata as toggleMetadataIn,
  toggleRoot as toggleRootIn,
} from "@/utils/exportTree";
import { validateDataset, validateExperiment, validateProject } from "@/utils/validation";
import { UNNAMED_PROJECT } from "@/workspace/types";

interface ExportData {
  projectData: DraftProject;
  experiments: ExperimentRecord[];
  datasets: DatasetRecord[];
}

export interface ExportRecordStatus {
  name: string;
  missingFields: number;
}

/** Collapse key for the branch of datasets with no experiment. */
export const UNLINKED_BRANCH = "unlinked";

export const branchKey = (branch: ExportBranch) =>
  branch.kind === "experiment" ? branch.experiment.id : UNLINKED_BRANCH;

interface Snapshot {
  data: ExportData;
  tree: ExportBranch[];
  project: ExportRecordStatus;
  records: Map<string, ExportRecordStatus>;
}

const EMPTY: ExportSelection = { experimentIds: [], datasetIds: [] };
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function takeSnapshot(data: ExportData): Snapshot {
  const { projectData, experiments, datasets } = data;
  const hasExperiments = experiments.length > 0;
  const records = new Map<string, ExportRecordStatus>();
  for (const experiment of experiments) {
    records.set(experiment.id, {
      name: experiment.name,
      missingFields: validateExperiment(experiment.formData).errorCount,
    });
  }
  for (const dataset of datasets) {
    records.set(dataset.id, {
      name: dataset.name,
      missingFields: validateDataset(dataset.formData, { hasExperiments }).errorCount,
    });
  }
  const name = typeof projectData?.name === "string" ? projectData.name.trim() : "";
  return {
    data,
    tree: buildExportTree(experiments, datasets),
    project: {
      name: name || UNNAMED_PROJECT,
      missingFields: validateProject(projectData).errorCount,
    },
    records,
  };
}

/** Export dialog state: a project tree whose defaults follow the page it was opened on. */
export function useDownloadModal({
  getData,
  getScope,
}: {
  /** Read when the dialog opens. */
  getData: () => ExportData;
  /** The page Export was opened from. */
  getScope: () => ExportScope;
}) {
  const [showModal, setShowModal] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selection, setSelection] = useState<ExportSelection>(EMPTY);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const tree = snapshot?.tree ?? [];

  const openModal = useCallback(() => {
    const data = getData();
    const next = takeSnapshot(data);
    const scope = getScope();
    const defaults = defaultExportSelection(scope, data.experiments, data.datasets);
    // Away from the overview, only the branch holding the page's record starts open.
    const closed = new Set<string>();
    if (scope.page !== "all") {
      for (const branch of next.tree) {
        const holdsDefault =
          (branch.kind === "experiment" && defaults.experimentIds.includes(branch.experiment.id)) ||
          branch.datasets.some((d) => defaults.datasetIds.includes(d.id));
        if (!holdsDefault) closed.add(branchKey(branch));
      }
    }
    setSnapshot(next);
    setSelection(defaults);
    setCollapsed(closed);
    setShowModal(true);
  }, [getData, getScope]);

  const closeModal = useCallback(() => setShowModal(false), []);

  const footer = useMemo(() => {
    const { experimentIds, datasetIds } = exportedIds(tree, selection);
    if (!experimentIds.length && !datasetIds.length) return "Project metadata only";
    return `${plural(experimentIds.length, "experiment")}, ${plural(datasetIds.length, "dataset")}`;
  }, [tree, selection]);

  /** Records in the file, the project included, that have validation errors. */
  const incomplete = useMemo(() => {
    if (!snapshot) return 0;
    const { experimentIds, datasetIds } = exportedIds(tree, selection);
    const withErrors = [...experimentIds, ...datasetIds].filter(
      (id) => (snapshot.records.get(id)?.missingFields ?? 0) > 0,
    ).length;
    return withErrors + (snapshot.project.missingFields > 0 ? 1 : 0);
  }, [snapshot, tree, selection]);

  const status = useCallback(
    (id: string): ExportRecordStatus => snapshot?.records.get(id) ?? { name: "", missingFields: 0 },
    [snapshot],
  );

  // Downloads the records the dialog showed, so the tree and the file can't disagree.
  const handleDownload = useCallback(() => {
    if (!snapshot) return;
    const { projectData, experiments, datasets } = snapshot.data;
    exportMetadata(projectData, experiments, datasets, exportedIds(tree, selection));
    setShowModal(false);
  }, [snapshot, tree, selection]);

  return {
    showModal,
    projectName: snapshot?.project.name ?? "",
    project: snapshot?.project ?? { name: "", missingFields: 0 },
    tree,
    selection,
    collapsed,
    status,
    footer,
    incomplete,
    openModal,
    closeModal,
    toggleRoot: () => setSelection((current) => toggleRootIn(tree, current)),
    toggleBranch: (branch: ExportBranch) =>
      setSelection((current) => toggleBranchIn(branch, current)),
    toggleExperimentMetadata: (branch: ExportBranch & { kind: "experiment" }) =>
      setSelection((current) => toggleMetadataIn(branch, current)),
    toggleDataset: (id: string) => setSelection((current) => toggleDatasetIn(id, current)),
    toggleCollapsed: (key: string) =>
      setCollapsed((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
    handleDownload,
  };
}

export type ExportDialogState = ReturnType<typeof useDownloadModal>;
