import assert from "node:assert/strict";
import test from "node:test";
import { calculateNutritionTargets } from "./nutritionCalculator.js";

const profile = {
  age: "30",
  weight: "70",
  height: "175",
  gender: "Male",
  activity: "Moderate",
  goal: "Maintenance",
};

test("calculates Mifflin–St Jeor BMR and activity-adjusted TDEE", () => {
  const result = calculateNutritionTargets(profile);

  assert.equal(result.available, true);
  assert.equal(result.bmr, 1649);
  assert.equal(result.tdee, 2556);
  assert.equal(result.calorieTarget, result.tdee);
  assert.equal(result.activityMultiplier, 1.55);
});

test("calculates female BMR using the female equation constant", () => {
  const result = calculateNutritionTargets({ ...profile, gender: "Female" });

  assert.equal(result.bmr, 1483);
  assert.equal(result.tdee, 2299);
});

test("uses the selected activity multiplier and ignores imported active calories", () => {
  const sedentary = calculateNutritionTargets({ ...profile, activity: "Sedentary" });
  const veryActive = calculateNutritionTargets({ ...profile, activity: "Very Active" });
  const withSyncedActivity = calculateNutritionTargets({
    ...profile,
    activeCaloriesKcal: 900,
    workoutDurationMinutes: 120,
    steps: 20000,
  });

  assert.equal(sedentary.tdee, 1979);
  assert.equal(veryActive.tdee, 2845);
  assert.equal(withSyncedActivity.tdee, calculateNutritionTargets(profile).tdee);
});

test("matches independently calculated BMR and TDEE across supported activity multipliers", () => {
  const scenarios = [
    { gender: "Male", weight: 70, height: 175, age: 30, bmr: 1649 },
    { gender: "Female", weight: 70, height: 175, age: 30, bmr: 1483 },
    { gender: "Female", weight: 70.5, height: 175.5, age: 30, bmr: 1491 },
    { gender: "Male", weight: 25, height: 90, age: 18, bmr: 728 },
    { gender: "Male", weight: 350, height: 250, age: 100, bmr: 4568 },
  ];
  const multipliers = [
    ["Sedentary", 1.2],
    ["Moderate", 1.55],
    ["Very Active", 1.725],
  ];

  for (const scenario of scenarios) {
    const { bmr, ...inputs } = scenario;
    for (const [activity, multiplier] of multipliers) {
      const result = calculateNutritionTargets({ ...inputs, activity, goal: "Maintenance" });
      assert.equal(result.bmr, bmr);
      assert.equal(result.activityMultiplier, multiplier);
      assert.equal(result.tdee, Math.round(bmr * multiplier));
      assert.equal(result.calorieTarget, result.tdee);
    }
  }
});

test("applies a capped, conservative weight-loss deficit no lower than BMR", () => {
  const result = calculateNutritionTargets({ ...profile, goal: "Weight Loss" });

  assert.equal(result.calorieTarget, result.tdee - 500);
  assert.ok(result.calorieTarget >= result.bmr);
});

test("keeps the BMR floor when a low TDEE cannot support the full weight-loss deficit", () => {
  const result = calculateNutritionTargets({
    age: 100,
    weight: 25,
    height: 90,
    gender: "Female",
    activity: "Sedentary",
    goal: "Weight Loss",
  });

  assert.equal(result.bmr, 152);
  assert.equal(result.tdee, 182);
  assert.equal(result.calorieTarget, result.bmr);
});

test("applies a capped muscle-gain surplus", () => {
  const result = calculateNutritionTargets({ ...profile, goal: "Muscle Gain" });

  assert.equal(result.calorieTarget, result.tdee + 256);
  assert.ok(result.calorieTarget <= result.tdee + 300);
});

test("applies goal-specific protein, fat, and carbohydrate calorie allocation", () => {
  const scenarios = [
    { ...profile },
    { age: 100, weight: 25, height: 90, gender: "Female", activity: "Sedentary" },
    { age: 100, weight: 350, height: 250, gender: "Male", activity: "Very Active" },
  ];
  const proteinRates = { "Weight Loss": 1.6, "Muscle Gain": 1.8, Maintenance: 1.2 };

  for (const scenario of scenarios) {
    for (const [goal, proteinPerKg] of Object.entries(proteinRates)) {
      const result = calculateNutritionTargets({ ...scenario, goal });
      const expectedProtein = Math.round(Math.min(
        Number(scenario.weight) * proteinPerKg,
        (result.calorieTarget * 0.35) / 4
      ));
      const expectedFat = Math.round((result.calorieTarget * 0.3) / 9);
      const expectedCarbohydrates = Math.max(0, Math.round(
        (result.calorieTarget - expectedProtein * 4 - expectedFat * 9) / 4
      ));

      assert.equal(result.proteinTarget, expectedProtein);
      assert.equal(result.fatTarget, expectedFat);
      assert.equal(result.carbohydrateTarget, expectedCarbohydrates);
      assert.ok(Math.abs(result.macroCalories - result.calorieTarget) <= 10);
    }
  }
});

test("returns an explicit unavailable result for missing or invalid profile data", () => {
  for (const invalidProfile of [
    { ...profile, age: "" },
    { ...profile, weight: "not a number" },
    { ...profile, height: "0" },
    { ...profile, age: "17" },
    { ...profile, age: NaN },
    { ...profile, weight: NaN },
    { ...profile, height: NaN },
    { ...profile, age: Infinity },
    { ...profile, weight: -Infinity },
    { ...profile, height: Infinity },
    { ...profile, gender: "Non-Binary" },
    { ...profile, activity: "" },
    { ...profile, goal: "Unknown" },
    null,
  ]) {
    const result = calculateNutritionTargets(invalidProfile);
    assert.equal(result.available, false);
    assert.equal(result.calorieTarget, null);
    assert.ok(result.error);
  }
});
