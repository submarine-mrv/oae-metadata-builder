import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatRelativeTime } from "@/utils/relativeTime";
import ShareProjectModal from "../ShareProjectModal";

const members = vi.hoisted(() => ({
  list: vi.fn(),
  invite: vi.fn(),
  resend: vi.fn(),
  setRole: vi.fn(),
  remove: vi.fn(),
  user: { id: "u1", email: "Me@Example.com" },
}));
vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ user: members.user }) }));
vi.mock("@/auth/providers/supabase/projectClient", () => ({
  createProjectMembersClient: () => members,
}));

function member(userId: string, email: string, role: string, status = "active") {
  return {
    userId,
    email,
    role,
    status,
    lastInvitedAt: status === "pending" ? "2026-09-20T10:00:00Z" : null,
  };
}

function renderModal(isOwner: boolean) {
  const onClose = vi.fn();
  const onLeft = vi.fn();
  render(
    <MantineProvider env="test">
      <Provider store={createStore()}>
        <ShareProjectModal projectId="p" isOwner={isOwner} onClose={onClose} onLeft={onLeft} />
      </Provider>
    </MantineProvider>,
  );
  return { onClose, onLeft };
}

/** Opens a member's role menu and picks an item from it. */
async function memberAction(email: string, item: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Role for ${email}` }));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

async function add(email: string) {
  await screen.findByText("bob@example.com");
  fireEvent.change(screen.getByLabelText("Add by email"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
}

describe("ShareProjectModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    members.list.mockResolvedValue([
      member("o1", "owner@example.com", "owner"),
      member("b1", "bob@example.com", "editor"),
      member("u1", "me@example.com", "viewer"),
      member("p1", "pending@example.com", "viewer", "pending"),
    ]);
    members.invite.mockResolvedValue({ status: "invited", userId: "n1" });
    members.resend.mockResolvedValue({ status: "invited", userId: "p1" });
    members.setRole.mockResolvedValue(undefined);
    members.remove.mockResolvedValue(undefined);
  });

  it.each([
    "invited",
    "added",
  ] as const)("adds someone by email without an error when they are %s", async (status) => {
    members.invite.mockResolvedValueOnce({ status, userId: "n1" });
    renderModal(true);
    await add("  new@example.com ");
    await waitFor(() =>
      expect(members.invite).toHaveBeenCalledWith("p", "new@example.com", "editor"),
    );
    await waitFor(() => expect(members.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["invite_failed", "We couldn't send the invitation email, so they weren't added."],
    ["rate_limited", "Too many invitations were sent recently. Try again in an hour."],
  ])("explains a refused invitation (%s)", async (code, message) => {
    members.invite.mockRejectedValueOnce(Object.assign(new Error("refused"), { code }));
    renderModal(true);
    await add("new@example.com");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Add by email")).toHaveValue("new@example.com");
  });

  it("confirms an added member who already has an account", async () => {
    members.invite.mockResolvedValueOnce({ status: "added", userId: "n1" });
    renderModal(true);
    await add("ada@example.org");
    expect(await screen.findByText("ada@example.org now has access.")).toBeInTheDocument();
  });

  it("confirms a sent invitation", async () => {
    members.invite.mockResolvedValueOnce({ status: "invited", userId: "n1" });
    renderModal(true);
    await add("ada@example.org");
    expect(await screen.findByText("Invitation sent to ada@example.org.")).toBeInTheDocument();
  });

  it("confirms a resent invitation", async () => {
    renderModal(true);
    await memberAction("pending@example.com", "Resend invitation");
    expect(
      await screen.findByText("Invitation resent to pending@example.com."),
    ).toBeInTheDocument();
  });

  it("keeps the invite time on the Pending badge's hover title", async () => {
    renderModal(true);
    const expected = `Invited ${formatRelativeTime(Date.parse("2026-09-20T10:00:00Z"))}`;
    expect((await screen.findByText("Pending")).closest("[title]")).toHaveAttribute(
      "title",
      expected,
    );
    expect(screen.queryByText(expected)).toBeNull();
  });

  it("titles the dialog for people who don't own the project", async () => {
    renderModal(false);
    expect(await screen.findByRole("dialog", { name: "Shared project" })).toBeInTheDocument();
  });

  it("offers resend only for pending people", async () => {
    renderModal(true);
    fireEvent.click(await screen.findByRole("button", { name: "Role for bob@example.com" }));
    await screen.findByRole("menuitem", { name: "Remove access" });
    expect(screen.queryByRole("menuitem", { name: "Resend invitation" })).toBeNull();
  });

  it("changes a member's role from their menu", async () => {
    renderModal(true);
    await memberAction("bob@example.com", "Viewer");
    await waitFor(() => expect(members.setRole).toHaveBeenCalledWith("p", "b1", "viewer"));
  });

  it("shows the owner's role as text in the role column", async () => {
    renderModal(true);
    expect(await screen.findByText("Owner")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Role for owner@example.com" })).toBeNull();
  });

  it("shows pending people with a resend control", async () => {
    renderModal(true);
    expect(await screen.findByText("Pending")).toBeInTheDocument();
    await memberAction("pending@example.com", "Resend invitation");
    await waitFor(() => expect(members.resend).toHaveBeenCalledWith("p", "p1"));
    await waitFor(() => expect(members.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains a resend cooldown", async () => {
    members.resend.mockRejectedValueOnce(
      Object.assign(new Error("Wait before resending"), { code: "cooldown" }),
    );
    renderModal(true);
    await memberAction("pending@example.com", "Resend invitation");
    expect(
      await screen.findByText("Please wait a minute before resending this invitation."),
    ).toBeInTheDocument();
  });

  it("removes members by user ID", async () => {
    renderModal(true);
    await memberAction("bob@example.com", "Remove access");
    await waitFor(() => expect(members.remove).toHaveBeenCalledWith("p", "b1"));
  });

  it("shows members a read-only list and lets them leave", async () => {
    const { onLeft } = renderModal(false);
    expect(await screen.findByText("me@example.com (you)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Add by email")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Role for/ })).not.toBeInTheDocument();
    expect(screen.getByText("Editor")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave project" }));
    await waitFor(() => expect(members.remove).toHaveBeenCalledWith("p", "u1"));
    await waitFor(() => expect(onLeft).toHaveBeenCalled());
  });

  it("shows why a change failed", async () => {
    members.invite.mockRejectedValueOnce(new Error("Could not add this person: denied"));
    renderModal(true);
    await add("x@example.com");
    expect(await screen.findByText("Could not add this person: denied")).toBeInTheDocument();
  });

  it("leaves the add form alone while a role change saves", async () => {
    members.setRole.mockReturnValueOnce(new Promise(() => {}));
    renderModal(true);
    await memberAction("bob@example.com", "Viewer");
    await waitFor(() => expect(members.setRole).toHaveBeenCalled());
    expect(screen.getByLabelText("Add by email")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add" })).not.toHaveAttribute("data-loading");
  });

  it("disables other member actions until a pending change finishes", async () => {
    members.setRole.mockReturnValueOnce(new Promise(() => {}));
    renderModal(true);
    await memberAction("bob@example.com", "Viewer");
    fireEvent.click(await screen.findByRole("button", { name: "Role for pending@example.com" }));
    expect(await screen.findByRole("menuitem", { name: "Remove access" })).toBeDisabled();
  });

  it("disables Add while a member change saves", async () => {
    members.setRole.mockReturnValueOnce(new Promise(() => {}));
    renderModal(true);
    await screen.findByText("bob@example.com");
    fireEvent.change(screen.getByLabelText("Add by email"), {
      target: { value: "ada@example.org" },
    });
    await memberAction("bob@example.com", "Viewer");
    await waitFor(() => expect(members.setRole).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });
});
