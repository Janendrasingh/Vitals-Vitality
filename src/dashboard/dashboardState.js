function emptyDashboardState(date) {
  return {
    date,
    meals: [],
    waterGlasses: 0,
    weightEntries: [],
    workouts: [],
    steps: 0,
  };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function readRecords(source, field, problems) {
  if (source[field] === undefined) return [];
  if (!Array.isArray(source[field])) {
    problems.push(field);
    return [];
  }
  const records = source[field].filter(isRecord);
  if (records.length !== source[field].length) problems.push(field);
  return records;
}

function readDailyValues(source, problems) {
  let waterGlasses = 0;
  if (source.waterGlasses !== undefined) {
    if (Number.isInteger(source.waterGlasses) && source.waterGlasses >= 0 && source.waterGlasses <= 10) {
      waterGlasses = source.waterGlasses;
    } else {
      problems.push("waterGlasses");
    }
  }

  let steps = 0;
  if (source.steps !== undefined) {
    if (Number.isSafeInteger(source.steps) && source.steps >= 0) steps = source.steps;
    else problems.push("steps");
  }

  return {
    meals: readRecords(source, "meals", problems),
    waterGlasses,
    workouts: readRecords(source, "workouts", problems),
    steps,
  };
}

function readPendingOperations(source, problems) {
  if (source.pendingOperations === undefined) return [];
  if (!Array.isArray(source.pendingOperations)) {
    problems.push("pendingOperations");
    return [];
  }

  return source.pendingOperations.filter((operation) => {
    const supportedType = ["meal", "weight", "workout", "water"].includes(operation?.type);
    const validKey = typeof operation?.key === "string" && operation.key.length <= 300;
    const validDate = isValidDateKey(operation?.date);
    const validValue = operation?.type === "water"
      ? Number.isInteger(operation.waterGlasses) && operation.waterGlasses >= 0 && operation.waterGlasses <= 10
      : isRecord(operation?.entry)
        && typeof operation.entry.id === "string"
        && operation.entry.id.trim().length > 0
        && operation.entry.id.length <= 200
        && !operation.entry.id.includes("/");
    const validExistingId = operation?.existingId === undefined
      || (typeof operation.existingId === "string"
        && operation.existingId.trim().length > 0
        && operation.existingId.length <= 200
        && !operation.existingId.includes("/"));
    if (isRecord(operation) && supportedType && validKey && validDate && validValue && validExistingId) {
      return true;
    }
    problems.push("pendingOperations");
    return false;
  });
}

export function mergeDashboardHistory(history, day) {
  if (!isValidDateKey(day?.date)) return history;
  const next = {
    date: day.date,
    meals: Array.isArray(day.meals) ? day.meals : [],
    waterGlasses: Number.isInteger(day.waterGlasses) ? Math.min(Math.max(day.waterGlasses, 0), 10) : 0,
    workouts: Array.isArray(day.workouts) ? day.workouts : [],
    steps: Number.isSafeInteger(day.steps) ? Math.max(day.steps, 0) : 0,
  };
  return [...history.filter((entry) => entry.date !== day.date), next]
    .sort((left, right) => left.date.localeCompare(right.date));
}

export function parseDashboardState(serialized, date) {
  if (serialized === null) {
    return {
      state: emptyDashboardState(date),
      archivedDays: [],
      pendingOperations: [],
      error: "",
      preserveStoredValue: false,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    return {
      state: emptyDashboardState(date),
      archivedDays: [],
      pendingOperations: [],
      error: "Saved dashboard data could not be read. The stored value was left untouched.",
      preserveStoredValue: true,
    };
  }

  if (!isRecord(parsed)) {
    return {
      state: emptyDashboardState(date),
      archivedDays: [],
      pendingOperations: [],
      error: "Saved dashboard data has an invalid structure. The stored value was left untouched.",
      preserveStoredValue: true,
    };
  }

  const problems = [];
  const weightEntries = readRecords(parsed, "weightEntries", problems);
  const dailyValues = readDailyValues(parsed, problems);
  const pendingOperations = readPendingOperations(parsed, problems);
  let archivedDays = [];
  if (parsed.history !== undefined) {
    if (!Array.isArray(parsed.history)) {
      problems.push("history");
    } else {
      for (const entry of parsed.history) {
        if (!isRecord(entry) || !isValidDateKey(entry.date)) {
          problems.push("history");
          continue;
        }
        const entryProblems = [];
        const values = readDailyValues(entry, entryProblems);
        if (entryProblems.length) problems.push("history");
        archivedDays = mergeDashboardHistory(archivedDays, { date: entry.date, ...values });
      }
    }
  }
  const hasSavedDate = parsed.date !== undefined && parsed.date !== null && parsed.date !== "";
  const dateIsValid = !hasSavedDate || isValidDateKey(parsed.date);

  if (!dateIsValid) problems.push("date");
  if (hasSavedDate && dateIsValid && parsed.date !== date) {
    const mergedHistory = mergeDashboardHistory(archivedDays, {
      date: parsed.date,
      ...dailyValues,
    });
    return {
      state: { ...emptyDashboardState(date), weightEntries },
      archivedDays: mergedHistory,
      pendingOperations,
      error: problems.length
        ? "Some saved dashboard fields have invalid types. The original stored value was left untouched."
        : "",
      preserveStoredValue: problems.length > 0,
    };
  }

  if (!dateIsValid) {
    return {
      state: { ...emptyDashboardState(date), weightEntries },
      archivedDays,
      pendingOperations,
      error: "Saved dashboard data has an invalid date. The original stored value was left untouched.",
      preserveStoredValue: true,
    };
  }

  return {
    state: {
      date,
      ...dailyValues,
      weightEntries,
    },
    archivedDays,
    pendingOperations,
    error: problems.length
      ? "Some saved dashboard fields have invalid types. The original stored value was left untouched."
      : "",
    preserveStoredValue: problems.length > 0,
  };
}

export function resetDashboardStateForDate(state, date) {
  if (state?.date === date) return state;

  return {
    date,
    meals: [],
    waterGlasses: 0,
    weightEntries: Array.isArray(state?.weightEntries) ? state.weightEntries : [],
    workouts: [],
    steps: 0,
  };
}
