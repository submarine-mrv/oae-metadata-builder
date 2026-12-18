import { MantineProvider } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectSyncIndicator from "../sync/ProjectSyncIndicator";
import { projectSyncStatusAtom } from "../syncState";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/auth/config", () => ({ authEnabled: true, authProvider: "supabase" }));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));

describe("cloud status indicator", () => {
  beforeEach(() => {
    auth.user = { id: "owner" };
    vi.clearAllMocks();
  });

  function setup(store = createStore()) {
    render(
      <MantineProvider>
        <Provider store={store}>
          <ProjectSyncIndicator />
        </Provider>
      </MantineProvider>,
    );
    return store;
  }

  it("is hidden for guests", () => {
    auth.user = null;
    setup();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a neutral cloud while pending, a green check when saved, and red X for errors", async () => {
    const store = setup();
    act(() =>
      store.set(projectSyncStatusAtom, { state: "pending", message: "Waiting for autosave" }),
    );
    expect(screen.getByRole("button", { name: "Saving" }).querySelector("svg")).toHaveClass(
      "tabler-icon-cloud",
    );
    act(() => store.set(projectSyncStatusAtom, { state: "synced" }));
    expect(screen.getByRole("button", { name: "Saved" }).querySelector("svg")).toHaveClass(
      "tabler-icon-cloud-check",
    );
    act(() => store.set(projectSyncStatusAtom, { state: "error", message: "Save failed" }));
    const button = screen.getByRole("button", { name: "Not saved" });
    expect(button.querySelector("svg")).toHaveClass("tabler-icon-cloud-x");
    fireEvent.mouseEnter(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Save failed");
    fireEvent.click(button);
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Not saved", color: "red" }),
    );
  });

  const TITLE = "Someone else changed this project";
  const conflict = (projectId = "one") => ({
    state: "error" as const,
    message: 'Newer changes also edited "Project Name".',
    projectId,
    noRetry: true as const,
  });
  const closeDialog = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

  it("opens the conflict dialog when a conflict arrives", async () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, conflict()));
    expect(await screen.findByRole("dialog", { name: TITLE })).toBeInTheDocument();
  });

  it("keeps a dismissed conflict closed while the same conflict is reported again", async () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, conflict()));
    await screen.findByRole("dialog", { name: TITLE });
    closeDialog();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull());
    act(() =>
      store.set(projectSyncStatusAtom, { ...conflict(), message: "Newer changes also edited it." }),
    );
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Not saved" }));
    expect(await screen.findByRole("dialog", { name: TITLE })).toBeInTheDocument();
  });

  it("keeps a dismissed conflict closed through the save attempts that report it again", async () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, conflict()));
    await screen.findByRole("dialog", { name: TITLE });
    closeDialog();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull());
    act(() => store.set(projectSyncStatusAtom, { state: "pending", message: "Not saved yet." }));
    act(() => store.set(projectSyncStatusAtom, { state: "syncing" }));
    act(() => store.set(projectSyncStatusAtom, conflict()));
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
  });

  it("keeps a dismissed conflict closed after navigating to another page", async () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, conflict()));
    await screen.findByRole("dialog", { name: TITLE });
    closeDialog();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull());
    cleanup();
    setup(store);
    expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull();
  });

  it("opens again for a new conflict after the first clears", async () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, conflict()));
    await screen.findByRole("dialog", { name: TITLE });
    closeDialog();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: TITLE })).toBeNull());
    act(() => store.set(projectSyncStatusAtom, { state: "synced" }));
    act(() => store.set(projectSyncStatusAtom, conflict()));
    expect(await screen.findByRole("dialog", { name: TITLE })).toBeInTheDocument();
  });

  it("does not open for an error without a projectId", () => {
    const store = setup();
    act(() => store.set(projectSyncStatusAtom, { state: "error", message: "Save failed" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the conflict dialog for a conflict instead of a notification", async () => {
    const store = setup();
    act(() =>
      store.set(projectSyncStatusAtom, {
        state: "error",
        message: 'Newer changes also edited "Project Name".',
        projectId: "one",
        noRetry: true,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Not saved" }));
    expect(await screen.findByText(TITLE)).toBeVisible();
    expect(notifications.show).not.toHaveBeenCalled();
  });
});
