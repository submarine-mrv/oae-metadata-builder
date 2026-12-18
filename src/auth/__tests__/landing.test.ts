import { describe, expect, it } from "vitest";
import { landingPath } from "../redirects";

describe("landingPath", () => {
  it("sends a signed-out visitor to log in when auth is on", () => {
    expect(landingPath({ status: "unauthenticated", isAuthenticated: false }, true)).toBe(
      "/auth/login",
    );
  });

  it("sends a signed-in visitor to the overview", () => {
    expect(landingPath({ status: "authenticated", isAuthenticated: true }, true)).toBe("/overview");
  });

  it("sends everyone to the overview when auth is off", () => {
    expect(landingPath({ status: "unauthenticated", isAuthenticated: false }, false)).toBe(
      "/overview",
    );
  });

  it("sends a visitor who chose to continue without an account to the overview", () => {
    expect(landingPath({ status: "unauthenticated", isAuthenticated: false }, true, true)).toBe(
      "/overview",
    );
  });

  it("waits while the session is still loading", () => {
    expect(landingPath({ status: "loading", isAuthenticated: false }, true)).toBeNull();
  });
});
