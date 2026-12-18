import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Radio,
  Stack,
  Text,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useAtomValue, useStore } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { JsonDiffViewer } from "@/components/JsonDiffViewer";
import { workspaceAtom } from "@/state/atoms";
import { type DiffSide, isScalar } from "@/utils/jsonDiff";
import { type ConflictPreference, equalData, type SyncConflict } from "../merge";
import {
  type ConflictChoices,
  ProjectConflictChangedError,
  projectSyncActionsAtom,
} from "../syncState";
import { projectDisplayName } from "../types";

type TextValueProps = { side: DiffSide; heading: string; tone: "local" | "cloud" };

function TextValue({ side, heading, tone }: TextValueProps) {
  return (
    <Paper
      withBorder
      p="sm"
      bg={tone === "local" ? "progressBlue.0" : "coral.0"}
      className="min-w-0"
    >
      <Text size="xs" fw={600} c={tone === "local" ? "progressBlue" : "coral"}>
        {heading}
      </Text>
      {!side.present ? (
        <Text size="sm" fs="italic" c="dimmed">
          Not set
        </Text>
      ) : side.value === "" ? (
        <Text size="sm" fs="italic" c="dimmed">
          Empty
        </Text>
      ) : (
        <Text size="sm" className="whitespace-pre-wrap break-words">
          {typeof side.value === "string" ? side.value : JSON.stringify(side.value)}
        </Text>
      )}
    </Paper>
  );
}

type ConflictCardProps = { conflict: SyncConflict; groupLabel: string };

const isCloudProjectMissing = (conflict: SyncConflict) =>
  conflict.scope === "project" && !conflict.remote.present;

function ConflictCard({ conflict, groupLabel }: ConflictCardProps) {
  const plainText = isScalar(conflict.local) && isScalar(conflict.remote);
  const name = `${groupLabel}: ${conflict.label}`;
  return (
    <section aria-label={name} className="min-w-0">
      <Stack gap="md">
        <div>
          <Text size="xs" c="dimmed" className="break-words">
            {groupLabel}
          </Text>
          <Text fw={600} className="break-words">
            {conflict.label}
          </Text>
        </div>
        {isCloudProjectMissing(conflict) ? (
          <Alert color="red" title="Project no longer available in the cloud">
            Choosing “Use their version” and applying your choices will remove this project from
            this device and discard your unsaved changes.
          </Alert>
        ) : conflict.scope !== "field" ? (
          <Text size="sm" c="dimmed">
            Choosing a version replaces this whole {conflict.kind}.
          </Text>
        ) : null}
        {plainText ? (
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <TextValue side={conflict.local} heading="Your version" tone="local" />
            <TextValue side={conflict.remote} heading="Their version" tone="cloud" />
          </div>
        ) : (
          <JsonDiffViewer
            left={conflict.local}
            right={conflict.remote}
            leftLabel="Your version"
            rightLabel="Their version"
          />
        )}
      </Stack>
    </section>
  );
}

type ConflictGroup = { key: string; label: string; entityId?: string; conflicts: SyncConflict[] };

function groupConflicts(conflicts: SyncConflict[]): ConflictGroup[] {
  const groups = new Map<string, ConflictGroup>();
  const labelCounts = new Map<string, number>();
  for (const conflict of conflicts) {
    const key = JSON.stringify([conflict.kind, conflict.entityId]);
    const group = groups.get(key);
    if (group) {
      group.conflicts.push(conflict);
    } else {
      groups.set(key, {
        key,
        label: conflict.group,
        entityId: conflict.entityId,
        conflicts: [conflict],
      });
      labelCounts.set(conflict.group, (labelCounts.get(conflict.group) ?? 0) + 1);
    }
  }
  return [...groups.values()].map((group) => {
    const duplicate = (labelCounts.get(group.label) ?? 0) > 1;
    return duplicate && group.entityId
      ? { ...group, label: `${group.label} (ID: ${group.entityId})` }
      : group;
  });
}

