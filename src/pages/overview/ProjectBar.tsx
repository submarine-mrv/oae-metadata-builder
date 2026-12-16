import { Button, Group, Text, Title } from "@mantine/core";
import { IconDownload, IconFileImport, IconUsers } from "@tabler/icons-react";
import dayjs from "dayjs";
import { useCallback, useState } from "react";
import ImportFlow from "@/components/ImportFlow";
import { useImportFlow } from "@/hooks/useImportFlow";
import { requestExport } from "@/spike/exportRequest";
import { hdrOpt } from "@/spike/hdrOpt";
import ProjectPublicationControl from "@/workspace/ProjectPublicationControl";
import type { ProjectAccess } from "@/workspace/projectCloudSync";
import type { ProjectPublicationStatus } from "@/workspace/supabasePublicationClient";
import { isProjectOwner } from "@/workspace/useProjectAccess";

interface ProjectBarProps {
  name: string;
  /** The project_id field, not the record UUID. */
  projectId: string | undefined;
  access: ProjectAccess | undefined;
  signedIn: boolean;
  onShare(): void;
  onPublishedChange(published: boolean | null): void;
}

/** The overview's title row: project state on the left, whole-project actions on the right. */
export default function ProjectBar({
  name,
  projectId,
  access,
  signedIn,
  onShare,
  onPublishedChange,
}: ProjectBarProps) {
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const onStatusChange = useCallback((status: ProjectPublicationStatus | null) => {
    setPublishedAt(status?.published ? status.updatedAt : null);
  }, []);
  const owner = isProjectOwner(access);
  const importFlow = useImportFlow("merge");

  const meta = [projectId || "No project ID set"];
  if (publishedAt) meta.push(`Published ${dayjs(publishedAt).format("D MMM YYYY")}`);
  if (access && owner && access.memberCount > 0) meta.push(`Shared with ${access.memberCount}`);
  if (access && !owner) {
    meta.push(`Shared by ${access.ownerEmail}`);
    if (access.role === "viewer") meta.push("View only");
  }

  return (
    <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
      <div style={{ flex: "1 1 20rem", minWidth: 0 }}>
        <Title order={1} lineClamp={1}>
          {name}
        </Title>
        <Text size="sm" c="dimmed" truncate mt={4}>
          {meta.join(" · ")}
        </Text>
      </div>
      <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
        {(hdrOpt === "B" || hdrOpt === "C") && (
          <Button
            variant="default"
            leftSection={<IconFileImport size={16} />}
            onClick={importFlow.openFilePicker}
          >
            Import
          </Button>
        )}
        {hdrOpt === "B" && (
          <Button
            variant="default"
            leftSection={<IconDownload size={16} />}
            onClick={() => requestExport({ page: "all" })}
          >
            Export
          </Button>
        )}
        {signedIn && access && (
          <Button variant="default" leftSection={<IconUsers size={16} />} onClick={onShare}>
            {owner ? "Share" : "Shared"}
          </Button>
        )}
        <ProjectPublicationControl
          onPublishedChange={onPublishedChange}
          onStatusChange={onStatusChange}
        />
      </Group>
      <ImportFlow flow={importFlow} />
    </Group>
  );
}
