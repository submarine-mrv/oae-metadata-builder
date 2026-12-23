import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { workspaceAtom } from "@/state/atoms";
import type { SyncConflict } from "../merge";
import ProjectConflictResolution from "../sync/ProjectConflictResolution";
import {
  ProjectConflictChangedError,
  type ProjectSyncActions,
  projectSyncActionsAtom,
} from "../syncState";
import { newProjectRecord } from "../types";

vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));

const mediaQueryMock = vi.hoisted(() => vi.fn(() => false));
vi.mock("@mantine/hooks", () => ({ useMediaQuery: mediaQueryMock }));

const nameConflict: SyncConflict = {
  key: "name",
  scope: "field",
  kind: "project",
  group: "Project",
  label: "Project Name",
  message: '"Project Name"',
  local: { present: true, value: "Mine" },
  remote: { present: true, value: "Theirs" },
};
const variablesConflict: SyncConflict = {
  key: "variables",
  scope: "field",
  kind: "dataset",
  entityId: "d",
  group: 'Dataset "Samples"',
  label: "Variables",
  message: '"Variables" in dataset "Samples"',
  local: { present: true, value: [{ name: "pH", units: "mol/kg", same: 1 }] },
  remote: { present: true, value: [{ same: 1, name: "pH", units: "mmol/kg" }] },
};

function setup(conflicts: SyncConflict[] = [nameConflict, variablesConflict], mobile = false) {
  mediaQueryMock.mockReturnValue(mobile);
  const store = createStore();
  const project = { ...newProjectRecord(), id: "one" };
  store.set(workspaceAtom, { version: 1, activeProjectId: "one", projects: [project] });
  const actions = {
    flush: vi.fn(),
    stop: vi.fn(),
    migrateLocalProjects: vi.fn(),
    remove: vi.fn(),
    refresh: vi.fn(),
    acknowledgedHash: vi.fn(() => "hash"),
    previewProjectConflict: vi.fn().mockResolvedValue(conflicts),
    resolveProjectConflict: vi.fn().mockResolvedValue(undefined),
  } satisfies ProjectSyncActions;
  store.set(projectSyncActionsAtom, actions);
  const onClose = vi.fn();
  render(
    <MantineProvider>
      <Provider store={store}>
        <ProjectConflictResolution
          projectId="one"
          message="Newer changes also edited"
          onClose={onClose}
        />
      </Provider>
    </MantineProvider>,
  );
  return { actions, onClose };
}

const card = (name: string) => screen.getByRole("region", { name });
const openConflict = (label: string) => {
  const nav = screen.queryByRole("navigation", { name: "Conflicting fields" });
  if (nav) fireEvent.click(within(nav).getByRole("button", { name: new RegExp(label) }));
};
const choice = (name: string) =>
  screen.getByRole("radiogroup", { name: `Version to keep for ${name}` });
const choose = (name: string, option: "Keep your version" | "Use their version") =>
  fireEvent.click(within(choice(name)).getByRole("radio", { name: option }));
const apply = () => screen.getByRole("button", { name: "Apply choices" });
const footer = () => within(screen.getByRole("group", { name: "Conflict actions" }));

