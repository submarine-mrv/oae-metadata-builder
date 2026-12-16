import { describe, expect, it } from "vitest";
import { publicationBlockers } from "../publicationBlockers";
import { publicationProject } from "./publicationFixtures";

describe("publicationBlockers", () => {
  it("finds nothing in a complete project", () => {
    expect(publicationBlockers(publicationProject())).toEqual([]);
  });

  it("names an incomplete experiment by its record id", () => {
    const project = publicationProject();
    delete (project.state.experiments[0].formData as { description?: string }).description;
    const blockers = publicationBlockers(project);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toMatchObject({ kind: "experiment", id: "experiment-1", name: "Baseline" });
    expect(blockers[0].errorCount).toBeGreaterThan(0);
  });

  it("lists the project before experiments and datasets", () => {
    const project = publicationProject();
    delete (project.state.projectData as { description?: string }).description;
    delete (project.state.experiments[0].formData as { description?: string }).description;
    delete (project.state.datasets[0].formData as { description?: string }).description;
    expect(publicationBlockers(project).map((blocker) => blocker.kind)).toEqual([
      "project",
      "experiment",
      "dataset",
    ]);
  });
});
