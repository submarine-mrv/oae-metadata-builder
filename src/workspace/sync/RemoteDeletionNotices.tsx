import { notifications } from "@mantine/notifications";
import { useMatches, useNavigate } from "@tanstack/react-router";
import { useStore } from "jotai";
import { useEffect, useRef } from "react";
import { type RemoteDeletion, remoteDeletionsAtom } from "../syncState";

const label = ({ type, name }: RemoteDeletion) => `${type} "${name}"`;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function remoteDeletionMessage(deletions: RemoteDeletion[]): string {
  const names = (list: RemoteDeletion[]) => list.map((deletion) => `"${deletion.name}"`).join(", ");
  const viewOnly = deletions.filter((deletion) => deletion.reason === "viewOnly");
  if (viewOnly.length) {
    const rest = deletions.filter((deletion) => deletion.reason !== "viewOnly");
    const notice = `You can now only view ${names(viewOnly)}. Your unsaved changes there were discarded.`;
    return rest.length ? `${notice} ${remoteDeletionMessage(rest)}` : notice;
  }
  const lost = deletions.filter((deletion) => deletion.reason === "access");
  if (lost.length) {
    const rest = deletions.filter((deletion) => deletion.reason !== "access");
    const unsaved = lost.some((deletion) => deletion.unsavedEdits)
      ? " Your recent edits weren't saved."
      : "";
    const unshared = `${capitalize(lost.length === 1 ? "project" : "projects")} ${names(lost)} ${lost.length === 1 ? "is" : "are"} no longer shared with you.${unsaved}`;
    return rest.length ? `${unshared} ${remoteDeletionMessage(rest)}` : unshared;
  }
  const removed = `${capitalize(deletions.map(label).join(", "))} ${deletions.length === 1 ? "was" : "were"} deleted in another tab or on another device.`;
  const edited = deletions.filter((deletion) => deletion.unsavedEdits);
  if (!edited.length) return removed;
  const target = deletions.length === 1 ? "it" : edited.map(label).join(", ");
  return `${removed} Your recent edits to ${target} weren't saved.`;
}

/**
 * Tells the user about projects, experiments and datasets removed because they were deleted
 * elsewhere, and leaves the page of an experiment or dataset that was open when it went.
 */
export default function RemoteDeletionNotices() {
  const store = useStore();
  const navigate = useNavigate();
  const params = useMatches({ select: (matches) => matches.at(-1)?.params });
  // The URL still points to the deleted item after the workspace has selected another one.
  const shown = useRef(params);
  useEffect(() => {
    shown.current = params;
  });

  useEffect(() => {
    const show = () => {
      const pending = store.get(remoteDeletionsAtom);
      if (!pending.length) return;
      store.set(remoteDeletionsAtom, []);
      notifications.show({
        title: pending.every((deletion) => deletion.reason === "viewOnly")
          ? "View only"
          : pending.every((deletion) => deletion.reason === "access")
            ? "No longer shared"
            : "Deleted",
        message: remoteDeletionMessage(pending),
        color: "yellow",
        autoClose: 8000,
      });
      const view = shown.current;
      if (!view || !("projectId" in view)) return;
      const lostPage = pending.some(
        (deletion) =>
          deletion.projectId === view.projectId &&
          deletion.id !== undefined &&
          ((deletion.type === "experiment" &&
            "experimentId" in view &&
            deletion.id === view.experimentId) ||
            (deletion.type === "dataset" && "datasetId" in view && deletion.id === view.datasetId)),
      );
      const lostProject = pending.some(
        (deletion) =>
          deletion.type === "project" &&
          deletion.reason !== "viewOnly" &&
          deletion.projectId === view.projectId,
      );
      if (lostProject) void navigate({ to: "/projects" });
      else if (lostPage) {
        void navigate({ to: "/projects/$projectId", params: { projectId: view.projectId } });
      }
    };
    show();
    return store.sub(remoteDeletionsAtom, show);
  }, [store, navigate]);
  return null;
}
