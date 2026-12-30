import assert from "node:assert/strict";
import test from "node:test";
import { createDashboardRepository } from "./dashboardRepository.js";

function createMemoryFirestore() {
  const records = new Map();
  const listeners = new Map();
  const database = {};
  let failNextWrite = false;
  let transactionCount = 0;

  function getPath(reference) {
    return typeof reference === "string" ? reference : reference.path;
  }

  function reference(...parts) {
    const [parent, ...segments] = parts;
    return {
      path: [getPath(parent), ...segments].filter(Boolean).join("/"),
    };
  }

  function makeSnapshot(path, data) {
    return {
      id: path.split("/").at(-1),
      exists: () => data !== undefined,
      data: () => data,
      docs: data || [],
    };
  }

  function snapshotForCollection(collectionReference) {
    const prefix = `${collectionReference.path}/`;
    let entries = [...records.entries()]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
    if (collectionReference.constraints) {
      const filters = collectionReference.constraints.filter((constraint) => constraint.type === "where");
      entries = entries.filter(([, data]) => filters.every(({ field, operator, value }) => {
        if (operator === ">=") return data[field] >= value;
        if (operator === "<=") return data[field] <= value;
        return true;
      }));
      entries.sort(([, left], [, right]) => right.date.localeCompare(left.date));
      const maximum = collectionReference.constraints.find((constraint) => constraint.type === "limit");
      if (maximum) entries = entries.slice(0, maximum.value);
    }
    const docs = entries.map(([path, data]) => makeSnapshot(path, data));
    return { docs };
  }

  function notify(path) {
    for (const [listenedPath, callbacks] of listeners) {
      if (path === listenedPath || path.startsWith(`${listenedPath}/`) || listenedPath.startsWith(`${path}/`)) {
        callbacks.forEach((callback) => {
          if (listenedPath.endsWith("/meals") || listenedPath.endsWith("/manualWorkouts")
            || listenedPath.endsWith("/weightEntries")) {
            callback(snapshotForCollection({ path: listenedPath }));
          } else {
            callback(makeSnapshot(listenedPath, records.get(listenedPath)));
          }
        });
      }
    }
  }

  const firestore = {
    collection: (parent, ...segments) => reference(parent, ...segments),
    deleteDoc: async (target) => {
      records.delete(target.path);
      notify(target.path);
    },
    doc: (parent, ...segments) => reference(parent, ...segments),
    getDoc: async (target) => makeSnapshot(target.path, records.get(target.path)),
    getDocs: async (target) => snapshotForCollection(target),
    onSnapshot: (target, next, error) => {
      const callbacks = listeners.get(target.path) || [];
      callbacks.push(next);
      listeners.set(target.path, callbacks);
      queueMicrotask(() => {
        try {
          if (target.path.split("/").length % 2 === 0) {
            next(makeSnapshot(target.path, records.get(target.path)));
          } else {
            next(snapshotForCollection(target));
          }
        } catch (caught) {
          error(caught);
        }
      });
      return () => listeners.set(target.path, (listeners.get(target.path) || []).filter((item) => item !== next));
    },
    runTransaction: async (_database, callback) => {
      transactionCount += 1;
      const writes = [];
      const transaction = {
        get: async (target) => makeSnapshot(target.path, records.get(target.path)),
        set: (target, data, options) => writes.push({ target, data, options }),
      };
      await callback(transaction);
      if (failNextWrite) {
        failNextWrite = false;
        throw new Error("network unavailable");
      }
      writes.forEach(({ target, data, options }) => {
        const current = records.get(target.path) || {};
        records.set(target.path, options?.merge ? { ...current, ...data } : data);
        notify(target.path);
      });
    },
    serverTimestamp: () => "server-time",
    setDoc: async (target, data, options) => {
      if (failNextWrite) {
        failNextWrite = false;
        throw new Error("network unavailable");
      }
      const current = records.get(target.path) || {};
      records.set(target.path, options?.merge ? { ...current, ...data } : data);
      notify(target.path);
    },
    limit: (value) => ({ type: "limit", value }),
    orderBy: (field, direction) => ({ type: "orderBy", field, direction }),
    query: (reference, ...constraints) => ({ ...reference, constraints }),
    where: (field, operator, value) => ({ type: "where", field, operator, value }),
  };

  return {
    database,
    firestore,
    records,
    failNextWrite: () => { failNextWrite = true; },
    transactionCount: () => transactionCount,
  };
}

