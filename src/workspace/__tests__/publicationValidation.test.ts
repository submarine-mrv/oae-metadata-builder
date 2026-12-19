import { describe, expect, it } from "vitest";
import { validateProjectForPublication } from "../publicationValidation";
import { publicationProject } from "./publicationFixtures";

describe("project publication validation", () => {
  it("blocks invalid project, experiment and dataset metadata", () => {
    const project = publicationProject();
    project.state.projectData.name = "";
    expect(() => validateProjectForPublication(project)).toThrow("Project name");
    const experiment = publicationProject();
    experiment.state.experiments[0].formData.name = "";
    expect(() => validateProjectForPublication(experiment)).toThrow("Experiment");
    const dataset = publicationProject();
    dataset.state.datasets[0].formData.dataset_type = "invalid-type";
    expect(() => validateProjectForPublication(dataset)).toThrow("Dataset");
  });

  it("rejects a dataset with a missing required submitter name", () => {
    const project = publicationProject();
    project.state.datasets[0].formData.data_submitter = {
      ...project.state.datasets[0].formData.data_submitter,
      name: "",
    };
    expect(() => validateProjectForPublication(project)).toThrow("Dataset");
  });

  it("rejects empty required dataset descriptions and project spatial coverage", () => {
    const dataset = publicationProject();
    dataset.state.datasets[0].formData.description = "";
    expect(() => validateProjectForPublication(dataset)).toThrow('Dataset "Test observations"');

    const project = publicationProject();
    project.state.projectData.spatial_coverage = { geo: { box: " " } };
    expect(() => validateProjectForPublication(project)).toThrow("Project spatial coverage");
  });

  it("rejects datasets with a pH variable missing its calibration standard", () => {
    const project = publicationProject();
    Object.assign(project.state.datasets[0].formData, {
      variables: [
        {
          schema_class: "DiscretePHVariable",
          dataset_variable_name: "pH_total",
          analyzing_instrument: { calibration: { technique_description: "Routine calibration" } },
        },
      ],
    });
    expect(() => validateProjectForPublication(project)).toThrow("standard_used");
  });

  it("rejects foreign links and duplicate experiment IDs rather than publishing a partial tree", () => {
    const experiment = publicationProject();
    experiment.state.experiments[0].formData.project_id = "other-project";
    expect(() => validateProjectForPublication(experiment)).toThrow("must link");
    const dataset = publicationProject();
    dataset.state.datasets[0].formData.experiment_id = "missing-experiment";
    expect(() => validateProjectForPublication(dataset)).toThrow("must link");
    const duplicate = publicationProject();
    duplicate.state.experiments.push({ ...duplicate.state.experiments[0], id: "experiment-2" });
    expect(() => validateProjectForPublication(duplicate)).toThrow("unique");
    duplicate.state.experiments[1] = {
      ...duplicate.state.experiments[1],
      formData: {
        ...duplicate.state.experiments[1].formData,
        experiment_id: duplicate.state.experiments[0].formData.experiment_id?.toLowerCase(),
      },
    };
    expect(() => validateProjectForPublication(duplicate)).toThrow("unique");
  });

  it("accepts a valid project without mutating the draft", () => {
    const project = publicationProject();
    const before = structuredClone(project);
    expect(() => validateProjectForPublication(project)).not.toThrow();
    expect(project).toEqual(before);
  });
});