type BulkChoicesProps = {
  busy: boolean;
  onChoose(choice: ConflictPreference): void;
};

function BulkChoices({ busy, onChoose }: BulkChoicesProps) {
  return (
    <Group gap="xs">
      <Button
        size="xs"
        variant="light"
        color="progressBlue"
        disabled={busy}
        onClick={() => onChoose("local")}
      >
        Yours for all
      </Button>
      <Button
        size="xs"
        variant="light"
        color="coral"
        disabled={busy}
        onClick={() => onChoose("remote")}
      >
        Theirs for all
      </Button>
    </Group>
  );
}

type FieldNavigatorProps = {
  groups: ConflictGroup[];
  activeKey: string | undefined;
  choices: ConflictChoices;
  busy: boolean;
  onSelect(key: string): void;
  onChooseAll(choice: ConflictPreference): void;
};

/** Bulk choices above the conflicting fields, grouped under their project, experiment or dataset. */
function FieldNavigator({
  groups,
  activeKey,
  choices,
  busy,
  onSelect,
  onChooseAll,
}: FieldNavigatorProps) {
  return (
    <div className="min-h-0 overflow-y-auto border-r border-twilight bg-shell px-3 py-4">
      <div className="mb-4 px-1">
        <BulkChoices busy={busy} onChoose={onChooseAll} />
      </div>
      <nav aria-label="Conflicting fields">
        <Stack gap="lg">
          {groups.map(({ key, label, conflicts }) => (
            <section key={key} aria-label={label}>
              <Text size="xs" fw={600} c="dimmed" px="sm" mb={6} className="break-words">
                {label}
              </Text>
              <Stack gap={4}>
                {conflicts.map((conflict) => {
                  const selected = activeKey === conflict.key;
                  const chosen = Boolean(choices[conflict.key]);
                  return (
                    <button
                      key={conflict.key}
                      type="button"
                      aria-current={selected ? "true" : undefined}
                      disabled={busy}
                      onClick={() => onSelect(conflict.key)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
                        selected
                          ? "border-twilight bg-white shadow-sm"
                          : "border-transparent hover:bg-white"
                      }`}
                    >
                      <Text size="sm" fw={selected ? 600 : 500} className="min-w-0 break-words">
                        {conflict.label}
                      </Text>
                      <span
                        aria-hidden="true"
                        className="grid size-4 shrink-0 place-items-center rounded-sm border border-midnight text-abyssal"
                      >
                        {chosen && <IconCheck size={12} />}
                      </span>
                      <span className="sr-only">{chosen ? "Choice made" : "No choice yet"}</span>
                    </button>
                  );
                })}
              </Stack>
            </section>
          ))}
        </Stack>
      </nav>
    </div>
  );
}

type ProjectConflictResolutionProps = {
  projectId: string;
  message: string;
  onClose(): void;
};

/** Lets the user settle each clashing field with this tab's value or the newer one. */
export default function ProjectConflictResolution({
  projectId,
  message,
  onClose,
}: ProjectConflictResolutionProps) {
  const store = useStore();
  const isMobile = useMediaQuery("(max-width: 48em)");
  const [conflicts, setConflicts] = useState<SyncConflict[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choices, setChoices] = useState<ConflictChoices>({});
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useAtomValue(workspaceAtom).projects.find((record) => record.id === projectId);

  const load = useCallback(async () => {
    const sync = store.get(projectSyncActionsAtom);
    if (!sync) return;
    setLoadError(null);
    setConflicts(null);
    try {
      const next = await sync.previewProjectConflict(projectId);
      setConflicts(next);
      setActiveKey((current) =>
        next.some((conflict) => conflict.key === current) ? current : (next[0]?.key ?? null),
      );
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Could not load the changes.");
    }
  }, [store, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolved = conflicts?.filter((conflict) => choices[conflict.key]).length ?? 0;
  const complete = conflicts !== null && resolved === conflicts.length;
  const groups = useMemo(() => groupConflicts(conflicts ?? []), [conflicts]);
  const fields = useMemo(
    () =>
      groups.flatMap(({ conflicts, label }) =>
        conflicts.map((conflict) => ({ conflict, groupLabel: label })),
      ),
    [groups],
  );
  const activeIndex = Math.max(
    0,
    fields.findIndex(({ conflict }) => conflict.key === activeKey),
  );
  const activeField = fields[activeIndex];
  const wholeProject = conflicts?.find((conflict) => conflict.scope === "project");
  // Sync saves every project, so the conflict may not be in the one on screen.
  const projectLabel = project ? `"${projectDisplayName(project.state)}"` : "this project";

  const chooseAll = (choice: ConflictPreference) =>
    setChoices(Object.fromEntries((conflicts ?? []).map((conflict) => [conflict.key, choice])));

  const moveTo = (direction: -1 | 1) => {
    const target = fields[activeIndex + direction];
    if (target) setActiveKey(target.conflict.key);
  };

  const apply = async () => {
    const sync = store.get(projectSyncActionsAtom);
    if (!sync || busy || !conflicts || !complete) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sync.resolveProjectConflict(projectId, choices, conflicts);
      onClose();
      if (
        wholeProject &&
        isCloudProjectMissing(wholeProject) &&
        choices[wholeProject.key] === "remote"
      )
        return;
      notifications.show({
        title: "Choices saved",
        message: wholeProject
          ? "The version you chose was kept."
          : "Everything else either of you changed was kept.",
        color: "green",
      });
    } catch (cause) {
      if (cause instanceof ProjectConflictChangedError) {
        const kept = Object.fromEntries(
          cause.conflicts.flatMap((next) => {
            const before = conflicts.find((conflict) => conflict.key === next.key);
            const choice = choices[next.key];
            return before && choice && equalData(before, next) ? [[next.key, choice]] : [];
          }),
        );
        setConflicts(cause.conflicts);
        setActiveKey((current) =>
          cause.conflicts.some((conflict) => conflict.key === current)
            ? current
            : (cause.conflicts[0]?.key ?? null),
        );
        setChoices(kept);
        setNotice(cause.message);
      } else {
        setError(cause instanceof Error ? cause.message : "Could not resolve the conflict.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened
      fullScreen={isMobile}
      size="min(96vw, 1440px)"
      onClose={onClose}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      withCloseButton={!busy}
      title="Someone else changed this project"
      styles={{
        content: {
          display: "flex",
          flexDirection: "column",
          maxHeight: isMobile ? "100dvh" : "calc(100dvh - 2rem)",
        },
        body: { display: "flex", flex: 1, minHeight: 0, overflow: "hidden" },
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-twilight px-3 pb-3 sm:px-5">
          <Text size="sm" c="dimmed">
            {wholeProject
              ? `Another person saved changes to ${projectLabel}. Choose which version to keep.`
              : `Another person saved changes to the same items you were editing in ${projectLabel}. Choose which version to keep for each one.`}
          </Text>
          {fields.length > 1 && isMobile && (
            <div className="mt-3">
              <BulkChoices busy={busy} onChoose={chooseAll} />
            </div>
          )}
        </div>

        {loadError ? (
          <Alert color="red" title="Could not load the changes" m="md">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{loadError}</Text>
              <Text size="sm" c="dimmed">
                {message}
              </Text>
              <Button size="xs" variant="light" onClick={() => void load()}>
                Try again
              </Button>
            </Stack>
          </Alert>
        ) : conflicts === null ? (
          <Group gap="xs" p="md">
            <Loader size="sm" />
            <Text size="sm">Loading the latest changes…</Text>
          </Group>
        ) : conflicts.length === 0 ? (
          <Text size="sm" p="md">
            Nothing needs a choice anymore. Apply to finish syncing.
          </Text>
        ) : (
          <div
            className={
              conflicts.length > 1 && !isMobile
                ? "grid min-h-0 flex-1 grid-cols-[17rem_minmax(0,1fr)]"
                : "flex min-h-0 flex-1 flex-col"
            }
          >
            {conflicts.length > 1 && !isMobile && (
              <FieldNavigator
                groups={groups}
                activeKey={activeField?.conflict.key}
                choices={choices}
                busy={busy}
                onSelect={setActiveKey}
                onChooseAll={chooseAll}
              />
            )}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {notice && (
                <Alert color="yellow" m="sm">
                  {notice}
                </Alert>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
                {fields.length > 1 && isMobile && (
                  <Text size="xs" fw={600} c="dimmed" mb="sm" aria-live="polite">
                    Field {activeIndex + 1} of {fields.length}
                  </Text>
                )}
                {activeField && (
                  <ConflictCard
                    key={activeField.conflict.key}
                    conflict={activeField.conflict}
                    groupLabel={activeField.groupLabel}
                  />
                )}
              </div>
              {activeField && (
                <div className="shrink-0 px-3 py-3 sm:px-5">
                  <Radio.Group
                    value={choices[activeField.conflict.key] ?? null}
                    onChange={(value) =>
                      setChoices((previous) => ({
                        ...previous,
                        [activeField.conflict.key]: value as ConflictPreference,
                      }))
                    }
                    label={`Version to keep for ${activeField.groupLabel}: ${activeField.conflict.label}`}
                    labelProps={{ className: "sr-only" }}
                  >
                    <Group gap="sm">
                      <Radio
                        value="local"
                        label="Keep your version"
                        disabled={busy}
                        color="progressBlue"
                      />
                      <Radio
                        value="remote"
                        label="Use their version"
                        disabled={busy}
                        color="coral"
                      />
                    </Group>
                  </Radio.Group>
                </div>
              )}
            </div>
          </div>
        )}

        {error && (
          <Alert color="red" mx="md" mb="sm">
            {error}
          </Alert>
        )}
        {conflicts !== null && (
          <Group
            role="group"
            aria-label="Conflict actions"
            justify="space-between"
            gap="xs"
            p="sm"
            className="shrink-0 border-t border-twilight sm:px-5"
          >
            <Text size="sm" aria-live="polite">
              {conflicts.length === 0
                ? "No choices needed"
                : `${resolved} of ${conflicts.length} chosen`}
            </Text>
            <Group gap={isMobile ? 4 : "xs"} wrap="nowrap" className="ml-auto">
              {fields.length > 1 && (
                <>
                  <ActionIcon
                    type="button"
                    size={36}
                    variant="subtle"
                    disabled={busy || activeIndex === 0}
                    onClick={() => moveTo(-1)}
                    aria-label="Previous field"
                  >
                    <IconChevronLeft size={18} aria-hidden="true" />
                  </ActionIcon>
                  <ActionIcon
                    type="button"
                    size={36}
                    variant="subtle"
                    disabled={busy || activeIndex === fields.length - 1}
                    onClick={() => moveTo(1)}
                    aria-label="Next field"
                  >
                    <IconChevronRight size={18} aria-hidden="true" />
                  </ActionIcon>
                </>
              )}
              <Button
                size={isMobile ? "compact-sm" : "sm"}
                variant="default"
                disabled={busy}
                onClick={onClose}
                className="min-h-9"
              >
                Cancel
              </Button>
              <Button
                size={isMobile ? "compact-sm" : "sm"}
                loading={busy}
                disabled={!complete || !project}
                onClick={() => void apply()}
                aria-label="Apply choices"
                className="min-h-9"
              >
                {isMobile ? "Apply" : "Apply choices"}
              </Button>
            </Group>
          </Group>
        )}
      </div>
    </Modal>
  );
}