test("migrates existing local records idempotently and scopes them to each user", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const localRecords = {
    date: "2026-10-30",
    meals: [{ id: 1001, name: "Breakfast", calories: 420, protein: 22, carbs: 48, fat: 12, time: 1001 }],
    waterGlasses: 3,
    weightEntries: [{ weight: 67.5, time: 900 }],
    workouts: [{ id: 1002, type: "walking", label: "Walking", minutes: 25, calories: 100, steps: 500, time: 1002 }],
    steps: 500,
  };

  await repository.migrateLegacyDashboard("user-a", "2026-10-30", localRecords);
  const mealPath = [...records.keys()].find((path) => path.startsWith("users/user-a/dashboardDays/2026-10-30/meals/"));
  records.set(mealPath, { ...records.get(mealPath), name: "Cloud copy" });
  await repository.migrateLegacyDashboard("user-a", "2026-10-30", localRecords);
  await repository.migrateLegacyDashboard("user-b", "2026-10-30", localRecords);

  assert.equal(records.size, 8);
  const userARecords = [...records.entries()].filter(([path]) => path.startsWith("users/user-a/"));
  const userBRecords = [...records.entries()].filter(([path]) => path.startsWith("users/user-b/"));
  assert.equal(userARecords.length, 4);
  assert.equal(userBRecords.length, 4);
  assert.ok(userARecords.every(([, record]) => record.uid === "user-a" || record.date === "2026-10-30"));

  const dashboard = await repository.loadDashboardSnapshot("user-a", "2026-10-30");
  assert.equal(dashboard.meals.length, 1);
  assert.equal(dashboard.meals[0].name, "Cloud copy");
  assert.equal(dashboard.workouts.length, 1);
  assert.equal(dashboard.weightEntries.length, 1);
  assert.equal(dashboard.waterGlasses, 3);
  assert.equal(dashboard.steps, 500);
});

test("coalesces concurrent dashboard initialization and preserves the highest legacy counters", async () => {
  const { database, firestore, records, transactionCount } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const date = "2026-10-30";

  await Promise.all([
    repository.migrateLegacyDashboard("user-a", date, { waterGlasses: 4, steps: 800 }),
    repository.migrateLegacyDashboard("user-a", date, { waterGlasses: 2, steps: 500 }),
  ]);

  assert.equal(transactionCount(), 2);
  assert.equal(records.get(`users/user-a/dashboardDays/${date}`).waterGlasses, 4);
  assert.equal(records.get(`users/user-a/dashboardDays/${date}`).steps, 800);
});

test("keeps client-generated meal IDs stable when an immediate edit reuses the optimistic ID", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const date = "2026-10-30";
  const meal = {
    id: "meal-client-entry",
    name: "Original meal",
    calories: 300,
    protein: 15,
    carbs: 40,
    fat: 10,
  };

  await repository.saveDashboardMeal("user-a", date, meal);
  await repository.saveDashboardMeal(
    "user-a",
    date,
    { ...meal, name: "Updated meal" },
    meal.id
  );

  const dashboard = await repository.loadDashboardSnapshot("user-a", date);
  assert.equal(records.size, 2);
  assert.equal(dashboard.meals.length, 1);
  assert.equal(dashboard.meals[0].id, meal.id);
  assert.equal(dashboard.meals[0].name, "Updated meal");
});

