import {
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconCheck, IconChevronDown, IconLink } from "@tabler/icons-react";
import { useStore } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/auth/useAuth";
import { formatRelativeTime } from "@/utils/relativeTime";
import type { ProjectMember } from "@/workspace/projectCloudSync";
import { projectSyncActionsAtom } from "@/workspace/syncState";
import { useCopyLink } from "@/workspace/useCopyLink";

type ProjectClientModule = typeof import("@/auth/providers/supabase/projectClient");
type MembersClient = ReturnType<ProjectClientModule["createProjectMembersClient"]>;

/** Messages for the project-members function's error codes. */
const MEMBER_ERROR_MESSAGES: Record<string, string> = {
  cooldown: "Please wait a minute before resending this invitation.",
  rate_limited: "Too many invitations were sent recently. Try again in an hour.",
  invite_failed: "We couldn't send the invitation email, so they weren't added. Please try again.",
};

function errorMessage(cause: unknown, fallback: string) {
  if (!(cause instanceof Error)) return fallback;
  const code = (cause as { code?: unknown }).code;
  return (typeof code === "string" && MEMBER_ERROR_MESSAGES[code]) || cause.message;
}

const ROLE_OPTIONS = [
  { value: "editor", label: "Editor" },
  { value: "viewer", label: "Viewer" },
];

interface ShareProjectModalProps {
  projectId: string;
  isOwner: boolean;
  onClose(): void;
  /** Called after the user removes themselves from the project. */
  onLeft(): void;
}

