import { describe, expect, it } from "vitest";
import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import type { ExportSelection } from "../exportSelection";
import {
  branchCounts,
  branchState,
  buildExportTree,
  type ExportBranch,
  exportedIds,
  lockCount,
  metadataIncluded,
  rootState,
  toggleBranch,
  toggleDataset,
  toggleExperimentMetadata,
  toggleRoot,
} from "../exportTree";

const experiment = (id: string): ExperimentRecord =>
  ({
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    formData: { experiment_id: id.toUpperCase() },
  }) as ExperimentRecord;
const dataset = (id: string, extra: Partial<DatasetRecord> = {}): DatasetRecord =>
  ({ id, name: id, createdAt: 0, updatedAt: 0, formData: {}, ...extra }) as DatasetRecord;

const e1 = experiment("e1");
const e2 = experiment("e2");
const d1 = dataset("d1", {
  linking: { linkedExperimentInternalId: "e1" },
} as Partial<DatasetRecord>);
const d2 = dataset("d2", { formData: { experiment_id: "E1" } } as Partial<DatasetRecord>);
const d3 = dataset("d3", { formData: { experiment_id: "MISSING" } } as Partial<DatasetRecord>);
const d4 = dataset("d4");

const tree = buildExportTree([e1, e2], [d1, d2, d3, d4]);
const branch = (id: string) =>
  tree.find((b) => b.kind === "experiment" && b.experiment.id === id) as ExportBranch & {
    kind: "experiment";
  };
const unlinked = tree.find((b) => b.kind === "unlinked") as ExportBranch;
const none: ExportSelection = { experimentIds: [], datasetIds: [] };

describe("buildExportTree", () => {
  it("lists experiments with their datasets, then datasets with no experiment", () => {
    expect(
      tree.map((b) =>
        b.kind === "experiment"
          ? [b.experiment.id, b.datasets.map((d) => d.id)]
          : ["unlinked", b.datasets.map((d) => d.id)],
      ),
    ).toEqual([
      ["e1", ["d1", "d2"]],
      ["e2", []],
      ["unlinked", ["d3", "d4"]],
    ]);
  });

  it("leaves out the no-experiment branch when every dataset has one", () => {
    expect(buildExportTree([e1], [d1]).map((b) => b.kind)).toEqual(["experiment"]);
  });
});

describe("experiment branches", () => {
  it("locks an experiment's metadata on while one of its datasets is ticked", () => {
    const selection = toggleDataset("d1", none);
    expect(lockCount(branch("e1"), selection)).toBe(1);
    expect(metadataIncluded(branch("e1"), selection)).toBe(true);
    expect(branchState(branch("e1"), selection)).toBe("some");
    expect(branchCounts(branch("e1"), selection)).toEqual({ on: 2, total: 3 });
  });

  it("clicking an experiment row twice clears its datasets and lifts the lock", () => {
    const once = toggleBranch(branch("e1"), toggleDataset("d1", none));
    expect(branchState(branch("e1"), once)).toBe("all");
    const twice = toggleBranch(branch("e1"), once);
    expect(branchState(branch("e1"), twice)).toBe("none");
    expect(metadataIncluded(branch("e1"), twice)).toBe(false);
  });

  it("unticking the last dataset drops metadata that was only locked", () => {
    const selection = toggleDataset("d1", toggleDataset("d1", none));
    expect(exportedIds(tree, selection).experimentIds).toEqual([]);
  });

  it("keeps metadata ticked on its own after its datasets are unticked", () => {
    let selection = toggleExperimentMetadata(branch("e1"), none);
    selection = toggleDataset("d1", selection);
    selection = toggleDataset("d1", selection);
    expect(exportedIds(tree, selection).experimentIds).toEqual(["e1"]);
  });

  it("ignores a click on locked metadata", () => {
    const selection = toggleDataset("d1", none);
    expect(toggleExperimentMetadata(branch("e1"), selection)).toEqual(selection);
  });

  it("exports an experiment with no datasets through its metadata row", () => {
    const on = toggleExperimentMetadata(branch("e2"), none);
    expect(exportedIds(tree, on).experimentIds).toEqual(["e2"]);
    expect(branchState(branch("e2"), on)).toBe("all");
    expect(exportedIds(tree, toggleExperimentMetadata(branch("e2"), on)).experimentIds).toEqual([]);
  });
});

describe("the no-experiment branch", () => {
  it("holds a dataset linked to an experiment ID no experiment has", () => {
    const selection = toggleDataset("d3", none);
    expect(branchState(unlinked, selection)).toBe("some");
    expect(exportedIds(tree, selection)).toEqual({ experimentIds: [], datasetIds: ["d3"] });
  });

  it("ticks and clears all its datasets", () => {
    const all = toggleBranch(unlinked, none);
    expect(branchCounts(unlinked, all)).toEqual({ on: 2, total: 2 });
    expect(branchState(unlinked, toggleBranch(unlinked, all))).toBe("none");
  });
});

describe("the project row", () => {
  it("ticks everything, then clears everything", () => {
    const all = toggleRoot(tree, none);
    expect(rootState(tree, all)).toBe("all");
    expect(exportedIds(tree, all)).toEqual({
      experimentIds: ["e1", "e2"],
      datasetIds: ["d1", "d2", "d3", "d4"],
    });
    expect(toggleRoot(tree, all)).toEqual(none);
  });

  it("shows some when anything is left out", () => {
    expect(rootState(tree, toggleDataset("d1", none))).toBe("some");
  });
});
