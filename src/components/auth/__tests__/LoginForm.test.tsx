import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

function renderLogin() {
  render(
    <MantineProvider>
      <LoginForm />
    </MantineProvider>,
  );
}

describe("LoginForm", () => {
  beforeEach(() => {
    navigate.mockClear();
    search = {};
  });

  it("says what the tool does for first-time visitors", () => {
    renderLogin();
    expect(
      screen.getByText(/metadata for OAE projects, experiments and datasets/),
    ).toBeInTheDocument();
  });

  it("lets a visitor continue without an account to the overview", () => {
    renderLogin();
    expect(screen.getByText(/Your projects stay in this browser/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Continue without an account/ }));
    expect(navigate).toHaveBeenCalledWith({ to: "/overview" });
  });

  it("continues back to the page the visitor came from", () => {
    search = { returnTo: "/projects/abc/metadata" };
    renderLogin();
    fireEvent.click(screen.getByRole("link", { name: /Continue without an account/ }));
    expect(navigate).toHaveBeenCalledWith({ to: "/projects/abc/metadata" });
  });
});
