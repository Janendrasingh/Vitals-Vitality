import assert from "node:assert/strict";
import test from "node:test";
import {
  runIfProfileValid,
  updateFieldErrors,
  validateCoreProfile,
  validateLifestyleProfile,
  validateOnboardingProfile,
} from "./profileValidation.js";

const validProfile = {
  fullName: "Taylor Morgan",
  age: "30",
  weight: "70",
  height: "175",
  gender: "Female",
  activity: "Moderate",
  goal: "Maintenance",
  targetWeight: "",
  activityScore: 50,
  typicalDay: "",
};

test("core profile validation reports missing required values", () => {
  const errors = validateCoreProfile({});

  for (const field of ["fullName", "age", "weight", "height", "gender", "activity", "goal"]) {
    assert.ok(errors[field], `expected a validation error for ${field}`);
  }
});

test("core profile validation rejects malformed and unsupported measurements", () => {
  const errors = validateCoreProfile({
    ...validProfile,
    fullName: " ",
    age: "18.5",
    weight: "-1",
    height: "not a number",
  });

  assert.match(errors.fullName, /full name/i);
  assert.match(errors.age, /whole number/i);
  assert.match(errors.weight, /greater than zero/i);
  assert.match(errors.height, /valid height/i);

  assert.ok(validateCoreProfile({ ...validProfile, age: "17" }).age);
  assert.ok(validateCoreProfile({ ...validProfile, weight: "351" }).weight);
  assert.ok(validateCoreProfile({ ...validProfile, height: "89" }).height);
});

test("a complete core profile accepts the available gender options", () => {
  assert.deepEqual(validateCoreProfile(validProfile), {});
  assert.deepEqual(validateCoreProfile({ ...validProfile, gender: "Non-Binary" }), {});
});

test("optional lifestyle text and target weight may remain blank", () => {
  assert.deepEqual(validateLifestyleProfile({
    targetWeight: "",
    activityScore: 50,
    typicalDay: "",
  }), {});
  assert.deepEqual(validateLifestyleProfile({
    activityScore: 100,
  }), {});
});

test("lifestyle validation rejects invalid target weights and activity scores", () => {
  const errors = validateLifestyleProfile({
    targetWeight: "-5",
    activityScore: "not numeric",
    typicalDay: "x".repeat(2001),
  });

  assert.match(errors.targetWeight, /greater than zero/i);
  assert.match(errors.activityScore, /0 to 100/i);
  assert.match(errors.typicalDay, /2,000 characters/i);
  assert.ok(validateLifestyleProfile({ targetWeight: "abc", activityScore: 50 }).targetWeight);
  assert.ok(validateLifestyleProfile({ targetWeight: "351", activityScore: 50 }).targetWeight);
});

test("field errors clear when corrected and remain while still invalid", () => {
  const initialErrors = validateCoreProfile({});
  const stillInvalid = updateFieldErrors(
    initialErrors,
    "fullName",
    { ...validProfile, fullName: "A" },
    validateCoreProfile
  );
  assert.ok(stillInvalid.fullName);

  const corrected = updateFieldErrors(
    stillInvalid,
    "fullName",
    { ...validProfile, fullName: "Alex Morgan" },
    validateCoreProfile
  );
  assert.equal(corrected.fullName, undefined);
  assert.ok(corrected.age);
});

test("navigation is blocked until the supplied profile validator passes", () => {
  let navigated = false;
  const blocked = runIfProfileValid({}, validateCoreProfile, () => {
    navigated = true;
  });

  assert.equal(blocked.isValid, false);
  assert.ok(blocked.errors.fullName);
  assert.equal(navigated, false);

  const allowed = runIfProfileValid(validProfile, validateOnboardingProfile, () => {
    navigated = true;
  });
  assert.equal(allowed.isValid, true);
  assert.deepEqual(allowed.errors, {});
  assert.equal(navigated, true);
});

test("summary validation checks required profile and lifestyle fields together", () => {
  const errors = validateOnboardingProfile({
    ...validProfile,
    weight: "",
    targetWeight: "0",
  });

  assert.ok(errors.weight);
  assert.ok(errors.targetWeight);
});
