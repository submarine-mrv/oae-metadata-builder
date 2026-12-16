import type { ExportScope } from "@/utils/exportSelection";

export const EXPORT_REQUEST = "spike:export";

/** Opens the header's export dialog for `scope`. */
export function requestExport(scope: ExportScope) {
  window.dispatchEvent(new CustomEvent<ExportScope>(EXPORT_REQUEST, { detail: scope }));
}
