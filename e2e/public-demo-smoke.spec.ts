import { expect, test, type Page } from "@playwright/test";

async function expectNoPageFailures(page: Page, run: () => Promise<void>) {
  const failures: string[] = [];
  const onPageError = (error: Error) => failures.push(error.message);
  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === "error") failures.push(message.text());
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  try {
    await run();
  } finally {
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  expect(failures, failures.join("\n")).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("roomroast:intro-complete", "1");
  });
});

test("primary landing actions navigate to implemented routes", async ({ page }) => {
  await expectNoPageFailures(page, async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /turn any room/i }),
    ).toBeVisible();
    await page.getByRole("link", { name: /host a game/i }).first().click();
    await expect(page).toHaveURL(/\/host$/);
    await expect(
      page.getByRole("heading", { name: /build the room/i }),
    ).toBeVisible();
  });
});

test("explicit demo room remains labeled and excludes production voice", async ({
  page,
}) => {
  await expectNoPageFailures(page, async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /turn any room/i }),
    ).toBeVisible();
    await page.goto("/room/RR482?demo=1");
    await expect(page.getByText("Demo lobby")).toBeVisible();
    await expect(page.getByText(/simulated demo room/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /join voice/i }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: /start the game/i }).click();
    await expect(page.getByRole("button", { name: /reveal now/i }))
      .toBeVisible();
    await page.getByRole("button", { name: /reveal now/i }).click();
    await expect(page.getByText("Results are in")).toBeVisible();
    await page.getByRole("button", { name: /show leaderboard/i }).click();
    await expect(
      page.getByRole("heading", { name: "The room is shifting." }),
    ).toBeVisible();
  });
});

test("production room routes never fall back to demo state or request a microphone", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const mediaDevices = navigator.mediaDevices ?? {};
    Object.defineProperty(mediaDevices, "getUserMedia", {
      configurable: true,
      value: () => {
        throw new Error("getUserMedia must not run before explicit voice join");
      },
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: mediaDevices,
    });
  });
  await page.route("https://roomroast-e2e.supabase.co/**", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ message: "Unauthorized" }),
    });
  });

  await page.goto("/room/ABC234");
  await expect(page.getByText(/simulated demo room/i)).toHaveCount(0);
  await expect(page.getByText("Demo lobby")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /join voice/i }),
  ).toHaveCount(0);
});

test("mobile navigation is keyboard-accessible and closes after navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menuButton = page.getByRole("button", { name: "Open navigation" });
  await menuButton.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: /enter room code/i }).click();
  await expect(page).toHaveURL(/\/join$/);
  await expect(dialog).toHaveCount(0);
});

test("unknown routes present a recoverable 404", async ({ page }) => {
  await page.goto("/definitely-not-a-roomroast-route");
  await expect(
    page.getByRole("heading", { name: "Nothing to roast here." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /back to home/i }),
  ).toHaveAttribute("href", "/");
  await expect(
    page.getByRole("link", { name: /enter room code/i }),
  ).toHaveAttribute("href", "/join");
});
