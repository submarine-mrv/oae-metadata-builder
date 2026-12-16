import { useCallback, useMemo, useState } from "react";
import type { DatasetRecord, DraftProject, ExperimentRecord } from "@/types/forms";
import { exportMetadata } from "@/utils/exportImport";
import {
  defaultExportSelection,
  type ExportScope,
  type ExportSelection,
  linkedExperiment,
  orphanedDatasets,
  unlinkedDatasets,
} from "@/utils/exportSelection";
import { validateDataset, validateExperiment, validateProject } from "@/utils/validation";

interface ExportData {
  projectData: DraftProject;
  experiments: ExperimentRecord[];
  datasets: DatasetRecord[];
}

export type ExportSectionKey = "project" | "experiment" | "dataset";

export interface ExportItem {
  id: string;
  name: string;
  missingFields: number;
  selected: boolean;
  /** Datasets only: linked experiment's name, or "No experiment". */
  context?: string;
}

export interface ExportSectionState {
  key: ExportSectionKey;
  label: string;
  /** The project section has one item. */
  items: ExportItem[];
  /** Set when the section has no data. */
  disabledReason?: string;
}

interface UseDownloadModalProps {
  /** Called when the modal opens and on download. */
  getData: () => ExportData;
  /** The page Export was opened from; sets the default selection. */
  getScope: () => ExportScope;
}

/** Item names and error counts, fixed for the life of one open dialog. */
interface Snapshot {
  data: ExportData;
  project: Omit<ExportItem, "selected">;
  experiments: Omit<ExportItem, "selected">[];
  datasets: Omit<ExportItem, "selected">[];
}

const PROJECT_ITEM = "project";
const NO_SELECTION: ExportSelection = { project: false, experimentIds: [], datasetIds: [] };

function takeSnapshot(data: ExportData): Snapshot {
  const { projectData, experiments, datasets } = data;
  const hasExperiments = experiments.length > 0;
  const name = typeof projectData?.name === "string" && projectData.name ? projectData.name : "";
  return {
    data,
    project: {
      id: PROJECT_ITEM,
      name: name || "Project",
      missingFields: projectData?.project_id ? validateProject(projectData).errorCount : 0,
    },
    experiments: experiments.map((experiment) => ({
      id: experiment.id,
      name: experiment.name,
      missingFields: validateExperiment(experiment.formData).errorCount,
    })),
    datasets: datasets.map((dataset) => ({
      id: dataset.id,
      name: dataset.name,
      missingFields: validateDataset(dataset.formData, { hasExperiments }).errorCount,
      context: linkedExperiment(dataset, experiments)?.name ?? "No experiment",
    })),
  };
}

/** Export dialog state: per-item selection with defaults from the page it was opened on. */
export function useDownloadModal({ getData, getScope }: UseDownloadModalProps) {
  const [showModal, setShowModal] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selection, setSelection] = useState<ExportSelection>(NO_SELECTION);

  const openModal = useCallback(() => {
    const data = getData();
    const next = takeSnapshot(data);
    const defaults = defaultExportSelection(getScope(), data.experiments, data.datasets);
    setSnapshot(next);
    setSelection({ ...defaults, project: Boolean(data.projectData?.project_id) });
    setShowModal(true);
  }, [getData, getScope]);

  const closeModal = useCallback(() => setShowModal(false), []);

  const sections = useMemo<ExportSectionState[]>(() => {
    if (!snapshot) return [];
    const hasProject = Boolean(snapshot.data.projectData?.project_id);
    return [
      {
        key: "project",
        label: "Project",
        items: [{ ...snapshot.project, selected: selection.project }],
        disabledReason: hasProject ? undefined : "No project data",
      },
      {
        key: "experiment",
        label: "Experiments",
        items: snapshot.experiments.map((item) => ({
          ...item,
          selected: selection.experimentIds.includes(item.id),
        })),
        disabledReason: snapshot.experiments.length ? undefined : "No experiments created",
      },
      {
        key: "dataset",
        label: "Datasets",
        items: snapshot.datasets.map((item) => ({
          ...item,
          selected: selection.datasetIds.includes(item.id),
        })),
        disabledReason: snapshot.datasets.length ? undefined : "No datasets created",
      },
    ];
  }, [snapshot, selection]);

  const warnings = useMemo(() => {
    if (!snapshot) return [];
    const { experiments, datasets } = snapshot.data;
    const notes: string[] = [];
    const orphaned = orphanedDatasets(selection, experiments, datasets);
    if (orphaned.length === 1) {
      notes.push(`${orphaned[0].name} belongs to an experiment that isn't selected.`);
    } else if (orphaned.length > 1) {
      notes.push(
        `${orphaned.length} selected datasets belong to experiments that aren't selected.`,
      );
    }
    const unlinked = unlinkedDatasets(selection, experiments, datasets);
    if (unlinked.length === 1) {
      notes.push(`${unlinked[0].name} has no associated experiment.`);
    } else if (unlinked.length > 1) {
      notes.push(`${unlinked.length} selected datasets have no associated experiment.`);
    }
    return notes;
  }, [snapshot, selection]);

  const toggleItem = useCallback((section: ExportSectionKey, id: string) => {
    setSelection((current) => {
      if (section === "project") return { ...current, project: !current.project };
      const key = section === "experiment" ? "experimentIds" : "datasetIds";
      const ids = current[key];
      return {
        ...current,
        [key]: ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
      };
    });
  }, []);

  const toggleSection = useCallback(
    (section: ExportSectionKey) => {
      if (!snapshot) return;
      setSelection((current) => {
        if (section === "project") return { ...current, project: !current.project };
        const key = section === "experiment" ? "experimentIds" : "datasetIds";
        const all = (section === "experiment" ? snapshot.experiments : snapshot.datasets).map(
          (item) => item.id,
        );
        const allSelected = all.every((id) => current[key].includes(id));
        return { ...current, [key]: allSelected ? [] : all };
      });
    },
    [snapshot],
  );

  const handleDownload = useCallback(() => {
    const { projectData, experiments, datasets } = getData();
    exportMetadata(projectData, experiments, datasets, {
      selectedSections: [...(selection.project ? ["project"] : []), "experiment", "dataset"],
      experimentIds: selection.experimentIds,
      datasetIds: selection.datasetIds,
    });
    setShowModal(false);
  }, [getData, selection]);

  return {
    showModal,
    sections,
    warnings,
    openModal,
    closeModal,
    toggleItem,
    toggleSection,
    handleDownload,
  };
}
