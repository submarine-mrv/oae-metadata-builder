import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import { createTestStore, StoreWrapper } from "@/state/testing";
import WelcomePage from "../WelcomePage";

vi.mock("@/auth/config", () => ({ authEnabled: true, authProvider: "memory" }));
vi.mock("@/components/AppLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ client: { signOut: vi.fn() }, user: null, isAuthenticated: false }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ buildLocation: () => ({ href: "/" }) }),
  useLocation: ({ select }: { select?: (s: { pathname: string }) => unknown }) =>
    select ? select({ pathname: "/overview" }) : { pathname: "/overview" },
  useMatches: ({ select }: { select: (matches: { routeId: string }[]) => unknown }) => select([]),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

describe("WelcomePage for a guest", () => {
  it("explains that work stays in this browser and offers an account", () => {
    render(
      <MantineProvider>
        <StoreWrapper store={createTestStore()}>
          <WelcomePage />
        </StoreWrapper>
      </MantineProvider>,
    );
    expect(screen.getByText(/saved in this browser only/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/auth/login");
    expect(screen.getByRole("link", { name: "create an account" })).toHaveAttribute(
      "href",
      "/auth/sign-up",
    );
  });
});
