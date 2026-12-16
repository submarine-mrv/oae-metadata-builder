import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Container,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  IconCircleCheck,
  IconCopy,
  IconDatabase,
  IconDownload,
  IconFlask,
  IconFolder,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import type React from "react";
import { useCallback, useState } from "react";
import { authEnabled, authProvider } from "@/auth/config";
import { useAuth } from "@/auth/useAuth";
import AppLayout from "@/components/AppLayout";
import DeleteProjectModal from "@/pages/projects/DeleteProjectModal";
import { requestExport } from "@/spike/exportRequest";
import { hdrOpt } from "@/spike/hdrOpt";
import {
  addDatasetAtom,
  addExperimentAtom,
  deleteDatasetAtom,
  deleteExperimentAtom,
  deleteProjectAtom,
  duplicateDatasetAtom,
  duplicateExperimentAtom,
} from "@/state/actions";
import {
  datasetsAtom,
  experimentsAtom,
  projectDataAtom,
  projectNameAtom,
  projectSummariesAtom,
} from "@/state/atoms";
import { linkedExperiment } from "@/utils/exportSelection";
import { formStatus } from "@/utils/formStatus";
import { validateDataset, validateExperiment, validateProject } from "@/utils/validation";
import { useEntityNavigate } from "@/workspace/useEntityNavigate";
import {
  isProjectOwner,
  isSharedProject,
  useActiveProjectAccess,
} from "@/workspace/useProjectAccess";
import { useProjectTransition } from "@/workspace/useProjectTransition";
import ProjectBar from "./ProjectBar";
import ShareProjectModal from "./ShareProjectModal";

