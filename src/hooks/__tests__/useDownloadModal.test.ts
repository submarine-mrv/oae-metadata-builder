import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import type { ExportScope } from "@/utils/exportSelection";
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

const data = {
  projectData: { project_id: "KELP", name: "Kelp" },
  experiments: [experiment("e1", "Dosing trial A"), experiment("e2", "Control run")],
  datasets: [
    dataset("d1", "CTD casts", "e1"),
    dataset("d2", "Bottle samples", "e1"),
    dataset("d3", "Mooring pH", "e2"),
    dataset("d4", "Sediment cores"),
    dataset("d5", "Glider transect"),
  ],
};

function open(scope: ExportScope) {
  const view = renderHook(() => useDownloadModal({ getData: () => data, getScope: () => scope }));
  act(() => view.result.current.openModal());
  return view;
}

const selected = (view: ReturnType<typeof open>, key: "project" | "experiment" | "dataset") =>
  view.result.current.sections
    .find((section) => section.key === key)
    ?.items.filter((item) => item.selected)
    .map((item) => item.id);

describe("useDownloadModal", () => {
  beforeEach(() => exportMetadata.mockClear());

  it("ticks the page's experiment and its datasets when opened from an experiment", () => {
    const view = open({ page: "experiment", id: "e1" });
    expect(selected(view, "project")).toEqual(["project"]);
    expect(selected(view, "experiment")).toEqual(["e1"]);
    expect(selected(view, "dataset")).toEqual(["d1", "d2"]);
  });

  it("names each dataset's experiment, or No experiment", () => {
    const view = open({ page: "all" });
    const datasets = view.result.current.sections.find((s) => s.key === "dataset")?.items;
    expect(datasets?.map((item) => item.context)).toEqual([
      "Dosing trial A",
      "Dosing trial A",
      "Control run",
      "No experiment",
      "No experiment",
    ]);
  });

  it("toggleSection ticks all when some are ticked, and clears when all are", () => {
    const view = open({ page: "experiment", id: "e1" });
    act(() => view.result.current.toggleSection("experiment"));
    expect(selected(view, "experiment")).toEqual(["e1", "e2"]);
    act(() => view.result.current.toggleSection("experiment"));
    expect(selected(view, "experiment")).toEqual([]);
  });

  it("warns when a ticked dataset's experiment isn't ticked", () => {
    const view = open({ page: "experiment", id: "e1" });
    act(() => view.result.current.toggleItem("dataset", "d2"));
    act(() => view.result.current.toggleItem("experiment", "e1"));
    expect(view.result.current.warnings).toEqual([
      "CTD casts belongs to an experiment that isn't selected.",
    ]);
    act(() => view.result.current.toggleItem("dataset", "d2"));
    expect(view.result.current.warnings).toEqual([
      "2 selected datasets belong to experiments that aren't selected.",
    ]);
  });

  it("warns when a ticked dataset has no experiment", () => {
    const view = open({ page: "dataset", id: "d4" });
    expect(view.result.current.warnings).toEqual(["Sediment cores has no associated experiment."]);
    act(() => view.result.current.toggleItem("dataset", "d5"));
    expect(view.result.current.warnings).toEqual([
      "2 selected datasets have no associated experiment.",
    ]);
    act(() => view.result.current.toggleSection("dataset"));
    act(() => view.result.current.toggleSection("dataset"));
    expect(view.result.current.warnings).toEqual([]);
  });

  it("exports the ticked ids", () => {
    const view = open({ page: "dataset", id: "d3" });
    act(() => view.result.current.handleDownload());
    expect(exportMetadata).toHaveBeenCalledWith(data.projectData, data.experiments, data.datasets, {
      selectedSections: ["project", "experiment", "dataset"],
      experimentIds: ["e2"],
      datasetIds: ["d3"],
    });
    act(() => view.result.current.openModal());
    act(() => view.result.current.toggleItem("project", "project"));
    act(() => view.result.current.handleDownload());
    expect(exportMetadata).toHaveBeenLastCalledWith(
      data.projectData,
      data.experiments,
      data.datasets,
      expect.objectContaining({ selectedSections: ["experiment", "dataset"] }),
    );
  });
});
