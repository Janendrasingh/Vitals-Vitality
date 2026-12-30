import assert from "node:assert/strict";
import test from "node:test";
import { emptyUserProfile, normalizeProfile } from "./userProfile.js";

test("profile normalization preserves saved optional preferences", () => {
  const data = {
    diets: ["Vegan"],
    foodPreferences: ["rice", "lentils"],
    allergies: ["Peanuts"],
    customAllergies: ["Sesame"],
    activityScore: 65,
  };

  const normalized = normalizeProfile(data);

  assert.deepEqual(normalized.diets, data.diets);
  assert.deepEqual(normalized.foodPreferences, data.foodPreferences);
  assert.deepEqual(normalized.allergies, data.allergies);
  assert.deepEqual(normalized.customAllergies, data.customAllergies);
  assert.deepEqual(data, {
    diets: ["Vegan"],
    foodPreferences: ["rice", "lentils"],
    allergies: ["Peanuts"],
    customAllergies: ["Sesame"],
    activityScore: 65,
  });
});

test("profile normalization preserves invalid saved activity scores for validation", () => {
  assert.equal(normalizeProfile({ activityScore: "invalid" }).activityScore, "invalid");
  assert.equal(normalizeProfile({ activityScore: null }).activityScore, null);
  assert.equal(normalizeProfile({}).activityScore, emptyUserProfile.activityScore);
});
