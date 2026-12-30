import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeDashboardHistory,
  parseDashboardState,
  resetDashboardStateForDate,
} from "./dashboardState.js";

test("daily dashboard rollover clears day-scoped records and retains weight history", () => {
  const previous = {
    date: "2026-12-29",
    meals: [{ id: "meal-1" }],
    waterGlasses: 4,
    weightEntries: [{ id: "weight-1", weight: 68 }],
    workouts: [{ id: "workout-1" }],
    steps: 1200,
  };

  assert.deepEqual(resetDashboardStateForDate(previous, "2026-12-30"), {
    date: "2026-12-30",
    meals: [],
    waterGlasses: 0,
    weightEntries: previous.weightEntries,
    workouts: [],
    steps: 0,
  });
  assert.equal(resetDashboardStateForDate(previous, "2026-12-29"), previous);
});

test("malformed local dashboard JSON falls back without authorizing cache replacement", () => {
  const result = parseDashboardState("{not-json", "2026-12-30");

  assert.equal(result.state.date, "2026-12-30");
  assert.deepEqual(result.state.meals, []);
  assert.match(result.error, /could not be read/i);
  assert.equal(result.preserveStoredValue, true);
});

test("dashboard restoration supplies defaults for fields absent in older local records", () => {
  const result = parseDashboardState(JSON.stringify({
    date: "2026-12-30",
    weightEntries: [{ id: "weight-1", weight: 68 }],
  }), "2026-12-30");

  assert.deepEqual(result, {
    state: {
      date: "2026-12-30",
      meals: [],
      waterGlasses: 0,
      weightEntries: [{ id: "weight-1", weight: 68 }],
      workouts: [],
      steps: 0,
    },
    archivedDays: [],
    pendingOperations: [],
    error: "",
    preserveStoredValue: false,
  });
});

test("valid local records restore without turning unknown nutrients into zero", () => {
  const meal = { id: "meal-1", name: "Lunch", calories: 400, protein: null, carbs: 50 };
  const result = parseDashboardState(JSON.stringify({
    date: "2026-12-30",
    meals: [meal],
    waterGlasses: 3,
    weightEntries: [{ id: "weight-1", weight: 68 }],
    workouts: [{ id: "workout-1", minutes: 20 }],
    steps: 1200,
  }), "2026-12-30");

  assert.deepEqual(result.state.meals, [meal]);
  assert.equal(result.state.meals[0].protein, null);
  assert.equal(result.state.waterGlasses, 3);
  assert.equal(result.state.steps, 1200);
  assert.equal(result.preserveStoredValue, false);
});

test("unexpected local data types use safe defaults and retain the original cache", () => {
  const result = parseDashboardState(JSON.stringify({
    date: "2026-12-30",
    meals: "not-an-array",
    waterGlasses: "3",
    steps: -1,
    weightEntries: [{ id: "weight-1", weight: 68 }],
  }), "2026-12-30");

  assert.deepEqual(result.state.meals, []);
  assert.equal(result.state.waterGlasses, 0);
  assert.equal(result.state.steps, 0);
  assert.deepEqual(result.state.weightEntries, [{ id: "weight-1", weight: 68 }]);
  assert.match(result.error, /invalid types/i);
  assert.equal(result.preserveStoredValue, true);
});

test("a malformed date never causes rollover to overwrite the stored value", () => {
  const result = parseDashboardState(JSON.stringify({
    date: "2026-13-30",
    meals: [{ id: "meal-1", name: "Recoverable" }],
  }), "2026-12-30");

  assert.deepEqual(result.state.meals, []);
  assert.match(result.error, /invalid date/i);
  assert.equal(result.preserveStoredValue, true);
});

test("a valid prior-day cache is archived instead of discarded on date rollover", () => {
  const result = parseDashboardState(JSON.stringify({
    date: "2026-12-29",
    meals: [{ id: "meal-1", name: "Offline meal" }],
    waterGlasses: 4,
    workouts: [{ id: "workout-1", minutes: 20 }],
    steps: 800,
    weightEntries: [{ id: "weight-1", weight: 68 }],
  }), "2026-12-30");

  assert.deepEqual(result.state.meals, []);
  assert.deepEqual(result.state.weightEntries, [{ id: "weight-1", weight: 68 }]);
  assert.deepEqual(result.archivedDays, [{
    date: "2026-12-29",
    meals: [{ id: "meal-1", name: "Offline meal" }],
    waterGlasses: 4,
    workouts: [{ id: "workout-1", minutes: 20 }],
    steps: 800,
  }]);
  assert.equal(result.preserveStoredValue, false);
});

test("dashboard archive replaces an existing date without duplicating its records", () => {
  const firstDay = { date: "2026-12-29", meals: [{ id: "old" }], waterGlasses: 2, workouts: [], steps: 0 };
  const updatedDay = { ...firstDay, meals: [{ id: "new" }], waterGlasses: 3 };

  assert.deepEqual(mergeDashboardHistory([firstDay], updatedDay), [updatedDay]);
});

test("valid pending dashboard writes survive local-state restoration", () => {
  const operation = {
    key: "meal:meal-1",
    type: "meal",
    date: "2026-12-30",
    entry: { id: "meal-1", name: "Updated lunch", calories: 450 },
    existingId: "meal-1",
  };
  const result = parseDashboardState(JSON.stringify({
    date: "2026-12-30",
    pendingOperations: [operation],
  }), "2026-12-30");

  assert.deepEqual(result.pendingOperations, [operation]);
  assert.equal(result.preserveStoredValue, false);
});
