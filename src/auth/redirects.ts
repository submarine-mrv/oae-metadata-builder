import type { AuthStatus } from "./types";

export function buildAuthRedirectUrl({
  type,
  returnTo,
  origin = window.location.origin,
}: {
  type: "signup" | "invite" | "recovery" | "email_change";
  returnTo: string;
  origin?: string;
}): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("type", type);
  url.searchParams.set("returnTo", returnTo);
  return url.toString();
}

export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value?.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;

  try {
    const decoded = decodeURIComponent(value);
    if (decoded !== value || decoded.startsWith("//") || decoded.startsWith("/\\")) return null;
    const resolved = new URL(decoded, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

/** Where "/" sends a visitor; null while the session is still loading. */
export function landingPath(
  auth: { status: AuthStatus; isAuthenticated: boolean },
  enabled: boolean,
  choseGuest = false,
): "/overview" | "/auth/login" | null {
  if (!enabled || auth.isAuthenticated || choseGuest) return "/overview";
  if (auth.status === "loading") return null;
  return "/auth/login";
}
