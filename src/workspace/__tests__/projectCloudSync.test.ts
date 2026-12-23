import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceAtom } from "@/state/atoms";
import { SAVE_DEBOUNCE_MS } from "@/state/persistence";
import type { ConflictPreference } from "../merge";
import {
  type ProjectCloudClient,
  type ProjectSaveResult,
  parseCloudProject,
  type RemoteProject,
  startProjectCloudSync,
} from "../projectCloudSync";
import { WORKSPACE_KEY } from "../storage";
import {
  ProjectConflictChangedError,
  type ProjectSyncActions,
  projectSyncStatusAtom,
  refreshPausesAtom,
  remoteDeletionsAtom,
} from "../syncState";
import { emptyProjectState, newProjectRecord, type ProjectRecord } from "../types";
import { addProject, deleteProject, switchProject, updateProject } from "../workspace";

function project(id = "one"): ProjectRecord {
  return {
    ...newProjectRecord({ ...emptyProjectState(), projectData: { project_id: id, name: id } }, 100),
    id,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function clientWith(projects: ProjectRecord[] = []) {
  const rows = new Map<string, RemoteProject>(
    projects.map((record) => [record.id, { project: record, hash: record.id }]),
  );
  let writes = 0;
  const client: ProjectCloudClient = {
    load: vi.fn(async (id?: string) =>
      [...rows.values()].filter((row) => id === undefined || row.project.id === id),
    ),
    hashes: vi.fn(async () => new Map([...rows].map(([id, row]) => [id, { hash: row.hash }]))),
    save: vi.fn(async (record, base) => {
      const current = rows.get(record.id);
      if ((current?.hash ?? null) !== (base?.hash ?? null)) {
        return { saved: false, project: current?.project ?? null, hash: current?.hash ?? null };
      }
      const hash = `${record.id}-${++writes}`;
      rows.set(record.id, { project: record, hash });
      return { saved: true, project: record, hash };
    }),
    remove: vi.fn(async (id, expected) => {
      const current = rows.get(id);
      if ((current?.hash ?? null) !== expected) {
        return { saved: false, project: current?.project ?? null, hash: current?.hash ?? null };
      }
      rows.delete(id);
      return { saved: true, project: null, hash: null };
    }),
  };
  return { client, rows };
}

describe("project cloud synchronization", () => {
  let stop = () => {};
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function setup(projects = [project()]) {
    const store = createStore();
    const { client, rows } = clientWith(projects);
    const sync = startProjectCloudSync(store, client);
    stop = sync.stop;
    await sync.load();
    const edit = (name: string, id = "one") => {
      const record = store.get(workspaceAtom).projects.find((item) => item.id === id);
      if (!record) throw new Error("Missing test project");
      store.set(workspaceAtom, (workspace) =>
        updateProject(workspace, id, {
          ...record.state,
          projectData: { ...record.state.projectData, name },
        }),
      );
    };
    return { store, client, rows, sync, edit };
  }

  it("loads privately without uploading or touching local project storage", async () => {
    localStorage.setItem(WORKSPACE_KEY, "guest sentinel");
    const { store, client, sync } = await setup();
    expect(store.get(workspaceAtom).projects).toHaveLength(1);
    await sync.flush();
    expect(client.save).not.toHaveBeenCalled();
    expect(localStorage.getItem(WORKSPACE_KEY)).toBe("guest sentinel");
  });

  it("saves only the changed project and ignores selection-only changes", async () => {
    const { store, client, sync, edit } = await setup([project(), project("two")]);
    store.set(workspaceAtom, (workspace) => switchProject(workspace, "two"));
    await sync.flush();
    expect(client.save).not.toHaveBeenCalled();
    edit("edited", "two");
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(1);
    expect(vi.mocked(client.save).mock.calls[0][0].id).toBe("two");
    expect(vi.mocked(client.save).mock.calls[0][1]?.hash).toBe("two");
  });

  it("debounces edits and saves from the Jotai snapshot", async () => {
    vi.useFakeTimers();
    const { client, sync, edit } = await setup();
    edit("first");
    edit("latest");
    expect(client.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(1);
    expect(vi.mocked(client.save).mock.calls[0][0].state.projectData.name).toBe("latest");
  });

  it("keeps edits made during an in-flight save queued until acknowledged", async () => {
    const { store, client, rows, sync, edit } = await setup();
    const response = deferred<ProjectSaveResult>();
    vi.mocked(client.save).mockImplementationOnce(() => response.promise);
    edit("first");
    const saving = sync.flush();
    await vi.waitFor(() => expect(client.save).toHaveBeenCalledTimes(1));
    edit("second");
    rows.set("one", { project: vi.mocked(client.save).mock.calls[0][0], hash: "first-hash" });
    response.resolve({ saved: true, project: project(), hash: "first-hash" });
    await saving;
    expect(client.save).toHaveBeenCalledTimes(2);
    expect(vi.mocked(client.save).mock.calls[1][0].state.projectData.name).toBe("second");
    expect(store.get(projectSyncStatusAtom).state).toBe("synced");
  });

  it("retains failures in memory and retries without a local recovery copy", async () => {
    const { client, store, sync, edit } = await setup();
    edit("unsaved");
    vi.mocked(client.save).mockRejectedValueOnce(new Error("network failed"));
    await expect(sync.flush()).rejects.toThrow("network failed");
    expect(store.get(projectSyncStatusAtom).state).toBe("pending");
    expect(sync.hasPendingChanges()).toBe(true);
    expect(localStorage.getItem(WORKSPACE_KEY)).toBeNull();
    await sync.flush();
    expect(sync.hasPendingChanges()).toBe(false);
  });

  it("keeps offline edits in memory and retries when connectivity returns", async () => {
    const { store, sync, edit } = await setup();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    edit("offline");
    await expect(sync.flush()).rejects.toThrow("Offline");
    expect(store.get(projectSyncStatusAtom).state).toBe("pending");
    expect(localStorage.getItem(WORKSPACE_KEY)).toBeNull();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await sync.flush();
    expect(sync.hasPendingChanges()).toBe(false);
  });

  it("flushes on page hide and warns before leaving with pending edits", async () => {
    const { sync, edit } = await setup();
    edit("hidden");
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event("pagehide"));
    await sync.flush();
    expect(sync.hasPendingChanges()).toBe(false);
    const cleanExit = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanExit);
    expect(cleanExit.defaultPrevented).toBe(false);
  });

  it("merges a conflicting project and retries using the remote hash", async () => {
    const { store, rows, client, sync, edit } = await setup();
    rows.set("one", {
      project: {
        ...project(),
        state: {
          ...emptyProjectState(),
          projectData: { project_id: "one", name: "one", description: "remote" },
        },
      },
      hash: "remote",
    });
    edit("local");
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(2);
    expect(vi.mocked(client.save).mock.calls[1][1]?.hash).toBe("remote");
    expect(store.get(workspaceAtom).projects[0].state.projectData).toMatchObject({
      name: "local",
      description: "remote",
    });
  });

  it("keeps the combined copy from a merged save without saving it again", async () => {
    const mine = "0a1b2c3d-4e5f-4a6b-8c7d-8e9fa0b1c2d3";
    const theirs = "1b2c3d4e-5f6a-4b7c-9d8e-9fa0b1c2d3e4";
    const experiment = (id: string, name: string) => ({
      id,
      name,
      formData: { project_id: "one", experiment_id: name },
      createdAt: 1,
      updatedAt: 1,
    });
    const start: ProjectRecord = {
      ...project(),
      state: {
        ...project().state,
        experiments: [experiment(mine, "Mine"), experiment(theirs, "Theirs")],
      },
    };
    const { client, rows, store, sync } = await setup([start]);
    vi.mocked(client.save).mockImplementationOnce(async (sent) => {
      // Someone else renamed the other experiment; the server applies this save on top.
      const combined: ProjectRecord = {
        ...sent,
        state: {
          ...sent.state,
          experiments: sent.state.experiments.map((item) =>
            item.id === theirs ? { ...item, name: "Theirs edited" } : item,
          ),
        },
      };
      rows.set(sent.id, { project: combined, hash: "merged" });
      return { saved: true, merged: true, project: combined, hash: "merged" };
    });
    const loaded = store.get(workspaceAtom).projects[0];
    store.set(workspaceAtom, (workspace) =>
      updateProject(workspace, "one", {
        ...loaded.state,
        experiments: loaded.state.experiments.map((item) =>
          item.id === mine ? { ...item, name: "Mine edited" } : item,
        ),
      }),
    );
    await sync.flush();
    expect(store.get(workspaceAtom).projects[0].state.experiments.map((item) => item.name)).toEqual(
      ["Mine edited", "Theirs edited"],
    );
    expect(store.get(workspaceAtom).projects[0]).toBe(rows.get("one")?.project);
    expect(sync.hasPendingChanges()).toBe(false);
    expect(sync.acknowledgedHash("one")).toBe("merged");
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(1);
  });

  it("follows a delete made elsewhere, even over local edits, and records a notice", async () => {
    const { rows, store, sync, edit } = await setup([project(), project("two")]);
    rows.delete("one");
    edit("keep me");
    await sync.flush();
    expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["two"]);
    expect([...rows.keys()]).toEqual(["two"]);
    expect(store.get(remoteDeletionsAtom)).toEqual([
      { type: "project", name: "keep me", projectId: "one", unsavedEdits: true },
    ]);
    expect(sync.hasPendingChanges()).toBe(false);
  });

  it("records experiments deleted elsewhere and flags the one edited here", async () => {
    const experiment = (id: string, name: string) => ({
      id,
      name,
      formData: { experiment_id: name },
      createdAt: 1,
      updatedAt: 1,
    });
    const base = project();
    const withExperiments: ProjectRecord = {
      ...base,
      state: {
        ...base.state,
        experiments: [experiment("1", "Site A"), experiment("2", "Site B")],
      },
    };
    const { rows, store, sync } = await setup([withExperiments]);
    rows.set("one", {
      project: { ...withExperiments, state: { ...withExperiments.state, experiments: [] } },
      hash: "remote",
    });
    const loaded = store.get(workspaceAtom).projects[0];
    store.set(workspaceAtom, (workspace) =>
      updateProject(workspace, "one", {
        ...loaded.state,
        experiments: loaded.state.experiments.map((item) =>
          item.id === "1" ? { ...item, formData: { experiment_id: "Site A edited" } } : item,
        ),
      }),
    );
    await sync.flush();
    expect(store.get(workspaceAtom).projects[0].state.experiments).toEqual([]);
    expect(store.get(remoteDeletionsAtom)).toEqual([
      { type: "experiment", name: "Site A", projectId: "one", id: "1", unsavedEdits: true },
      { type: "experiment", name: "Site B", projectId: "one", id: "2" },
    ]);
  });

  it("deletes a project even if it was edited elsewhere", async () => {
    const { rows, store, sync } = await setup();
    rows.set("one", { project: project(), hash: "changed" });
    await sync.remove("one");
    expect(rows.size).toBe(0);
    expect(store.get(workspaceAtom).projects).toHaveLength(0);
  });

  it("keeps saving other projects when one has a conflict", async () => {
    const { client, rows, store, sync, edit } = await setup([project(), project("two")]);
    const theirs = project();
    theirs.state = {
      ...theirs.state,
      projectData: { ...theirs.state.projectData, name: "theirs" },
    };
    vi.mocked(client.save).mockResolvedValueOnce({ saved: false, project: theirs, hash: "theirs" });
    edit("mine");
    edit("two edited", "two");
    await expect(sync.flush()).rejects.toThrow("Newer changes also edited");
    expect(rows.get("two")?.project.state.projectData.name).toBe("two edited");
    expect(store.get(projectSyncStatusAtom).state).toBe("error");
  });

  it("bounds retries for repeatedly conflicting saves", async () => {
    const { client, sync, edit } = await setup();
    vi.mocked(client.save).mockResolvedValue({ saved: false, project: project(), hash: "changed" });
    edit("local");
    await expect(sync.flush()).rejects.toThrow("keeps changing");
    expect(client.save).toHaveBeenCalledTimes(4);
  });

  it("adopts an identical copy that another tab created first", async () => {
    const { store, rows, sync, client } = await setup();
    const twin = project("two");
    store.set(workspaceAtom, (workspace) => addProject(workspace, twin));
    rows.set("two", { project: { ...twin, updatedAt: 200 }, hash: "other-tab" });
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(1);
    expect(store.get(workspaceAtom).projects.find((record) => record.id === "two")?.updatedAt).toBe(
      200,
    );
    expect(sync.hasPendingChanges()).toBe(false);
  });

  it("raises a conflict when another tab created a different copy first", async () => {
    const { store, rows, sync, client } = await setup();
    const mine = project("two");
    store.set(workspaceAtom, (workspace) => addProject(workspace, mine));
    const theirs = {
      ...mine,
      state: { ...mine.state, projectData: { ...mine.state.projectData, name: "theirs" } },
    };
    rows.set("two", { project: theirs, hash: "other-tab" });
    await expect(sync.flush()).rejects.toThrow("Newer changes also edited this project");
    expect(client.save).toHaveBeenCalledTimes(1);
    expect(rows.get("two")?.project).toBe(theirs);
    expect(sync.hasPendingChanges()).toBe(true);
  });

  it("saves new projects separately and deletes only the selected remote row", async () => {
    const { store, rows, sync, client } = await setup();
    store.set(workspaceAtom, (workspace) => addProject(workspace, project("two")));
    await sync.flush();
    await sync.remove("one");
    store.set(workspaceAtom, (workspace) => deleteProject(workspace, "one"));
    await sync.flush();
    expect([...rows.keys()]).toEqual(["two"]);
    expect(client.remove).toHaveBeenCalledWith("one", "one");
    expect(client.save).toHaveBeenCalledTimes(1);
  });

  it("does not upload local projects until explicit migration", async () => {
    const local = project("local");
    localStorage.setItem(
      WORKSPACE_KEY,
      JSON.stringify({
        version: 1,
        activeProjectId: local.id,
        projects: [local],
      }),
    );
    const { rows, sync, store } = await setup();
    expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["one"]);
    expect(rows.has("local")).toBe(false);
    await sync.migrateLocalProjects();
    expect(rows.has("local")).toBe(true);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects).toEqual([]);
  });

  it("keeps failed migration sources and resumes after partial success", async () => {
    const originals = [project("local"), project("second")];
    localStorage.setItem(
      WORKSPACE_KEY,
      JSON.stringify({
        version: 1,
        activeProjectId: "local",
        projects: originals,
      }),
    );
    const { client, sync, rows } = await setup([]);
    const save = vi.mocked(client.save).getMockImplementation();
    if (!save) throw new Error("Missing test save implementation");
    vi.mocked(client.save).mockImplementationOnce(save).mockRejectedValueOnce(new Error("failed"));
    await expect(sync.migrateLocalProjects()).rejects.toThrow("failed");
    expect(rows.has("local")).toBe(true);
    expect(
      JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects.map(
        (record: ProjectRecord) => record.id,
      ),
    ).toEqual(["second"]);
    await sync.migrateLocalProjects();
    expect(rows.has("second")).toBe(true);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects).toEqual([]);
  });

  it("retains local edits made by another tab while migration is in flight", async () => {
    const local = project("local");
    const guest = { version: 1, activeProjectId: local.id, projects: [local] };
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(guest));
    const { sync, client } = await setup([]);
    const save = vi.mocked(client.save).getMockImplementation();
    if (!save) throw new Error("Missing test save implementation");
    vi.mocked(client.save).mockImplementationOnce(async (...args) => {
      localStorage.setItem(
        WORKSPACE_KEY,
        JSON.stringify({
          ...guest,
          projects: [{ ...local, updatedAt: 999 }],
        }),
      );
      return save(...args);
    });
    await expect(sync.migrateLocalProjects()).rejects.toThrow("changed during migration");
    expect(JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects[0].updatedAt).toBe(999);
  });

  it("imports a local project with a taken ID as a new copy under new entity IDs", async () => {
    const experiment = "0a1b2c3d-4e5f-4a6b-8c7d-8e9fa0b1c2d3";
    const dataset = "2c3d4e5f-6a7b-4c8d-ae9f-a0b1c2d3e4f5";
    const local: ProjectRecord = {
      ...project("one"),
      state: {
        ...project("one").state,
        projectData: { name: "guest" },
        experiments: [{ id: experiment, name: "E", formData: {}, createdAt: 1, updatedAt: 1 }],
        datasets: [
          {
            id: dataset,
            name: "D",
            formData: {},
            createdAt: 1,
            updatedAt: 1,
            linking: { linkedExperimentInternalId: experiment },
          },
        ],
      },
    };
    localStorage.setItem(
      WORKSPACE_KEY,
      JSON.stringify({ version: 1, activeProjectId: local.id, projects: [local] }),
    );
    const { rows, sync } = await setup();
    await sync.migrateLocalProjects();
    expect(rows.get("one")?.project.state.projectData.name).toBe("one");
    expect([...rows.values()].map((row) => row.project.state.projectData.name).sort()).toEqual([
      "guest",
      "one",
    ]);
    const copy = [...rows.values()].find((row) => row.project.state.projectData.name === "guest");
    const [copiedExperiment] = copy?.project.state.experiments ?? [];
    const [copiedDataset] = copy?.project.state.datasets ?? [];
    expect(copy?.project.id).not.toBe("one");
    expect(copiedExperiment.id).not.toBe(experiment);
    expect(copiedDataset.id).not.toBe(dataset);
    expect(copiedDataset.linking?.linkedExperimentInternalId).toBe(copiedExperiment.id);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects).toEqual([]);
  });

  it("keeps the local copy when the imported project is deleted before it saves", async () => {
    const local = project("local");
    localStorage.setItem(
      WORKSPACE_KEY,
      JSON.stringify({ version: 1, activeProjectId: local.id, projects: [local] }),
    );
    const { client, sync } = await setup([]);
    vi.mocked(client.save).mockResolvedValueOnce({ saved: false, project: null, hash: null });
    await expect(sync.migrateLocalProjects()).rejects.toThrow("deleted while importing");
    expect(JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "").projects).toHaveLength(1);
  });

  it("deletes a project while another one can't save", async () => {
    const { client, rows, sync, edit } = await setup([project(), project("two")]);
    rows.set("one", { project: { ...project(), updatedAt: 500 }, hash: "elsewhere" });
    edit("conflicting");
    vi.mocked(client.save).mockRejectedValue(new Error("save failed"));
    await sync.remove("two");
    expect(rows.has("two")).toBe(false);
  });

  describe("refresh", () => {
    const changedElsewhere = (name: string, id = "one"): ProjectRecord => ({
      ...project(id),
      updatedAt: 500,
      state: { ...project(id).state, projectData: { project_id: id, name } },
    });

    it("loads projects only when a hash changed", async () => {
      const { client, sync } = await setup();
      await sync.refresh();
      expect(client.hashes).toHaveBeenCalledOnce();
      expect(client.load).toHaveBeenCalledOnce();
    });

    it("applies a change made elsewhere to a project without unsaved edits", async () => {
      const { rows, store, sync } = await setup();
      rows.set("one", { project: changedElsewhere("remote"), hash: "remote" });
      await sync.refresh();
      expect(store.get(workspaceAtom).projects[0].state.projectData.name).toBe("remote");
      expect(sync.hasPendingChanges()).toBe(false);
    });

    it("keeps row hashes and schema version after applying a remote update", async () => {
      const { rows, client, store, sync } = await setup();
      const hashes = { project: "project-hash" };
      rows.set("one", {
        project: changedElsewhere("remote"),
        hash: "remote",
        rows: hashes,
        schemaVersion: "0.8.0",
      });
      await sync.refresh();

      const remote = store.get(workspaceAtom).projects[0];
      store.set(workspaceAtom, (workspace) =>
        updateProject(workspace, "one", {
          ...remote.state,
          projectData: { ...remote.state.projectData, description: "local edit" },
        }),
      );
      await sync.flush();

      expect(vi.mocked(client.save).mock.calls[0][1]).toMatchObject({
        rows: hashes,
        schemaVersion: "0.8.0",
        hash: "remote",
      });
    });

    it("leaves a project with unsaved edits for its next save to merge", async () => {
      const { rows, store, sync, edit } = await setup();
      edit("local");
      rows.set("one", { project: changedElsewhere("remote"), hash: "remote" });
      await sync.refresh();
      expect(store.get(workspaceAtom).projects[0].state.projectData.name).toBe("local");
    });

    it("adds a project created elsewhere", async () => {
      const { rows, store, sync } = await setup();
      rows.set("two", { project: project("two"), hash: "two" });
      await sync.refresh();
      expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["one", "two"]);
    });

    it("removes a project deleted elsewhere and says whether edits were lost", async () => {
      const { rows, store, sync, edit } = await setup([project(), project("two")]);
      edit("unsaved", "two");
      rows.delete("one");
      rows.delete("two");
      await sync.refresh();
      expect(store.get(workspaceAtom).projects).toEqual([]);
      expect(store.get(remoteDeletionsAtom)).toEqual([
        { type: "project", name: "one", projectId: "one" },
        { type: "project", name: "unsaved", projectId: "two", unsavedEdits: true },
      ]);
    });

    it("waits while an editor holds a draft, then catches up when it closes", async () => {
      const { rows, store, sync } = await setup();
      store.set(refreshPausesAtom, 1);
      rows.set("one", { project: changedElsewhere("remote"), hash: "remote" });
      await sync.refresh();
      expect(store.get(workspaceAtom).projects[0].state.projectData.name).toBe("one");
      store.set(refreshPausesAtom, 0);
      await vi.waitFor(() =>
        expect(store.get(workspaceAtom).projects[0].state.projectData.name).toBe("remote"),
      );
    });

    it("holds background saves while an editor holds a draft", async () => {
      vi.useFakeTimers();
      const { client, store, sync, edit } = await setup();
      store.set(refreshPausesAtom, 1);
      edit("while editing");
      await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS + 100);
      expect(client.save).not.toHaveBeenCalled();
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      expect(client.save).not.toHaveBeenCalled();
      store.set(refreshPausesAtom, 0);
      await vi.advanceTimersByTimeAsync(0);
      await vi.waitFor(() => expect(sync.hasPendingChanges()).toBe(false));
    });

    it("skips a refresh that ran within the given age", async () => {
      const { client, sync } = await setup();
      await sync.refresh();
      await sync.refresh(10_000);
      expect(client.hashes).toHaveBeenCalledOnce();
    });
  });

  describe("conflict resolution", () => {
    async function resolveAll(sync: ProjectSyncActions, preference: ConflictPreference) {
      const reviewed = await sync.previewProjectConflict("one");
      const choices = Object.fromEntries(reviewed.map(({ key }) => [key, preference]));
      await sync.resolveProjectConflict("one", choices, reviewed);
    }

    async function conflicted() {
      const context = await setup();
      context.rows.set("one", {
        project: {
          ...project(),
          updatedAt: 500,
          state: { ...project().state, projectData: { project_id: "one", name: "remote" } },
        },
        hash: "remote",
      });
      context.edit("local");
      await expect(context.sync.flush()).rejects.toThrow("Newer changes also edited");
      return context;
    }

    it("keeps this tab's version over the other one", async () => {
      const { rows, store, sync } = await conflicted();
      await resolveAll(sync, "local");
      expect(rows.get("one")?.project.state.projectData.name).toBe("local");
      expect(store.get(projectSyncStatusAtom).state).toBe("synced");
    });

    it("takes the other version and drops this tab's edits", async () => {
      const { store, sync } = await conflicted();
      await resolveAll(sync, "remote");
      expect(store.get(workspaceAtom).projects[0].state.projectData.name).toBe("remote");
      expect(sync.hasPendingChanges()).toBe(false);
      expect(store.get(projectSyncStatusAtom).state).toBe("synced");
    });

    async function conflictedWithOtherEdits() {
      const context = await setup();
      context.rows.set("one", {
        project: {
          ...project(),
          updatedAt: 500,
          state: {
            ...project().state,
            projectData: { project_id: "one", name: "remote", description: "theirs" },
          },
        },
        hash: "remote",
      });
      const record = context.store.get(workspaceAtom).projects[0];
      context.store.set(workspaceAtom, (workspace) =>
        updateProject(workspace, "one", {
          ...record.state,
          projectData: { ...record.state.projectData, name: "local", purpose: "mine" },
        }),
      );
      await expect(context.sync.flush()).rejects.toThrow("Newer changes also edited");
      return context;
    }

    it("keeps both sides' other edits when keeping this tab's value", async () => {
      const { rows, sync } = await conflictedWithOtherEdits();
      await resolveAll(sync, "local");
      expect(rows.get("one")?.project.state.projectData).toMatchObject({
        name: "local",
        description: "theirs",
        purpose: "mine",
      });
    });

    it("settles the original clash when a choice fails and the other is picked", async () => {
      const { client, rows, store, sync } = await conflictedWithOtherEdits();
      vi.mocked(client.save).mockRejectedValueOnce(new Error("offline"));
      await expect(resolveAll(sync, "local")).rejects.toThrow();
      await resolveAll(sync, "remote");
      const expected = { name: "remote", description: "theirs", purpose: "mine" };
      expect(store.get(workspaceAtom).projects[0].state.projectData).toMatchObject(expected);
      expect(rows.get("one")?.project.state.projectData).toMatchObject(expected);
    });

    it("leaves the next account's workspace alone when a choice fails after sign-out", async () => {
      const { client, store, sync } = await conflictedWithOtherEdits();
      const next = { ...project(), state: { ...project().state, projectData: { name: "next" } } };
      vi.mocked(client.save).mockImplementationOnce(async () => {
        sync.stop();
        store.set(workspaceAtom, (workspace) => ({ ...workspace, projects: [next] }));
        throw new Error("offline");
      });
      await expect(resolveAll(sync, "local")).rejects.toThrow();
      expect(store.get(workspaceAtom).projects).toEqual([next]);
    });

    it("keeps both sides' other edits when taking the newer value", async () => {
      const { rows, store, sync } = await conflictedWithOtherEdits();
      await resolveAll(sync, "remote");
      const expected = { name: "remote", description: "theirs", purpose: "mine" };
      expect(store.get(workspaceAtom).projects[0].state.projectData).toMatchObject(expected);
      expect(rows.get("one")?.project.state.projectData).toMatchObject(expected);
      expect(sync.hasPendingChanges()).toBe(false);
    });

    it("stays unresolved when the project changes again while resolving", async () => {
      const { client, rows, sync } = await conflictedWithOtherEdits();
      const reviewed = await sync.previewProjectConflict("one");
      vi.mocked(client.load).mockImplementationOnce(async () => {
        const latest = rows.get("one");
        if (!latest) throw new Error("missing row");
        rows.set("one", {
          project: {
            ...latest.project,
            state: {
              ...latest.project.state,
              projectData: { ...latest.project.state.projectData, name: "again" },
            },
          },
          hash: "again",
        });
        return [latest];
      });
      const choices = Object.fromEntries(reviewed.map(({ key }) => [key, "local" as const]));
      await expect(sync.resolveProjectConflict("one", choices, reviewed)).rejects.toThrow(
        "Newer changes also edited",
      );
      expect(rows.get("one")?.project.state.projectData.name).toBe("again");
    });

    it("records what taking the newer changes removed", async () => {
      const { rows, store, sync } = await conflicted();
      rows.delete("one");
      await resolveAll(sync, "remote");
      expect(store.get(workspaceAtom).projects).toEqual([]);
      expect(store.get(remoteDeletionsAtom)).toEqual([
        { type: "project", name: "local", projectId: "one", unsavedEdits: true },
      ]);
    });

    it("keeps a cloud entity deletion while resolving an unrelated local edit", async () => {
      const base = project();
      const experiment = {
        id: "experiment",
        name: "Trial",
        formData: { description: "original" },
        createdAt: 1,
        updatedAt: 1,
      };
      base.state.experiments = [experiment];
      const { rows, store, sync } = await setup([base]);
      rows.set(base.id, {
        hash: "cloud",
        project: {
          ...base,
          state: {
            ...base.state,
            projectData: { ...base.state.projectData, name: "Cloud name" },
            experiments: [],
          },
        },
      });
      store.set(workspaceAtom, (workspace) =>
        updateProject(workspace, base.id, {
          ...base.state,
          projectData: { ...base.state.projectData, name: "Local name" },
          experiments: [{ ...experiment, formData: { description: "local edit" } }],
        }),
      );
      await expect(sync.flush()).rejects.toThrow("Newer changes also edited");
      const reviewed = await sync.previewProjectConflict(base.id);
      expect(reviewed).toMatchObject([{ kind: "project" }]);
      await sync.resolveProjectConflict(base.id, { [reviewed[0].key]: "local" }, reviewed);

      expect(rows.get(base.id)?.project.state).toMatchObject({
        projectData: { name: "Local name" },
        experiments: [],
      });
      expect(store.get(remoteDeletionsAtom)).toMatchObject([
        { id: experiment.id, projectId: base.id, type: "experiment", unsavedEdits: true },
      ]);
    });

    async function twoClashes() {
      const context = await setup();
      context.rows.set("one", {
        project: {
          ...project(),
          updatedAt: 500,
          state: {
            ...project().state,
            projectData: {
              project_id: "one",
              name: "remote",
              description: "theirs",
              purpose: "added there",
            },
          },
        },
        hash: "remote",
      });
      const record = context.store.get(workspaceAtom).projects[0];
      context.store.set(workspaceAtom, (workspace) =>
        updateProject(workspace, "one", {
          ...record.state,
          projectData: { ...record.state.projectData, name: "local", description: "mine" },
        }),
      );
      await expect(context.sync.flush()).rejects.toThrow("Newer changes also edited");
      return context;
    }

    it("previews every clash with both values", async () => {
      const { sync } = await twoClashes();
      const conflicts = await sync.previewProjectConflict("one");
      expect(conflicts.map(({ local, remote }) => [local, remote])).toEqual([
        [
          { present: true, value: "local" },
          { present: true, value: "remote" },
        ],
        [
          { present: true, value: "mine" },
          { present: true, value: "theirs" },
        ],
      ]);
    });

    it("saves a different side for each clash and keeps the other edits", async () => {
      const { client, rows, store, sync } = await twoClashes();
      vi.mocked(client.load).mockClear();
      const [name, description] = await sync.previewProjectConflict("one");
      await sync.resolveProjectConflict(
        "one",
        { [name.key]: "local", [description.key]: "remote" },
        [name, description],
      );
      const expected = { name: "local", description: "theirs", purpose: "added there" };
      expect(rows.get("one")?.project.state.projectData).toMatchObject(expected);
      expect(store.get(workspaceAtom).projects[0].state.projectData).toMatchObject(expected);
      expect(store.get(projectSyncStatusAtom).state).toBe("synced");
      expect(vi.mocked(client.load).mock.calls).toEqual([["one"], ["one"]]);
    });

    it("asks for another review when the clash changed after it was shown", async () => {
      const { rows, sync } = await twoClashes();
      const reviewed = await sync.previewProjectConflict("one");
      const latest = rows.get("one");
      if (!latest) throw new Error("missing row");
      rows.set("one", {
        project: {
          ...latest.project,
          state: {
            ...latest.project.state,
            projectData: { ...latest.project.state.projectData, name: "again" },
          },
        },
        hash: "again",
      });
      const choices = Object.fromEntries(reviewed.map((c) => [c.key, "local" as const]));
      const attempt = sync.resolveProjectConflict("one", choices, reviewed);
      await expect(attempt).rejects.toBeInstanceOf(ProjectConflictChangedError);
      await expect(attempt).rejects.toMatchObject({
        conflicts: [{ remote: { present: true, value: "again" } }, { key: reviewed[1].key }],
      });
      expect(rows.get("one")?.project.state.projectData.name).toBe("again");
    });
  });

  it("stops an old account's in-flight result from changing the current store", async () => {
    const { client, store, sync, edit } = await setup();
    const result = deferred<ProjectSaveResult>();
    vi.mocked(client.save).mockImplementationOnce(() => result.promise);
    edit("account A");
    const saving = sync.flush();
    await vi.waitFor(() => expect(client.save).toHaveBeenCalled());
    sync.stop();
    store.set(workspaceAtom, { version: 1, activeProjectId: "B", projects: [project("B")] });
    result.resolve({ saved: false, project: project(), hash: "stale-A" });
    await expect(saving).rejects.toThrow("account changed");
    expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["B"]);
  });

  it("skips an unreadable cloud row and still loads and saves the rest", async () => {
    const store = createStore();
    const { client } = clientWith([project("two")]);
    vi.mocked(client.load).mockResolvedValue([
      { projectId: "broken", reason: "The cloud project has an invalid or unsupported format." },
      { project: project("two"), hash: "two" },
    ]);
    const sync = startProjectCloudSync(store, client);
    stop = sync.stop;
    await sync.load();
    expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["two"]);
    expect(store.get(projectSyncStatusAtom)).toMatchObject({
      state: "error",
      message: expect.stringContaining("couldn't be opened"),
    });
    const record = store.get(workspaceAtom).projects[0];
    store.set(workspaceAtom, (workspace) =>
      updateProject(workspace, "two", {
        ...record.state,
        projectData: { ...record.state.projectData, name: "edited" },
      }),
    );
    await sync.flush();
    expect(client.save).toHaveBeenCalledTimes(1);
    expect(client.remove).not.toHaveBeenCalled();
  });

  it("drops a deleted project locally as soon as the cloud confirms", async () => {
    const { store, rows, sync, client } = await setup([project(), project("two")]);
    await sync.remove("one");
    expect(store.get(workspaceAtom).projects.map((record) => record.id)).toEqual(["two"]);
    expect([...rows.keys()]).toEqual(["two"]);
    await sync.flush();
    expect(client.save).not.toHaveBeenCalled();
  });

  it("rejects malformed or mismatched cloud records", () => {
    expect(() => parseCloudProject({})).toThrow("invalid");
    expect(() => parseCloudProject(project(), "other")).toThrow("invalid");
    const twin = { id: "same", name: "E", formData: {}, createdAt: 1, updatedAt: 1 };
    expect(() =>
      parseCloudProject({
        ...project(),
        state: { ...emptyProjectState(), experiments: [twin, twin] },
      }),
    ).toThrow("invalid");
  });
});
