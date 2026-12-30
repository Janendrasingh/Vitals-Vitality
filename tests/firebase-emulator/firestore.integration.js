import assert from "node:assert/strict";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import * as firestore from "firebase/firestore";
import { createDashboardRepository } from "../../src/firebase/dashboardRepository.js";
import { createNutritionPlanRepository } from "../../src/firebase/nutritionPlans.js";
import { createUserProfileRepository } from "../../src/firebase/userProfile.js";
import { calculateDailyNutritionBalance } from "../../src/nutrition/dailyNutritionBalance.js";
import { calculateNutritionTargets } from "../../src/nutrition/nutritionCalculator.js";

const projectId = "demo-vitals-and-vitality";
const dateOne = "2026-12-29";
const dateTwo = "2026-12-30";
const password = "Emulator-Only-Password-42";
const apps = [];
let identities = [];

function appConfiguration(name) {
  const app = initializeApp({
    apiKey: "demo-api-key",
    authDomain: `${projectId}.firebaseapp.com`,
    projectId,
    appId: `1:123456789:web:${name}`,
  }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const database = firestore.getFirestore(app);
  firestore.connectFirestoreEmulator(database, "127.0.0.1", 8080);
  return { app, auth, database };
}

async function registerIdentity(label) {
  const context = appConfiguration(`phase522-${label}-${Date.now()}`);
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
  const credential = await createUserWithEmailAndPassword(context.auth, email, password);
  return { ...context, email, user: credential.user };
}

function waitForAuthState(auth, uid) {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Timed out waiting for auth state ${uid || "signed out"}.`));
    }, 5000);
    unsubscribe = onAuthStateChanged(auth, (user) => {
      if ((user?.uid ?? null) !== uid) return;
      clearTimeout(timeout);
      unsubscribe();
      resolve(user);
    }, (error) => {
      clearTimeout(timeout);
      unsubscribe();
      reject(error);
    });
  });
}

async function assertPermissionDenied(operation) {
  await assert.rejects(operation, (error) => error?.code === "permission-denied");
}

function createProfileRepository(identity) {
  return createUserProfileRepository(identity.database, firestore);
}

function createPlanRepository(identity) {
  return createNutritionPlanRepository(identity.database, firestore);
}

function createDashboardRecordsRepository(identity) {
  return createDashboardRepository(identity.database, firestore);
}

test("Auth Emulator registers users and verifies sign-in, invalid credentials, logout, and identity changes", async () => {
  identities = [
    await registerIdentity("owner-a"),
    await registerIdentity("owner-b"),
  ];
  const [owner] = identities;
  assert.equal(owner.auth.currentUser.uid, owner.user.uid);
  assert.equal((await waitForAuthState(owner.auth, owner.user.uid)).email, owner.email);

  await signOut(owner.auth);
  assert.equal(await waitForAuthState(owner.auth, null), null);
  await assert.rejects(
    signInWithEmailAndPassword(owner.auth, owner.email, "wrong-password"),
    (error) => ["auth/invalid-credential", "auth/wrong-password"].includes(error?.code)
  );

  const signedIn = await signInWithEmailAndPassword(owner.auth, owner.email, password);
  assert.equal(signedIn.user.uid, owner.user.uid);
  assert.equal((await waitForAuthState(owner.auth, owner.user.uid)).uid, owner.user.uid);
  await signOut(owner.auth);
  await waitForAuthState(owner.auth, null);
  await signInWithEmailAndPassword(owner.auth, owner.email, password);
  await waitForAuthState(owner.auth, owner.user.uid);
});

test("Firestore profile repository creates, updates, reloads, and isolates user profiles", async () => {
  const [ownerA, ownerB] = identities;
  const profilesA = createProfileRepository(ownerA);
  const profilesB = createProfileRepository(ownerB);
  const initial = await profilesA.loadOrCreateUserProfile(ownerA.user);

  assert.equal(initial.profile.uid, ownerA.user.uid);
  assert.equal(initial.profile.activityScore, 50);
  assert.deepEqual(initial.profile.diets, []);
  assert.ok(initial.createdAt);

  await profilesB.loadOrCreateUserProfile(ownerB.user);
  const updatedProfile = {
    ...initial.profile,
    fullName: "Emulator User A",
    age: "30",
    weight: "70",
    height: "175",
    gender: "Male",
    activity: "Moderate",
    goal: "Maintenance",
    onboardingComplete: true,
    foodPreferences: ["rice"],
  };
  await profilesA.saveUserProfile(ownerA.user, updatedProfile, initial.createdAt);
  const restored = await profilesA.loadOrCreateUserProfile(ownerA.user);

  assert.equal(restored.profile.fullName, "Emulator User A");
  assert.deepEqual(restored.profile.foodPreferences, ["rice"]);
  assert.equal(restored.profile.onboardingComplete, true);
  assert.equal(restored.createdAt.toMillis(), initial.createdAt.toMillis());

  const ownerAProfile = firestore.doc(ownerB.database, "users", ownerA.user.uid);
  await assertPermissionDenied(firestore.getDoc(ownerAProfile));
  await assertPermissionDenied(firestore.setDoc(ownerAProfile, {
    ...updatedProfile,
    uid: ownerA.user.uid,
  }));
  await assertPermissionDenied(firestore.getDoc(
    firestore.doc(ownerB.database, "users", ownerA.user.uid, "nutritionPlans", dateOne)
  ));
  await assertPermissionDenied(firestore.getDoc(
    firestore.doc(ownerB.database, "users", ownerA.user.uid, "dashboardDays", dateTwo, "meals", "phase522-meal")
  ));
  await assertPermissionDenied(firestore.updateDoc(
    firestore.doc(ownerA.database, "users", ownerA.user.uid),
    { diets: "not-an-array" }
  ));
});

test("nutrition plans use current profile targets while preserving prior dates and users", async () => {
  const [ownerA, ownerB] = identities;
  const plansA = createPlanRepository(ownerA);
  const plansB = createPlanRepository(ownerB);
  const dayOneProfile = {
    age: "30",
    weight: "70",
    height: "175",
    gender: "Male",
    activity: "Moderate",
    goal: "Weight Loss",
  };
  const dayOneTargets = calculateNutritionTargets(dayOneProfile);
  assert.equal(dayOneTargets.available, true);
  await plansA.saveNutritionPlan(ownerA.user.uid, dateOne, dayOneTargets);

  const dayTwoProfile = { ...dayOneProfile, weight: "75", goal: "Muscle Gain" };
  const dayTwoTargets = calculateNutritionTargets(dayTwoProfile);
  assert.equal(dayTwoTargets.available, true);
  await plansA.saveNutritionPlan(ownerA.user.uid, dateTwo, dayTwoTargets);
  const maintenanceTargets = calculateNutritionTargets({ ...dayTwoProfile, goal: "Maintenance" });
  await plansA.saveNutritionPlan(ownerA.user.uid, dateTwo, maintenanceTargets);

  const storedDayOne = await plansA.loadNutritionPlan(ownerA.user.uid, dateOne);
  const storedDayTwo = await plansA.loadNutritionPlan(ownerA.user.uid, dateTwo);
  assert.equal(storedDayOne.goal, "Weight Loss");
  assert.equal(storedDayOne.calorieTarget, dayOneTargets.calorieTarget);
  assert.equal(storedDayTwo.goal, "Maintenance");
  assert.equal(storedDayTwo.calorieTarget, maintenanceTargets.calorieTarget);
  assert.equal(await plansB.loadNutritionPlan(ownerB.user.uid, dateOne), null);
  await plansB.saveNutritionPlan(ownerB.user.uid, dateOne, dayTwoTargets);
  assert.equal((await plansA.loadNutritionPlan(ownerA.user.uid, dateOne)).goal, "Weight Loss");

  for (const goal of ["Weight Loss", "Muscle Gain", "Maintenance"]) {
    const targets = calculateNutritionTargets({ ...dayOneProfile, goal });
    assert.equal(targets.available, true);
  }
  const unavailableTargets = calculateNutritionTargets({ ...dayOneProfile, weight: "" });
  assert.equal(unavailableTargets.available, false);
  await assert.rejects(
    plansA.saveNutritionPlan(ownerA.user.uid, "2026-12-31", unavailableTargets),
    /goal is invalid|must be a positive number/
  );
});

test("dashboard meals, hydration, weight, and activity persist through Firestore rules", async () => {
  const [ownerA, ownerB] = identities;
  const recordsA = createDashboardRecordsRepository(ownerA);
  const recordsB = createDashboardRecordsRepository(ownerB);
  const now = Date.now();
  const meal = await recordsA.saveDashboardMeal(ownerA.user.uid, dateTwo, {
    id: "phase522-meal",
    name: "Test meal",
    calories: 450,
    protein: 30,
    carbs: 55,
    fat: 12,
    fiber: null,
    time: now,
  });
  const updatedMeal = await recordsA.saveDashboardMeal(ownerA.user.uid, dateTwo, {
    ...meal,
    name: "Updated test meal",
    calories: 520,
    time: meal.loggedAt,
  }, meal.id);
  assert.equal(updatedMeal.id, meal.id);
  assert.equal(updatedMeal.loggedAt, meal.loggedAt);

  const incompleteMeal = await recordsA.saveDashboardMeal(ownerA.user.uid, dateTwo, {
    id: "phase522-incomplete-meal",
    name: "Incomplete meal",
    calories: 200,
    protein: null,
    carbs: null,
    fat: null,
    time: now + 1,
  });
  const firstSnapshot = await recordsA.loadDashboardSnapshot(ownerA.user.uid, dateTwo);
  assert.equal(firstSnapshot.meals.length, 2);
  assert.equal(firstSnapshot.meals.find((entry) => entry.id === meal.id).name, "Updated test meal");
  assert.equal(firstSnapshot.meals.find((entry) => entry.id === incompleteMeal.id).protein, null);

  const balance = calculateDailyNutritionBalance({
    calorieTarget: 2000,
    proteinTarget: 120,
    carbohydrateTarget: 220,
    fatTarget: 65,
  }, firstSnapshot.meals);
  assert.equal(balance.consumed.calories, 720);
  assert.equal(balance.consumed.protein, null);

  await recordsA.deleteDashboardMeal(ownerA.user.uid, dateTwo, incompleteMeal.id);
  const afterDelete = await recordsA.loadDashboardSnapshot(ownerA.user.uid, dateTwo);
  assert.equal(afterDelete.meals.length, 1);
  assert.equal(calculateDailyNutritionBalance({
    calorieTarget: 2000,
    proteinTarget: 120,
    carbohydrateTarget: 220,
    fatTarget: 65,
  }, afterDelete.meals).consumed.calories, 520);

  await recordsA.setWaterGlasses(ownerA.user.uid, dateTwo, 4);
  await recordsA.setWaterGlasses(ownerA.user.uid, dateTwo, 4);
  await recordsA.setWaterGlasses(ownerA.user.uid, dateTwo, 2);
  await recordsA.setWaterGlasses(ownerA.user.uid, dateOne, 3);
  await recordsA.addWaterGlass(ownerA.user.uid, dateTwo);
  assert.deepEqual(await recordsA.loadWaterHistory(ownerA.user.uid, dateTwo, 2), [
    { date: dateTwo, waterGlasses: 5 },
    { date: dateOne, waterGlasses: 3 },
  ]);
  const weight = await recordsA.saveWeightEntry(ownerA.user.uid, {
    id: "phase522-weight",
    weight: 68,
    time: now,
  });
  const editedWeight = await recordsA.saveWeightEntry(ownerA.user.uid, {
    ...weight,
    weight: 67.5,
    time: weight.loggedAt,
  }, weight.id);
  assert.equal(editedWeight.id, weight.id);
  assert.equal(editedWeight.loggedAt, weight.loggedAt);

  const workout = {
    id: "phase522-workout",
    type: "walking",
    label: "Walking",
    minutes: 25,
    calories: 120,
    steps: 800,
    time: now,
  };
  await recordsA.saveDashboardWorkout(ownerA.user.uid, dateTwo, workout);
  await recordsA.saveDashboardWorkout(ownerA.user.uid, dateTwo, workout);
  const finalSnapshot = await recordsA.loadDashboardSnapshot(ownerA.user.uid, dateTwo);
  assert.equal(finalSnapshot.waterGlasses, 5);
  assert.equal(finalSnapshot.steps, 800);
  assert.equal(finalSnapshot.weightEntries.length, 1);
  assert.equal(finalSnapshot.weightEntries[0].weight, 67.5);
  assert.equal(finalSnapshot.weightEntries[0].time, now);
  assert.equal(finalSnapshot.workouts.length, 1);
  assert.equal(finalSnapshot.workouts[0].calories, 120);
  assert.equal(calculateDailyNutritionBalance({
    calorieTarget: 2000,
    proteinTarget: 120,
    carbohydrateTarget: 220,
    fatTarget: 65,
  }, finalSnapshot.meals).consumed.calories, 520);

  const otherUsersSnapshot = await recordsB.loadDashboardSnapshot(ownerB.user.uid, dateTwo);
  assert.deepEqual(otherUsersSnapshot.meals, []);
  assert.equal(otherUsersSnapshot.waterGlasses, 0);
  assert.equal(otherUsersSnapshot.weightEntries.length, 0);
});

test("Firestore rules deny unauthenticated access and client writes to server-managed records", async () => {
  const [ownerA] = identities;
  const guest = appConfiguration(`phase522-guest-${Date.now()}`);
  const userPath = firestore.doc(guest.database, "users", ownerA.user.uid);

  await assertPermissionDenied(firestore.getDoc(userPath));
  await assertPermissionDenied(firestore.getDoc(
    firestore.doc(guest.database, "users", ownerA.user.uid, "dashboardDays", dateTwo)
  ));
  await assertPermissionDenied(firestore.setDoc(
    firestore.doc(ownerA.database, "users", ownerA.user.uid, "fitnessDaily", dateTwo),
    { uid: ownerA.user.uid }
  ));
  await assertPermissionDenied(firestore.setDoc(
    firestore.doc(ownerA.database, "users", ownerA.user.uid, "privateIntegrations", "google_health"),
    { uid: ownerA.user.uid }
  ));
  await assertPermissionDenied(firestore.setDoc(
    firestore.doc(ownerA.database, "users", ownerA.user.uid, "workouts", "provider-workout"),
    { uid: ownerA.user.uid }
  ));
});

after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
});