describe("project conflict resolution", () => {
  it("names the project the conflict is in", async () => {
    setup([nameConflict]);
    expect(await screen.findByText(/in "Unnamed Project"/)).toBeInTheDocument();
  });

  it("shows each clash and saves an independent choice for each", async () => {
    const { actions, onClose } = setup();
    await screen.findAllByText("0 of 2 chosen");
    expect(within(card("Project: Project Name")).getByText("Mine")).toBeVisible();
    expect(within(card("Project: Project Name")).getByText("Theirs")).toBeVisible();
    expect(apply()).toBeDisabled();

    const nav = within(screen.getByRole("navigation", { name: "Conflicting fields" }));
    expect(nav.getByRole("button", { name: "Project Name No choice yet" })).toBeVisible();
    choose("Project: Project Name", "Keep your version");
    expect(nav.getByRole("button", { name: "Project Name Choice made" })).toBeVisible();
    expect(apply()).toBeDisabled();
    openConflict("Variables");
    choose('Dataset "Samples": Variables', "Use their version");
    expect(screen.getAllByText("2 of 2 chosen")[0]).toBeVisible();
    fireEvent.click(apply());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(actions.resolveProjectConflict).toHaveBeenCalledWith(
      "one",
      { name: "local", variables: "remote" },
      [nameConflict, variablesConflict],
    );
  });

  it("shows plain scalar text and full JSON with highlights for a complex field", async () => {
    setup();
    await screen.findByText("0 of 2 chosen");
    expect(within(card("Project: Project Name")).getByText("Mine")).toBeVisible();
    expect(within(card("Project: Project Name")).queryByTestId("json-diff")).toBeNull();
    expect(screen.queryByRole("radio", { name: "JSON diff" })).toBeNull();
    openConflict("Variables");
    const variables = within(card('Dataset "Samples": Variables'));
    const local = variables.getByLabelText("Your version");
    const cloud = variables.getByLabelText("Their version");
    expect(JSON.parse(local.textContent ?? "")).toEqual([{ name: "pH", units: "mol/kg", same: 1 }]);
    expect(JSON.parse(cloud.textContent ?? "")).toEqual([
      { name: "pH", units: "mmol/kg", same: 1 },
    ]);
    expect(within(local).getByText('"units": "mol/kg"')).toHaveAttribute("data-change", "changed");
    expect(within(local).getByText('"same": 1,')).not.toHaveAttribute("data-change");
    expect(variables.queryByText("/0/units")).toBeNull();
  });

  it("asks for another look when the clashes changed, keeping still-valid choices", async () => {
    const { actions, onClose } = setup();
    await screen.findAllByText("0 of 2 chosen");
    choose("Project: Project Name", "Keep your version");
    openConflict("Variables");
    choose('Dataset "Samples": Variables', "Keep your version");
    const changed = { ...variablesConflict, remote: { present: true as const, value: [] } };
    actions.resolveProjectConflict.mockRejectedValueOnce(
      new ProjectConflictChangedError("one", [nameConflict, changed]),
    );
    fireEvent.click(apply());

    expect(await screen.findByText(/Changes updated while you were reviewing/)).toBeVisible();
    expect(screen.getAllByText("1 of 2 chosen")[0]).toBeVisible();
    openConflict("Project Name");
    expect(
      within(choice("Project: Project Name")).getByRole("radio", { name: "Keep your version" }),
    ).toBeChecked();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("steps in both directions with footer icons and applies bulk choices from the sidebar", async () => {
    setup();
    await screen.findAllByText("0 of 2 chosen");
    const nav = screen.getByRole("navigation", { name: "Conflicting fields" });
    expect(within(nav).getByText('Dataset "Samples"')).toBeVisible();
    expect(footer().getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(footer().getByRole("button", { name: "Apply choices" })).toBeVisible();
    const previous = footer().getByRole("button", { name: "Previous field" });
    const next = footer().getByRole("button", { name: "Next field" });
    expect(previous).toBeDisabled();
    expect(previous).toHaveTextContent(/^$/);
    expect(next).toHaveTextContent(/^$/);
    fireEvent.click(footer().getByRole("button", { name: "Next field" }));
    expect(card('Dataset "Samples": Variables')).toBeVisible();
    expect(screen.getByRole("button", { name: "Next field" })).toBeDisabled();
    fireEvent.click(previous);
    expect(card("Project: Project Name")).toBeVisible();
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    const sidebar = within(nav.parentElement as HTMLElement);
    expect(sidebar.getByRole("button", { name: "Yours for all" })).toBeVisible();
    fireEvent.click(sidebar.getByRole("button", { name: "Theirs for all" }));
    expect(screen.getAllByText("2 of 2 chosen")[0]).toBeVisible();
    expect(apply()).toBeEnabled();
  });

  it("keeps conflicts for two same-named datasets in distinct groups", async () => {
    const second = { ...variablesConflict, key: "second-variables", entityId: "second" };
    const extra = { ...variablesConflict, key: "dataset-name", label: "Dataset Name" };
    const { actions } = setup([variablesConflict, second, extra]);
    const nav = within(await screen.findByRole("navigation", { name: "Conflicting fields" }));
    const firstLabel = 'Dataset "Samples" (ID: d)';
    const secondLabel = 'Dataset "Samples" (ID: second)';
    const firstGroup = within(nav.getByRole("region", { name: firstLabel }));
    const secondGroup = within(nav.getByRole("region", { name: secondLabel }));
    expect(firstGroup.getByText(firstLabel)).toBeVisible();
    expect(secondGroup.getByText(secondLabel)).toBeVisible();
    choose(`${firstLabel}: Variables`, "Keep your version");
    fireEvent.click(footer().getByRole("button", { name: "Next field" }));
    choose(`${firstLabel}: Dataset Name`, "Keep your version");
    fireEvent.click(secondGroup.getByRole("button", { name: /Variables/ }));
    choose(`${secondLabel}: Variables`, "Use their version");
    expect(firstGroup.getByRole("button", { name: "Variables Choice made" })).toBeVisible();
    expect(card(`${secondLabel}: Variables`)).toBeVisible();
    fireEvent.click(apply());
    await waitFor(() =>
      expect(actions.resolveProjectConflict).toHaveBeenCalledWith(
        "one",
        { variables: "local", "dataset-name": "local", "second-variables": "remote" },
        [variablesConflict, second, extra],
      ),
    );
  });

  it("warns before applying the missing cloud version", async () => {
    const missingCloud: SyncConflict = {
      ...nameConflict,
      scope: "project",
      label: "Whole project",
      local: { present: true, value: { project_name: "Mine" } },
      remote: { present: false },
    };
    const { actions, onClose } = setup([missingCloud]);
    const warning = await screen.findByText("Project no longer available in the cloud");
    expect(warning).toBeVisible();
    expect(screen.getByText(/will remove this project from this device/)).toBeVisible();
    choose("Project: Whole project", "Use their version");
    fireEvent.click(apply());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(actions.resolveProjectConflict).toHaveBeenCalledWith("one", { name: "remote" }, [
      missingCloud,
    ]);
  });

  it("can finish syncing when a concurrent update removes the last conflict", async () => {
    const { actions, onClose } = setup([variablesConflict]);
    await screen.findByText("0 of 1 chosen");
    actions.resolveProjectConflict.mockRejectedValueOnce(
      new ProjectConflictChangedError("one", []),
    );
    choose('Dataset "Samples": Variables', "Use their version");
    fireEvent.click(apply());

    expect(await screen.findByText("No choices needed")).toBeVisible();
    expect(apply()).toBeEnabled();
    fireEvent.click(apply());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(actions.resolveProjectConflict).toHaveBeenCalledWith("one", {}, []);
  });

  it("stays open and shows why when saving fails", async () => {
    const { actions, onClose } = setup([nameConflict]);
    await screen.findByText("0 of 1 chosen");
    expect(screen.queryByRole("navigation", { name: "Conflicting fields" })).toBeNull();
    expect(footer().queryByRole("button", { name: "Previous field" })).toBeNull();
    expect(footer().queryByRole("button", { name: "Next field" })).toBeNull();
    choose("Project: Project Name", "Use their version");
    actions.resolveProjectConflict.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(apply());
    expect(await screen.findByText("offline")).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("uses a full-screen one-field navigator on mobile", async () => {
    setup([nameConflict, variablesConflict], true);
    await screen.findByText("Field 1 of 2");
    expect(screen.queryByRole("navigation", { name: "Conflicting fields" })).toBeNull();
    expect(card("Project: Project Name")).toBeVisible();
    expect(footer().getByRole("button", { name: "Previous field" })).toBeDisabled();
    expect(footer().getByRole("button", { name: "Next field" })).toBeVisible();
    expect(footer().getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(footer().getByRole("button", { name: "Apply choices" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Theirs for all" })).toBeVisible();
    choose("Project: Project Name", "Keep your version");
    fireEvent.click(screen.getByRole("button", { name: "Next field" }));
    expect(await screen.findByText("Field 2 of 2")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Previous field" }));
    expect(await screen.findByText("Field 1 of 2")).toBeVisible();
    expect(
      within(choice("Project: Project Name")).getByRole("radio", { name: "Keep your version" }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Next field" }));
    expect(await screen.findByText("Field 2 of 2")).toBeVisible();
    expect(card('Dataset "Samples": Variables')).toBeVisible();
    expect(within(card('Dataset "Samples": Variables')).getByTestId("json-diff")).toBeVisible();
  });
});
