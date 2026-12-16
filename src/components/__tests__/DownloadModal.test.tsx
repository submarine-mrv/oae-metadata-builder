import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { useDownloadModal } from "@/hooks/useDownloadModal";
import type { DatasetRecord, ExperimentRecord } from "@/types/forms";
import type { ExportScope } from "@/utils/exportSelection";
import DownloadModal from "../DownloadModal";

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
    dataset("d3", "Glider transect", "e2"),
  ],
};

function Harness({ scope }: { scope: ExportScope }) {
  const dialog = useDownloadModal({ getData: () => data, getScope: () => scope });
  // biome-ignore lint/correctness/useExhaustiveDependencies: open once on mount
  useEffect(() => dialog.openModal(), []);
  return <DownloadModal opened={dialog.showModal} onClose={dialog.closeModal} dialog={dialog} />;
}

const renderDialog = (scope: ExportScope = { page: "all" }) =>
  render(
    <MantineProvider env="test">
      <Harness scope={scope} />
    </MantineProvider>,
  );
const box = (name: string) => screen.getByRole("checkbox", { name });

describe("DownloadModal", () => {
  it("shows the project, its metadata row and each experiment as a branch", () => {
    renderDialog();
    for (const name of [
      "Kelp",
      "Project metadata",
      "Dosing trial A",
      "Dosing trial A metadata",
      "CTD casts",
      "Control run",
      "Glider transect",
    ]) {
      expect(box(name)).toBeInTheDocument();
    }
    expect(box("Project metadata")).toBeDisabled();
  });

  it("locks experiment metadata when a dataset in it is ticked", () => {
    renderDialog({ page: "dataset", id: "d3" });
    expect(box("Control run metadata")).toBeChecked();
    expect(box("Control run metadata")).toBeDisabled();
  });

  it("shows a dash on a branch with some rows ticked", () => {
    renderDialog({ page: "experiment", id: "e1" });
    fireEvent.click(box("Bottle samples"));
    expect(box("Dosing trial A")).toHaveAttribute("data-indeterminate", "true");
    expect(screen.getByText("2 datasets")).toBeInTheDocument();
  });

  it("keeps a collapsed branch's state visible", () => {
    renderDialog({ page: "experiment", id: "e1" });
    fireEvent.click(box("Bottle samples"));
    fireEvent.click(screen.getByRole("button", { name: "Show Dosing trial A" }));
    expect(screen.queryByRole("checkbox", { name: "Bottle samples" })).toBeNull();
    expect(box("Dosing trial A")).toHaveAttribute("data-indeterminate", "true");
    expect(screen.getByText("2 datasets")).toBeInTheDocument();
  });

  it("shows a collapsed experiment's validation errors on its row", () => {
    renderDialog({ page: "dataset", id: "d3" });
    const row = box("Dosing trial A").closest("[data-export-row]") as HTMLElement;
    expect(within(row).getByText(/^\d+ validation errors?$/)).toBeInTheDocument();
  });

  it("explains what to include for a repository submission", () => {
    renderDialog();
    expect(
      screen.getByText(/Select only the datasets that correspond with that submission or DOI/),
    ).toBeInTheDocument();
  });

  it("puts a record's full name in its title for when it is truncated", () => {
    renderDialog();
    expect(screen.getByText("Glider transect")).toHaveAttribute("title", "Glider transect");
  });

  it("marks records with validation errors", () => {
    renderDialog();
    const row = box("Dosing trial A metadata").closest("[data-export-row]") as HTMLElement;
    expect(within(row).getByText(/^\d+ validation errors?$/)).toBeInTheDocument();
  });

  it("downloads with Download JSON", () => {
    renderDialog({ page: "dataset", id: "d1" });
    expect(screen.getByText("1 experiment, 1 dataset")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(exportMetadata).toHaveBeenCalledWith(data.projectData, data.experiments, data.datasets, {
      experimentIds: ["e1"],
      datasetIds: ["d1"],
    });
  });

  it("scrolls the tree on its own so the footer stays in view", () => {
    renderDialog();
    const scroller = box("CTD casts").closest("[data-export-tree]") as HTMLElement;
    expect(scroller).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Download JSON" }).closest("[data-export-tree]"),
    ).toBeNull();
  });

  it("notes that a download with validation errors is a draft", () => {
    renderDialog();
    expect(
      screen.getByText(
        "Some records have validation errors. You can still download them as a draft.",
      ),
    ).toBeInTheDocument();
  });
});
