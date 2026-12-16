import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ExportSectionState } from "@/hooks/useDownloadModal";
import DownloadModal from "../DownloadModal";

const sections = (overrides: Partial<Record<string, boolean>> = {}): ExportSectionState[] => [
  {
    key: "project",
    label: "Project",
    items: [{ id: "project", name: "Kelp", missingFields: 2, selected: overrides.project ?? true }],
  },
  {
    key: "experiment",
    label: "Experiments",
    items: [
      { id: "e1", name: "Dosing trial A", missingFields: 1, selected: overrides.e1 ?? true },
      { id: "e2", name: "Control run", missingFields: 4, selected: overrides.e2 ?? false },
    ],
  },
  {
    key: "dataset",
    label: "Datasets",
    items: [
      {
        id: "d1",
        name: "CTD casts",
        missingFields: 0,
        selected: overrides.d1 ?? true,
        context: "Dosing trial A",
      },
      {
        id: "d2",
        name: "Sediment cores",
        missingFields: 0,
        selected: overrides.d2 ?? true,
        context: "No experiment",
      },
    ],
  },
];

function renderModal(state = sections(), warnings: string[] = []) {
  const props = {
    onToggleItem: vi.fn(),
    onToggleSection: vi.fn(),
    onDownload: vi.fn(),
  };
  render(
    <MantineProvider env="test">
      <DownloadModal
        opened
        onClose={vi.fn()}
        title="Export metadata"
        sections={state}
        warnings={warnings}
        {...props}
      />
    </MantineProvider>,
  );
  return props;
}

describe("DownloadModal", () => {
  it("shows a checkbox per experiment and dataset with the dataset's experiment name", async () => {
    const { onToggleItem } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Show datasets" }));
    expect(await screen.findByRole("checkbox", { name: /CTD casts/ })).toBeChecked();
    expect(screen.getByText("No experiment")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Control run/ }));
    expect(onToggleItem).toHaveBeenCalledWith("experiment", "e2");
  });

  it("marks a partly ticked section as indeterminate and shows N of M", () => {
    renderModal();
    const section = screen.getByRole("checkbox", { name: "Experiments · 1 of 2" });
    expect(section).toHaveAttribute("data-indeterminate", "true");
  });

  it("starts a partly ticked section expanded and a fully ticked one collapsed", () => {
    renderModal();
    expect(screen.getByRole("button", { name: "Show experiments" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: "Show datasets" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("sums missing fields over ticked items only", () => {
    renderModal();
    const experiments = screen.getByTestId("export-section-experiment");
    expect(within(experiments).getByText("1 field missing")).toBeInTheDocument();
  });

  it("disables Export when nothing is ticked", () => {
    renderModal(sections({ project: false, e1: false, e2: false, d1: false, d2: false }));
    expect(screen.getByRole("button", { name: /^(Download|Export)/ })).toBeDisabled();
  });

  it("shows each warning note", () => {
    renderModal(sections(), ["Sediment cores has no associated experiment."]);
    expect(screen.getByText("Sediment cores has no associated experiment.")).toBeInTheDocument();
  });
});