/** Lists who is on a project. The owner adds people by email, changes roles and removes them. */
export default function ShareProjectModal({
  projectId,
  isOwner,
  onClose,
  onLeft,
}: ShareProjectModalProps) {
  const { user } = useAuth();
  const store = useStore();
  const copyLink = useCopyLink();
  const [client, setClient] = useState<MembersClient | null>(null);
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  // Which action is saving. Only that action's control shows it, so nothing else flickers.
  const [busy, setBusy] = useState<"add" | "member" | "leave" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void import("@/auth/providers/supabase/projectClient").then(
      ({ createProjectMembersClient }) => {
        if (!cancelled) setClient(createProjectMembersClient(user.id));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [user]);

  const reload = useCallback(async () => {
    if (!client) return;
    setMembers(await client.list(projectId));
  }, [client, projectId]);

  useEffect(() => {
    reload().catch((cause: unknown) =>
      setError(
        cause instanceof Error ? cause.message : "Could not load the people on this project.",
      ),
    );
  }, [reload]);

  /**
   * Runs a change, then reloads the list and checks the project's access again.
   * Returns the change's result, or undefined when it failed.
   */
  const run = async <T,>(
    kind: "add" | "member",
    change: (members: MembersClient) => Promise<T>,
  ) => {
    if (!client || busy) return undefined;
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      const result = await change(client);
      await reload();
      void store.get(projectSyncActionsAtom)?.refresh();
      return { result };
    } catch (cause) {
      setError(errorMessage(cause, "Could not update this project."));
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    const address = email.trim();
    if (!address) return;
    const outcome = await run("add", (members) => members.invite(projectId, address, role));
    if (!outcome) return;
    setEmail("");
    setNotice(
      outcome.result.status === "invited"
        ? `Invitation sent to ${address}.`
        : outcome.result.status === "role_updated"
          ? `Updated the role for ${address}.`
          : `${address} now has access.`,
    );
  };

  const resend = async (member: ProjectMember) => {
    const outcome = await run("member", (members) => members.resend(projectId, member.userId));
    if (outcome) setNotice(`Invitation resent to ${member.email}.`);
  };

  // Leaving ends access, so the member list can't be reloaded afterwards.
  const leave = async () => {
    if (!client || !user || busy) return;
    setBusy("leave");
    setError(null);
    try {
      await client.remove(projectId, user.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not leave this project.");
      setBusy(null);
      return;
    }
    void store.get(projectSyncActionsAtom)?.refresh();
    onClose();
    onLeft();
  };

  const roleLabel = (role: string) =>
    role === "owner" ? "Owner" : role === "editor" ? "Editor" : "Viewer";

  return (
    <Modal opened onClose={onClose} title={isOwner ? "Share project" : "Shared project"}>
      <Stack>
        {isOwner && (
          <Stack gap={4}>
            <Group align="flex-end" wrap="wrap" gap="xs">
              <TextInput
                // Wraps role and Add onto their own line on narrow screens.
                style={{ flex: "1 1 10rem" }}
                aria-label="Add by email"
                placeholder="Add people by email"
                value={email}
                disabled={busy === "add"}
                onChange={(event) => setEmail(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void add();
                }}
              />
              <Group gap="xs" wrap="nowrap" align="flex-end">
                <Select
                  w={110}
                  aria-label="Role"
                  data={ROLE_OPTIONS}
                  value={role}
                  allowDeselect={false}
                  disabled={busy === "add"}
                  onChange={(value) => {
                    if (value === "editor" || value === "viewer") setRole(value);
                  }}
                />
                <Button
                  onClick={() => void add()}
                  loading={busy === "add"}
                  // A save already in progress would drop this one.
                  disabled={!email.trim() || (busy !== null && busy !== "add")}
                >
                  Add
                </Button>
              </Group>
            </Group>
            <Text size="xs" c="dimmed">
              People with an account get access right away. Anyone else gets an email invitation to
              create one.
            </Text>
          </Stack>
        )}
        {error && <Alert color="red">{error}</Alert>}
        {notice && (
          <Text size="sm" c="green.8" role="status">
            {notice}
          </Text>
        )}

        <Stack gap="xs">
          <Text size="sm" fw={500}>
            People with access
          </Text>
          {members === null && !error ? (
            <Loader size="sm" aria-label="Loading people" />
          ) : (
            members?.map((member) => (
              <Group key={member.userId} justify="space-between" wrap="nowrap" mih={30}>
                <Group gap={6} wrap="nowrap" className="min-w-0">
                  <Text size="sm" truncate>
                    {member.email}
                    {member.userId === user?.id ? " (you)" : ""}
                  </Text>
                  {member.status === "pending" && (
                    <Badge
                      size="sm"
                      variant="light"
                      color="yellow"
                      className="shrink-0"
                      title={
                        member.lastInvitedAt
                          ? `Invited ${formatRelativeTime(Date.parse(member.lastInvitedAt))}`
                          : undefined
                      }
                    >
                      Pending
                    </Badge>
                  )}
                </Group>
                {/* One right-hand column: the role menu, or the role as text. */}
                <Box className="shrink-0" w={96} ta="right">
                  {isOwner && member.role !== "owner" ? (
                    <Menu position="bottom-end" shadow="md" withinPortal>
                      <Menu.Target>
                        <Button
                          variant="subtle"
                          color="gray"
                          size="compact-sm"
                          rightSection={<IconChevronDown size={14} />}
                          aria-label={`Role for ${member.email}`}
                        >
                          {roleLabel(member.role)}
                        </Button>
                      </Menu.Target>
                      <Menu.Dropdown>
                        {ROLE_OPTIONS.map((option) => (
                          <Menu.Item
                            disabled={busy !== null}
                            key={option.value}
                            leftSection={
                              <IconCheck
                                size={14}
                                style={{ opacity: member.role === option.value ? 1 : 0 }}
                              />
                            }
                            onClick={() => {
                              const value = option.value as "editor" | "viewer";
                              if (value !== member.role) {
                                void run("member", (client) =>
                                  client.setRole(projectId, member.userId, value),
                                );
                              }
                            }}
                          >
                            {option.label}
                          </Menu.Item>
                        ))}
                        <Menu.Divider />
                        {member.status === "pending" && (
                          <Menu.Item
                            disabled={busy !== null}
                            leftSection={<Box w={14} />}
                            onClick={() => void resend(member)}
                          >
                            Resend invitation
                          </Menu.Item>
                        )}
                        <Menu.Item
                          disabled={busy !== null}
                          color="red"
                          leftSection={<Box w={14} />}
                          onClick={() =>
                            void run("member", (client) => client.remove(projectId, member.userId))
                          }
                        >
                          Remove access
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  ) : (
                    <Text size="sm" c="dimmed" pr={isOwner ? 30 : 0}>
                      {roleLabel(member.role)}
                    </Text>
                  )}
                </Box>
              </Group>
            ))
          )}
        </Stack>

        <Divider />
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap="sm" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <Button
              className="shrink-0"
              variant="default"
              size="xs"
              leftSection={<IconLink size={14} />}
              onClick={() => copyLink("overview", projectId)}
            >
              Copy link
            </Button>
            <Text size="xs" c="dimmed">
              Only people on this project can open it.
            </Text>
          </Group>
          {!isOwner && (
            <Button
              variant="subtle"
              color="red"
              size="xs"
              className="shrink-0"
              onClick={() => void leave()}
              loading={busy === "leave"}
            >
              Leave project
            </Button>
          )}
        </Group>
      </Stack>
    </Modal>
  );
}