test("saves user-scoped entries, preserves cloud day values, and increments water transactionally", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  await repository.migrateLegacyDashboard("user-a", "2026-10-30", {
    waterGlasses: 9,
    steps: 1200,
    meals: [],
    workouts: [],
    weightEntries: [],
  });
  await repository.addWaterGlass("user-a", "2026-10-30");
  await repository.addWaterGlass("user-a", "2026-10-30");
  await repository.addManualSteps("user-a", "2026-10-30", 300);
  await repository.saveDashboardMeal("user-a", "2026-10-30", {
    id: "meal-entry",
    name: "Lunch",
    calories: 550,
    protein: 35,
    carbs: 50,
    fat: 18,
    fiber: 8,
    time: 2000,
  });

  const day = records.get("users/user-a/dashboardDays/2026-10-30");
  assert.equal(day.waterGlasses, 10);
  assert.equal(day.steps, 1500);
  const mealRecord = [...records.entries()].find(([path]) => path.includes("/meals/"));
  assert.equal(mealRecord[1].uid, "user-a");
  assert.equal(mealRecord[1].fiber, 8);

  await repository.deleteDashboardMeal("user-a", "2026-10-30", mealRecord[1].id);
  assert.equal(records.has(mealRecord[0]), false);
  const afterDelete = await repository.loadDashboardSnapshot("user-a", "2026-10-30");
  assert.deepEqual(afterDelete.meals, []);
  await assert.rejects(repository.deleteDashboardMeal("user-b", "2026-10-30", ""), /valid meal record/);
});

test("keeps blank optional meal nutrients unavailable when saving", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);

  const meal = await repository.saveDashboardMeal("user-a", "2026-10-30", {
    id: "meal-with-missing-macros",
    name: "Meal",
    calories: 0,
    protein: "",
    carbs: " ",
    fat: null,
    fiber: undefined,
    time: 2000,
  });
  const saved = records.get(`users/user-a/dashboardDays/2026-10-30/meals/${meal.id}`);

  assert.equal(saved.protein, null);
  assert.equal(saved.carbs, null);
  assert.equal(saved.fat, null);
  assert.equal(saved.fiber, null);
});

test("keeps unavailable manual workout calories null", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);

  const workout = await repository.saveDashboardWorkout("user-a", "2026-10-30", {
    id: "workout-without-calories",
    type: "walking",
    label: "Walking",
    minutes: 20,
    calories: null,
    steps: 0,
    time: 2000,
  });
  const saved = records.get(`users/user-a/dashboardDays/2026-10-30/manualWorkouts/${workout.id}`);

  assert.equal(saved.calories, null);
});

test("meal and weight edits update their existing records without creating duplicates", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const meal = await repository.saveDashboardMeal("user-a", "2026-10-30", {
    id: "meal-to-edit",
    name: "Original meal",
    calories: 400,
    protein: null,
    carbs: null,
    fat: null,
    fiber: null,
    time: 2000,
  });
  await repository.saveDashboardMeal("user-a", "2026-10-30", {
    ...meal,
    name: "Updated meal",
    calories: 520,
    time: 2000,
  }, meal.id);
  const weight = await repository.saveWeightEntry("user-a", {
    id: "weight-to-edit",
    weight: 68,
    time: 3000,
  });
  await repository.saveWeightEntry("user-a", { ...weight, weight: 67.5, time: 3000 }, weight.id);

  assert.equal(records.get(`users/user-a/dashboardDays/2026-10-30/meals/${meal.id}`).name, "Updated meal");
  assert.equal(records.get(`users/user-a/weightEntries/${weight.id}`).weight, 67.5);
  assert.equal([...records.keys()].filter((path) => path.includes("/meals/")).length, 1);
  assert.equal([...records.keys()].filter((path) => path.includes("/weightEntries/")).length, 1);
});

test("invalid meal and weight edits leave existing records unchanged", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const meal = await repository.saveDashboardMeal("user-a", "2026-10-30", {
    id: "valid-meal",
    name: "Meal",
    calories: 400,
    time: 2000,
  });
  const weight = await repository.saveWeightEntry("user-a", {
    id: "valid-weight",
    weight: 68,
    time: 3000,
  });

  await assert.rejects(repository.saveDashboardMeal("user-a", "2026-10-30", {
    ...meal,
    name: "   ",
    calories: -1,
  }, meal.id), /valid calorie value/);
  await assert.rejects(repository.saveWeightEntry("user-a", {
    ...weight,
    weight: 0,
  }, weight.id), /Weight must be between/);

  assert.equal(records.get(`users/user-a/dashboardDays/2026-10-30/meals/${meal.id}`).name, "Meal");
  assert.equal(records.get(`users/user-a/weightEntries/${weight.id}`).weight, 68);
});

