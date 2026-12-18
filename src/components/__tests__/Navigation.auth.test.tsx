import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chooseGuest, hasChosenGuest } from "@/auth/guestChoice";
import { createTestStore, StoreWrapper } from "@/state/testing";
import Navigation from "../Navigation";

const navigate = vi.fn();
let pathname = "/overview";
let user: { email: string } | null = null;

vi.mock("@/auth/config", () => ({ authEnabled: true, authProvider: "memory" }));
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({ client: { signOut: vi.fn() }, user, isAuthenticated: user !== null }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouter: () => ({ buildLocation: () => ({ href: "/" }) }),
  useLocation: ({ select }: { select?: (s: { pathname: string; href: string }) => unknown }) => {
    const location = { pathname, href: pathname };
    return select ? select(location) : location;
  },
  useMatches: ({ select }: { select: (matches: { routeId: string }[]) => unknown }) => select([]),
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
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

describe("Navigation and accounts", () => {
  beforeEach(() => {
    navigate.mockClear();
    pathname = "/overview";
    user = null;
  });

  it("offers Log in and Sign up in the menu, not as a header button", async () => {
    renderNav();
    expect(screen.queryByRole("button", { name: "Log in" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(expect.arrayContaining(["Log in", "Sign up"]));
  });

  it("shows only the brand and a help menu on auth pages", async () => {
    pathname = "/auth/login";
    renderNav();
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(["How-to Guide", "About"]);
  });

  it("sends the logo to the landing page, which decides between log in and the overview", () => {
    pathname = "/auth/verify-email";
    renderNav();
    expect(screen.getByRole("link", { name: "OAE Metadata Builder" })).toHaveAttribute("href", "/");
  });

  it("returns to log in after signing out", async () => {
    user = { email: "someone@example.test" };
    chooseGuest();
    renderNav();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/auth/login",
        search: { error: undefined, returnTo: undefined },
      }),
    );
    expect(hasChosenGuest()).toBe(false);
  });
});
