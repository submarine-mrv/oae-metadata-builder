import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import type { ProjectSummary } from "@/state/atoms";
import type { ProjectAccess } from "@/workspace/projectCloudSync";
import { projectAccessAtom } from "@/workspace/syncState";
import ProjectCard from "../ProjectCard";

const summary: ProjectSummary = {
  id: "p",
  name: "Kiel trial",
  experimentCount: 1,
  datasetCount: 0,
  updatedAt: Date.now(),
  isActive: false,
};

function renderCard(access?: ProjectAccess, published = false) {
  const onOpen = vi.fn();
  const store = createStore();
  if (access) store.set(projectAccessAtom, { p: access });
  render(
    <MantineProvider>
      <Provider store={store}>
        <ProjectCard project={summary} published={published} onOpen={onOpen} onDelete={vi.fn()} />
      </Provider>
    </MantineProvider>,
  );
  return { onOpen };
}

describe("ProjectCard sharing", () => {
  it("shows delete and no owner line for a project you own", () => {
    renderCard({
      role: "owner",
      ownerEmail: "me@example.com",
      updatedByEmail: null,
      memberCount: 2,
    });
    expect(screen.getByRole("button", { name: "Delete Kiel trial" })).toBeInTheDocument();
    expect(screen.queryByText(/Shared by/)).not.toBeInTheDocument();
  });

  it("names the owner and hides delete for a project shared with you", () => {
    renderCard({
      role: "viewer",
      ownerEmail: "owner@example.com",
      updatedByEmail: null,
      memberCount: 1,
    });
    expect(screen.getByText("Shared by owner@example.com · View only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Kiel trial" })).not.toBeInTheDocument();
  });

  it("treats guest projects as owned", () => {
    renderCard();
    expect(screen.getByRole("button", { name: "Delete Kiel trial" })).toBeInTheDocument();
  });

  it("disables deletion of published projects and explains how to enable it", async () => {
    renderCard(undefined, true);
    const button = screen.getByRole("button", { name: "Delete Kiel trial" });
    expect(button).toBeDisabled();
    const tooltipTarget = button.parentElement;
    if (!tooltipTarget) throw new Error("Missing tooltip target");
    fireEvent.mouseEnter(tooltipTarget);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Unpublish this project before deleting it.",
    );
  });

  it("marks a published project with a labelled icon", () => {
    renderCard(undefined, true);
    expect(screen.getByLabelText("Published")).toBeInTheDocument();
  });

  it.each([
    [4, "Shared with 4 people"],
    [1, "Shared with 1 person"],
  ])("shows how many people an owned project is shared with (%i)", (memberCount, label) => {
    renderCard({ role: "owner", ownerEmail: "me@example.com", updatedByEmail: null, memberCount });
    const indicator = screen.getByLabelText(label);
    expect(indicator).toHaveTextContent(String(memberCount));
  });

  it("shows no indicators for an unshared, unpublished project", () => {
    renderCard({
      role: "owner",
      ownerEmail: "me@example.com",
      updatedByEmail: null,
      memberCount: 0,
    });
    expect(screen.queryByLabelText("Published")).toBeNull();
    expect(screen.queryByLabelText(/Shared with/)).toBeNull();
    expect(screen.getByText("1 experiment · 0 datasets")).toBeInTheDocument();
  });

  it("opens the project when an indicator is clicked", () => {
    const { onOpen } = renderCard(undefined, true);
    fireEvent.click(screen.getByLabelText("Published"));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
