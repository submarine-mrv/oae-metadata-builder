import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconChevronDown,
  IconCircleDashed,
  IconDatabase,
  IconFileText,
  IconFlask,
  IconFolder,
} from "@tabler/icons-react";
import type { MouseEvent, ReactNode } from "react";
import {
  branchKey,
  type ExportDialogState,
  type ExportRecordStatus,
} from "@/hooks/useDownloadModal";
import {
  branchState,
  type ExportBranch,
  type GroupState,
  lockCount,
  metadataIncluded,
  rootState,
} from "@/utils/exportTree";
import classes from "./DownloadModal.module.css";

type Indent = "line" | "branch" | "last" | "blank";

interface RowProps {
  label: string;
  /** Accessible name when it differs from the label. */
  ariaLabel?: string;
  icon: ReactNode;
  state: GroupState | "locked";
  group?: boolean;
  indents: Indent[];
  caret?: { expanded: boolean; onToggle(): void };
  onToggle?: () => void;
  extra?: ReactNode;
  italic?: boolean;
}

function Row({
  label,
  ariaLabel,
  icon,
  state,
  group,
  indents,
  caret,
  onToggle,
  extra,
  italic,
}: RowProps) {
  const locked = state === "locked";
  // The checkbox's own click already toggles; the rest of the row does it too.
  const onRowClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (locked || !onToggle || target.closest("input, button")) return;
    onToggle();
  };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the checkbox inside is the keyboard control
    // biome-ignore lint/a11y/noStaticElementInteractions: a larger click target for the checkbox
    <div
      className={`${classes.row} ${group ? classes.group : ""}`}
      data-export-row
      data-locked={locked || undefined}
      data-off={state === "none" || undefined}
      onClick={onRowClick}
    >
      {indents.map((kind, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed per depth
          key={index}
          className={`${classes.indent} ${
            kind === "line"
              ? classes.line
              : kind === "branch"
                ? classes.branch
                : kind === "last"
                  ? `${classes.branch} ${classes.last}`
                  : ""
          }`}
        />
      ))}
      <span className={classes.caret}>
        {caret && (
          <ActionIcon
            variant="subtle"
            color="gray"
            size="xs"
            aria-label={`Show ${label}`}
            aria-expanded={caret.expanded}
            onClick={caret.onToggle}
          >
            <IconChevronDown
              size={14}
              style={{ transform: caret.expanded ? undefined : "rotate(-90deg)" }}
            />
          </ActionIcon>
        )}
      </span>
      <Checkbox
        size="xs"
        aria-label={ariaLabel ?? label}
        checked={state === "all" || locked}
        indeterminate={state === "some"}
        disabled={locked}
        onChange={() => onToggle?.()}
      />
      <span className={classes.icon}>{icon}</span>
      {/* The browser's own tooltip shows a truncated name in full. */}
      <Text size="sm" className={classes.name} fs={italic ? "italic" : undefined} title={label}>
        {label}
      </Text>
      {extra}
    </div>
  );
}

/** Shown only for records with validation errors. */
function Status({ status }: { status: ExportRecordStatus }) {
  if (status.missingFields === 0) return null;
  return (
    <>
      <span className={classes.dot} />
      <Text size="xs" c="coral.6" style={{ whiteSpace: "nowrap" }}>
        {status.missingFields} validation error{status.missingFields === 1 ? "" : "s"}
      </Text>
    </>
  );
}

const Count = ({ branch }: { branch: ExportBranch }) => {
  const total = branch.datasets.length;
  if (!total) return null;
  return (
    <Badge
      variant="light"
      color="gray"
      size="sm"
      radius="sm"
      tt="none"
      fw={500}
      style={{ flex: "none" }}
    >
      {total} dataset{total === 1 ? "" : "s"}
    </Badge>
  );
};

