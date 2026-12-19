import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceAtom } from "@/state/atoms";
import { createTestStore } from "@/state/testing";
import { buildMetadataDocument } from "@/utils/exportImport";
import ProjectPublicationControl from "../ProjectPublicationControl";
import type { ProjectRole } from "../projectCloudSync/types";
import { projectAccessAtom, projectSyncActionsAtom } from "../syncState";
import { publicationProject } from "./publicationFixtures";

const mocks = vi.hoisted(() => ({
  enabled: true,
  provider: "supabase",
  user: { id: "owner" } as { id: string } | null,
  status: vi.fn(),
  publish: vi.fn(),
  unpublish: vi.fn(),
  notify: vi.fn(),
  goTo: vi.fn(),
}));
vi.mock("../useEntityNavigate", () => ({ useEntityNavigate: () => mocks.goTo }));
vi.mock("@/auth/config", () => ({
  get authEnabled() {
    return mocks.enabled;
  },
  get authProvider() {
    return mocks.provider;
  },
}));
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, isAuthenticated: mocks.user !== null }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: mocks.notify } }));
vi.mock("../supabasePublicationClient", () => ({
  createPublicationClient: () => ({
    status: mocks.status,
    publish: mocks.publish,
    unpublish: mocks.unpublish,
  }),
}));

function setup(
  project = publicationProject(),
  flush = vi.fn().mockResolvedValue(undefined),
  role: ProjectRole | null = "owner",
  acknowledgedHash = vi.fn((): string | null => "saved-hash"),
) {
  const store = createTestStore({ version: 1, activeProjectId: project.id, projects: [project] });
  if (role !== null) {
    store.set(projectAccessAtom, {
      [project.id]: {
        role,
        ownerEmail: "owner@example.com",
        updatedByEmail: null,
        memberCount: 0,
      },
    });
  }
  store.set(projectSyncActionsAtom, {
    flush,
    acknowledgedHash,
    refresh: vi.fn(),
    previewProjectConflict: vi.fn(),
    resolveProjectConflict: vi.fn(),
    stop: vi.fn(),
    migrateLocalProjects: vi.fn(),
    remove: vi.fn(),
  });
  const onPublishedChange = vi.fn();
  const onStatusChange = vi.fn();
  const view = render(
    <MantineProvider env="test">
      <Provider store={store}>
        <ProjectPublicationControl
          onPublishedChange={onPublishedChange}
          onStatusChange={onStatusChange}
        />
      </Provider>
    </MantineProvider>,
  );
  return { store, flush, acknowledgedHash, onPublishedChange, onStatusChange, ...view };
}

/** Published with no changes: one button, its menu holds Unpublish. */
const publishedMenu = () => screen.queryByRole("button", { name: "Published" });
const publishUpdates = () => screen.queryByRole("button", { name: "Publish updates" });

async function chooseUnpublish() {
  await waitFor(() => expect(publishedMenu() ?? publishUpdates()).not.toBeNull());
  fireEvent.click(publishedMenu() ?? screen.getByRole("button", { name: "More publish actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Unpublish" }));
}

async function openReview() {
  const button = () => screen.getByRole("button", { name: /^(Publish|Publish updates)$/ });
  await waitFor(() => expect(button()).toBeEnabled());
  fireEvent.click(button());
  await waitFor(() => expect(mocks.status).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText("Checking status")).not.toBeInTheDocument());
}

function publishedStatus(project = publicationProject()) {
  const {
    project: projectDocument,
    experiments,
    datasets,
    schema_version,
    protocol_version,
  } = buildMetadataDocument(
    project.state.projectData,
    project.state.experiments,
    project.state.datasets,
  );
  return {
    projectId: "PUBLICATION-TEST",
    published: true,
    updatedAt: "2026-10-28T00:00:00Z",
    versionNo: 1,
    document: { project: projectDocument, experiments, datasets, schema_version, protocol_version },
  };
}

