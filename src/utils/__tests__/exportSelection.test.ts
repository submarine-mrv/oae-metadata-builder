import { describe, expect, it } from "vitest";
import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import {
  defaultExportSelection,
  exportScopeFromPath,
  linkedExperiment,
  orphanedDatasets,
  unlinkedDatasets,
} from "../exportSelection";

const experiment = (id: string, experimentId: string): ExperimentRecord =>
  ({
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    formData: { experiment_id: experimentId },
  }) as ExperimentRecord;
const dataset = (
  id: string,
  extra: Partial<DatasetRecord> = {},
  experimentId?: string,
): DatasetRecord =>
  ({
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    formData: experimentId ? { experiment_id: experimentId } : {},
    ...extra,
  }) as DatasetRecord;

const e1 = experiment("e1", "EXP-1");
const e2 = experiment("e2", "EXP-2");
const e3 = experiment("e3", "EXP-3");
const d1 = dataset("d1", {
  linking: { linkedExperimentInternalId: "e1" },
} as Partial<DatasetRecord>);
const d2 = dataset("d2", {}, "EXP-1");
const d3 = dataset("d3", {
  linking: { linkedExperimentInternalId: "e2" },
} as Partial<DatasetRecord>);
const d4 = dataset("d4");
const experiments = [e1, e2, e3];
const datasets = [d1, d2, d3, d4];
const everything = {
  project: true,
  experimentIds: ["e1", "e2", "e3"],
  datasetIds: ["d1", "d2", "d3", "d4"],
};

describe("linkedExperiment", () => {
  it("follows linking metadata first", () => {
    expect(linkedExperiment(d1, experiments)).toBe(e1);
  });

  it("falls back to the experiment_id string", () => {
    expect(linkedExperiment(d2, experiments)).toBe(e1);
  });

  it("returns undefined for a dataset with no experiment", () => {
    expect(linkedExperiment(d4, experiments)).toBeUndefined();
  });
});

describe("defaultExportSelection", () => {
  it("selects everything outside experiment and dataset pages", () => {
    expect(defaultExportSelection({ page: "all" }, experiments, datasets)).toEqual(everything);
  });

  it("selects an experiment, its datasets and the project", () => {
    expect(defaultExportSelection({ page: "experiment", id: "e1" }, experiments, datasets)).toEqual(
      {
        project: true,
        experimentIds: ["e1"],
        datasetIds: ["d1", "d2"],
      },
    );
  });

  it("selects no datasets for an experiment without any", () => {
    expect(
      defaultExportSelection({ page: "experiment", id: "e3" }, experiments, datasets).datasetIds,
    ).toEqual([]);
  });

  it("selects a dataset, its experiment and the project", () => {
    expect(defaultExportSelection({ page: "dataset", id: "d3" }, experiments, datasets)).toEqual({
      project: true,
      experimentIds: ["e2"],
      datasetIds: ["d3"],
    });
  });

  it("selects a dataset with no experiment and the project", () => {
    expect(defaultExportSelection({ page: "dataset", id: "d4" }, experiments, datasets)).toEqual({
      project: true,
      experimentIds: [],
      datasetIds: ["d4"],
    });
  });

  it("selects everything when the page's record no longer exists", () => {
    expect(defaultExportSelection({ page: "dataset", id: "gone" }, experiments, datasets)).toEqual(
      everything,
    );
    expect(
      defaultExportSelection({ page: "experiment", id: "gone" }, experiments, datasets),
    ).toEqual(everything);
  });
});

describe("selection warnings", () => {
  const selection = (experimentIds: string[], datasetIds: string[]) => ({
    project: true,
    experimentIds,
    datasetIds,
  });

  it("finds ticked datasets whose experiment isn't ticked", () => {
    expect(orphanedDatasets(selection([], ["d1"]), experiments, datasets)).toEqual([d1]);
    expect(orphanedDatasets(selection([], ["d4"]), experiments, datasets)).toEqual([]);
  });

  it("finds ticked datasets with no experiment", () => {
    expect(unlinkedDatasets(selection([], ["d4"]), experiments, datasets)).toEqual([d4]);
    expect(unlinkedDatasets(selection([], ["d1"]), experiments, datasets)).toEqual([]);
    expect(unlinkedDatasets(selection([], []), experiments, datasets)).toEqual([]);
  });
});

describe("exportScopeFromPath", () => {
  it("reads the experiment id from an experiment page", () => {
    expect(exportScopeFromPath("/projects/p1/experiments/e-9")).toEqual({
      page: "experiment",
      id: "e-9",
    });
  });

  it("reads the dataset id from a dataset page", () => {
    expect(exportScopeFromPath("/projects/p1/datasets/d%201")).toEqual({
      page: "dataset",
      id: "d 1",
    });
  });

  it("scopes every other page to everything", () => {
    expect(exportScopeFromPath("/projects/p1")).toEqual({ page: "all" });
    expect(exportScopeFromPath("/projects/p1/metadata")).toEqual({ page: "all" });
  });

  it("falls back to everything for a page whose record no longer exists", () => {
    const scope = exportScopeFromPath("/projects/p1/experiments/deleted");
    expect(defaultExportSelection(scope, experiments, datasets)).toEqual(everything);
  });
});