test("replaying the same manual workout does not duplicate its step increment", async () => {
  const { database, firestore, records } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const workout = {
    id: "same-workout",
    type: "walking",
    label: "Walking",
    minutes: 25,
    calories: null,
    steps: 800,
    time: 2000,
  };

  await repository.saveDashboardWorkout("user-a", "2026-10-30", workout);
  await repository.saveDashboardWorkout("user-a", "2026-10-30", workout);

  assert.equal(records.get("users/user-a/dashboardDays/2026-10-30").steps, 800);
  assert.equal([...records.keys()].filter((path) => path.includes("/manualWorkouts/")).length, 1);
});

test("absolute water updates and retried record saves are idempotent", async () => {
  const { database, firestore, records, failNextWrite } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  await repository.setWaterGlasses("user-a", "2026-10-30", 4);
  await repository.setWaterGlasses("user-a", "2026-10-30", 4);
  await repository.setWaterGlasses("user-a", "2026-10-30", 2);
  const entry = {
    id: "retry-meal",
    name: "Lunch",
    calories: 400,
    time: 2000,
  };

  failNextWrite();
  await assert.rejects(repository.saveDashboardMeal("user-a", "2026-10-30", entry), /network unavailable/);
  await repository.saveDashboardMeal("user-a", "2026-10-30", entry);

  assert.equal(records.get("users/user-a/dashboardDays/2026-10-30").waterGlasses, 4);
  assert.equal([...records.keys()].filter((path) => path.includes("/meals/")).length, 1);
});

test("loads only the requested user's recent water history", async () => {
  const { database, firestore } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  await repository.migrateLegacyDashboard("user-a", "2026-10-29", { waterGlasses: 2 });
  await repository.migrateLegacyDashboard("user-a", "2026-10-30", { waterGlasses: 5 });
  await repository.migrateLegacyDashboard("user-b", "2026-10-30", { waterGlasses: 9 });

  assert.deepEqual(
    await repository.loadWaterHistory("user-a", "2026-10-30", 2),
    [
      { date: "2026-10-30", waterGlasses: 5 },
      { date: "2026-10-29", waterGlasses: 2 },
    ]
  );
  await assert.rejects(repository.loadWaterHistory("user-a", "2026-10-30", 0), /between 1 and 30/);
});

test("rejects missing users, invalid dates, and invalid activity data", async () => {
  const { database, firestore } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);

  await assert.rejects(repository.loadDashboardSnapshot("", "2026-10-30"), /signed-in user is required/);
  await assert.rejects(repository.addWaterGlass("user-a", "2026-02-30"), /date is invalid/);
  await assert.rejects(repository.addManualSteps("user-a", "2026-10-30", -1), /whole number/);
  await assert.rejects(repository.saveDashboardMeal("user-a", "2026-10-30", {
    name: "Invalid",
    calories: Number.NaN,
  }), /valid calorie value/);
  await assert.rejects(repository.saveWeightEntry("user-a", {
    id: "invalid-weight",
    weight: -1,
    time: 2000,
  }), /Weight must be between/);
  await assert.rejects(repository.saveDashboardWorkout("user-a", "2026-10-30", {
    id: "invalid-workout",
    minutes: 0,
    steps: 0,
  }), /Activity duration/);
});

test("subscribes to user-scoped records and can unsubscribe", async () => {
  const { database, firestore } = createMemoryFirestore();
  const repository = createDashboardRepository(database, firestore);
  const updates = [];
  const unsubscribe = repository.subscribeDashboard(
    "user-a",
    "2026-10-30",
    (dashboard) => updates.push(dashboard),
    (error) => { throw error; }
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  unsubscribe();

  assert.ok(updates.length > 0);
  assert.ok(updates.every((dashboard) => dashboard.date === "2026-10-30"));
});
