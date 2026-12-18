import { afterEach, describe, expect, it, vi } from "vitest";
import { buildMetadataDocument, metadataFilename } from "../exportImport";
import { getProtocolVersion, getSchemaVersion } from "../schemaViews";

describe("buildMetadataDocument", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("records the builder version it was built from", () => {
    vi.stubEnv("VITE_BUILDER_VERSION", "1.1.0+dev.ac24e9a");
    expect(buildMetadataDocument({}, [], []).metadata_builder_version).toBe("1.1.0+dev.ac24e9a");
  });

  it("records the protocol and schema versions from the bundled schema", () => {
    const document = buildMetadataDocument({}, [], []);
    expect(document.protocol_version).toBe(getProtocolVersion());
    expect(document.schema_version).toBe(getSchemaVersion());
  });
});

describe("buildMetadataDocument selection by record id", () => {
  // biome-ignore lint/suspicious/noExplicitAny: minimal records for a filter test
  const record = (id: string, formData: Record<string, unknown>): any => ({
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    formData,
  });
  const experiments = [
    record("e1", { experiment_id: "SAME" }),
    record("e2", { experiment_id: "SAME" }),
  ];
  const datasets = [record("d1", { name: "One" }), record("d2", { name: "Two" })];

  it("exports only the experiments and datasets named by id", () => {
    const document = buildMetadataDocument({}, experiments, datasets, {
      experimentIds: ["e2"],
      datasetIds: ["d1"],
    });
    expect(document.experiments).toEqual([experiments[1].formData]);
    expect(document.datasets).toEqual([datasets[0].formData]);
  });

  it("selects by record id when two experiments share an experiment_id", () => {
    const document = buildMetadataDocument({}, experiments, datasets, { experimentIds: ["e1"] });
    expect(document.experiments).toHaveLength(1);
    expect(document.experiments?.[0]).toBe(experiments[0].formData);
  });

  it("exports everything when no ids are given", () => {
    const document = buildMetadataDocument({}, experiments, datasets);
    expect(document.experiments).toHaveLength(2);
    expect(document.datasets).toHaveLength(2);
  });

  it("exports none of a kind given an empty id list", () => {
    const document = buildMetadataDocument({}, experiments, datasets, { experimentIds: [] });
    expect(document.experiments).toEqual([]);
    expect(document.datasets).toHaveLength(2);
  });
});

describe("metadataFilename", () => {
  it("names the file after the project ID, as the protocol recommends", () => {
    expect(metadataFilename({ project_id: "carbondive_20250805_hvalfjordur" })).toBe(
      "carbondive_20250805_hvalfjordur_metadata.json",
    );
  });

  it("falls back when the project has no ID yet", () => {
    expect(metadataFilename({})).toBe("project_metadata.json");
  });
});
