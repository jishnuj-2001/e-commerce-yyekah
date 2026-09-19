import { expect, test } from "@playwright/test";

/**
 * CI smoke: static Next build with outbound API blocked.
 * These asserts prove route shells render — not catalog/checkout logic.
 * See docs/quality/e2e-review-critical-routes.md
 */
const criticalRoutes: { path: string; title: RegExp }[] = [
  { path: "/", title: /YYEKAH/i },
  { path: "/shop", title: /Shop/i },
  { path: "/collections", title: /Collections/i },
  { path: "/policies", title: /YYEKAH|Polic/i },
];

test.beforeEach(async ({ context }) => {
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });
});

for (const { path, title } of criticalRoutes) {
  test(`${path} shell renders without a fatal error`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Application error");
    await expect(page).toHaveTitle(title);
  });
}
