import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";

const testPassword = "EmulatorOnly42!";
const responsiveViewports = [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

function createTestAccount(name) {
  return {
    name,
    email: `e2e-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID()}@example.test`,
  };
}

async function installBrowserGuards(page) {
  const problems = [];
  page.on("pageerror", (error) => problems.push(`Page error: ${error.message}`));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource: the server responded with a status of")
    ) {
      problems.push(`Console error: ${message.text()}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const url = new URL(response.url());
    const expectedInvalidLogin = url.hostname === "127.0.0.1"
      && url.port === "9099"
      && url.pathname.endsWith("/accounts:signInWithPassword")
      && response.status() === 400;
    if (expectedInvalidLogin) return;
    problems.push(`HTTP ${response.status()}: ${url.origin}${url.pathname}`);
  });
  page.on("requestfailed", (request) => {
    const url = new URL(request.url());
    const failure = request.failure()?.errorText || "unknown";
    if (failure === "net::ERR_ABORTED" && url.pathname.startsWith("/google.firestore.v1.Firestore/")) {
      return;
    }
    if (["127.0.0.1", "localhost"].includes(url.hostname)) {
      problems.push(`Local request failed: ${url.origin}${url.pathname} (${failure})`);
    }
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (["127.0.0.1", "localhost"].includes(url.hostname)) {
      await route.continue();
      return;
    }
    problems.push(`Blocked non-local request: ${url.origin}`);
    await route.abort();
  });
  return problems;
}

async function registerAccount(page, account) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Full name").fill(account.name);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirm password").fill(testPassword);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByLabel("Full Name")).toBeVisible();
}

async function fillProfileStep(page, name, email) {
  await page.getByLabel("Full Name").fill(name);
  await page.getByLabel("Age").fill("30");
  await page.getByLabel("Weight (kg)").fill("70");
  await page.getByLabel("Height (cm)").fill("175");
  await page.locator("#gender-option-Male").click();
  await page.locator("#activity-option-Moderate").click();
  await page.locator("#goal-option-Weight-Loss").click();
  await expect(page.getByLabel("Age")).toHaveValue("30");
  await expect(page.getByLabel("Weight (kg)")).toHaveValue("70");
  await expect(page.getByLabel("Height (cm)")).toHaveValue("175");
  await expect(page.locator("#gender-option-Male")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#activity-option-Moderate")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#goal-option-Weight-Loss")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Profile saved for ${email}.`, { exact: true })).toBeVisible();
}

