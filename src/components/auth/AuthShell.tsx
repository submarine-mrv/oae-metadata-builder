import { Container, Paper, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";
import AppLayout from "@/components/AppLayout";

/** Subtitle shared by the log in and sign up pages. */
export const APP_TAGLINE =
  "Create protocol-compliant metadata for OAE projects, experiments and datasets.";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  /** Rendered below the footer, e.g. the login page's "continue without an account". */
  aside?: ReactNode;
}

export default function AuthShell({ title, subtitle, children, footer, aside }: AuthShellProps) {
  return (
    <AppLayout>
      <Container size={420} py="xl">
        <Stack gap="lg">
          <Stack gap={4}>
            <Title order={1}>{title}</Title>
            <Text c="dimmed">{subtitle}</Text>
          </Stack>
          <Paper withBorder shadow="sm" p="xl" radius="md">
            {children}
          </Paper>
          <Text size="sm" ta="center">
            {footer}
          </Text>
          {aside}
        </Stack>
      </Container>
    </AppLayout>
  );
}
