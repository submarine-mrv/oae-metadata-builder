import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ProfilePage } from "./profile";

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    client: {
      updateProfile: vi.fn(),
      signInWithPassword: vi.fn(),
      updatePassword: vi.fn(),
      updateEmail: vi.fn(),
      signOut: vi.fn(),
      deleteAccount: vi.fn(),
    },
    profile: null,
    user: { email: "owner@example.com" },
    setProfile: vi.fn(),
  }),
}));

vi.mock("@/components/AppLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});

describe("account deletion confirmation", () => {
  it("warns that account deletion removes the user's publications", () => {
    render(
      <MantineProvider env="test">
        <ProfilePage />
      </MantineProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));

    expect(
      screen.getByText(
        /Any projects you published, including their public datasets, will also be deleted/,
      ),
    ).toBeInTheDocument();
  });
});
