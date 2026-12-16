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
import { buildProjectPublicationPayload } from "./publicationPayload";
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
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [review, setReview] = useState<ProjectRecord | null>(null);
  const [mode, setMode] = useState<"publish" | "unpublish">("publish");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const request = useRef(0);
  /**
   * Compare the complete exported draft with the published snapshot, version
   * fields included, so a new schema or builder version alone enables "Publish
   * Updates".
   * TODO: Revisit version handling:
   * https://github.com/submarine-mrv/oae-data-commons/issues/231
   */
  const matchesPublication = (record: ProjectRecord) =>
    status?.published &&
    equalData(
      buildMetadataDocument(
        record.state.projectData,
        record.state.experiments,
        record.state.datasets,
      ),
      status.document,
    );
  const unchanged = project !== null && matchesPublication(project);
  const reviewUnchanged = review !== null && matchesPublication(review);

  useEffect(() => {
    onPublishedChange?.(loading || statusError ? null : (status?.published ?? false));
    onStatusChange?.(loading || statusError ? null : status);
  }, [loading, statusError, status, onPublishedChange, onStatusChange]);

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
        if (mounted.current && revision === request.current) setLoading(false);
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
      buildProjectPublicationPayload(review);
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
        const next = await client.publish(sourceProjectId, buildProjectPublicationPayload(review));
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
  const buttonState: PublishButtonState = loading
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
            {status?.published && (
              <Text size="sm">
                Currently published as {status.projectId}. Draft edits do not change this
                publication until you publish again.
              </Text>
            )}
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
                <Text>
                  This publishes the whole project, with its {plural(experimentCount, "experiment")}{" "}
                  and {plural(datasetCount, "dataset")}, to the Data Commons at{" "}
                  <Anchor href="https://oaedata.org" target="_blank" rel="noopener noreferrer">
                    oaedata.org
                  </Anchor>
                  .
                </Text>
                <Alert color="hadal.9" title="This metadata will be public">
                  Anyone can read and download it without signing in, including names, emails,
                  identifiers and access links. It replaces the version published before.
                </Alert>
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
              <Alert color="hadal.9" title="Unpublish this project?">
                This hides the entire project from new Data Commons reads. Your draft and saved
                metadata remain intact. Previously downloaded copies cannot be recalled.
              </Alert>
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
                  ? "Confirm unpublish"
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
