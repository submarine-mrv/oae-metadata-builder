import { expect, test } from "@playwright/test";
import { waitForRoute } from "./fixtures/app";

// The startup route preloads used to race the "/" redirect and log router errors.
test("loading / logs no router errors from the startup preloads", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  // With auth on, a signed-out visitor lands on log in; without auth, on the overview.
  await waitForRoute(
    page
      .getByRole("heading", { name: "Log in" })
      .or(page.getByRole("button", { name: "Create your first project" })),
  );
  await page.waitForLoadState("networkidle");

  expect(errors.filter((e) => /_nonReactive|preloadRoute/.test(e))).toEqual([]);
});
