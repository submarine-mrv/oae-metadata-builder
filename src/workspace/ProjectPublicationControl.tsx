import { Alert, Anchor, Button, Group, Modal, Stack, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAtomValue, useStore } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { authEnabled, authProvider } from "@/auth/config";
import { useAuth } from "@/auth/useAuth";
import { activeProjectAtom } from "@/state/atoms";
import { buildMetadataDocument } from "@/utils/exportImport";
import { equalData } from "./merge";
import PublishSplitButton, { type PublishButtonState } from "./PublishSplitButton";
import { publicationBlockers } from "./publicationBlockers";
import { validateProjectForPublication } from "./publicationValidation";
import type {
  createPublicationClient,
  ProjectPublicationStatus,
} from "./supabasePublicationClient";
import { projectSyncActionsAtom } from "./syncState";
import type { ProjectRecord } from "./types";
import { useEntityNavigate } from "./useEntityNavigate";
import { useProjectAccess } from "./useProjectAccess";

type PublicationClient = ReturnType<typeof createPublicationClient>;

export default function ProjectPublicationControl({
  onPublishedChange,
  onStatusChange,
}: {
  onPublishedChange?: (published: boolean | null) => void;
  onStatusChange?: (status: ProjectPublicationStatus | null) => void;
}) {
  const { user, isAuthenticated } = useAuth();
  const project = useAtomValue(activeProjectAtom);
  const access = useProjectAccess(project?.id ?? null);
  if (
    !authEnabled ||
    authProvider !== "supabase" ||
    !isAuthenticated ||
    !user ||
    !project ||
    access?.role !== "owner"
  ) {
    return null;
  }
  return (
    <PublicationControl
      key={`${user.id}:${project.id}`}
      ownerId={user.id}
      sourceProjectId={project.id}
      onPublishedChange={onPublishedChange}
      onStatusChange={onStatusChange}
    />
  );
}