async function continueOnboarding(page, { name, includePreferences = false } = {}) {
  await page.getByRole("button", { name: "Next Step →" }).click();
  await expect(page.getByRole("heading", { name: "Tailor Your Palette" })).toBeVisible();

  if (includePreferences) {
    await page.getByRole("button", { name: /Vegan/ }).click();
    await page.getByLabel("Rice").check();
    await page.getByRole("button", { name: /Peanuts/ }).click();
    await page.getByRole("button", { name: "+ Other" }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Enter an allergy or intolerance.");
    await page.getByLabel("Custom allergy name").fill("Sesame");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remove custom allergy Sesame" })).toBeVisible();
  }

  await page.getByRole("button", { name: "Next Step →" }).click();
  await expect(page.getByRole("heading", { name: "Lifestyle & Metrics" })).toBeVisible();
  await page.getByLabel("Target Weight (kg)").fill("65");
  await page.getByLabel("Describe your Typical Day").fill("Walks daily and strength trains.");
  await page.getByRole("button", { name: "Next Step →" }).click();
  await expect(page.getByRole("heading", { name: "Your Journey" })).toBeVisible();
  await expect(page.getByText("Estimated Daily Calorie Target")).toBeVisible();
  const summaryTarget = Number(
    (await page.getByText("Estimated Daily Calorie Target").locator("..").locator("h1").innerText())
      .replaceAll(",", "")
  );
  await expect(page.getByText(/BMR .* TDEE/)).toBeVisible();
  await page.getByRole("button", { name: "Go to Dashboard →" }).click();
  const displayName = name.trim().split(/\s+/)[0];
  await expect(page.getByRole("heading", { name: `Good morning, ${displayName}.` })).toBeVisible();
  return summaryTarget;
}

async function dashboardTarget(page) {
  const text = await page.locator(".dashboard-nutrition-disclaimer").innerText();
  const match = text.match(/Estimated calorie target: ([\d,]+) kcal\/day/);
  assert.ok(match, `Dashboard target missing from: ${text}`);
  return Number(match[1].replaceAll(",", ""));
}

async function updateGoal(page, goal) {
  await page.getByRole("button", { name: "Edit profile settings" }).click();
  await expect(page.getByLabel("Full Name")).toBeVisible();
  await page.locator(`#goal-option-${goal.replaceAll(" ", "-")}`).click();
  await page.getByRole("button", { name: "Back to Dashboard", exact: true }).click();
  await expect(page.locator(".dashboard-sidebar-goal")).toHaveText(goal);
  await expect.poll(() => dashboardTarget(page)).toBeGreaterThan(0);
  await expect(page.getByText("Daily nutrition targets saved to your account.")).toBeVisible();
  const calorieTarget = await dashboardTarget(page);
  const proteinLabel = await page.getByRole("img", { name: /^Protein / }).getAttribute("aria-label");
  const proteinTarget = Number(proteinLabel.match(/of ([\d.]+) grams/)[1]);
  return { calorieTarget, proteinTarget };
}

async function addMeal(page, { name, calories, protein, carbs, fat }) {
  await page.getByRole("button", { name: "Log Meal", exact: true }).last().click();
  const dialog = page.getByRole("dialog", { name: "Log a meal" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Meal name").fill(name);
  await dialog.getByLabel("Calories").fill(String(calories));
  if (protein !== undefined) await dialog.getByLabel("Protein (g)").fill(String(protein));
  if (carbs !== undefined) await dialog.getByLabel("Carbs (g)").fill(String(carbs));
  if (fat !== undefined) await dialog.getByLabel("Fat (g)").fill(String(fat));
  await dialog.getByRole("button", { name: "Save meal" }).click();
  await expect(page.getByRole("button", { name: `Edit ${name}` })).toBeVisible();
}

async function navigateDashboard(page, section) {
  await page.getByRole("navigation", { name: "Dashboard sections" })
    .getByRole("button", { name: section, exact: true })
    .click();
}

async function expectNoBrowserProblems(problems, testInfo) {
  await testInfo.attach("browser-diagnostics.json", {
    body: JSON.stringify(problems, null, 2),
    contentType: "application/json",
  });
  expect(problems).toEqual([]);
}

test("completes onboarding, nutrition goals, dashboard tracking, persistence, and account isolation", async ({ page }, testInfo) => {
  const browserProblems = await installBrowserGuards(page);
  const owner = createTestAccount("Primary Owner");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();

  const emailInput = page.getByLabel("Email");
  await page.getByLabel("Full name").fill(owner.name);
  await emailInput.fill("invalid-email");
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirm password").fill(testPassword);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  expect(await emailInput.evaluate((input) => input.validity.typeMismatch)).toBe(true);
  await emailInput.fill(owner.email);
  await page.getByLabel("Confirm password").fill(`${testPassword}mismatch`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("The passwords do not match.", { exact: true })).toBeVisible();
  await page.getByLabel("Confirm password").fill(testPassword);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByLabel("Full Name")).toBeVisible();

  await page.getByRole("button", { name: "Next Step →" }).click();
  await expect(page.getByLabel("Age")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Full Name").fill(owner.name);
  await page.getByLabel("Age").fill("17");
  await page.getByLabel("Weight (kg)").fill("70");
  await page.getByLabel("Height (cm)").fill("175");
  await page.locator("#gender-option-Male").click();
  await page.locator("#activity-option-Moderate").click();
  await page.locator("#goal-option-Weight-Loss").click();
  await page.getByRole("button", { name: "Next Step →" }).click();
  await expect(page.getByLabel("Age")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Age").fill("30");
  await expect(page.getByLabel("Age")).not.toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Full Name").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Age")).toBeFocused();
  expect(await page.getByLabel("Age").evaluate((input) => input.matches(":focus-visible"))).toBe(true);

  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByLabel("Full Name")).toHaveValue(owner.name);
  await expect(page.getByLabel("Age")).toHaveValue("30");
  const summaryTarget = await continueOnboarding(page, { name: owner.name, includePreferences: true });
  await expect(page.locator(".dashboard-sidebar-goal")).toHaveText("Weight Loss");
  await expect.poll(() => dashboardTarget(page)).toBe(summaryTarget);
  await expect(page.getByText("Daily nutrition targets saved to your account.")).toBeVisible();

  const weightLoss = await updateGoal(page, "Weight Loss");
  const muscleGain = await updateGoal(page, "Muscle Gain");
  const maintenance = await updateGoal(page, "Maintenance");
  expect(muscleGain.calorieTarget).toBeGreaterThan(maintenance.calorieTarget);
  expect(maintenance.calorieTarget).toBeGreaterThan(weightLoss.calorieTarget);
  expect(muscleGain.proteinTarget).toBeGreaterThan(weightLoss.proteinTarget);
  expect(weightLoss.proteinTarget).toBeGreaterThan(maintenance.proteinTarget);
  await updateGoal(page, "Weight Loss");

  const mealOpener = page.locator(".desktop-log-meal");
  await mealOpener.click();
  let dialog = page.getByRole("dialog", { name: "Log a meal" });
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(mealOpener).toBeFocused();

  await mealOpener.click();
  dialog = page.getByRole("dialog", { name: "Log a meal" });
  await dialog.getByRole("button", { name: "Save meal" }).click();
  expect(await dialog.getByLabel("Meal name").evaluate((input) => input.validity.valueMissing)).toBe(true);
  await dialog.getByLabel("Meal name").fill("E2E Breakfast");
  await dialog.getByLabel("Calories").fill("300");
  await dialog.getByLabel("Protein (g)").fill("15");
  await dialog.getByLabel("Carbs (g)").fill("40");
  await dialog.getByLabel("Fat (g)").fill("10");
  await dialog.getByRole("button", { name: "Save meal" }).click();
  await expect(page.getByRole("button", { name: "Edit E2E Breakfast" })).toBeVisible();

  await page.getByRole("button", { name: "Edit E2E Breakfast" }).click();
  dialog = page.getByRole("dialog", { name: "Edit meal" });
  await dialog.getByLabel("Meal name").fill("E2E Breakfast Edited");
  await dialog.getByLabel("Calories").fill("320");
  await dialog.getByRole("button", { name: "Update meal" }).click();
  await expect(page.getByRole("button", { name: "Edit E2E Breakfast Edited" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit E2E Breakfast", exact: true })).toHaveCount(0);
  await addMeal(page, { name: "E2E Lunch", calories: 450, protein: 25, carbs: 60, fat: 12 });
  await addMeal(page, { name: "E2E Evening Snack", calories: 150 });
  await addMeal(page, { name: "E2E Dinner", calories: 500, protein: 30, carbs: 70, fat: 15 });
  await expect(page.getByRole("img", { name: /^Protein -- of/ })).toBeVisible();
  await expect(page.getByText("Remaining unavailable until logged macros are complete", { exact: true })).toHaveCount(3);
  const calorieTarget = await dashboardTarget(page);
  const expectedRemaining = calorieTarget - 1420;
  const calorieRing = page.locator(".dashboard-calorie-ring");
  const caloriesBeforeWorkout = await calorieRing.getAttribute("aria-label");
  expect(caloriesBeforeWorkout).toContain(
    `${expectedRemaining.toLocaleString()} calories left of ${calorieTarget.toLocaleString()}`
  );

  await page.getByRole("button", { name: "Add 250ml Glass" }).click();
  await expect(page.getByText("1 of 10 glasses today", { exact: true })).toBeVisible();
  await navigateDashboard(page, "Meal Planner");
  await expect(page.getByRole("heading", { name: "Meal Planner", exact: true })).toBeVisible();
  await navigateDashboard(page, "Recipes");
  await expect(page.getByRole("heading", { name: "Recipes", exact: true })).toBeVisible();
  await navigateDashboard(page, "Activity");
  await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Setup required", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Log activity", exact: true }).first().click();
  dialog = page.getByRole("dialog", { name: "Log activity" });
  await dialog.getByRole("combobox", { name: "Activity" }).selectOption("walking");
  await dialog.getByLabel("Duration (minutes)").fill("30");
  await dialog.getByLabel("Steps from this activity (optional)").fill("800");
  await dialog.getByRole("button", { name: "Save activity" }).click();
  await expect(page.getByText("Walking", { exact: true })).toBeVisible();
  await expect(page.getByText(/30 min · 800 steps · 123 kcal · manual estimate/)).toBeVisible();
  await navigateDashboard(page, "Dashboard");
  await expect(calorieRing).toHaveAttribute("aria-label", caloriesBeforeWorkout);
  await navigateDashboard(page, "Progress");
  await expect(page.getByRole("heading", { name: "Progress", exact: true })).toBeVisible();
  await expect(page.getByText("1/10 glasses", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Log Weight", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Log your weight" });
  await dialog.getByLabel("Weight (kg)").fill("69.5");
  await dialog.getByRole("button", { name: "Save weight" }).click();
  let weightRow = page.locator(".dashboard-weight-history-row").filter({ hasText: "69.5 kg" });
  await expect(weightRow).toBeVisible();
  const originalWeightTimestamp = await weightRow.locator("time").getAttribute("datetime");
  await weightRow.getByRole("button", { name: "Edit weight entry 69.5 kilograms" }).click();
  dialog = page.getByRole("dialog", { name: "Edit weight entry" });
  await dialog.getByLabel("Weight (kg)").fill("69");
  await dialog.getByRole("button", { name: "Update weight" }).click();
  weightRow = page.locator(".dashboard-weight-history-row").filter({ hasText: "69 kg" });
  await expect(weightRow).toBeVisible();
  expect(await weightRow.locator("time").getAttribute("datetime")).toBe(originalWeightTimestamp);

  await navigateDashboard(page, "Dashboard");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Good morning, Primary." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit E2E Breakfast Edited" })).toBeVisible();
  await expect(page.getByText("1 of 10 glasses today", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /Sign out/ }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill("WrongPassword42!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("The email or password is incorrect.", { exact: true })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Good morning, Primary." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit E2E Breakfast Edited" })).toBeVisible();
  await expect(page.getByText("1 of 10 glasses today", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /Sign out/ }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  const secondUser = createTestAccount("Isolated User");
  await registerAccount(page, secondUser);
  await fillProfileStep(page, secondUser.name, secondUser.email);
  await continueOnboarding(page, { name: secondUser.name });
  await expect(page.getByRole("heading", { name: "Good morning, Isolated." })).toBeVisible();
  await expect(page.getByText("No meals logged yet", { exact: true })).toBeVisible();
  await expect(page.getByText("0 of 10 glasses today", { exact: true })).toBeVisible();
  await navigateDashboard(page, "Progress");
  await expect(page.getByText("No weight entries yet.", { exact: false })).toBeVisible();
  await navigateDashboard(page, "Activity");
  await expect(page.getByText("No imported or manually logged workouts are available for today.")).toBeVisible();
  await expectNoBrowserProblems(browserProblems, testInfo);
});

test("renders responsive authenticated dashboard layouts and modal at the requested viewports", async ({ page }, testInfo) => {
  const browserProblems = await installBrowserGuards(page);
  const account = createTestAccount("Responsive User");
  await registerAccount(page, account);
  await fillProfileStep(page, account.name, account.email);
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByLabel("Full Name")).toHaveValue(account.name);
  await expect(page.getByLabel("Age")).toHaveValue("30");
  await continueOnboarding(page, { name: account.name });
  await expect(page.getByRole("heading", { name: "Good morning, Responsive." })).toBeVisible();

  const runId = new Date().toISOString().replaceAll(/[:.]/g, "-");
  const screenshotDirectory = path.join(process.cwd(), "artifacts", "phase-5.23", runId);
  await mkdir(screenshotDirectory, { recursive: true });

  for (const viewport of responsiveViewports) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("heading", { name: "Good morning, Responsive." })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    await page.screenshot({
      path: path.join(screenshotDirectory, `dashboard-${viewport.width}x${viewport.height}.png`),
      animations: "disabled",
    });
    expect(dimensions.scroll, `Horizontal overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(dimensions.viewport);
  }

  await page.setViewportSize(responsiveViewports[0]);
  const mobileMenu = page.getByRole("button", { name: "Toggle dashboard menu" });
  await expect(mobileMenu).toBeVisible();
  await mobileMenu.click();
  await page.getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Activity", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Good morning, Responsive." })).toBeVisible();

  await page.getByRole("button", { name: "Log Meal", exact: true }).last().click();
  const dialog = page.getByRole("dialog", { name: "Log a meal" });
  await expect(dialog).toBeVisible();
  const modalBox = await dialog.boundingBox();
  assert.ok(modalBox);
  expect(modalBox.x).toBeGreaterThanOrEqual(0);
  expect(modalBox.x + modalBox.width).toBeLessThanOrEqual(responsiveViewports[0].width);
  await page.screenshot({
    path: path.join(screenshotDirectory, "meal-dialog-375x812.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expectNoBrowserProblems(browserProblems, testInfo);
});
