import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore, StoreWrapper } from "@/state/testing";
import Navigation from "../Navigation";

const navigate = vi.fn();
let pathname = "/overview";

vi.mock("@/auth/config", () => ({ authEnabled: true, authProvider: "memory" }));
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ client: { signOut: vi.fn() }, user: null, isAuthenticated: false }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouter: () => ({ buildLocation: () => ({ href: "/" }) }),
  useLocation: ({ select }: { select?: (s: { pathname: string; href: string }) => unknown }) => {
    const location = { pathname, href: pathname };
    return select ? select(location) : location;
  },
  useMatches: ({ select }: { select: (matches: { routeId: string }[]) => unknown }) => select([]),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));

function renderNav() {
  render(
    <MantineProvider>
      <StoreWrapper store={createTestStore()}>
        <Navigation />
      </StoreWrapper>
    </MantineProvider>,
  );
}

describe("Navigation for signed-out visitors", () => {
  beforeEach(() => {
    navigate.mockClear();
    pathname = "/overview";
  });

  it("shows a Log in button that returns to the current page", () => {
    pathname = "/projects/abc/metadata";
    renderNav();
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(navigate).toHaveBeenCalledWith({
      to: "/auth/login",
      search: { error: undefined, returnTo: "/projects/abc/metadata" },
    });
  });

  it("shows only the brand and a help menu on auth pages", async () => {
    pathname = "/auth/login";
    renderNav();
    expect(screen.queryByRole("button", { name: "Log in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(["How-to Guide", "About"]);
  });
});