function PublicationControl({
  ownerId,
  sourceProjectId,
  onPublishedChange,
  onStatusChange,
}: {
  ownerId: string;
  sourceProjectId: string;
  onPublishedChange?: (published: boolean | null) => void;
  onStatusChange?: (status: ProjectPublicationStatus | null) => void;
}) {
  const store = useStore();
  const goTo = useEntityNavigate();
  const project = useAtomValue(activeProjectAtom);
  const [client, setClient] = useState<PublicationClient | null>(null);
  const [status, setStatus] = useState<ProjectPublicationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  // False until the first check finishes. A recheck keeps showing what is already known.
  const [checked, setChecked] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [review, setReview] = useState<ProjectRecord | null>(null);
  const [mode, setMode] = useState<"publish" | "unpublish">("publish");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const request = useRef(0);
  const matchesPublication = (record: ProjectRecord) => {
    if (!status?.published) return false;
    const current = buildMetadataDocument(
      record.state.projectData,
      record.state.experiments,
      record.state.datasets,
    );
    return equalData(
      {
        schema_version: current.schema_version,
        protocol_version: current.protocol_version,
        project: current.project,
        experiments: current.experiments,
        datasets: current.datasets,
      },
      {
        schema_version: status.document.schema_version,
        protocol_version: status.document.protocol_version,
        project: status.document.project,
        experiments: status.document.experiments,
        datasets: status.document.datasets,
      },
    );
  };
  const unchanged = project !== null && matchesPublication(project);
  const reviewUnchanged = review !== null && matchesPublication(review);

  useEffect(() => {
    const known = checked && !statusError;
    onPublishedChange?.(known ? (status?.published ?? false) : null);
    onStatusChange?.(known ? status : null);
  }, [checked, statusError, status, onPublishedChange, onStatusChange]);

  const loadStatus = useCallback(
    async (target: PublicationClient) => {
      const revision = ++request.current;
      setLoading(true);
      setStatusError(null);
      try {
        const next = await target.status(sourceProjectId);
        if (mounted.current && revision === request.current) setStatus(next);
      } catch (error) {
        if (mounted.current && revision === request.current) {
          setStatusError(error instanceof Error ? error.message : "Could not check publication.");
        }
      } finally {
        if (mounted.current && revision === request.current) {
          setLoading(false);
          setChecked(true);
        }
      }
    },
    [sourceProjectId],
  );

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void import("./supabasePublicationClient")
      .then(({ createPublicationClient }) => {
        if (cancelled) return;
        const target = createPublicationClient(ownerId);
        setClient(target);
        void loadStatus(target);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setStatusError(error instanceof Error ? error.message : "Could not load publication.");
          setLoading(false);
          setChecked(true);
        }
      });
    return () => {
      cancelled = true;
      mounted.current = false;
      request.current++;
    };
  }, [ownerId, loadStatus]);

  const open = (nextMode: "publish" | "unpublish") => {
    setReview(store.get(activeProjectAtom));
    setMode(nextMode);
    setActionError(null);
    if (client) void loadStatus(client);
  };

  let validationError: string | null = null;
  if (review && mode === "publish") {
    try {
      validateProjectForPublication(review);
    } catch (error) {
      validationError = error instanceof Error ? error.message : "Project validation failed.";
    }
  }

  const submit = async () => {
    if (!client || !review || loading || statusError || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      if (mode === "publish") {
        if (reviewUnchanged) throw new Error("There are no unpublished changes.");
        const sync = store.get(projectSyncActionsAtom);
        if (!sync)
          throw new Error("Cloud project storage is not ready. Retry after it has loaded.");
        await sync.flush();
        const current = store.get(activeProjectAtom);
        if (
          !mounted.current ||
          current?.id !== sourceProjectId ||
          JSON.stringify(current.state) !== JSON.stringify(review.state)
        ) {
          throw new Error("The project changed. Close this dialog and review the latest version.");
        }
        // The server publishes its saved copy; the hash proves that is the copy reviewed here.
        const hash = sync.acknowledgedHash(sourceProjectId);
        if (!hash) throw new Error("The project hasn't finished saving. Retry in a moment.");
        const next = await client.publish(sourceProjectId, hash);
        if (!mounted.current) return;
        setStatus(next);
      } else {
        await client.unpublish(sourceProjectId);
        if (!mounted.current) return;
        setStatus((previous) => (previous ? { ...previous, published: false } : null));
      }
      notifications.show({
        title: mode === "publish" ? "Project published" : "Project unpublished",
        message:
          mode === "publish"
            ? "The complete project is public in Data Commons after refresh. Later edits stay private until you publish again."
            : "The project is hidden from new Data Commons reads. Your private draft is unchanged.",
        color: "green",
      });
      setReview(null);
    } catch (error) {
      if (mounted.current) {
        setActionError(
          error instanceof Error ? error.message : "Publication failed. Please retry.",
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const blockers = review && mode === "publish" ? publicationBlockers(review) : [];
  const buttonState: PublishButtonState = !checked
    ? "loading"
    : statusError
      ? "error"
      : !status?.published
        ? "unpublished"
        : unchanged
          ? "unchanged"
          : "changed";
  const experimentCount = review?.state.experiments.length ?? 0;
  const datasetCount = review?.state.datasets.length ?? 0;
  const oaedataLink = (
    <Anchor href="https://oaedata.org" target="_blank" rel="noopener noreferrer" size="sm">
      oaedata.org
    </Anchor>
  );
  const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const reviewPage = (blocker: (typeof blockers)[number]) => {
    setReview(null);
    if (blocker.kind === "project") goTo("metadata");
    else goTo(blocker.kind, { entityId: blocker.id });
  };

  return (
    <>
      <PublishSplitButton
        state={buttonState}
        onPublish={() => open("publish")}
        onUnpublish={() => open("unpublish")}
      />
      <Modal
        opened={review !== null}
        onClose={() => {
          if (!busy) setReview(null);
        }}
        closeOnClickOutside={!busy}
        closeOnEscape={!busy}
        withCloseButton={!busy}
        title={
          mode === "unpublish"
            ? "Unpublish project"
            : status?.published
              ? "Publish updates"
              : "Publish project"
        }
        centered
        size="lg"
      >
        {review && (
          <Stack>
            {statusError && (
              <Alert color="red" title="Publication status unavailable">
                <Text size="sm">{statusError}</Text>
                <Button
                  mt="sm"
                  size="xs"
                  onClick={() => {
                    if (client) void loadStatus(client);
                  }}
                  disabled={!client || loading}
                >
                  Retry status
                </Button>
              </Alert>
            )}
            {mode === "publish" ? (
              <>
                <Text size="sm">
                  {status?.published
                    ? "This replaces the published version of the whole project, with its"
                    : "This publishes the whole project, with its"}{" "}
                  {plural(experimentCount, "experiment")} and {plural(datasetCount, "dataset")},{" "}
                  {status?.published ? "on" : "to"} {oaedataLink}.
                </Text>
                {blockers.length > 0 ? (
                  <Alert color="red" title="Fix these before publishing">
                    <Table withRowBorders={false} verticalSpacing={4} horizontalSpacing={0}>
                      <Table.Tbody>
                        {blockers.map((blocker) => (
                          <Table.Tr key={`${blocker.kind}:${blocker.id ?? ""}`}>
                            <Table.Td>
                              <Text size="sm" fw={500} truncate maw={260}>
                                {blocker.name}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Text size="sm" c="dimmed">
                                {blocker.errorCount === 1
                                  ? "1 field missing"
                                  : `${blocker.errorCount} fields missing`}
                              </Text>
                            </Table.Td>
                            <Table.Td ta="right">
                              <Button
                                size="compact-sm"
                                variant="subtle"
                                aria-label={`Review ${blocker.name}`}
                                onClick={() => reviewPage(blocker)}
                              >
                                Review
                              </Button>
                            </Table.Td>
                          </Table.Tr>
                        ))}
                      </Table.Tbody>
                    </Table>
                  </Alert>
                ) : (
                  validationError && (
                    <Alert color="red" title="Fix metadata before publishing">
                      <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                        {validationError}
                      </Text>
                    </Alert>
                  )
                )}
              </>
            ) : (
              <Text size="sm">
                This hides the project and all its experiments and datasets from {oaedataLink}. Your
                draft stays as it is.
              </Text>
            )}
            {actionError && (
              <Alert color="red" title="Publication not completed">
                {actionError}
              </Alert>
            )}
            <Group justify="space-between">
              <Button variant="subtle" disabled={busy} onClick={() => setReview(null)}>
                Cancel
              </Button>
              <Button
                color={mode === "unpublish" ? "red" : undefined}
                loading={busy}
                disabled={
                  !client ||
                  loading ||
                  !!statusError ||
                  !!validationError ||
                  (mode === "publish" && !!reviewUnchanged)
                }
                onClick={submit}
              >
                {mode === "unpublish"
                  ? "Unpublish"
                  : status?.published
                    ? "Update publication"
                    : "Publish project"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
