import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  Modal,
  Stack,
  Text,
} from "@mantine/core";
import { IconAlertTriangle, IconChevronDown, IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type { ExportItem, ExportSectionKey, ExportSectionState } from "@/hooks/useDownloadModal";

interface DownloadModalProps {
  opened: boolean;
  onClose: () => void;
  onDownload: () => void;
  title: string;
  sections: ExportSectionState[];
  /** Notes about the selection that don't block the export. */
  warnings: string[];
  onToggleItem: (section: ExportSectionKey, id: string) => void;
  onToggleSection: (section: ExportSectionKey) => void;
  /**
   * Callback when user clicks "View Errors" link.
   * The page should close the modal, trigger validation, and scroll to errors.
   */
  onViewErrors?: () => void;
  /**
   * Callback fired after modal exit transition completes.
   * Used to trigger validation after modal is fully closed.
   */
  onExitTransitionEnd?: () => void;
}

const missingLabel = (count: number) =>
  count === 1 ? "1 field missing" : `${count} fields missing`;

function sectionLabel(section: ExportSectionState) {
  if (section.key === "project") return section.label;
  const total = section.items.length;
  const chosen = section.items.filter((item) => item.selected).length;
  return chosen > 0 && chosen < total
    ? `${section.label} · ${chosen} of ${total}`
    : `${section.label} · ${total}`;
}

function ItemRow({ item, onToggle }: { item: ExportItem; onToggle: () => void }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm" pl="lg">
      <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
        <Checkbox
          size="sm"
          label={item.name}
          checked={item.selected}
          onChange={onToggle}
          styles={{ label: { overflowWrap: "anywhere" } }}
        />
        {item.context && (
          <Text size="xs" c="dimmed" truncate>
            {item.context}
          </Text>
        )}
      </Group>
      {item.missingFields > 0 && (
        <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
          {missingLabel(item.missingFields)}
        </Text>
      )}
    </Group>
  );
}

function Section({
  section,
  onToggleItem,
  onToggleSection,
}: {
  section: ExportSectionState;
  onToggleItem: (id: string) => void;
  onToggleSection: () => void;
}) {
  const chosen = section.items.filter((item) => item.selected);
  const partial = chosen.length > 0 && chosen.length < section.items.length;
  const listed = section.key !== "project";
  const [expanded, setExpanded] = useState(partial);
  // A new selection (the dialog reopened) sets the starting state again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the item set resets it
  useEffect(() => setExpanded(partial), [section.items.length]);
  const missing = chosen.reduce((sum, item) => sum + item.missingFields, 0);
  const disabled = Boolean(section.disabledReason);

  return (
    <Stack gap={6}>
      <Group justify="space-between" wrap="nowrap" data-testid={`export-section-${section.key}`}>
        <Group gap={4} wrap="nowrap">
          <Checkbox
            label={sectionLabel(section)}
            checked={chosen.length > 0 && !partial}
            indeterminate={partial}
            disabled={disabled}
            onChange={onToggleSection}
          />
          {listed && !disabled && (
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={`Show ${section.label.toLowerCase()}`}
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              <IconChevronDown
                size={14}
                style={{ transform: expanded ? "rotate(180deg)" : undefined }}
              />
            </ActionIcon>
          )}
        </Group>
        {disabled ? (
          <Badge color="gray" variant="light" size="sm">
            {section.disabledReason}
          </Badge>
        ) : (
          missing > 0 && (
            <Badge color="orange" variant="light" size="sm">
              {missingLabel(missing)}
            </Badge>
          )
        )}
      </Group>
      {listed && !disabled && (
        <Collapse in={expanded}>
          <Stack gap={6}>
            {section.items.map((item) => (
              <ItemRow key={item.id} item={item} onToggle={() => onToggleItem(item.id)} />
            ))}
          </Stack>
        </Collapse>
      )}
    </Stack>
  );
}

/** Export dialog: choose the project, experiments and datasets to download, with soft validation. */
export default function DownloadModal({
  opened,
  onClose,
  onDownload,
  title,
  sections,
  warnings,
  onToggleItem,
  onToggleSection,
  onViewErrors,
  onExitTransitionEnd,
}: DownloadModalProps) {
  const chosen = sections.flatMap((section) => section.items.filter((item) => item.selected));
  const hasWarnings = chosen.some((item) => item.missingFields > 0);
  const hasSelection = chosen.length > 0;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      onExitTransitionEnd={onExitTransitionEnd}
      title={title}
      centered
      size="lg"
    >
      <Stack gap="md">
        <Text>Choose what to include:</Text>
        <Stack gap="sm">
          {sections.map((section) => (
            <Section
              key={section.key}
              section={section}
              onToggleItem={(id) => onToggleItem(section.key, id)}
              onToggleSection={() => onToggleSection(section.key)}
            />
          ))}
        </Stack>
        {warnings.map((warning) => (
          <Group key={warning} gap={6} wrap="nowrap">
            <IconInfoCircle
              size={16}
              color="var(--mantine-color-dimmed)"
              style={{ flexShrink: 0 }}
            />
            <Text size="sm" c="dimmed">
              {warning}
            </Text>
          </Group>
        ))}
        {hasWarnings && (
          <Alert icon={<IconAlertTriangle size={18} />} color="yellow" variant="light" py="sm">
            <Text size="sm" c="dark.6">
              Some required fields are missing or incomplete. However, you can still download as a
              draft to save your work in progress.
            </Text>
          </Alert>
        )}

        <Group justify="flex-end" gap="sm" mt="md">
          <Button variant="default" onClick={onViewErrors || onClose}>
            Go Back
          </Button>
          <Button variant="filled" onClick={onDownload} disabled={!hasSelection}>
            {hasWarnings ? "Download Anyway" : "Download"}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