describe("explicit project publication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled = true;
    mocks.provider = "supabase";
    mocks.user = { id: "owner" };
    mocks.status.mockResolvedValue(null);
    mocks.publish.mockResolvedValue(publishedStatus());
    mocks.unpublish.mockResolvedValue(undefined);
  });

  it.each(["guest", "disabled", "memory"])("makes no publication requests for %s", (mode) => {
    if (mode === "guest") mocks.user = null;
    if (mode === "disabled") mocks.enabled = false;
    if (mode === "memory") mocks.provider = "memory";
    setup();
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(mocks.status).not.toHaveBeenCalled();
  });

  it.each(["editor", "viewer"] as const)("does not expose publication to a %s", (role) => {
    setup(publicationProject(), undefined, role);
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(mocks.status).not.toHaveBeenCalled();
  });

  it("does not expose publication until cloud ownership is confirmed", () => {
    setup(publicationProject(), undefined, null);
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(mocks.status).not.toHaveBeenCalled();
  });

  it("requires review and saves the private draft before an explicit publish", async () => {
    const { flush, acknowledgedHash, onPublishedChange } = setup();
    expect(screen.getByRole("button", { name: "Publish" })).toHaveAttribute(
      "title",
      "Publish this project",
    );
    expect(screen.queryByRole("button", { name: "More publish actions" })).not.toBeInTheDocument();
    await openReview();
    expect(
      screen.getByText(/This publishes the whole project, with its 1 experiment and 1 dataset, to/),
    ).toBeInTheDocument();
    expect(mocks.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    await waitFor(() =>
      expect(mocks.publish).toHaveBeenCalledWith("publication-draft", "saved-hash"),
    );
    expect(flush).toHaveBeenCalledOnce();
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
      acknowledgedHash.mock.invocationCallOrder[0],
    );
    expect(acknowledgedHash).toHaveBeenCalledWith("publication-draft");
    await waitFor(() =>
      expect(mocks.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Project published",
        }),
      ),
    );
    expect(await screen.findByRole("button", { name: "Published" })).toBeEnabled();
    await waitFor(() => expect(onPublishedChange).toHaveBeenLastCalledWith(true));
  });

  it("blocks publication when a required dataset field is empty", async () => {
    const project = publicationProject();
    project.state.datasets[0].formData.data_submitter = {
      ...project.state.datasets[0].formData.data_submitter,
      name: "",
    };
    setup(project);
    await openReview();
    expect(screen.getByText("Fix metadata before publishing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish project" })).toBeDisabled();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("only offers updates for changed metadata, and offers them again after edits", async () => {
    const original = publicationProject();
    mocks.status.mockResolvedValue(publishedStatus(original));
    const { store } = setup(original);
    const set = (project: typeof original) =>
      act(() => store.set(workspaceAtom, (workspace) => ({ ...workspace, projects: [project] })));
    await screen.findByRole("button", { name: "Published" });
    expect(publishUpdates()).toBeNull();
    expect(screen.queryByRole("button", { name: "More publish actions" })).toBeNull();

    const metadataUnchanged = structuredClone(original);
    metadataUnchanged.updatedAt++;
    metadataUnchanged.state.datasets[0].updatedAt++;
    metadataUnchanged.state.nextDatasetId++;
    set(metadataUnchanged);
    expect(publishedMenu()).not.toBeNull();

    const edited = structuredClone(original);
    edited.state.datasets[0].formData.description = "Updated dataset metadata";
    set(edited);
    expect(publishUpdates()).toBeEnabled();
    expect(publishedMenu()).toBeNull();
    set(original);
    expect(publishedMenu()).not.toBeNull();

    set(edited);
    mocks.publish.mockResolvedValue(publishedStatus(edited));
    await openReview();
    fireEvent.click(screen.getByRole("button", { name: "Update publication" }));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    await waitFor(() => expect(publishedMenu()).not.toBeNull());
  });

  it("opens Unpublish from the Published button's menu without a publish dialog", async () => {
    mocks.status.mockResolvedValue(publishedStatus());
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Published" }));
    expect(await screen.findByRole("menuitem", { name: "Unpublish" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("blocks a redundant update when the refreshed publication already contains the reviewed edit", async () => {
    const original = publicationProject();
    const edited = structuredClone(original);
    edited.state.projectData.description = "Already published on another device";
    mocks.status
      .mockResolvedValueOnce(publishedStatus(original))
      .mockResolvedValue(publishedStatus(edited));
    setup(edited);
    await openReview();
    const confirm = screen.getByRole("button", { name: "Update publication" });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("blocks invalid metadata but still allows an existing publication to be unpublished", async () => {
    mocks.status.mockResolvedValue(publishedStatus());
    const project = publicationProject();
    project.state.projectData.name = "";
    setup(project);
    await openReview();
    expect(screen.getByText("Fix metadata before publishing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update publication" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await chooseUnpublish();
    await screen.findByText(/This hides the project and all its experiments and datasets from/);
    expect(mocks.unpublish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    await waitFor(() => expect(mocks.unpublish).toHaveBeenCalledWith("publication-draft"));
  });

  it("does not publish when saving the private draft fails", async () => {
    setup(publicationProject(), vi.fn().mockRejectedValue(new Error("draft conflict")));
    await openReview();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    await screen.findByText("draft conflict");
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("can unpublish independently of failed private draft saves", async () => {
    mocks.status.mockResolvedValue(publishedStatus());
    const { store, flush, onPublishedChange } = setup(
      publicationProject(),
      vi.fn().mockRejectedValue(new Error("unrelated draft conflict")),
    );
    const before = store.get(workspaceAtom);
    await screen.findByRole("button", { name: "Published" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await chooseUnpublish();
    await screen.findByText(/This hides the project and all its experiments and datasets from/);
    await waitFor(() => expect(screen.getByRole("button", { name: "Unpublish" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    await waitFor(() => expect(mocks.unpublish).toHaveBeenCalledWith("publication-draft"));
    expect(flush).not.toHaveBeenCalled();
    expect(store.get(workspaceAtom)).toBe(before);
    await screen.findByRole("button", { name: "Publish" });
    await waitFor(() => expect(onPublishedChange).toHaveBeenLastCalledWith(false));
    expect(screen.queryByRole("button", { name: "More publish actions" })).not.toBeInTheDocument();
  });

  it("does not publish until the cloud has acknowledged the reviewed draft", async () => {
    setup(
      publicationProject(),
      undefined,
      "owner",
      vi.fn(() => null),
    );
    await openReview();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    await screen.findByText("The project hasn't finished saving. Retry in a moment.");
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("rejects changes introduced while the reviewed draft is being saved", async () => {
    let acknowledge!: () => void;
    const { store } = setup(
      publicationProject(),
      vi.fn(
        () =>
          new Promise<void>((resolve) => {
            acknowledge = resolve;
          }),
      ),
    );
    await openReview();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    act(() =>
      store.set(workspaceAtom, (workspace) => ({
        ...workspace,
        projects: workspace.projects.map((project) => ({
          ...project,
          state: {
            ...project.state,
            projectData: { ...project.state.projectData, name: "New name" },
          },
        })),
      })),
    );
    await act(async () => acknowledge());
    await screen.findByText(
      "The project changed. Close this dialog and review the latest version.",
    );
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("surfaces publication failure without claiming success and allows retry", async () => {
    mocks.publish.mockRejectedValueOnce(new Error("publication failed"));
    setup();
    await openReview();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    await screen.findByText("publication failed");
    expect(mocks.notify).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publish project" }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalled());
  });

  it("keeps status failures distinct from private status and retries them", async () => {
    mocks.status.mockRejectedValue(new Error("status offline"));
    setup();
    await openReview();
    await screen.findByText("status offline");
    expect(screen.getByRole("button", { name: "Publish project" })).toBeDisabled();
    mocks.status.mockResolvedValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Retry status" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Publish project" })).toBeEnabled(),
    );
  });

  it("titles the dialog by action", async () => {
    setup();
    await openReview();
    expect(screen.getByRole("dialog", { name: "Publish project" })).toBeInTheDocument();
  });

  it("titles the dialog Publish updates for a published project with changes", async () => {
    const original = publicationProject();
    mocks.status.mockResolvedValue(publishedStatus(original));
    const edited = structuredClone(original);
    edited.state.projectData.description = "Changed";
    setup(edited);
    await openReview();
    expect(screen.getByRole("dialog", { name: "Publish updates" })).toBeInTheDocument();
  });

  it("titles the unpublish dialog", async () => {
    mocks.status.mockResolvedValue(publishedStatus());
    setup();
    await chooseUnpublish();
    expect(await screen.findByRole("dialog", { name: "Unpublish project" })).toBeInTheDocument();
  });

  it("lists each page that blocks publishing with a link to it", async () => {
    const project = publicationProject();
    delete (project.state.experiments[0].formData as { description?: string }).description;
    setup(project);
    await openReview();
    expect(screen.getByText("Fix these before publishing")).toBeInTheDocument();
    expect(screen.getByText("Baseline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review Baseline" }));
    expect(mocks.goTo).toHaveBeenCalledWith("experiment", { entityId: "experiment-1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the payload error when no page has schema errors", async () => {
    const project = publicationProject();
    project.state.experiments.push({
      ...structuredClone(project.state.experiments[0]),
      id: "experiment-2",
      name: "Copy",
    });
    setup(project);
    await openReview();
    expect(
      screen.getByText("Experiment IDs must be unique before publication."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Fix these before publishing")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish project" })).toBeDisabled();
  });

  it("reports the status to its parent", async () => {
    const status = publishedStatus();
    mocks.status.mockResolvedValue(status);
    const { onStatusChange } = setup();
    await waitFor(() => expect(onStatusChange).toHaveBeenLastCalledWith(status));
  });

  it("offers a publication update when only the protocol version changed", async () => {
    const status = publishedStatus();
    mocks.status.mockResolvedValue({
      ...status,
      document: { ...status.document, protocol_version: "0.9.0" },
    });
    setup();

    expect(await screen.findByRole("button", { name: "Publish updates" })).toBeEnabled();
  });

  it("describes an update as replacing the published version", async () => {
    const original = publicationProject();
    mocks.status.mockResolvedValue(publishedStatus(original));
    const edited = structuredClone(original);
    edited.state.projectData.description = "Changed";
    setup(edited);
    await openReview();
    expect(
      screen.getByText(/This replaces the published version of the whole project, with its/),
    ).toBeInTheDocument();
  });

  it("keeps the Publish updates button steady while the dialog rechecks status", async () => {
    const original = publicationProject();
    const edited = structuredClone(original);
    edited.state.projectData.description = "Changed";
    mocks.status
      .mockResolvedValueOnce(publishedStatus(original))
      .mockReturnValue(new Promise(() => {}));
    setup(edited);
    fireEvent.click(await screen.findByRole("button", { name: "Publish updates" }));
    await waitFor(() => expect(mocks.status).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Publish updates", hidden: true })).toBeEnabled();
  });

  it("keeps reporting the known status to its parent while rechecking", async () => {
    const status = publishedStatus();
    mocks.status.mockResolvedValueOnce(status).mockReturnValue(new Promise(() => {}));
    const { onStatusChange } = setup();
    await waitFor(() => expect(onStatusChange).toHaveBeenLastCalledWith(status));
    await chooseUnpublish();
    await waitFor(() => expect(mocks.status).toHaveBeenCalledTimes(2));
    expect(onStatusChange).toHaveBeenLastCalledWith(status);
  });
});
