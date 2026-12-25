import { expect, test, type Page } from "@playwright/test";

async function logIn(page: Page, role: "operator" | "supervisor") {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/); // nobody gets in without a session
  await page.getByLabel("Email").fill(`${role}@factorypulse.test`);
  await page.getByLabel("Password").fill("factorypulse-demo");
  await page.getByRole("button", { name: "Log in" }).click();
}

test("a supervisor watches a live machine, then acknowledges an alert", async ({ page }) => {
  await logIn(page, "supervisor");

  const cards = page.getByRole("region", { name: "Machines" }).getByRole("article");
  await expect(cards).toHaveCount(8);
  // Live means the numbers move by themselves. All cards together, because a single machine may be stopped.
  const before = await cards.allInnerTexts();
  await expect.poll(() => cards.allInnerTexts()).not.toEqual(before);

  await page.getByRole("link", { name: /^Alerts/ }).click();
  await page.getByLabel("Machine", { exact: true }).selectOption({ label: "Weld Cell 1" });
  await page.getByRole("button", { name: "Plant speed spike" }).click();
  const alert = page.getByRole("listitem").filter({ hasText: "Weld Cell 1" });
  await expect(alert).toContainText("Unusual speed", { timeout: 10_000 });

  await alert.getByRole("button", { name: "Acknowledge" }).click();
  await expect(alert).toHaveCount(0);
  await page.getByRole("button", { name: "Acknowledged" }).click();
  await expect(alert.first()).toContainText("Acknowledged by supervisor@factorypulse.test");
});

test("an operator sees only their own line and cannot acknowledge", async ({ page, request }) => {
  // The other test's alerts are acknowledged, so plant a fresh one as a supervisor.
  const login = await request.post("/api/auth/login", {
    data: { email: "supervisor@factorypulse.test", password: "factorypulse-demo" },
  });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const planted = await request.post("/api/simulator/spike", {
    headers: { authorization: `Bearer ${accessToken}` },
    data: { machineId: "M-01", kind: "speed" },
  });
  expect(planted.status()).toBe(202);

  await logIn(page, "operator");
  const cards = page.getByRole("region", { name: "Machines" }).getByRole("article");
  await expect(cards).toHaveCount(4);
  await expect(page.getByText("Line 2")).toHaveCount(0);

  await page.getByRole("link", { name: /^Alerts/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Stamping Press A" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Acknowledge", exact: true })).toHaveCount(0);
});

test("a session survives a reload and ends with logout", async ({ page }) => {
  await logIn(page, "supervisor");
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/alerts");
  await expect(page).toHaveURL(/\/login$/);
});
