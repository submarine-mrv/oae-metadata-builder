import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ProjectAccess } from "@/workspace/projectCloudSync";
import type { ProjectPublicationStatus } from "@/workspace/supabasePublicationClient";
import ProjectBar from "../ProjectBar";

const publication = vi.hoisted(() => ({ status: null as ProjectPublicationStatus | null }));
vi.mock("@/workspace/ProjectPublicationControl", () => ({
  default: ({
    onStatusChange,
  }: {
    onStatusChange?: (s: ProjectPublicationStatus | null) => void;
  }) => {
    useEffect(() => onStatusChange?.(publication.status), [onStatusChange]);
    return null;
  },
}));

const owner: ProjectAccess = {
  role: "owner",
  ownerEmail: "me@example.org",
  updatedByEmail: null,
  memberCount: 4,
};

function renderBar(props: Partial<React.ComponentProps<typeof ProjectBar>> = {}) {
  const onShare = vi.fn();
  render(
    <MantineProvider>
      <ProjectBar
        name="Kelp Bay Alkalinity Pilot"
        projectId="kelp-bay-2026"
        access={owner}
        signedIn
        onShare={onShare}
        onPublishedChange={vi.fn()}
        {...props}
      />
    </MantineProvider>,
  );
  return { onShare };
}

describe("ProjectBar", () => {
  it("shows ID, publish date and share count for the owner", async () => {
    publication.status = {
      projectId: "kelp-bay-2026",
      published: true,
      updatedAt: "2026-12-03T10:00:00Z",
    } as ProjectPublicationStatus;
    const { onShare } = renderBar();
    expect(
      await screen.findByText("kelp-bay-2026 · Published 3 Dec 2026 · Shared with 4"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it("labels the button Shared and names the owner for a collaborator", () => {
    publication.status = null;
    renderBar({
      access: { role: "viewer", ownerEmail: "o@x.org", updatedByEmail: null, memberCount: 2 },
    });
    expect(screen.getByRole("button", { name: "Shared" })).toBeInTheDocument();
    expect(screen.getByText("kelp-bay-2026 · Shared by o@x.org · View only")).toBeInTheDocument();
  });

  it("shows only name and ID when signed out", () => {
    publication.status = null;
    renderBar({ signedIn: false, access: undefined, projectId: undefined });
    expect(screen.queryByRole("button", { name: /Share/ })).toBeNull();
    expect(screen.getByText("No project ID set")).toBeInTheDocument();
  });

  it("truncates a long name to one line", () => {
    publication.status = null;
    renderBar();
    expect(screen.getByRole("heading", { name: "Kelp Bay Alkalinity Pilot" })).toHaveAttribute(
      "data-line-clamp",
    );
  });
});
