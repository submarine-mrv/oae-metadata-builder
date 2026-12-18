import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

/** Tells a signed-out visitor where their work is saved and offers an account. */
export default function GuestNotice() {
  return (
    <Alert color="abyssal" variant="light" icon={<IconInfoCircle size={20} />}>
      <Group justify="space-between" wrap="wrap" gap="md">
        <Stack gap={2}>
          <Text size="sm" fw={600}>
            Your projects are saved in this browser only.
          </Text>
          <Text size="sm">Save them to the cloud and share them with your team.</Text>
        </Stack>
        <Group gap="sm">
          <Button component={Link} to="/auth/sign-up" variant="default" size="sm">
            Sign up
          </Button>
          <Button component={Link} to="/auth/login" color="coral" size="sm">
            Log in
          </Button>
        </Group>
      </Group>
    </Alert>
  );
}
