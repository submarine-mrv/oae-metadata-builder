import type { ImportSelection } from "@/utils/applyImport";
import { importMetadata } from "@/utils/exportImport";

export const PLANETARY_PROJECT_ID = "planetary_tuftscove";

/** The curated Planetary Tufts Cove metadata from oae-data-web, as an import of every record. */
export async function planetarySelection(): Promise<ImportSelection> {
  const { default: data } = await import("./planetary_tuftscove_metadata.json");
  const file = new File([JSON.stringify(data)], "planetary_tuftscove_metadata.json", {
    type: "application/json",
  });
  const { projectData, experiments, datasets } = await importMetadata(file);
  const experimentIds = experiments.map((experiment) => experiment.formData.experiment_id);
  return {
    project: projectData,
    experiments: experiments.map((experiment) => experiment.formData),
    datasets: datasets.map((dataset) => {
      const index = experimentIds.indexOf(dataset.formData.experiment_id);
      return {
        formData: dataset.formData,
        experimentLinking:
          index >= 0 ? { mode: "explicit", explicitImportKey: `experiment-${index}` } : undefined,
      };
    }),
  };
}
