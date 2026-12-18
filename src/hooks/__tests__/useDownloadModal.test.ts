import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import type { ExportScope } from "@/utils/exportSelection";
import { publicationProject } from "@/workspace/__tests__/publicationFixtures";
import { useDownloadModal } from "../useDownloadModal";

const exportMetadata = vi.hoisted(() => vi.fn());
vi.mock("@/utils/exportImport", () => ({ exportMetadata }));

const experiment = (id: string, name: string): ExperimentRecord =>
  ({
    id,
    name,
    createdAt: 0,
    updatedAt: 0,
    formData: { experiment_id: id.toUpperCase() },
  }) as ExperimentRecord;
const dataset = (id: string, name: string, parent?: string): DatasetRecord =>
  ({
    id,
    name,
    createdAt: 0,
    updatedAt: 0,
    formData: {},
    ...(parent ? { linking: { linkedExperimentInternalId: parent } } : {}),
  }) as DatasetRecord;

const full = {
  projectData: { project_id: "KELP", name: "Kelp" },
  experiments: [experiment("e1", "Dosing trial A"), experiment("e2", "Control run")],
  datasets: [
    dataset("d1", "CTD casts", "e1"),
    dataset("d2", "Bottle samples", "e1"),
    dataset("d3", "Glider transect", "e2"),
    dataset("d4", "Sediment cores"),
  ],
};
type Data = typeof full;

function open(scope: ExportScope, data: Data = full) {
  const view = renderHook(() => useDownloadModal({ getData: () => data, getScope: () => scope }));
  act(() => view.result.current.openModal());
  return view;
}

describe("useDownloadModal", () => {
  beforeEach(() => exportMetadata.mockClear());

  it("opens an experiment page with only its branch expanded", () => {
    const view = open({ page: "experiment", id: "e1" });
    expect(view.result.current.selection).toEqual({
      experimentIds: ["e1"],
      datasetIds: ["d1", "d2"],
    });
    expect([...view.result.current.collapsed].sort()).toEqual(["e2", "unlinked"]);
  });

  it("opens a dataset page with its experiment metadata locked, not ticked", () => {
    const view = open({ page: "dataset", id: "d3" });
    expect(view.result.current.selection.experimentIds).toEqual([]);
    expect(view.result.current.footer).toBe("1 experiment, 1 dataset");
    expect([...view.result.current.collapsed].sort()).toEqual(["e1", "unlinked"]);
  });

  it("opens everything expanded from the overview", () => {
    const view = open({ page: "all" });
    expect(view.result.current.collapsed.size).toBe(0);
    expect(view.result.current.footer).toBe("2 experiments, 4 datasets");
  });

  it("keeps a ticked experiment with no datasets collapsed", () => {
    const view = open(
      { page: "all" },
      { ...full, experiments: [...full.experiments, experiment("e3", "Model run")] },
    );
    expect(view.result.current.selection.experimentIds).toContain("e3");
    expect([...view.result.current.collapsed]).toEqual(["e3"]);
  });

  it("says Project metadata only when nothing else is in", () => {
    const view = open({ page: "all" });
    act(() => view.result.current.toggleRoot());
    expect(view.result.current.footer).toBe("Project metadata only");
  });

  it("exports the experiments in the file, ticked or locked", () => {
    const view = open({ page: "dataset", id: "d3" });
    act(() => view.result.current.handleDownload());
    expect(exportMetadata).toHaveBeenCalledWith(full.projectData, full.experiments, full.datasets, {
      experimentIds: ["e2"],
      datasetIds: ["d3"],
    });
    expect(view.result.current.showModal).toBe(false);
  });

  it("handles a project with no experiments or datasets", () => {
    const view = open({ page: "all" }, { ...full, experiments: [], datasets: [] });
    expect(view.result.current.tree).toEqual([]);
    expect(view.result.current.footer).toBe("Project metadata only");
  });

  it("reports each record's name and missing fields", () => {
    const view = open({ page: "all" });
    expect(view.result.current.projectName).toBe("Kelp");
    expect(view.result.current.status("d1").name).toBe("CTD casts");
    expect(view.result.current.status("e1").missingFields).toBeGreaterThan(0);
  });

  it("collapses and expands a branch", () => {
    const view = open({ page: "all" });
    act(() => view.result.current.toggleCollapsed("e1"));
    expect(view.result.current.collapsed.has("e1")).toBe(true);
    act(() => view.result.current.toggleCollapsed("e1"));
    expect(view.result.current.collapsed.has("e1")).toBe(false);
  });

  it("counts the records in the file that have validation errors", () => {
    const view = open({ page: "dataset", id: "d3" });
    expect(view.result.current.incomplete).toBe(3);
  });

  it("counts none for a complete project", () => {
    const { state } = publicationProject();
    const view = open({ page: "all" }, state as unknown as Data);
    expect(view.result.current.incomplete).toBe(0);
  });

  it("downloads the records the dialog showed, even if they change while it is open", () => {
    let current: Data = full;
    const view = renderHook(() =>
      useDownloadModal({ getData: () => current, getScope: () => ({ page: "dataset", id: "d3" }) }),
    );
    act(() => view.result.current.openModal());
    // A collaborator moves Glider transect to Dosing trial A while the dialog is open.
    current = {
      ...full,
      datasets: full.datasets.map((d) =>
        d.id === "d3" ? { ...d, linking: { linkedExperimentInternalId: "e1" } } : d,
      ) as DatasetRecord[],
    };
    act(() => view.result.current.handleDownload());
    expect(exportMetadata).toHaveBeenCalledWith(full.projectData, full.experiments, full.datasets, {
      experimentIds: ["e2"],
      datasetIds: ["d3"],
    });
  });
});
