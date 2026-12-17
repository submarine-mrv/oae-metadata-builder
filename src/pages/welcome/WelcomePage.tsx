import { Alert, Anchor, Button, Container, Group, Stack, Text, Title } from "@mantine/core";
import { IconFileImport, IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { authEnabled } from "@/auth/config";
import AppLayout from "@/components/AppLayout";
import ImportFlow from "@/components/ImportFlow";
import { useImportFlow } from "@/hooks/useImportFlow";
import { createProjectAtom } from "@/state/actions";
import { projectSyncActionsAtom } from "@/workspace/syncState";
import { useEntityNavigate } from "@/workspace/useEntityNavigate";
import { useProjectTransition } from "@/workspace/useProjectTransition";

/** Shown at /overview while the workspace has no projects. */
export default function WelcomePage() {
  const createProject = useSetAtom(createProjectAtom);
  const goTo = useEntityNavigate();
  const importFlow = useImportFlow();
  const transition = useProjectTransition();
  const cloud = useAtomValue(projectSyncActionsAtom) !== null;

  const handleCreate = () => {
    transition(() => {
      createProject();
      goTo("metadata");
    });
  };

  return (
    <AppLayout>
      <Container size="sm" py="xl">
        <Stack gap="lg" py="xl">
          <Title order={1}>Welcome to the OAE Metadata Builder</Title>
          <Text>
            The metadata builder produces metadata for Ocean Alkalinity Enhancement (OAE) projects,
            experiments, and datasets in compliance with the{" "}
            <Anchor
              underline="always"
              href="https://www.carbontosea.org/oae-data-protocol/1-0-0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              OAE Data Management Protocol
            </Anchor>
            . The exported JSON files can be uploaded alongside datasets to any scientific data
            repository, or as part of a project submission to the{" "}
            <Anchor
              underline="always"
              href="https://oaedata.org"
              target="_blank"
              rel="noopener noreferrer"
            >
              OAE Data Commons
            </Anchor>
            .
          </Text>
          <Text>
            New here? Read the{" "}
            <Anchor underline="always" component={Link} to="/how-to">
              how-to guide
            </Anchor>{" "}
            or the{" "}
            <Anchor underline="always" component={Link} to="/about">
              About page
            </Anchor>
            . Technical documentation for the schema is available at{" "}
            <Anchor
              underline="always"
              href="https://schema.oaedata.org"
              target="_blank"
              rel="noopener noreferrer"
            >
              schema.oaedata.org
            </Anchor>
            .
          </Text>
          {authEnabled && !cloud ? (
            <Alert color="abyssal" variant="light">
              Without an account, your projects are saved in this browser only.{" "}
              <Anchor underline="always" inherit component={Link} to="/auth/login">
                Log in
              </Anchor>{" "}
              or{" "}
              <Anchor underline="always" inherit component={Link} to="/auth/sign-up">
                create an account
              </Anchor>{" "}
              to keep them in your account and share them with your team.
            </Alert>
          ) : (
            <Text size="sm" c="dimmed">
              {cloud
                ? "Your projects are saved to your account."
                : "Your work is saved in this browser only. Export a project to keep a copy."}
            </Text>
          )}
          <Group mt="md">
            <Button leftSection={<IconPlus size={16} />} onClick={handleCreate}>
              Create your first project
            </Button>
            <Button
              variant="default"
              leftSection={<IconFileImport size={16} />}
              onClick={importFlow.openFilePicker}
            >
              Import from file
            </Button>
          </Group>
        </Stack>
      </Container>
      <ImportFlow flow={importFlow} />
    </AppLayout>
  );
}
