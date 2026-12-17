import { Center, Loader } from "@mantine/core";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { authEnabled } from "@/auth/config";
import { landingPath } from "@/auth/redirects";

// Signed-out visitors start at log in; the router re-runs this once auth resolves.
export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    const to = landingPath(context.auth, authEnabled);
    if (to === "/auth/login") {
      throw redirect({ to, search: { error: undefined, returnTo: undefined } });
    }
    if (to) throw redirect({ to });
  },
  component: () => (
    <Center py="xl">
      <Loader />
    </Center>
  ),
});
