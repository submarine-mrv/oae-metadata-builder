import { ActionIcon, Button, Stack, Text, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCloud, IconCloudCheck, IconCloudX } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { authEnabled, authProvider } from "@/auth/config";
import { useAuth } from "@/auth/useAuth";
import { projectSyncActionsAtom, projectSyncStatusAtom } from "../syncState";
import ProjectConflictResolution from "./ProjectConflictResolution";

export default function ProjectSyncIndicator() {
  const { user } = useAuth();
  const status = useAtomValue(projectSyncStatusAtom);
  const sync = useAtomValue(projectSyncActionsAtom);
  const [conflict, setConflict] = useState<{ projectId: string; message: string } | null>(null);
  const conflictProjectId = status.state === "error" ? status.projectId : undefined;
  const conflictMessage = status.state === "error" ? status.message : "";
  // The project whose conflict was last opened automatically. Edits retry the save and report
  // the conflict again, so only a successful save or a reset clears it.
  const autoOpened = useRef<string | undefined>(undefined);
  const settled = status.state === "synced" || status.state === "disabled";
  useEffect(() => {
    if (settled) autoOpened.current = undefined;
    if (!conflictProjectId) return;
    if (autoOpened.current === conflictProjectId) return;
    autoOpened.current = conflictProjectId;
    setConflict({ projectId: conflictProjectId, message: conflictMessage });
  }, [conflictProjectId, conflictMessage, settled]);
  if (!authEnabled || authProvider !== "supabase" || !user) return null;

  const failed = status.state === "error";
  const synced = status.state === "synced";
  const message = failed
    ? status.projectId
      ? "Someone else changed this project. Click to review."
      : status.message
    : synced
      ? "All changes saved."
      : "Saving… Keep this tab open until it finishes.";
  const Icon = failed ? IconCloudX : synced ? IconCloudCheck : IconCloud;

  return (
    <>
      <Tooltip label={message}>
        <ActionIcon
          aria-label={failed ? "Not saved" : synced ? "Saved" : "Saving"}
          color={failed ? "red" : synced ? "green" : "gray"}
          variant="subtle"
          size="lg"
          onClick={
            failed && status.projectId
              ? () =>
                  setConflict({ projectId: status.projectId as string, message: status.message })
              : failed
                ? () =>
                    notifications.show({
                      title: "Not saved",
                      message: status.noRetry ? (
                        message
                      ) : (
                        <Stack gap="xs">
                          <Text size="sm">{message}</Text>
                          <Button
                            size="xs"
                            variant="light"
                            onClick={() =>
                              void sync?.flush().catch((error: unknown) =>
                                notifications.show({
                                  title: "Not saved",
                                  message:
                                    error instanceof Error
                                      ? error.message
                                      : "Could not save this project.",
                                  color: "red",
                                }),
                              )
                            }
                          >
                            Retry save
                          </Button>
                        </Stack>
                      ),
                      color: "red",
                    })
                : undefined
          }
        >
          <Icon size={22} />
        </ActionIcon>
      </Tooltip>
      {conflict && (
        <ProjectConflictResolution
          projectId={conflict.projectId}
          message={conflict.message}
          onClose={() => setConflict(null)}
        />
      )}
    </>
  );
}
