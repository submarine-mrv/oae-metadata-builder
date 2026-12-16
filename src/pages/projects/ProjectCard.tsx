import {
  ActionIcon,
  Badge,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { IconTrash, IconUsers, IconWorld } from "@tabler/icons-react";
import type { ProjectSummary } from "@/state/atoms";
import { formatRelativeTime } from "@/utils/relativeTime";
import { isProjectOwner, useProjectAccess } from "@/workspace/useProjectAccess";
import classes from "./ProjectCard.module.css";

interface ProjectCardProps {
  project: ProjectSummary;
  published?: boolean;
  publicationUnknown?: boolean;
  onOpen: () => void;
  onDelete: () => void;
}

export default function ProjectCard({
  project,
  published = false,
  publicationUnknown = false,
  onOpen,
  onDelete,
}: ProjectCardProps) {
  const access = useProjectAccess(project.id);
  const owner = isProjectOwner(access);
  const sharedWith = owner ? (access?.memberCount ?? 0) : 0;
  const sharedLabel = `Shared with ${sharedWith} ${sharedWith === 1 ? "person" : "people"}`;
  return (
    <Card
      withBorder
      padding="md"
      radius="md"
      style={{
        position: "relative",
        cursor: "pointer",
        borderColor: project.isActive ? "var(--mantine-color-coral-4)" : undefined,
        borderWidth: project.isActive ? 2 : 1,
      }}
    >
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <UnstyledButton
            className={classes.open}
            onClick={onOpen}
            aria-label={`Open ${project.name}`}
          >
            <Text component="span" fw={600} truncate style={{ display: "block" }}>
              {project.name}
            </Text>
          </UnstyledButton>
          <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
            {project.isActive && (
              <Badge size="xs" variant="light" color="coral">
                Active
              </Badge>
            )}
            {owner && (
              <Tooltip
                label={
                  published
                    ? "Unpublish this project before deleting it."
                    : publicationUnknown
                      ? "Check publication status before deleting this project."
                      : "Delete project"
                }
              >
                <span className="relative z-[1] inline-flex">
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={`Delete ${project.name}`}
                    disabled={published || publicationUnknown}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete();
                    }}
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                </span>
              </Tooltip>
            )}
          </Group>
        </Group>
        <Text size="xs" c="dimmed">
          {project.experimentCount} experiment{project.experimentCount === 1 ? "" : "s"} ·{" "}
          {project.datasetCount} dataset{project.datasetCount === 1 ? "" : "s"}
        </Text>
        {/* Status icons sit at the card's bottom right, level with the last line. */}
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text size="xs" c="dimmed">
            Edited {formatRelativeTime(project.updatedAt)}
          </Text>
          {/* Raised above the open button for tooltips, so it opens the project itself. */}
          <Group gap={8} wrap="nowrap" c="dimmed" className="relative z-[1]" onClick={onOpen}>
            {published && (
              <Tooltip label="Published">
                <span className="inline-flex" role="img" aria-label="Published">
                  <IconWorld size={14} />
                </span>
              </Tooltip>
            )}
            {sharedWith > 0 && (
              <Tooltip label={sharedLabel}>
                <span
                  className="inline-flex items-center gap-1"
                  role="img"
                  aria-label={sharedLabel}
                >
                  <IconUsers size={14} />
                  <Text component="span" size="xs">
                    {sharedWith}
                  </Text>
                </span>
              </Tooltip>
            )}
          </Group>
        </Group>
        {access && !owner && (
          <Text size="xs" c="dimmed" truncate>
            Shared by {access.ownerEmail}
            {access.role === "viewer" ? " · View only" : ""}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