export default function OverviewPage() {
  const projectData = useAtomValue(projectDataAtom);
  const experiments = useAtomValue(experimentsAtom);
  const datasets = useAtomValue(datasetsAtom);
  const projectName = useAtomValue(projectNameAtom);
  const activeSummary = useAtomValue(projectSummariesAtom).find((p) => p.isActive) ?? null;
  const addExperiment = useSetAtom(addExperimentAtom);
  const deleteExperiment = useSetAtom(deleteExperimentAtom);
  const duplicateExperiment = useSetAtom(duplicateExperimentAtom);
  const addDataset = useSetAtom(addDatasetAtom);
  const deleteDataset = useSetAtom(deleteDatasetAtom);
  const duplicateDataset = useSetAtom(duplicateDatasetAtom);
  const deleteProject = useSetAtom(deleteProjectAtom);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const access = useActiveProjectAccess();
  const { user } = useAuth();
  const canEdit = access?.role !== "viewer";
  const isOwner = isProjectOwner(access);
  const [sharing, setSharing] = useState(false);
  const navigate = useNavigate();
  const goTo = useEntityNavigate();
  const transition = useProjectTransition();
  const projectId = activeSummary?.id;
  const [publication, setPublication] = useState<{
    projectId: string | undefined;
    published: boolean | null;
  } | null>(null);
  const onPublishedChange = useCallback(
    (published: boolean | null) => setPublication({ projectId, published }),
    [projectId],
  );
  const published = publication?.projectId === projectId ? publication?.published : null;
  const deleteDisabledReason =
    published === true
      ? "Unpublish this project before deleting it."
      : authEnabled && authProvider === "supabase" && user && published == null
        ? "Check publication status before deleting this project."
        : null;

  const projectStatus = formStatus(projectData, validateProject);
  const projectCompletion = projectStatus.percentage;
  const datasetOptions = { hasExperiments: experiments.length > 0 };

  const handleDeleteProject = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmingDelete(true);
  };

  const confirmDeleteProject = () => {
    if (!activeSummary) return;
    transition(() => {
      deleteProject(activeSummary.id);
      setConfirmingDelete(false);
      void navigate({ to: "/projects" });
    }, activeSummary.id);
  };

  const handleCreateExperiment = () => {
    // Selects the new experiment.
    goTo("experiment", { entityId: addExperiment() });
  };

  const handleEditProject = () => {
    goTo("metadata");
  };

  const handleEditExperiment = (id: string) => {
    goTo("experiment", { entityId: id });
  };

  const handleDeleteExperiment = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to delete this experiment?")) {
      deleteExperiment(id);
    }
  };

  const handleDuplicateExperiment = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    duplicateExperiment(id);
  };

  const handleCreateDataset = () => {
    goTo("dataset", { entityId: addDataset() });
  };

  const handleEditDataset = (id: string) => {
    goTo("dataset", { entityId: id });
  };

  const handleDeleteDataset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to delete this dataset?")) {
      deleteDataset(id);
    }
  };

  const handleDuplicateDataset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    duplicateDataset(id);
  };

  const getLinkedExperiment = (dataset: (typeof datasets)[number]) =>
    linkedExperiment(dataset, experiments);

  const getCompletionColor = (percentage: number) => {
    if (percentage === 0) return "gray";
    if (percentage < 33) return "progressOrange.4";
    if (percentage < 100) return "progressBlue.4";
    return "progressGreen.4";
  };

  // Build list of uncreated entity types for compact card row
  const uncreatedEntities: Array<{
    key: string;
    icon: React.FC<{ size: number; style?: React.CSSProperties }>;
    label: string;
    onClick: () => void;
  }> = [];
  if (canEdit && experiments.length === 0)
    uncreatedEntities.push({
      key: "experiment",
      icon: IconFlask,
      label: "Experiment",
      onClick: handleCreateExperiment,
    });
  if (canEdit && datasets.length === 0)
    uncreatedEntities.push({
      key: "dataset",
      icon: IconDatabase,
      label: "Dataset",
      onClick: handleCreateDataset,
    });

  return (
    <AppLayout>
      <Container size="lg" py="xl">
        <Stack gap="xl">
          <ProjectBar
            name={projectName}
            projectId={projectData.project_id}
            access={access}
            signedIn={!!user}
            onShare={() => setSharing(true)}
            onPublishedChange={onPublishedChange}
          />

          <div>
            <Group justify="space-between" mb="md">
              <Title order={2}>Project Metadata</Title>
            </Group>

            <Card
              shadow="sm"
              padding="lg"
              radius="md"
              withBorder
              style={{ cursor: "pointer" }}
              onClick={handleEditProject}
            >
              <Stack gap="sm">
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Group gap="xs" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
                    <IconFolder size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ minWidth: 0 }}>
                      <Group gap={6} wrap="nowrap" align="center">
                        <Text fw={600}>{projectName}</Text>
                        {projectStatus.isValid && (
                          <IconCircleCheck
                            size={18}
                            color="var(--mantine-color-green-6)"
                            aria-label="Validation passed"
                            style={{ flexShrink: 0 }}
                          />
                        )}
                      </Group>
                      <Text
                        size="sm"
                        c="dimmed"
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {projectData.project_id || "No project ID set"}
                      </Text>
                      {isSharedProject(access) && access?.updatedByEmail && (
                        <Text size="sm" c="dimmed" truncate>
                          Last edited by{" "}
                          {access.updatedByEmail === user?.email.toLowerCase()
                            ? "you"
                            : access.updatedByEmail}
                        </Text>
                      )}
                    </div>
                  </Group>
                  <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                    {isOwner && (
                      <Tooltip label={deleteDisabledReason ?? "Delete project"}>
                        <span
                          className="inline-flex"
                          role="presentation"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Button
                            variant="subtle"
                            color="red"
                            size="xs"
                            style={{ flexShrink: 0 }}
                            onClick={handleDeleteProject}
                            aria-label="Delete project"
                            disabled={deleteDisabledReason !== null}
                          >
                            <IconTrash size={16} />
                          </Button>
                        </span>
                      </Tooltip>
                    )}
                  </Group>
                </Group>

                <Stack gap="xs">
                  <Group justify="space-between">
                    <Text size="xs">Progress</Text>
                    <Badge size="xs" color={getCompletionColor(projectCompletion)}>
                      {projectCompletion}%
                    </Badge>
                  </Group>
                  <Progress
                    value={projectCompletion}
                    size="md"
                    radius="md"
                    color={getCompletionColor(projectCompletion)}
                  />
                </Stack>
              </Stack>
            </Card>
          </div>

          {/* Experiments Section — only when experiments exist */}
          {experiments.length > 0 && (
            <div>
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={2}>Experiments</Title>
                  <Text size="sm" c="dimmed">
                    {experiments.length} experiment
                    {experiments.length !== 1 ? "s" : ""} created
                  </Text>
                </div>
                {canEdit && (
                  <Button leftSection={<IconPlus size={16} />} onClick={handleCreateExperiment}>
                    New Experiment
                  </Button>
                )}
              </Group>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                {experiments.map((experiment) => {
                  const status = formStatus(experiment.formData, validateExperiment);
                  const completion = status.percentage;
                  return (
                    <Card
                      key={experiment.id}
                      shadow="sm"
                      padding="lg"
                      radius="md"
                      withBorder
                      style={{ cursor: "pointer" }}
                      onClick={() => handleEditExperiment(experiment.id)}
                    >
                      <Stack gap="sm">
                        <Group justify="space-between" wrap="nowrap" align="flex-start">
                          <Group gap="xs" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
                            <IconFlask size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                            <Text
                              fw={600}
                              style={{
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                wordBreak: "break-word",
                              }}
                            >
                              {experiment.name}
                            </Text>
                            {status.isValid && (
                              <IconCircleCheck
                                size={18}
                                color="var(--mantine-color-green-6)"
                                aria-label="Validation passed"
                                style={{ flexShrink: 0, marginTop: 2 }}
                              />
                            )}
                          </Group>
                          {(canEdit || hdrOpt === "B") && (
                            <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
                              {hdrOpt === "B" && (
                                <Tooltip label="Export experiment" withArrow>
                                  <ActionIcon
                                    variant="subtle"
                                    color="gray"
                                    size="md"
                                    aria-label="Export experiment"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      requestExport({ page: "experiment", id: experiment.id });
                                    }}
                                  >
                                    <IconDownload size={16} />
                                  </ActionIcon>
                                </Tooltip>
                              )}
                              {canEdit && (
                                <>
                                  <Tooltip label="Duplicate experiment" withArrow>
                                    <ActionIcon
                                      variant="subtle"
                                      color="gray"
                                      size="md"
                                      aria-label="Duplicate experiment"
                                      onClick={(e) => handleDuplicateExperiment(experiment.id, e)}
                                    >
                                      <IconCopy size={16} />
                                    </ActionIcon>
                                  </Tooltip>
                                  <ActionIcon
                                    variant="subtle"
                                    color="red"
                                    size="md"
                                    title="Delete experiment"
                                    aria-label="Delete experiment"
                                    onClick={(e) => handleDeleteExperiment(experiment.id, e)}
                                  >
                                    <IconTrash size={16} />
                                  </ActionIcon>
                                </>
                              )}
                            </Group>
                          )}
                        </Group>

                        {experiment.formData.experiment_types &&
                          experiment.formData.experiment_types.length > 0 && (
                            <Group gap="xs">
                              {experiment.formData.experiment_types.map((t: string) => (
                                <Badge variant="light" size="sm" key={t}>
                                  {t
                                    .replace(/_/g, " ")
                                    .replace(/\b\w/g, (c: string) => c.toUpperCase())}
                                </Badge>
                              ))}
                            </Group>
                          )}

                        <Stack gap="xs">
                          <Group justify="space-between">
                            <Text size="xs">Progress</Text>
                            <Badge size="xs" color={getCompletionColor(completion)}>
                              {completion}%
                            </Badge>
                          </Group>
                          <Progress
                            value={completion}
                            size="md"
                            radius="md"
                            color={getCompletionColor(completion)}
                          />
                        </Stack>

                        <Text size="xs" c="dimmed">
                          Last updated: {new Date(experiment.updatedAt).toLocaleString()}
                        </Text>
                      </Stack>
                    </Card>
                  );
                })}
              </SimpleGrid>
            </div>
          )}

          {/* Datasets Section — only when datasets exist */}
          {datasets.length > 0 && (
            <div>
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={2}>Datasets</Title>
                  <Text size="sm" c="dimmed">
                    {datasets.length} dataset
                    {datasets.length !== 1 ? "s" : ""} created
                  </Text>
                </div>
                {canEdit && (
                  <Button leftSection={<IconPlus size={16} />} onClick={handleCreateDataset}>
                    New Dataset
                  </Button>
                )}
              </Group>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                {datasets.map((dataset) => {
                  const variableCount = (dataset.formData.variables?.length as number) || 0;
                  const linkedExperiment = getLinkedExperiment(dataset);
                  const status = formStatus(dataset.formData, (d) =>
                    validateDataset(d, datasetOptions),
                  );
                  const completion = status.percentage;
                  return (
                    <Card
                      key={dataset.id}
                      shadow="sm"
                      padding="lg"
                      radius="md"
                      withBorder
                      style={{ cursor: "pointer" }}
                      onClick={() => handleEditDataset(dataset.id)}
                    >
                      <Stack gap="sm">
                        <Group justify="space-between" wrap="nowrap" align="flex-start">
                          <Group gap="xs" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
                            <IconDatabase size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                            <Text
                              fw={600}
                              style={{
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                wordBreak: "break-word",
                              }}
                            >
                              {dataset.name}
                            </Text>
                            {status.isValid && (
                              <IconCircleCheck
                                size={18}
                                color="var(--mantine-color-green-6)"
                                aria-label="Validation passed"
                                style={{ flexShrink: 0, marginTop: 2 }}
                              />
                            )}
                          </Group>
                          {(canEdit || hdrOpt === "B") && (
                            <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
                              {hdrOpt === "B" && (
                                <Tooltip label="Export dataset" withArrow>
                                  <ActionIcon
                                    variant="subtle"
                                    color="gray"
                                    size="md"
                                    aria-label="Export dataset"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      requestExport({ page: "dataset", id: dataset.id });
                                    }}
                                  >
                                    <IconDownload size={16} />
                                  </ActionIcon>
                                </Tooltip>
                              )}
                              {canEdit && (
                                <>
                                  <Tooltip label="Duplicate dataset" withArrow>
                                    <ActionIcon
                                      variant="subtle"
                                      color="gray"
                                      size="md"
                                      aria-label="Duplicate dataset"
                                      onClick={(e) => handleDuplicateDataset(dataset.id, e)}
                                    >
                                      <IconCopy size={16} />
                                    </ActionIcon>
                                  </Tooltip>
                                  <ActionIcon
                                    variant="subtle"
                                    color="red"
                                    size="md"
                                    title="Delete dataset"
                                    aria-label="Delete dataset"
                                    onClick={(e) => handleDeleteDataset(dataset.id, e)}
                                  >
                                    <IconTrash size={16} />
                                  </ActionIcon>
                                </>
                              )}
                            </Group>
                          )}
                        </Group>
                        {linkedExperiment && (
                          <Group gap="xs" wrap="nowrap" align="flex-start">
                            <IconFlask
                              size={14}
                              color="gray"
                              style={{ flexShrink: 0, marginTop: 1 }}
                            />
                            <Text
                              size="xs"
                              c="dimmed"
                              style={{
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                wordBreak: "break-word",
                              }}
                            >
                              {linkedExperiment.name}
                            </Text>
                          </Group>
                        )}
                        {dataset.formData.dataset_type && (
                          <Badge variant="light" size="sm">
                            {dataset.formData.dataset_type}
                          </Badge>
                        )}
                        <Text size="sm" c="dimmed">
                          {variableCount} variable
                          {variableCount !== 1 ? "s" : ""} defined
                        </Text>

                        <Stack gap="xs">
                          <Group justify="space-between">
                            <Text size="xs">Progress</Text>
                            <Badge size="xs" color={getCompletionColor(completion)}>
                              {completion}%
                            </Badge>
                          </Group>
                          <Progress
                            value={completion}
                            size="md"
                            radius="md"
                            color={getCompletionColor(completion)}
                          />
                        </Stack>

                        <Text size="xs" c="dimmed">
                          Last updated: {new Date(dataset.updatedAt).toLocaleString()}
                        </Text>
                      </Stack>
                    </Card>
                  );
                })}
              </SimpleGrid>
            </div>
          )}

          {/* Compact create cards for uncreated entities */}
          {uncreatedEntities.length > 0 && (
            <SimpleGrid
              cols={uncreatedEntities.length === 1 ? { base: 1 } : { base: 1, xs: 2 }}
              spacing="md"
              {...(uncreatedEntities.length === 1 ? { maw: 300 } : {})}
            >
              {uncreatedEntities.map((entity) => (
                <Card
                  key={entity.key}
                  shadow="none"
                  padding="lg"
                  radius="md"
                  withBorder
                  role="button"
                  aria-label={`Create ${entity.label}`}
                  tabIndex={0}
                  style={{
                    cursor: "pointer",
                    borderStyle: "dashed",
                    borderWidth: 2,
                    borderColor: "var(--mantine-color-gray-4)",
                    backgroundColor: "transparent",
                    transition: "border-color 150ms, box-shadow 150ms",
                  }}
                  onClick={entity.onClick}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      entity.onClick();
                    }
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "var(--mantine-color-gray-6)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderStyle = "dashed";
                    e.currentTarget.style.borderColor = "var(--mantine-color-gray-4)";
                  }}
                >
                  <Stack align="center" gap="xs">
                    <entity.icon size={28} style={{ opacity: 0.4 }} />
                    <Text size="sm" fw={500}>
                      {entity.label}
                    </Text>
                    <Group gap={4}>
                      <IconPlus size={14} />
                      <Text size="xs">Create</Text>
                    </Group>
                  </Stack>
                </Card>
              ))}
            </SimpleGrid>
          )}
        </Stack>
      </Container>
      {sharing && user && access && activeSummary && (
        <ShareProjectModal
          projectId={activeSummary.id}
          isOwner={isOwner}
          onClose={() => setSharing(false)}
          onLeft={() => void navigate({ to: "/projects" })}
        />
      )}
      <DeleteProjectModal
        project={confirmingDelete ? activeSummary : null}
        onConfirm={confirmDeleteProject}
        onCancel={() => setConfirmingDelete(false)}
      />
    </AppLayout>
  );
}
