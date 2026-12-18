import { Alert, Anchor, Button, PasswordInput, Stack, Text, TextInput } from "@mantine/core";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { COMMON_AUTH_ERROR_MESSAGES } from "@/auth/errors";
import { chooseGuest } from "@/auth/guestChoice";
import { safeReturnTo } from "@/auth/redirects";
import type { AuthErrorCode } from "@/auth/types";
import { useAuth } from "@/auth/useAuth";
import { setPendingVerificationEmail } from "@/auth/verification";
import { projectCountAtom } from "@/state/atoms";
import { trackEvent } from "@/utils/analytics";
import AuthShell, { APP_TAGLINE } from "./AuthShell";

const LOGIN_ERROR_MESSAGES: Partial<Record<AuthErrorCode, string>> = {
  ...COMMON_AUTH_ERROR_MESSAGES,
  email_not_confirmed: "Email is not confirmed.",
  unknown: "We could not log you in right now. Please try again.",
};

export default function LoginForm() {
  const { client } = useAuth();
  const navigate = useNavigate();
  const { returnTo } = useSearch({ from: "/auth/login" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<AuthErrorCode | null>(null);
  const [pending, setPending] = useState(false);
  const savedProjects = useAtomValue(projectCountAtom);

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrorCode(null);
    setPending(true);
    const result = await client.signInWithPassword({ email, password });
    setPending(false);
    if (result.error) {
      trackEvent("auth_login_failed");
      setErrorCode(result.error.code);
      setError(LOGIN_ERROR_MESSAGES[result.error.code] ?? "Email or password is incorrect.");
      return;
    }
    trackEvent("auth_login_succeeded");
    await navigate({ to: safeReturnTo(returnTo) ?? "/overview" });
  }

  return (
    <AuthShell
      title="Log in"
      subtitle={APP_TAGLINE}
      footer={
        <>
          New here?{" "}
          <Anchor component={Link} to="/auth/sign-up">
            Create an account
          </Anchor>
        </>
      }
      aside={
        <Anchor
          ta="center"
          href="/overview"
          onClick={(event) => {
            event.preventDefault();
            chooseGuest();
            void navigate({ to: "/overview" });
          }}
        >
          {savedProjects > 0
            ? `Continue with your ${savedProjects} project${savedProjects === 1 ? "" : "s"} in this browser →`
            : "Continue without an account →"}
        </Anchor>
      }
    >
      <form onSubmit={submit}>
        <Stack>
          {error && (
            <Alert color="red">
              <Stack gap={4}>
                <Text>{error}</Text>
                {errorCode === "invalid_credentials" && (
                  <Text size="sm">
                    Invited to a project? Use the link in your invitation email first, or{" "}
                    <Anchor component={Link} to="/auth/sign-up">
                      sign up
                    </Anchor>{" "}
                    with that address if the link has expired.
                  </Text>
                )}
                {errorCode === "email_not_confirmed" && email && (
                  <Anchor
                    href="/auth/verify-email"
                    onClick={() => setPendingVerificationEmail(email)}
                  >
                    Confirm email or resend verification
                  </Anchor>
                )}
              </Stack>
            </Alert>
          )}
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          <Anchor component={Link} to="/auth/forgot-password" size="sm" ta="right">
            Forgot password?
          </Anchor>
          <Button type="submit" loading={pending} color="coral">
            Log in
          </Button>
        </Stack>
      </form>
    </AuthShell>
  );
}
