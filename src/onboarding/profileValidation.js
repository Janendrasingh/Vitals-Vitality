const supportedGenders = new Set(["Male", "Female", "Non-Binary"]);
const supportedActivityLevels = new Set(["Sedentary", "Moderate", "Very Active"]);
const supportedGoals = new Set(["Weight Loss", "Muscle Gain", "Maintenance"]);

function numericValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isBlank(value) {
  return value === null || value === undefined || (typeof value === "string" && !value.trim());
}

export function validateCoreProfile(profile = {}) {
  const errors = {};
  const fullName = typeof profile.fullName === "string" ? profile.fullName.trim() : "";
  if (!fullName) {
    errors.fullName = "Enter your full name.";
  } else if (fullName.length < 2 || fullName.length > 100 || !/\p{L}/u.test(fullName)) {
    errors.fullName = "Enter a name between 2 and 100 characters that includes a letter.";
  }

  if (isBlank(profile.age)) {
    errors.age = "Enter your age.";
  } else {
    const age = numericValue(profile.age);
    if (age === null || !Number.isInteger(age) || age < 18 || age > 100) {
      errors.age = "Age must be a whole number from 18 to 100.";
    }
  }

  if (isBlank(profile.weight)) {
    errors.weight = "Enter your weight.";
  } else {
    const weight = numericValue(profile.weight);
    if (weight === null) {
      errors.weight = "Enter a valid weight in kilograms.";
    } else if (weight <= 0) {
      errors.weight = "Weight must be greater than zero.";
    } else if (weight < 25 || weight > 350) {
      errors.weight = "Weight must be between 25 and 350 kg for this estimate.";
    }
  }

  if (isBlank(profile.height)) {
    errors.height = "Enter your height.";
  } else {
    const height = numericValue(profile.height);
    if (height === null) {
      errors.height = "Enter a valid height in centimeters.";
    } else if (height <= 0) {
      errors.height = "Height must be greater than zero.";
    } else if (height < 90 || height > 250) {
      errors.height = "Height must be between 90 and 250 cm for this estimate.";
    }
  }

  if (!supportedGenders.has(profile.gender)) errors.gender = "Select a gender.";
  if (!supportedActivityLevels.has(profile.activity)) errors.activity = "Select an activity level.";
  if (!supportedGoals.has(profile.goal)) errors.goal = "Select a fitness goal.";

  return errors;
}

export function validateLifestyleProfile(profile = {}) {
  const errors = {};

  if (!isBlank(profile.targetWeight)) {
    const targetWeight = numericValue(profile.targetWeight);
    if (targetWeight === null) {
      errors.targetWeight = "Enter a valid target weight in kilograms, or leave it blank.";
    } else if (targetWeight <= 0) {
      errors.targetWeight = "Target weight must be greater than zero.";
    } else if (targetWeight < 25 || targetWeight > 350) {
      errors.targetWeight = "Target weight must be between 25 and 350 kg.";
    }
  }

  const activityScore = numericValue(profile.activityScore);
  if (activityScore === null || !Number.isInteger(activityScore) || activityScore < 0 || activityScore > 100) {
    errors.activityScore = "Choose an activity score from 0 to 100.";
  }

  if (profile.typicalDay !== undefined && profile.typicalDay !== null) {
    if (typeof profile.typicalDay !== "string") {
      errors.typicalDay = "Describe your typical day using text, or leave it blank.";
    } else if (profile.typicalDay.length > 2000) {
      errors.typicalDay = "Your description must be 2,000 characters or fewer.";
    }
  }

  return errors;
}

export function validateOnboardingProfile(profile = {}) {
  return {
    ...validateCoreProfile(profile),
    ...validateLifestyleProfile(profile),
  };
}

export function runIfProfileValid(profile, validator, action) {
  const errors = validator(profile);
  const isValid = Object.keys(errors).length === 0;
  if (isValid) action();
  return { errors, isValid };
}

export function updateFieldErrors(errors, field, profile, validator) {
  if (!Object.hasOwn(errors, field)) return errors;

  const nextErrors = { ...errors };
  const error = validator(profile)[field];
  if (error) nextErrors[field] = error;
  else delete nextErrors[field];
  return nextErrors;
}
