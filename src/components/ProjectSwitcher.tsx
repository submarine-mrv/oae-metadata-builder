import { Button, Group, Menu, Text } from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconFileImport,
  IconFolders,
  IconPlus,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import ImportFlow from "@/components/ImportFlow";
import { useImportFlow } from "@/hooks/useImportFlow";
import { hdrOpt } from "@/spike/hdrOpt";
import { createProjectAtom, switchProjectAtom } from "@/state/actions";
import { activeProjectIdAtom, projectMenuAtom, projectNameAtom } from "@/state/atoms";
import { useEntityNavigate } from "@/workspace/useEntityNavigate";
import { useProjectTransition } from "@/workspace/useProjectTransition";

/**
 * The active project after the brand name, as a breadcrumb: "OAE Metadata Builder / Kiel trial ▾".
 * Rendered whenever a project exists; Navigation leaves it out of an empty workspace.
 */
export default function ProjectSwitcher() {
  const projects = useAtomValue(projectMenuAtom);
  const activeProjectId = useAtomValue(activeProjectIdAtom);
  const createProject = useSetAtom(createProjectAtom);
  const switchProject = useSetAtom(switchProjectAtom);
  const navigate = useNavigate();
  const goTo = useEntityNavigate();
  const transition = useProjectTransition();
  const importFlow = useImportFlow();

  // Follows the Project Name as it's typed.
  const activeName = useAtomValue(projectNameAtom);

  const handleNew = () => {
    transition(() => {
      createProject();
      goTo("metadata");
    });
  };

  const handleSwitch = (id: string) => {
    transition(() => {
      if (id !== activeProjectId) switchProject(id);
      goTo("overview", { projectId: id });
    });
  };

  return (
    <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
      <Text c="dimmed" size="md" aria-hidden style={{ flexShrink: 0 }}>
        /
      </Text>
      <Menu shadow="md" width={320} position="bottom-start">
        {/* Mantine puts aria-expanded and focus return on the Target's direct child. */}
        <Menu.Target>
          <Button
            variant="subtle"
            color="hadal"
            size="compact-md"
            // Tabler's chevron has ~3.5px of built-in whitespace on its right.
            pl={9}
            pr={6}
            rightSection={<IconChevronDown size={14} />}
            aria-label={activeProjectId ? `Current project: ${activeName}` : "All projects"}
          >
            {/* Ellipsis needs a block box; the button label itself is a flex row. */}
            <Text
              component="span"
              size="sm"
              fw={500}
              truncate
              style={{ display: "block", maxWidth: 200 }}
            >
              {activeProjectId ? activeName : "All projects"}
            </Text>
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Projects</Menu.Label>
          {projects.map((project) => (
            <Menu.Item
              key={project.id}
              onClick={() => handleSwitch(project.id)}
              aria-current={project.isActive ? "true" : undefined}
              styles={{ itemLabel: { minWidth: 0 } }}
              leftSection={
                project.isActive ? (
                  <IconCheck size={16} />
                ) : (
                  <span style={{ display: "inline-block", width: 16 }} />
                )
              }
            >
              <Text size="sm" truncate>
                {project.id === activeProjectId ? activeName : project.name}
              </Text>
            </Menu.Item>
          ))}
          <Menu.Divider />
          <Menu.Item leftSection={<IconPlus size={16} />} onClick={handleNew}>
            New project
          </Menu.Item>
          {(hdrOpt === "B" || hdrOpt === "C") && (
            <Menu.Item
              leftSection={<IconFileImport size={16} />}
              onClick={importFlow.openFilePicker}
            >
              Import from file…
            </Menu.Item>
          )}
          <Menu.Item
            leftSection={<IconFolders size={16} />}
            onClick={() => transition(() => navigate({ to: "/projects" }))}
          >
            All projects…
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <ImportFlow flow={importFlow} />
    </Group>
  );
}
