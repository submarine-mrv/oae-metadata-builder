import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetGuest, hasChosenGuest } from "@/auth/guestChoice";
import { createTestStore, StoreWrapper } from "@/state/testing";
import { emptyProjectState, newProjectRecord, type Workspace } from "@/workspace/types";
import LoginForm from "../LoginForm";

const navigate = vi.fn();
let search: { returnTo?: string } = {};

vi.mock("@/components/AppLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ client: { signInWithPassword: vi.fn() } }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => search,
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));

function renderLogin(saved?: Workspace) {
  render(
    <MantineProvider>
      <StoreWrapper store={createTestStore(saved)}>
        <LoginForm />
      </StoreWrapper>
    </MantineProvider>,
  );
}

describe("LoginForm", () => {
  beforeEach(() => {
    navigate.mockClear();
    search = {};
    forgetGuest();
  });

  it("says what the tool does for first-time visitors", () => {
    renderLogin();
    expect(
      screen.getByText(/metadata for OAE projects, experiments and datasets/),
    ).toBeInTheDocument();
  });

  it("lets a visitor continue without an account to the overview", () => {
    renderLogin();
    fireEvent.click(screen.getByRole("link", { name: /Continue without an account/ }));
    expect(navigate).toHaveBeenCalledWith({ to: "/overview" });
  });

  it("remembers the choice to continue without an account", () => {
    renderLogin();
    fireEvent.click(screen.getByRole("link", { name: /Continue without an account/ }));
    expect(hasChosenGuest()).toBe(true);
  });

  it("names the projects already saved in this browser", () => {
    const projects = [1, 2, 3].map(() => newProjectRecord(emptyProjectState()));
    renderLogin({ version: 1, activeProjectId: projects[0].id, projects });
    expect(
      screen.getByRole("link", { name: "Continue with your 3 projects in this browser →" }),
    ).toBeInTheDocument();
  });

  it("continues to the overview even when login was opened for another page", () => {
    search = { returnTo: "/profile" };
    renderLogin();
    fireEvent.click(screen.getByRole("link", { name: /Continue without an account/ }));
    expect(navigate).toHaveBeenCalledWith({ to: "/overview" });
  });
});