function Branch({
  branch,
  last,
  dialog,
}: {
  branch: ExportBranch;
  last: boolean;
  dialog: ExportDialogState;
}) {
  const key = branchKey(branch);
  const expanded = !dialog.collapsed.has(key);
  const top: Indent = last ? "last" : "branch";
  const under: Indent = last ? "blank" : "line";
  const datasetRows = branch.datasets.map((dataset, index) => (
    <Row
      key={dataset.id}
      label={dialog.status(dataset.id).name}
      icon={<IconDatabase size={16} />}
      state={dialog.selection.datasetIds.includes(dataset.id) ? "all" : "none"}
      indents={[under, index === branch.datasets.length - 1 ? "last" : "branch"]}
      onToggle={() => dialog.toggleDataset(dataset.id)}
      extra={<Status status={dialog.status(dataset.id)} />}
    />
  ));

  if (branch.kind === "unlinked") {
    return (
      <>
        <Row
          label="No experiment"
          ariaLabel="Datasets with no experiment"
          italic
          group
          icon={<IconCircleDashed size={16} />}
          state={branchState(branch, dialog.selection)}
          indents={[top]}
          caret={{ expanded, onToggle: () => dialog.toggleCollapsed(key) }}
          onToggle={() => dialog.toggleBranch(branch)}
          extra={<Count branch={branch} />}
        />
        {expanded && datasetRows}
      </>
    );
  }

  const { experiment } = branch;
  const locks = lockCount(branch, dialog.selection);
  return (
    <>
      <Row
        label={experiment.name}
        group
        icon={<IconFlask size={16} />}
        state={branchState(branch, dialog.selection)}
        indents={[top]}
        caret={{ expanded, onToggle: () => dialog.toggleCollapsed(key) }}
        onToggle={() => dialog.toggleBranch(branch)}
        extra={
          <>
            {/* The metadata row carries this when open. */}
            {!expanded && <Status status={dialog.status(experiment.id)} />}
            <Count branch={branch} />
          </>
        }
      />
      {expanded && (
        <>
          <Row
            label="Experiment metadata"
            ariaLabel={`${experiment.name} metadata`}
            icon={<IconFileText size={16} />}
            state={
              locks > 0 ? "locked" : metadataIncluded(branch, dialog.selection) ? "all" : "none"
            }
            indents={[under, branch.datasets.length ? "branch" : "last"]}
            onToggle={() => dialog.toggleExperimentMetadata(branch)}
            extra={<Status status={dialog.status(experiment.id)} />}
          />
          {datasetRows}
        </>
      )}
    </>
  );
}

/** Export dialog: the project as a tree of experiments and their datasets. */
export default function DownloadModal({
  opened,
  onClose,
  dialog,
}: {
  opened: boolean;
  onClose: () => void;
  dialog: ExportDialogState;
}) {
  const { tree } = dialog;
  return (
    <Modal opened={opened} onClose={onClose} title="Export metadata" centered size={600}>
      <Text size="sm" c="dimmed" mb="sm">
        When exporting metadata for upload alongside submission to a data repository, the metadata
        file should only include the datasets relevant to that submission. Select the datasets that
        will sit under that DOI so the metadata matches what's published.
      </Text>
      {/* The tree scrolls on its own so the footer stays in view on large projects. */}
      <ScrollArea.Autosize
        mah="60vh"
        type="auto"
        scrollbars="y"
        classNames={{ content: classes.content }}
        data-export-tree
      >
        <Stack gap={0}>
          <Row
            label={dialog.projectName}
            group
            icon={<IconFolder size={16} />}
            state={rootState(tree, dialog.selection) === "all" ? "all" : "some"}
            indents={[]}
            onToggle={dialog.toggleRoot}
          />
          <Row
            label="Project metadata"
            icon={<IconFileText size={16} />}
            state="locked"
            indents={[tree.length ? "branch" : "last"]}
            extra={<Status status={dialog.project} />}
          />
          {tree.map((branch, index) => (
            <Branch
              key={branchKey(branch)}
              branch={branch}
              last={index === tree.length - 1}
              dialog={dialog}
            />
          ))}
        </Stack>
      </ScrollArea.Autosize>
      {dialog.incomplete > 0 && (
        <Alert
          icon={<IconAlertTriangle size={18} />}
          color="yellow"
          variant="light"
          py="sm"
          mt="md"
        >
          <Text size="sm" c="dark.6">
            Some records have validation errors. You can still download them as a draft.
          </Text>
        </Alert>
      )}
      <Group
        justify="space-between"
        mt="md"
        pt="sm"
        style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
      >
        <Text size="sm" c="dimmed">
          {dialog.footer}
        </Text>
        <Group gap="xs">
          <Button variant="subtle" color="gray" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={dialog.handleDownload}>Download JSON</Button>
        </Group>
      </Group>
    </Modal>
  );
}
