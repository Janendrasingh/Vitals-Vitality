import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  Droplet,
  Dumbbell,
  Flame,
  LayoutDashboard,
  Leaf,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Utensils,
  Weight,
  X,
} from "lucide-react";
import { loadNutritionPlan, saveNutritionPlan } from "../firebase/nutritionPlans";
import {
  createDashboardEntryId,
  deleteDashboardMeal,
  loadWaterHistory,
  migrateLegacyDashboard,
  saveDashboardMeal,
  saveDashboardWorkout,
  saveWeightEntry,
  setWaterGlasses,
  subscribeDashboard,
} from "../firebase/dashboardRepository";
import { useFitnessIntegration } from "../fitness/useFitnessIntegration";
import { calculateNutritionTargets } from "../nutrition/nutritionCalculator";
import { calculateDailyNutritionBalance } from "../nutrition/dailyNutritionBalance";
import {
  mergeDashboardHistory,
  parseDashboardState,
  resetDashboardStateForDate,
} from "../dashboard/dashboardState.js";
import { calculateProgressPercent } from "../dashboard/progress.js";
import {
  DEFAULT_MEAL_DISTRIBUTION,
  generateDailyMealPlan,
  replaceDailyMealPlanItem,
} from "../nutrition/dailyMealPlan";
import {
  calculateMealNutrition,
  nutritionNutrientLabels,
} from "../nutrition/database/nutritionCalculator";
import { ingredientCategories, ingredients } from "../nutrition/database/ingredients";
import { mealCatalog } from "../nutrition/mealCatalog";
import { recommendMeals } from "../nutrition/mealRecommendations";
import "./Dashboard.css";

const navigation = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "meals", label: "Meal Planner", icon: CalendarDays },
  { id: "recipes", label: "Recipes", icon: Utensils },
  { id: "activity", label: "Activity", icon: Dumbbell },
  { id: "progress", label: "Progress", icon: Flame },
];

const setupNavigation = [
  { label: "Profile & goals", step: 1 },
  { label: "Diet & allergies", step: 2 },
  { label: "Lifestyle", step: 3 },
  { label: "Nutrition summary", step: 4 },
];

const workoutOptions = [
  { id: "strength", label: "Strength training", met: 5 },
  { id: "cardio", label: "Cardio / running", met: 8 },
  { id: "cycling", label: "Cycling", met: 7 },
  { id: "yoga", label: "Yoga / mobility", met: 3 },
  { id: "walking", label: "Walking", met: 3.5 },
];
const DAILY_STEP_REFERENCE_GOAL = 10000;

function formatIngredientCategory(category) {
  return category
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getTodayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function readDashboardState(userId, date = getTodayKey()) {
  try {
    return parseDashboardState(localStorage.getItem(`vitalsDashboard:${userId}`), date);
  } catch {
    return {
      ...parseDashboardState(null, date),
      error: "Saved dashboard data could not be accessed. The stored value was left untouched.",
      preserveStoredValue: true,
    };
  }
}

function executePendingDashboardOperation(userId, operation) {
  if (operation.type === "meal") {
    return saveDashboardMeal(userId, operation.date, operation.entry, operation.existingId ?? null);
  }
  if (operation.type === "weight") {
    return saveWeightEntry(userId, operation.entry, operation.existingId ?? null);
  }
  if (operation.type === "workout") {
    return saveDashboardWorkout(userId, operation.date, operation.entry);
  }
  if (operation.type === "water") {
    return setWaterGlasses(userId, operation.date, operation.waterGlasses);
  }
  throw new Error("This dashboard change cannot be retried.");
}

function firstName(data) {
  return data?.fullName?.trim().split(/\s+/)[0] || "there";
}

function getActivitySummary(workouts, steps, fitnessDaily, fitnessWorkouts) {
  const importedWorkouts = fitnessWorkouts.map((workout) => ({
    id: `${workout.provider}-${workout.sourceWorkoutId}`,
    provider: workout.provider,
    label: workout.activityType === "unknown" ? "Imported workout" : workout.activityType,
    type: recommendationWorkoutType(workout.activityType),
    minutes: workout.durationMinutes,
    calories: workout.activeCaloriesKcal,
    averageHeartRateBpm: workout.averageHeartRateBpm,
    steps: null,
    time: workout.endTimeMs,
  }));
  const allWorkouts = [...workouts, ...importedWorkouts].sort((a, b) => a.time - b.time);
  const manualWorkoutMinutes = workouts.length
    ? workouts.reduce((total, workout) => total + workout.minutes, 0)
    : null;
  const workoutMinutes = fitnessDaily?.workoutDurationMinutes ?? manualWorkoutMinutes;
  const activeCaloriesKcal = fitnessDaily?.activeCaloriesKcal ?? null;
  const reportedSteps = fitnessDaily?.steps ?? (steps > 0 ? steps : null);
  const stepsSource = fitnessDaily?.steps !== null && fitnessDaily?.steps !== undefined
    ? "imported"
    : steps > 0
      ? "manual"
      : "none";
  const hasActivityData = activeCaloriesKcal !== null
    || workoutMinutes !== null
    || reportedSteps !== null
    || allWorkouts.length > 0;
  const intensity = !hasActivityData
    ? "unavailable"
    : (activeCaloriesKcal ?? 0) >= 350 || (workoutMinutes ?? 0) >= 50 || (reportedSteps ?? 0) >= 10000
    ? "high"
    : (activeCaloriesKcal ?? 0) >= 150 || (workoutMinutes ?? 0) >= 20 || (reportedSteps ?? 0) >= 5000
      ? "moderate"
      : "light";
  return {
    activeCaloriesKcal,
    workoutMinutes,
    steps: reportedSteps,
    stepsAvailable: reportedSteps !== null,
    stepsSource,
    intensity,
    allWorkouts,
  };
}

function recommendationWorkoutType(activityType) {
  const type = activityType.toLowerCase();
  if (/(strength|weight|resistance)/.test(type)) return "strength";
  if (/(run|walk|cycl|cardio|hike)/.test(type)) return "cardio";
  return "recovery";
}

function getMealSuggestions({
  diets,
  allergies,
  preferences,
  activity,
  nutrition,
  remainingCalories,
  remainingMacros,
  consumedMealIds,
  consumedMealNames,
}) {
  const latestWorkout = activity.allWorkouts.at(-1);
  const result = recommendMeals({
    source: mealCatalog,
    calorieTarget: nutrition.calorieTarget,
    remainingCalories,
    proteinTarget: nutrition.proteinTarget,
    carbohydrateTarget: nutrition.carbohydrateTarget,
    fatTarget: nutrition.fatTarget,
    remainingProtein: remainingMacros.protein,
    remainingCarbohydrates: remainingMacros.carbs,
    remainingFat: remainingMacros.fat,
    diets,
    allergies,
    preferences,
    consumedMealIds,
    consumedMealNames,
    activity: {
      intensity: activity.intensity,
      latestWorkoutType: latestWorkout?.type,
    },
  });
  const remaining = Number.isFinite(remainingCalories)
    ? `Remaining against your estimated target: ${remainingCalories.toLocaleString()} kcal`
      + (Number.isFinite(remainingMacros.protein) ? ` · ${remainingMacros.protein}g protein` : "")
      + (Number.isFinite(remainingMacros.carbs) ? ` · ${remainingMacros.carbs}g carbohydrates` : "")
      + (Number.isFinite(remainingMacros.fat) ? ` · ${remainingMacros.fat}g fat` : "")
      + ". "
    : "";
  return {
    ...result,
    title: "Today’s meal recommendations",
    subtitle: `${remaining}${latestWorkout
      ? `Activity context includes your ${latestWorkout.label.toLowerCase()} session. Activity calories are not added to your calorie target.`
      : activity.stepsAvailable
        ? `Activity context includes ${activity.steps.toLocaleString()} steps. Activity calories are not added to your calorie target.`
        : "No fitness activity is available today; your estimated calorie target is based on your selected usual activity level."}`,
  };
}

function getLoggedMacroTotal(meals, field) {
  if (!meals.length) return 0;
  if (meals.some((meal) =>
    meal[field] === null || meal[field] === undefined || meal[field] === ""
      || !Number.isFinite(Number(meal[field]))
  )) {
    return null;
  }
  return meals.reduce((total, meal) => total + Number(meal[field]), 0);
}

function DashboardModal({ mode, onClose, onSubmit, currentWeight, editingEntry = null }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [values, setValues] = useState({
    name: editingEntry?.name ?? "",
    calories: editingEntry?.calories == null ? "" : String(editingEntry.calories),
    protein: editingEntry?.protein == null ? "" : String(editingEntry.protein),
    carbs: editingEntry?.carbs == null ? "" : String(editingEntry.carbs),
    fat: editingEntry?.fat == null ? "" : String(editingEntry.fat),
    fiber: editingEntry?.fiber == null ? "" : String(editingEntry.fiber),
    weight: editingEntry?.weight != null ? String(editingEntry.weight) : currentWeight ? String(currentWeight) : "",
    type: "strength",
    minutes: "",
    steps: "",
  });
  const [ingredientRows, setIngredientRows] = useState([]);
  const [mealFormError, setMealFormError] = useState("");
  const isMeal = mode === "meal";
  const isWeight = mode === "weight";
  const title = isMeal
    ? editingEntry ? "Edit meal" : "Log a meal"
    : isWeight
      ? editingEntry ? "Edit weight entry" : "Log your weight"
      : "Log activity";

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeButtonRef.current?.focus();
    function handleDialogKeydown(event) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...dialogRef.current.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])'
      )].filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleDialogKeydown);
    return () => {
      document.removeEventListener("keydown", handleDialogKeydown);
    };
  }, []);
  const update = (field) => (event) => {
    setValues((previous) => ({ ...previous, [field]: event.target.value }));
    if (field === "name" && mealFormError) setMealFormError("");
  };
  const mealCalculation = useMemo(() => {
    const enteredIngredients = ingredientRows
      .filter((row) => row.ingredientId || row.quantityGrams !== "")
      .map((row) => ({
        ingredientId: row.ingredientId,
        quantityGrams: row.quantityGrams === "" ? Number.NaN : Number(row.quantityGrams),
      }));
    return enteredIngredients.length
      ? calculateMealNutrition(enteredIngredients, ingredients)
      : null;
  }, [ingredientRows]);

  function updateIngredientRow(index, field, value) {
    setIngredientRows((previous) => previous.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [field]: value } : row
    ));
    setMealFormError("");
  }

  function addIngredientRow() {
    setIngredientRows((previous) => [...previous, { ingredientId: "", quantityGrams: "" }]);
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (isMeal) {
      if (ingredientRows.length === 0 && !values.name.trim()) {
        setMealFormError("Enter a meal name.");
        return;
      }
      if (mealCalculation) {
        if (!mealCalculation.available) {
          setMealFormError(mealCalculation.errors.join(" "));
          return;
        }
        if (!mealCalculation.verified) {
          setMealFormError("The selected ingredient data is not verified, so it cannot be saved as a calculated meal.");
          return;
        }
        onSubmit({
          name: values.name.trim() || "Calculated ingredient meal",
          calories: mealCalculation.perServing.calories,
          protein: mealCalculation.perServing.protein,
          carbs: mealCalculation.perServing.carbohydrates,
          fat: mealCalculation.perServing.fat,
          fiber: mealCalculation.perServing.fibre,
        }, editingEntry);
        return;
      }
      onSubmit({
        name: values.name.trim(),
        calories: Number(values.calories),
        protein: values.protein === "" ? null : Number(values.protein),
        carbs: values.carbs === "" ? null : Number(values.carbs),
        fat: values.fat === "" ? null : Number(values.fat),
        fiber: values.fiber === "" ? null : Number(values.fiber),
      }, editingEntry);
    } else if (isWeight) {
      onSubmit({ weight: Number(values.weight) }, editingEntry);
    } else {
      const option = workoutOptions.find((item) => item.id === values.type);
      const minutes = Number(values.minutes);
      const calories = Number.isFinite(currentWeight) && currentWeight > 0
        ? Math.round((option?.met || 4) * currentWeight * (minutes / 60))
        : null;
      onSubmit({
        type: values.type,
        label: option?.label || "Activity",
        minutes,
        calories,
        steps: Number(values.steps) || 0,
      }, editingEntry);
    }
  }

  return (
    <div className="dashboard-modal-backdrop" onMouseDown={onClose}>
      <section
        aria-labelledby="dashboard-modal-title"
        aria-modal="true"
        className="dashboard-modal"
        onMouseDown={(event) => event.stopPropagation()}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-green-700">
              {isMeal ? "Meal tracker" : isWeight ? "Progress tracker" : "Activity tracker"}
            </p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900" id="dashboard-modal-title">{title}</h2>
          </div>
          <button aria-label="Close dialog" className="dashboard-icon-button" onClick={onClose} ref={closeButtonRef} type="button">
            <X size={19} />
          </button>
        </div>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {isMeal ? (
            <>
                  <label className="dashboard-field">Meal name<input autoFocus maxLength="120" onChange={update("name")} required={ingredientRows.length === 0} value={values.name} /></label>
                  <label className="dashboard-field">Calories<input disabled={ingredientRows.length > 0} max="20000" min="0" onChange={update("calories")} required={ingredientRows.length === 0} type="number" value={values.calories} /></label>
              <p className="dashboard-modal-hint">Enter nutrition manually, or calculate it from cited ingredient records below.</p>
              <div className="dashboard-macro-inputs">
                <label className="dashboard-field">Protein (g)<input disabled={ingredientRows.length > 0} max="2000" min="0" onChange={update("protein")} step="any" type="number" value={values.protein} /></label>
                <label className="dashboard-field">Carbs (g)<input disabled={ingredientRows.length > 0} max="2000" min="0" onChange={update("carbs")} step="any" type="number" value={values.carbs} /></label>
                <label className="dashboard-field">Fat (g)<input disabled={ingredientRows.length > 0} max="2000" min="0" onChange={update("fat")} step="any" type="number" value={values.fat} /></label>
                <label className="dashboard-field">Fibre (g)<input disabled={ingredientRows.length > 0} max="2000" min="0" onChange={update("fiber")} step="any" type="number" value={values.fiber} /></label>
              </div>
              <section aria-label="Calculate nutrition from ingredients" className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div>
                  <h3 className="font-semibold text-slate-900">Calculate from ingredients</h3>
                  <p className="mt-1 text-xs text-slate-600">Enter grams in the same preparation state shown for each ingredient. No cooking-yield adjustment is assumed.</p>
                </div>
                {ingredientRows.map((row, index) => {
                  const selectedIngredient = ingredients.find((ingredient) => ingredient.id === row.ingredientId);
                  return (
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_130px_auto]" key={`ingredient-${index}`}>
                      <label className="dashboard-field">
                        Ingredient
                        <select
                          onChange={(event) => updateIngredientRow(index, "ingredientId", event.target.value)}
                          required
                          value={row.ingredientId}
                        >
                          <option value="">Select an ingredient</option>
                          {ingredientCategories.map((category) => (
                            <optgroup key={category} label={formatIngredientCategory(category)}>
                              {ingredients
                                .filter((ingredient) =>
                                  ingredient.category === category
                                  && !ingredientRows.some((other, otherIndex) =>
                                    otherIndex !== index && other.ingredientId === ingredient.id
                                  )
                                )
                                .map((ingredient) => (
                                  <option key={ingredient.id} value={ingredient.id}>
                                    {ingredient.name} ({ingredient.preparationState})
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>
                      <label className="dashboard-field">
                        Quantity (g)
                        <input
                          min="0.1"
                          onChange={(event) => updateIngredientRow(index, "quantityGrams", event.target.value)}
                          required
                          step="0.1"
                          type="number"
                          value={row.quantityGrams}
                        />
                      </label>
                      <button
                        aria-label={`Remove ingredient ${index + 1}`}
                        className="dashboard-icon-button self-end"
                        onClick={() => {
                          setIngredientRows((previous) => previous.filter((_, rowIndex) => rowIndex !== index));
                          setMealFormError("");
                        }}
                        type="button"
                      >
                        <Trash2 size={16} />
                      </button>
                      {selectedIngredient && (
                        <p className="text-xs text-slate-500 sm:col-span-2">
                          Source basis: {selectedIngredient.quantityBasis}. Nutrients are per 100 g.
                        </p>
                      )}
                    </div>
                  );
                })}
                <button className="dashboard-secondary-button" onClick={addIngredientRow} type="button">
                  <Plus size={15} /> Add ingredient
                </button>
                {mealCalculation && (
                  <div aria-live="polite" className="rounded-lg bg-green-50 p-3 text-sm text-slate-700">
                    {mealCalculation.available ? (
                      <>
                        <p className="font-semibold text-slate-900">
                          {mealCalculation.verified ? "Calculated from verified ingredient records" : "Calculated values include unverified data"}
                        </p>
                        <p className="mt-1">
                          {nutritionNutrientLabels.calories}: {mealCalculation.perServing.calories} ·
                          {" "}{nutritionNutrientLabels.protein}: {mealCalculation.perServing.protein} ·
                          {" "}{nutritionNutrientLabels.carbohydrates}: {mealCalculation.perServing.carbohydrates} ·
                          {" "}{nutritionNutrientLabels.fat}: {mealCalculation.perServing.fat} ·
                          {" "}{nutritionNutrientLabels.fibre}: {mealCalculation.perServing.fibre}
                        </p>
                        <details className="mt-2">
                          <summary className="cursor-pointer font-medium">Other available nutrients</summary>
                          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                            {Object.entries(mealCalculation.perServing)
                              .filter(([key]) => !["calories", "protein", "carbohydrates", "fat", "fibre"].includes(key))
                              .map(([key, value]) => (
                                <div key={key}>
                                  <dt>{nutritionNutrientLabels[key] || key}</dt>
                                  <dd>{value === null ? "Unavailable from one or more ingredient sources" : value}</dd>
                                </div>
                              ))}
                          </dl>
                        </details>
                        {mealCalculation.warnings.map((warning) => <p className="mt-2 text-xs" key={warning}>{warning}</p>)}
                      </>
                    ) : (
                      <p role="alert">{mealCalculation.errors.join(" ")}</p>
                    )}
                  </div>
                )}
              </section>
              {mealFormError && <p aria-live="assertive" className="text-sm font-medium text-red-700" role="alert">{mealFormError}</p>}
            </>
          ) : isWeight ? (
            <label className="dashboard-field">Weight (kg)<input autoFocus max="500" min="1" onChange={update("weight")} required step="0.1" type="number" value={values.weight} /></label>
          ) : (
            <>
              <label className="dashboard-field">
                Activity
                <select onChange={update("type")} value={values.type}>
                  {workoutOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </label>
              <label className="dashboard-field">Duration (minutes)<input autoFocus max="1440" min="1" onChange={update("minutes")} required type="number" value={values.minutes} /></label>
              <label className="dashboard-field">Steps from this activity (optional)<input max="100000" min="0" onChange={update("steps")} step="1" type="number" value={values.steps} /></label>
            </>
          )}
          <button className="dashboard-primary-button w-full justify-center" type="submit">
            <Check size={18} />
            {editingEntry ? "Update" : "Save"} {isMeal ? "meal" : isWeight ? "weight" : "activity"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default function Dashboard({
  userData,
  setUserData,
  onEditStep,
  userId,
  onSignOut,
  accountEmail,
  profileSaveStatus,
  profileSaveError,
  accountError,
  onRetryProfileSave,
}) {
  const nutrition = useMemo(() => calculateNutritionTargets(userData), [userData]);
  const [initialDashboardCache] = useState(() => readDashboardState(userId));
  const [activeDate, setActiveDate] = useState(() => initialDashboardCache.state.date);
  const [dashboardData, setDashboardData] = useState(() => initialDashboardCache.state);
  const [dashboardHistory, setDashboardHistory] = useState(() => initialDashboardCache.archivedDays);
  const [pendingDashboardOperations, setPendingDashboardOperations] = useState(() => initialDashboardCache.pendingOperations);
  const [dashboardCacheError, setDashboardCacheError] = useState(() => initialDashboardCache.error);
  const [dashboardCacheWritable, setDashboardCacheWritable] = useState(() => !initialDashboardCache.preserveStoredValue);
  const dashboardDataRef = useRef(dashboardData);
  const dashboardHistoryRef = useRef(dashboardHistory);
  const pendingDashboardOperationsRef = useRef(pendingDashboardOperations);
  const [dashboardSyncState, setDashboardSyncState] = useState({
    status: "loading",
    error: "",
  });
  const [dashboardSyncAttempt, setDashboardSyncAttempt] = useState(0);
  const [waterHistory, setWaterHistory] = useState([]);
  const [waterHistoryError, setWaterHistoryError] = useState("");
  const [waterHistoryAttempt, setWaterHistoryAttempt] = useState(0);
  const [view, setView] = useState("dashboard");
  const [modal, setModal] = useState(null);
  const [editingEntry, setEditingEntry] = useState(null);
  const modalReturnFocus = useRef(null);
  const [notice, setNotice] = useState("");
  const pendingDashboardWrites = useRef(new Map());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mealDistribution, setMealDistribution] = useState(() => ({ ...DEFAULT_MEAL_DISTRIBUTION }));
  const [mealPlanOverride, setMealPlanOverride] = useState(null);
  const [planSaveState, setPlanSaveState] = useState({
    planKey: null,
    status: "loading",
    error: "",
  });
  const nutritionPlanQueue = useRef(Promise.resolve());
  const fitness = useFitnessIntegration(userId);
  const dashboardDataForDate = resetDashboardStateForDate(dashboardData, activeDate);
  const { meals, waterGlasses, weightEntries, workouts, steps } = dashboardDataForDate;
  const calorieGoal = nutrition.calorieTarget;
  const nutritionBalance = calculateDailyNutritionBalance(nutrition, meals);
  const consumed = nutritionBalance.consumed.calories;
  const caloriesLeft = nutritionBalance.remaining.calories;
  const calorieProgress = calculateProgressPercent(consumed, calorieGoal);
  const consumedMacros = {
    protein: nutritionBalance.consumed.protein,
    carbs: nutritionBalance.consumed.carbohydrates,
    fat: nutritionBalance.consumed.fat,
    fiber: getLoggedMacroTotal(meals, "fiber"),
  };
  const remainingMacros = {
    protein: nutritionBalance.remaining.protein,
    carbs: nutritionBalance.remaining.carbohydrates,
    fat: nutritionBalance.remaining.fat,
  };
  const displayName = firstName(userData);
  const diets = (Array.isArray(userData?.diets) ? userData.diets : []).filter(Boolean);
  const allergies = [
    ...(Array.isArray(userData?.allergies) ? userData.allergies : []),
    ...(Array.isArray(userData?.customAllergies) ? userData.customAllergies : []),
  ].filter(Boolean);
  const foodPreferences = (Array.isArray(userData?.foodPreferences) ? userData.foodPreferences : []).filter(Boolean);
  const activity = getActivitySummary(workouts, steps, fitness.daily, fitness.workouts);
  const suggestions = getMealSuggestions({
    diets,
    allergies,
    preferences: foodPreferences,
    activity,
    nutrition,
    remainingCalories: caloriesLeft,
    remainingMacros,
    consumedMealIds: meals.map((meal) => meal.id),
    consumedMealNames: meals.map((meal) => meal.name),
  });
  const latestWorkout = activity.allWorkouts.at(-1);
  const recommendationActivity = {
    intensity: activity.intensity,
    latestWorkoutType: latestWorkout?.type,
  };
  const dailyMealPlanKey = JSON.stringify({
    userId,
    targets: nutrition,
    meals: meals.map(({ id, name, calories, protein, carbs, carbohydrates, fat }) => ({
      id, name, calories, protein, carbs, carbohydrates, fat,
    })),
    diets,
    allergies,
    foodPreferences,
    activity: recommendationActivity,
    distribution: mealDistribution,
  });
  const generatedDailyMealPlan = generateDailyMealPlan({
    source: mealCatalog,
    targets: nutrition,
    loggedMeals: meals,
    diets,
    allergies,
    preferences: foodPreferences,
    activity: recommendationActivity,
    distribution: mealDistribution,
  });
  const dailyMealPlan = mealPlanOverride?.key === dailyMealPlanKey
    ? mealPlanOverride.plan
    : generatedDailyMealPlan;
  const targetWeight = Number(userData?.targetWeight) || 0;
  const currentWeight = Number(userData?.weight) || 0;
  const today = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const proteinGoal = nutrition.proteinTarget;
  const carbsGoal = nutrition.carbohydrateTarget;
  const fatGoal = nutrition.fatTarget;
  const planKey = nutrition.available
    ? [
        userId,
        nutrition.calorieTarget,
        nutrition.proteinTarget,
        nutrition.carbohydrateTarget,
        nutrition.fatTarget,
        nutrition.bmr,
        nutrition.tdee,
        nutrition.goal,
      ].join("|")
    : null;
  const planSaveStatus = !nutrition.available
    ? "unavailable"
    : planSaveState.planKey === planKey ? planSaveState.status : "loading";
  const planSaveError = planSaveState.planKey === planKey ? planSaveState.error : "";

  function updateMealDistribution(key, value) {
    const percentage = value === "" ? 0 : Number(value);
    if (!Number.isFinite(percentage)) return;
    setMealDistribution((previous) => ({
      ...previous,
      [key]: Math.min(Math.max(percentage, 0), 100),
    }));
    setMealPlanOverride(null);
  }

  function replacePlannedMeal(slotId) {
    const updatedPlan = replaceDailyMealPlanItem({
      plan: dailyMealPlan,
      slotId,
      source: mealCatalog,
      targets: nutrition,
      loggedMeals: meals,
      diets,
      allergies,
      preferences: foodPreferences,
      activity: recommendationActivity,
    });
    if (updatedPlan.replacementError) {
      setNotice(updatedPlan.replacementError);
      return;
    }
    setMealPlanOverride({ key: dailyMealPlanKey, plan: updatedPlan });
    const replacement = updatedPlan.slots.find((slot) => slot.id === slotId)?.recommendation;
    setNotice(replacement ? `${replacement.name} replaced the planned meal.` : "The meal was not replaced.");
  }

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const timeout = window.setTimeout(
      () => {
        const date = getTodayKey();
        const previous = dashboardDataRef.current;
        if (previous.date !== date) {
          setDashboardHistory((history) => mergeDashboardHistory(history, previous));
        }
        setActiveDate(date);
        setDashboardData((previous) => resetDashboardStateForDate(previous, date));
      },
      Math.max(nextMidnight - now.getTime() + 100, 1000)
    );
    return () => window.clearTimeout(timeout);
  }, [activeDate]);

  useEffect(() => {
    if (!dashboardCacheWritable || dashboardData.date !== activeDate) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        localStorage.setItem(`vitalsDashboard:${userId}`, JSON.stringify({
          ...dashboardData,
          history: dashboardHistory,
          pendingOperations: pendingDashboardOperations,
        }));
      } catch {
        setDashboardCacheWritable(false);
        setDashboardCacheError("Dashboard data could not be saved on this device. Cloud synchronization may still be available.");
      }
    });
    return () => {
      active = false;
    };
  }, [
    activeDate,
    dashboardCacheWritable,
    dashboardData,
    dashboardHistory,
    pendingDashboardOperations,
    userId,
  ]);

  useEffect(() => {
    dashboardDataRef.current = dashboardData;
  }, [dashboardData]);

  useEffect(() => {
    dashboardHistoryRef.current = dashboardHistory;
  }, [dashboardHistory]);

  useEffect(() => {
    pendingDashboardOperationsRef.current = pendingDashboardOperations;
    for (const operation of pendingDashboardOperations) {
      if (!pendingDashboardWrites.current.has(operation.key)) {
        pendingDashboardWrites.current.set(
          operation.key,
          () => executePendingDashboardOperation(userId, operation)
        );
      }
    }
  }, [pendingDashboardOperations, userId]);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    const date = activeDate;
    const legacy = resetDashboardStateForDate(dashboardDataRef.current, date);

    async function synchronizeDashboard() {
      try {
        const archivedDates = [];
        for (const archivedDay of dashboardHistoryRef.current) {
          await migrateLegacyDashboard(userId, archivedDay.date, archivedDay);
          archivedDates.push(archivedDay.date);
        }
        await migrateLegacyDashboard(userId, date, legacy);
        for (const [key, write] of [...pendingDashboardWrites.current.entries()]) {
          await write();
          if (pendingDashboardWrites.current.get(key) === write) {
            pendingDashboardWrites.current.delete(key);
            const operation = pendingDashboardOperationsRef.current.find((item) => item.key === key);
            if (operation) {
              setPendingDashboardOperations((operations) => operations.filter((item) => item !== operation));
              if (operation.type === "water") {
                setWaterHistoryAttempt((attempt) => attempt + 1);
              }
            }
          }
        }
        if (!active) return;
        if (archivedDates.length) {
          setDashboardHistory((history) => history.filter((day) => !archivedDates.includes(day.date)));
        }
        unsubscribe = subscribeDashboard(
          userId,
          date,
          (synchronizedData) => {
            if (!active) return;
            if (pendingDashboardWrites.current.size) return;
            setDashboardData(synchronizedData);
            setDashboardSyncState({ status: "synced", error: "" });
          },
          () => {
            if (!active) return;
            setDashboardSyncState({
              status: "error",
              error: "Dashboard records could not be synchronized. Check your connection and try again.",
            });
          }
        );
      } catch {
        if (!active) return;
        setDashboardSyncState({
          status: "error",
          error: "Dashboard records could not be synchronized. Check your connection and try again.",
        });
      }
    }

    synchronizeDashboard();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeDate, dashboardSyncAttempt, userId]);

  useEffect(() => {
    let active = true;
    loadWaterHistory(userId, activeDate, 7)
      .then((history) => {
        if (!active) return;
        setWaterHistory(history);
        setWaterHistoryError("");
      })
      .catch(() => {
        if (!active) return;
        setWaterHistoryError("Recent hydration history could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [activeDate, userId, waterHistoryAttempt]);

  useEffect(() => {
    if (!nutrition.available) return undefined;

    let active = true;
    const date = activeDate;
    const target = {
      calorieTarget: nutrition.calorieTarget,
      proteinTarget: nutrition.proteinTarget,
      carbohydrateTarget: nutrition.carbohydrateTarget,
      fatTarget: nutrition.fatTarget,
      bmr: nutrition.bmr,
      tdee: nutrition.tdee,
      goal: nutrition.goal,
    };
    const operation = nutritionPlanQueue.current.then(async () => {
      const savedPlan = await loadNutritionPlan(userId, date);
      const matchesCurrentTargets = savedPlan
        && Object.entries(target).every(([field, value]) => savedPlan[field] === value);
      if (!matchesCurrentTargets) {
        await saveNutritionPlan(userId, date, target);
      }
    });
    nutritionPlanQueue.current = operation.catch(() => undefined);
    operation.then(() => {
      if (active) setPlanSaveState({ planKey, status: "saved", error: "" });
    }).catch((error) => {
      if (!active) return;
      setPlanSaveState({
        planKey,
        status: "error",
        error: error.message || "The daily nutrition plan could not be saved.",
      });
    });

    return () => {
      active = false;
    };
  }, [activeDate, nutrition, planKey, userId]);

  function selectView(id) {
    setView(id);
    setMobileMenuOpen(false);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function navigateSetup(step) {
    onEditStep(step);
    setMobileMenuOpen(false);
  }

  function openDashboardModal(mode, entry = null) {
    modalReturnFocus.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setEditingEntry(entry);
    setModal(mode);
  }

  function closeDashboardModal() {
    const returnFocus = modalReturnFocus.current;
    setModal(null);
    setEditingEntry(null);
    window.requestAnimationFrame(() => {
      if (returnFocus?.isConnected) returnFocus.focus();
    });
  }

  function reportDashboardSaveError() {
    setDashboardSyncState({
      status: "error",
      error: "Dashboard records could not be saved to your account. Check your connection and retry synchronization.",
    });
  }

  async function persistDashboardWrite(key, write, successMessage = "", operation = null) {
    pendingDashboardWrites.current.set(key, write);
    let pendingOperation = null;
    if (operation) {
      pendingOperation = { ...operation, key };
      setPendingDashboardOperations((operations) => [
        ...operations.filter((item) => item.key !== key),
        pendingOperation,
      ]);
    }
    try {
      await write();
      if (pendingDashboardWrites.current.get(key) === write) {
        pendingDashboardWrites.current.delete(key);
        if (pendingOperation) {
          setPendingDashboardOperations((operations) => operations.filter((item) => item !== pendingOperation));
        }
      }
      if (pendingDashboardWrites.current.size === 0) {
        setDashboardSyncState({ status: "synced", error: "" });
      }
      if (successMessage) setNotice(successMessage);
    } catch {
      reportDashboardSaveError();
      setNotice(dashboardCacheWritable
        ? "Your change is saved on this device, but the cloud save failed. Use Retry sync when available."
        : "The cloud save failed and this device could not save a local fallback.");
    }
  }

  function retryDashboardSync() {
    setDashboardSyncState({ status: "loading", error: "" });
    setDashboardSyncAttempt((attempt) => attempt + 1);
    const pendingWrites = [...pendingDashboardWrites.current.entries()];
    if (!pendingWrites.length) return;

    Promise.all(pendingWrites.map(async ([key, write]) => {
      try {
        await write();
        if (pendingDashboardWrites.current.get(key) === write) {
          pendingDashboardWrites.current.delete(key);
          const operation = pendingDashboardOperationsRef.current.find((item) => item.key === key);
          if (operation) {
            setPendingDashboardOperations((operations) => operations.filter((item) => item !== operation));
          }
        }
        return true;
      } catch {
        return false;
      }
    })).then((results) => {
      if (results.some((saved) => !saved)) {
        reportDashboardSaveError();
        setNotice("Some changes still could not be synchronized. They remain available on this device.");
      } else if (pendingDashboardWrites.current.size === 0) {
        setDashboardSyncState({ status: "synced", error: "" });
        setNotice("Pending dashboard changes were synchronized.");
      }
    });
  }

  function saveEntry(entry, existingEntry = null) {
    const date = getTodayKey();
    setActiveDate(date);
    if (modal === "meal") {
      const isEditing = Boolean(existingEntry);
      const loggedMeal = isEditing
        ? { ...existingEntry, ...entry, id: existingEntry.id, time: existingEntry.time }
        : { ...entry, id: createDashboardEntryId("meal"), time: Date.now() };
      setDashboardData((previous) => {
        const current = resetDashboardStateForDate(previous, date);
        return {
          ...current,
          date,
          meals: isEditing
            ? current.meals.map((meal) => meal.id === loggedMeal.id ? loggedMeal : meal)
            : [...current.meals, loggedMeal],
        };
      });
      void persistDashboardWrite(
        `meal:${loggedMeal.id}`,
        () => saveDashboardMeal(userId, date, loggedMeal, isEditing ? loggedMeal.id : null),
        isEditing ? `${entry.name} updated.` : `${entry.name} added to today's meal log.`,
        {
          type: "meal",
          date,
          entry: loggedMeal,
          ...(isEditing ? { existingId: loggedMeal.id } : {}),
        }
      );
    } else if (modal === "weight") {
      const isEditing = Boolean(existingEntry);
      const weightEntry = isEditing
        ? { ...existingEntry, weight: entry.weight }
        : { id: createDashboardEntryId("weight"), weight: entry.weight, time: Date.now() };
      setDashboardData((previous) => {
        const current = resetDashboardStateForDate(previous, date);
        return {
          ...current,
          date,
          weightEntries: isEditing
            ? current.weightEntries.map((item) => item.id === weightEntry.id ? weightEntry : item)
            : [...current.weightEntries, weightEntry],
        };
      });
      const latestWeightTime = Math.max(0, ...weightEntries.map((item) => Number(item.time) || 0));
      if (!isEditing || Number(existingEntry.time) >= latestWeightTime) {
        setUserData((previous) => ({ ...previous, weight: String(entry.weight) }));
      }
      void persistDashboardWrite(
        `weight:${weightEntry.id}`,
        () => saveWeightEntry(userId, weightEntry, isEditing ? weightEntry.id : null),
        isEditing ? "Weight entry updated." : `Weight updated to ${entry.weight} kg.`,
        {
          type: "weight",
          date,
          entry: weightEntry,
          ...(isEditing ? { existingId: weightEntry.id } : {}),
        }
      );
    } else {
      const loggedWorkout = {
        ...entry,
        id: createDashboardEntryId("workout"),
        time: Date.now(),
      };
      setDashboardData((previous) => {
        const current = resetDashboardStateForDate(previous, date);
        return {
          ...current,
          date,
          steps: current.steps + entry.steps,
          workouts: [...current.workouts, loggedWorkout],
        };
      });
      void persistDashboardWrite(
        `workout:${loggedWorkout.id}`,
        () => saveDashboardWorkout(userId, date, loggedWorkout),
        `${entry.label} added. Meal suggestions updated for your activity.`,
        { type: "workout", date, entry: loggedWorkout }
      );
    }
    closeDashboardModal();
  }

  function addSuggestedMeal(meal) {
    const loggedMeal = {
      ...meal,
      id: createDashboardEntryId("meal"),
      time: Date.now(),
      carbs: meal.carbohydrates ?? meal.carbs ?? null,
      suggested: true,
    };
    const date = getTodayKey();
    setActiveDate(date);
    setDashboardData((previous) => {
      const current = resetDashboardStateForDate(previous, date);
      return { ...current, date, meals: [...current.meals, loggedMeal] };
    });
    void persistDashboardWrite(
      `meal:${loggedMeal.id}`,
      () => saveDashboardMeal(userId, date, loggedMeal),
      `${meal.name} added to today's meal log.`,
      { type: "meal", date, entry: loggedMeal }
    );
  }

  async function removeMeal(meal) {
    const date = getTodayKey();
    setActiveDate(date);
    setDashboardData((previous) => {
      const current = resetDashboardStateForDate(previous, date);
      return { ...current, meals: current.meals.filter((entry) => entry.id !== meal.id) };
    });
    try {
      await deleteDashboardMeal(userId, date, meal.id);
      setDashboardSyncState({ status: "synced", error: "" });
      setNotice(`${meal.name} removed from today's meal log.`);
    } catch {
      setDashboardData((previous) => {
        const current = resetDashboardStateForDate(previous, date);
        return current.meals.some((entry) => entry.id === meal.id)
          ? current
          : { ...current, meals: [...current.meals, meal].sort((left, right) => left.time - right.time) };
      });
      reportDashboardSaveError();
      setNotice("The meal could not be removed and has been restored in your log.");
    }
  }

  function addWater() {
    const date = getTodayKey();
    const current = resetDashboardStateForDate(dashboardDataRef.current, date);
    const nextWaterGlasses = Math.min(current.waterGlasses + 1, 10);
    if (nextWaterGlasses === current.waterGlasses) return;
    setActiveDate(date);
    const updated = { ...current, date, waterGlasses: nextWaterGlasses };
    dashboardDataRef.current = updated;
    setDashboardData(updated);
    void persistDashboardWrite(
      `water:${date}`,
      () => setWaterGlasses(userId, date, nextWaterGlasses)
        .then(() => setWaterHistoryAttempt((attempt) => attempt + 1)),
      "",
      { type: "water", date, waterGlasses: nextWaterGlasses }
    );
  }

  const navControls = (className) => (
    <nav aria-label={className === "dashboard-topnav" || className === "dashboard-mobile-nav" ? "Main navigation" : "Dashboard sections"} className={className}>
      {navigation.map(({ id, label, icon: Icon }) => (
        <button
          aria-current={view === id ? "page" : undefined}
          className={`${className === "dashboard-topnav" || className === "dashboard-mobile-nav" ? "dashboard-topnav-link" : "dashboard-side-link"}${view === id ? " is-active" : ""}`}
          key={id}
          onClick={() => selectView(id)}
          type="button"
        >
          {(className === "dashboard-side-nav" || className === "dashboard-mobile-nav") && <Icon aria-hidden="true" size={18} />}
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <div className="dashboard-shell">
      <header className="dashboard-topbar">
        <button aria-label="Open dashboard" className="dashboard-brand" onClick={() => selectView("dashboard")} type="button">
          Vitals &amp; Vitality
        </button>
        {navControls("dashboard-topnav")}
        <div className="dashboard-top-actions">
          <span aria-live="polite" className="hidden text-xs text-slate-500 xl:inline" title={profileSaveError || accountEmail}>
            {profileSaveStatus === "saving" ? "Saving profile…" : profileSaveStatus === "error" ? "Profile save failed" : "Profile saved"}
          </span>
          {profileSaveStatus === "error" && (
            <button className="text-xs font-semibold text-red-700 hover:text-red-800" onClick={onRetryProfileSave} type="button">Retry save</button>
          )}
          <button className="dashboard-primary-button desktop-log-meal" onClick={() => openDashboardModal("meal")} type="button">
            <Plus size={17} /> Log Meal
          </button>
          <button aria-label="Notifications" className="dashboard-icon-button" onClick={() => setNotice("You're all caught up. Keep following your personalized plan.")} type="button">
            <Bell size={19} />
          </button>
          <button aria-label="Edit profile settings" className="dashboard-icon-button" onClick={() => navigateSetup(1)} type="button">
            <Settings size={19} />
          </button>
          <button aria-label={`Edit ${displayName}'s profile`} className="dashboard-avatar" onClick={() => navigateSetup(1)} type="button">
            {displayName.charAt(0).toUpperCase()}
          </button>
          <button aria-label={`Sign out${accountEmail ? ` ${accountEmail}` : ""}`} className="dashboard-icon-button" onClick={onSignOut} type="button" title={`Sign out${accountEmail ? ` of ${accountEmail}` : ""}`}>
            <LogOut size={18} />
          </button>
          <button aria-expanded={mobileMenuOpen} aria-label="Toggle dashboard menu" className="dashboard-mobile-menu" onClick={() => setMobileMenuOpen((open) => !open)} type="button">
            <LayoutDashboard size={19} />
          </button>
        </div>
        {mobileMenuOpen && (
          <div className="dashboard-mobile-menu-panel">
            {navControls("dashboard-mobile-nav")}
            <button className="dashboard-topnav-link flex items-center gap-2" onClick={onSignOut} type="button"><LogOut size={16} /> Sign out</button>
          </div>
        )}
      </header>

      <aside className="dashboard-sidebar">
        <div className="dashboard-profile">
          <strong>{displayName}</strong>
          <span>{calorieGoal !== null ? `Estimated target: ${calorieGoal.toLocaleString()} kcal` : "Complete your profile for a calorie target"}</span>
          <span className="dashboard-sidebar-goal">{userData?.goal || userData?.lifestyleGoal || "Build healthy habits"}</span>
        </div>
        {navControls("dashboard-side-nav")}
        <div className="dashboard-side-divider" />
        <p className="dashboard-side-heading">Your setup</p>
        <nav aria-label="Edit your setup" className="dashboard-setup-nav">
          {setupNavigation.map(({ label, step }) => (
            <button className="dashboard-side-link" key={step} onClick={() => navigateSetup(step)} type="button">{label}</button>
          ))}
        </nav>
        <div className="dashboard-sidebar-tip"><Leaf size={18} /><p>Small steps add up. Keep showing up for yourself.</p></div>
      </aside>

      <main className="dashboard-main">
        {dashboardCacheError && (
          <p aria-live="assertive" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {dashboardCacheError} Existing local data was not replaced.
          </p>
        )}
        {dashboardSyncState.status === "error" && (
          <p aria-live="assertive" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Cloud sync is unavailable. {dashboardCacheWritable
              ? "Changes remain on this device until synchronization succeeds."
              : "The local dashboard cache could not be updated."} {dashboardSyncState.error}{" "}
            <button className="font-semibold underline" onClick={retryDashboardSync} type="button">Retry sync</button>
          </p>
        )}
        {accountError && (
          <p aria-live="assertive" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {accountError}
          </p>
        )}
        {profileSaveStatus === "error" && (
          <p aria-live="assertive" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {profileSaveError || "Profile changes could not be saved."}{" "}
            <button className="font-semibold underline" onClick={onRetryProfileSave} type="button">Try again</button>
          </p>
        )}
        {planSaveStatus === "error" && (
          <p aria-live="assertive" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {planSaveError}
          </p>
        )}
        {view === "dashboard" && (
          <DashboardHome
            activity={activity}
            addSuggestedMeal={addSuggestedMeal}
            addWater={addWater}
            onRemoveMeal={removeMeal}
            onEditMeal={(meal) => openDashboardModal("meal", meal)}
            caloriesLeft={caloriesLeft}
            calorieGoal={calorieGoal}
            calorieProgress={calorieProgress}
            consumedCalories={consumed}
            consumedMacros={consumedMacros}
            remainingMacros={remainingMacros}
            allergies={allergies}
            diets={diets}
            foodPreferences={foodPreferences}
            displayName={displayName}
            fatGoal={fatGoal}
            meals={meals}
            notice={notice}
            onLogMeal={() => openDashboardModal("meal")}
            proteinGoal={proteinGoal}
            suggestions={suggestions}
            today={today}
            waterGlasses={waterGlasses}
            carbsGoal={carbsGoal}
            nutrition={nutrition}
            planSaveStatus={planSaveStatus}
            dailyMealPlan={dailyMealPlan}
            mealDistribution={mealDistribution}
            onMealDistributionChange={updateMealDistribution}
            onReplacePlannedMeal={replacePlannedMeal}
          />
        )}
        {view === "meals" && (
          <MealPlannerPage
            addSuggestedMeal={addSuggestedMeal}
            meals={meals}
            onLogMeal={() => openDashboardModal("meal")}
            onRemoveMeal={removeMeal}
            onEditMeal={(meal) => openDashboardModal("meal", meal)}
            suggestions={suggestions}
            calorieGoal={calorieGoal}
            consumed={consumed}
            dailyMealPlan={dailyMealPlan}
            mealDistribution={mealDistribution}
            onMealDistributionChange={updateMealDistribution}
            onReplacePlannedMeal={replacePlannedMeal}
          />
        )}
        {view === "recipes" && <RecipesPage catalog={mealCatalog} onAddMeal={addSuggestedMeal} suggestions={suggestions} />}
        {view === "activity" && (
          <ActivityPage
            activity={activity}
            fitness={fitness}
            onLogWorkout={() => openDashboardModal("workout")}
            workouts={activity.allWorkouts}
          />
        )}
        {view === "progress" && (
          <ProgressPage
            currentWeight={currentWeight}
            onLogWeight={() => openDashboardModal("weight")}
            onEditWeight={(entry) => openDashboardModal("weight", entry)}
            targetWeight={targetWeight}
            userData={userData}
            weightEntries={weightEntries}
            activity={activity}
            waterHistory={waterHistory}
            waterHistoryError={waterHistoryError}
            onRetryWaterHistory={() => setWaterHistoryAttempt((attempt) => attempt + 1)}
          />
        )}
      </main>
      {notice && view !== "dashboard" && <p aria-live="polite" className="dashboard-toast">{notice}</p>}
      {modal && <DashboardModal currentWeight={currentWeight} editingEntry={editingEntry} mode={modal} onClose={closeDashboardModal} onSubmit={saveEntry} />}
    </div>
  );
}

function PageHeader({ eyebrow, title, description, action }) {
  return (
    <section className="dashboard-welcome dashboard-page-header">
      <div>
        <p className="dashboard-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="dashboard-welcome-actions">{action}</div>}
    </section>
  );
}

function DashboardHome({
  activity, addSuggestedMeal, addWater, caloriesLeft, calorieGoal, calorieProgress, consumedCalories, consumedMacros,
  allergies, diets, foodPreferences, displayName, fatGoal, meals, notice, onLogMeal, proteinGoal, suggestions, today, waterGlasses, carbsGoal,
  remainingMacros, onRemoveMeal, onEditMeal, nutrition, planSaveStatus, dailyMealPlan, mealDistribution,
  onMealDistributionChange, onReplacePlannedMeal,
}) {
  return (
    <>
      <PageHeader
        action={<button className="dashboard-primary-button" onClick={onLogMeal} type="button"><CirclePlus size={18} /> Log Meal</button>}
        description={calorieGoal === null
          ? nutrition.error
          : Number.isFinite(consumedCalories)
            ? `You've logged ${Math.round(calorieProgress)}% of your estimated daily target.`
            : "Logged calories are unavailable because a meal entry is missing valid calorie data."}
        eyebrow={today}
        title={`Good morning, ${displayName}.`}
      />
      <section aria-label="Daily nutrition and hydration" className="dashboard-overview-grid">
        <article className="dashboard-nutrition-card">
          <div
            aria-label={calorieGoal === null
              ? "Set up your profile to calculate calorie needs"
              : Number.isFinite(caloriesLeft)
                ? `${caloriesLeft.toLocaleString()} calories left of ${calorieGoal.toLocaleString()}`
                : "Calories remaining unavailable because a logged meal has incomplete calorie data"}
            className="dashboard-calorie-ring"
            role="img"
            style={{ "--progress": `${calorieProgress}%` }}
          >
            <div className="dashboard-calorie-ring-inner">
              <strong>{Number.isFinite(caloriesLeft) ? caloriesLeft.toLocaleString() : "--"}</strong>
              <span>{calorieGoal === null ? "SET GOAL" : Number.isFinite(caloriesLeft) ? "KCAL LEFT" : "KCAL UNKNOWN"}</span>
            </div>
          </div>
          <div className="dashboard-nutrients">
            <h2>Nutrient<br />Breakdown</h2>
            <NutrientProgress label="Protein" current={consumedMacros.protein} remaining={remainingMacros.protein} target={proteinGoal} color="green" />
            <NutrientProgress label="Carbs" current={consumedMacros.carbs} remaining={remainingMacros.carbs} target={carbsGoal} color="orange" />
            <NutrientProgress label="Fat" current={consumedMacros.fat} remaining={remainingMacros.fat} target={fatGoal} color="olive" />
            <NutrientProgress label="Fibre" current={consumedMacros.fiber} remaining={null} target={null} color="green" />
          </div>
        </article>
        <article className="dashboard-hydration-card">
          <Droplet className="hydration-header-icon" fill="currentColor" size={25} />
          <h2>Stay Hydrated</h2>
          <p>{waterGlasses} of 10 glasses today</p>
          <div aria-label={`${waterGlasses} of 10 glasses`} className="dashboard-water-glasses">
            {Array.from({ length: 10 }, (_, index) => (
              <span className={index < waterGlasses ? "water-glass is-filled" : "water-glass"} key={index}>
                <Droplet fill={index < waterGlasses ? "currentColor" : "none"} size={15} />
              </span>
            ))}
          </div>
          <button className="dashboard-water-button" disabled={waterGlasses >= 10} onClick={addWater} type="button">
            {waterGlasses >= 10 ? "Daily water goal reached" : "Add 250ml Glass"}
          </button>
        </article>
      </section>
      <p className="dashboard-nutrition-disclaimer">
        {calorieGoal !== null
          ? `Estimated calorie target: ${calorieGoal.toLocaleString()} kcal/day · BMR ${nutrition.bmr.toLocaleString()} kcal · TDEE ${nutrition.tdee.toLocaleString()} kcal. Your target uses your usual activity level; synced active calories are not added again. This estimate is not medical advice.`
          : nutrition.error}
        {planSaveStatus === "saved" && <span> Daily nutrition targets saved to your account.</span>}
      </p>
      <DailyMealPlanSection
        distribution={mealDistribution}
        onDistributionChange={onMealDistributionChange}
        onReplaceMeal={onReplacePlannedMeal}
        plan={dailyMealPlan}
      />
      <section aria-labelledby="meal-log-title" className="dashboard-meal-section">
        <div className="dashboard-section-heading">
          <div><p className="dashboard-eyebrow">{meals.length} meals logged · {activity.stepsAvailable ? `${activity.stepsSource === "manual" ? "manual " : ""}${activity.steps.toLocaleString()} steps` : "no step data"}</p><h2 id="meal-log-title">Today&apos;s Meal Log</h2></div>
          <span className="dashboard-meal-summary">
            {Number.isFinite(consumedCalories) ? `${consumedCalories.toLocaleString()} kcal logged` : "Calories incomplete"}
          </span>
        </div>
        {meals.length ? (
          <div className="dashboard-meal-grid">
            {meals.map((meal) => <MealCard key={meal.id} meal={meal} onEdit={onEditMeal} onRemove={onRemoveMeal} />)}
            <button className="dashboard-add-meal-card" onClick={onLogMeal} type="button">
              <span className="dashboard-add-meal-icon"><Utensils size={20} /></span><strong>Log Next Meal</strong><span>Add a meal or snack</span><span className="dashboard-add-meal-action"><Plus size={15} /> Add meal</span>
            </button>
          </div>
        ) : (
          <div className="dashboard-empty-meals">
            <span className="dashboard-add-meal-icon"><Utensils size={20} /></span>
            <div><strong>No meals logged yet</strong><p>Choose a personalized suggestion below or log what you ate.</p></div>
            <button className="dashboard-secondary-button" onClick={onLogMeal} type="button"><Plus size={16} /> Log a meal</button>
          </div>
        )}
      </section>
      <section aria-labelledby="suggestions-title" className="dashboard-meal-section dashboard-suggestions-section">
        <div className="dashboard-section-heading">
          <div>
            <p className="dashboard-eyebrow"><Sparkles size={13} /> Personalized from today&apos;s activity &amp; your food preferences</p>
            <h2 id="suggestions-title">{suggestions.title}</h2>
            <p className="dashboard-section-subtitle">{suggestions.subtitle}</p>
          </div>
          <span className="dashboard-activity-pill"><Flame size={15} /> {activity.activeCaloriesKcal === null ? "--" : activity.activeCaloriesKcal} active kcal</span>
        </div>
        <MealRecommendationList onAddMeal={addSuggestedMeal} suggestions={suggestions} />
        {notice && <p aria-live="polite" className="dashboard-feedback">{notice}</p>}
        <p className="dashboard-filter-note">
          <Leaf size={14} />
          {diets.length || foodPreferences.length || allergies.length
            ? `Diet, food, and allergy preferences: ${[...diets, ...foodPreferences, ...allergies].join(", ")}.`
            : "Set dietary preferences to filter verified food data when a catalog is configured."}
          {" "}Always check ingredient and allergen labels.
        </p>
      </section>
    </>
  );
}

function DailyMealPlanSection({ distribution, onDistributionChange, onReplaceMeal, plan }) {
  const distributionTotal = Object.values(distribution).reduce((sum, value) => sum + value, 0);
  const distributionIsValid = Math.abs(distributionTotal - 100) < 0.01;
  const formatNutrient = (value, suffix = "g") =>
    Number.isFinite(value) ? `${Math.round(value * 10) / 10}${suffix}` : "--";
  const slots = [
    ["breakfast", "Breakfast"],
    ["midMorningSnack", "Mid-morning snack"],
    ["lunch", "Lunch"],
    ["eveningSnack", "Evening snack"],
    ["dinner", "Dinner"],
  ];

  return (
    <section aria-labelledby="daily-plan-title" className="dashboard-data-section dashboard-daily-plan">
      <div className="dashboard-section-heading">
        <div>
          <p className="dashboard-eyebrow"><Sparkles size={13} /> Personalized daily plan</p>
          <h2 id="daily-plan-title">Five flexible meal slots</h2>
          <p className="dashboard-section-subtitle">
            Suggested portions use your remaining daily targets and preferences. This flexible distribution is not a medical prescription.
          </p>
        </div>
        <span className="dashboard-meal-summary">
          {plan.filledSlots} of {plan.totalSlots} verified meals
        </span>
      </div>

      <details className="dashboard-plan-distribution">
        <summary>Adjust calorie distribution</summary>
        <div className="dashboard-plan-distribution-grid">
          {slots.map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <span className="dashboard-plan-percent-input">
                <input
                  aria-label={`${label} calorie share percentage`}
                  max="100"
                  min="1"
                  onChange={(event) => onDistributionChange(key, event.target.value)}
                  step="1"
                  type="number"
                  value={distribution[key]}
                />
                %
              </span>
            </label>
          ))}
        </div>
        <p aria-live="polite">
          Shares total {distributionTotal}%. They must add up to 100% to generate a plan.
        </p>
      </details>

      {!distributionIsValid && (
        <p aria-live="polite" className="dashboard-plan-empty">
          Adjust the meal shares so they total 100% before generating recommendations.
        </p>
      )}
      {distributionIsValid && plan.filledSlots === 0 && (
        <p aria-live="polite" className="dashboard-plan-empty">
          {plan.reason || "More verified recipes are needed before a daily meal plan can be completed."}
        </p>
      )}
      {plan.replacementError && (
        <p aria-live="polite" className="dashboard-plan-empty">{plan.replacementError}</p>
      )}

      <div className="dashboard-plan-meal-grid">
        {plan.slots.map((slot) => {
          const meal = slot.recommendation;
          return (
            <article className="dashboard-plan-meal-card" key={slot.id}>
              <span className="dashboard-suggestion-badge">{slot.label}</span>
              {meal ? (
                <>
                  <h3>{meal.name}</h3>
                  <p>{meal.portionSize || "Serving size not supplied"}</p>
                  <span className="dashboard-plan-verification">
                    Verification: {meal.verificationStatus} · {meal.nutritionCoverage} nutrition · {meal.allergenInformationStatus} allergen data
                  </span>
                  <div className="dashboard-suggestion-macros">
                    <strong>{formatNutrient(meal.calories, " kcal")}</strong>
                    <span>{formatNutrient(meal.protein)} protein</span>
                    <span>{formatNutrient(meal.carbohydrates)} carbohydrates</span>
                    <span>{formatNutrient(meal.fat)} fat</span>
                  </div>
                  <p className="dashboard-food-source">
                    Recipe source: <a href={meal.sourceUrl} rel="noreferrer" target="_blank">{meal.sourceName}</a>
                    {meal.sourceReference ? ` · Reference: ${meal.sourceReference}` : ""}
                  </p>
                  <button
                    className="dashboard-text-action"
                    onClick={() => onReplaceMeal(slot.id)}
                    type="button"
                  >
                    Replace meal <ChevronRight size={15} />
                  </button>
                </>
              ) : (
                <>
                  <h3>No verified option</h3>
                  <p>More verified recipes are needed for this meal category.</p>
                </>
              )}
            </article>
          );
        })}
      </div>

      <div aria-label="Meal plan nutrition summary" className="dashboard-plan-summary-grid">
        <div><span>Plan calories</span><strong>{plan.filledSlots ? formatNutrient(plan.planTotals.calories, " kcal") : "--"}</strong></div>
        <div><span>Plan protein</span><strong>{plan.filledSlots ? formatNutrient(plan.planTotals.protein) : "--"}</strong></div>
        <div><span>Plan carbohydrates</span><strong>{plan.filledSlots ? formatNutrient(plan.planTotals.carbohydrates) : "--"}</strong></div>
        <div><span>Plan fat</span><strong>{plan.filledSlots ? formatNutrient(plan.planTotals.fat) : "--"}</strong></div>
      </div>
      <p className="dashboard-plan-remaining">
        Remaining after logged and planned meals:{" "}
        {formatNutrient(plan.dailyBalance.remaining.calories, " kcal")} ·{" "}
        {formatNutrient(plan.dailyBalance.remaining.protein)} protein ·{" "}
        {formatNutrient(plan.dailyBalance.remaining.carbohydrates)} carbohydrates ·{" "}
        {formatNutrient(plan.dailyBalance.remaining.fat)} fat
      </p>
    </section>
  );
}

function MealRecommendationList({ onAddMeal, suggestions }) {
  const hasRecommendations = suggestions.meals.some((slot) => slot.recommendation);
  return (
    <>
      {!hasRecommendations && (
        <div className="dashboard-empty-meals">
          <p>{suggestions.reason || "No verified meals match your selected preferences."}</p>
        </div>
      )}
      <div className="dashboard-suggestion-grid">
        {suggestions.meals.map((slot) => (
          <MealRecommendationCard key={slot.mealType} onAddMeal={onAddMeal} slot={slot} />
        ))}
      </div>
    </>
  );
}

function MealRecommendationCard({ onAddMeal, slot }) {
  const meal = slot.recommendation;
  if (!meal) {
    return (
      <article className="dashboard-suggestion-card">
        <span className="dashboard-suggestion-badge">{slot.label}</span>
        <h3>No verified option</h3>
        <p>Meal nutrition is not shown until a sourced food record matches your profile.</p>
      </article>
    );
  }

  const ingredients = meal.ingredients
    .map((ingredient) => typeof ingredient === "string" ? ingredient : ingredient.name)
    .filter(Boolean);
  return (
    <article className="dashboard-suggestion-card">
      <span className="dashboard-suggestion-badge">{slot.label}</span>
      <h3>{meal.name}</h3>
      <p>{meal.portionSize}</p>
      <p className="dashboard-food-source">Verified nutrition · allergen information complete</p>
      <div className="dashboard-suggestion-macros">
        <strong>{meal.calories} <span>kcal</span></strong>
        <span>{meal.protein}g protein</span>
        <span>{meal.carbohydrates}g carbs</span>
        <span>{meal.fat}g fat</span>
      </div>
      <p><strong>Ingredients:</strong> {ingredients.join(", ")}</p>
      {Number.isFinite(meal.fiber) && <p>{meal.fiber}g fibre</p>}
      {meal.preparationInstructions && <p><strong>Preparation:</strong> {meal.preparationInstructions}</p>}
      <p className="dashboard-food-source">
        Nutrition source: <a href={meal.sourceUrl} rel="noreferrer" target="_blank">{meal.sourceName}</a>
      </p>
      <button className="dashboard-text-action" onClick={() => onAddMeal(meal)} type="button">
        Add to today&apos;s log <ChevronRight size={15} />
      </button>
    </article>
  );
}

function MealCard({ meal, onEdit, onRemove }) {
  const macroLabel = (value) => value === null || value === undefined || value === "" ? "--" : value;
  return (
    <article className="dashboard-meal-card">
      <div className="dashboard-meal-image dashboard-meal-image-empty"><span>{meal.suggested ? "Suggested" : "Logged today"}</span></div>
      <div className="dashboard-meal-details">
        <div><h3>{meal.name}</h3><p>P {macroLabel(meal.protein)}g · C {macroLabel(meal.carbs)}g · F {macroLabel(meal.fat)}g{meal.fiber === null || meal.fiber === undefined ? "" : ` · Fibre ${meal.fiber}g`}</p></div>
        <div className="dashboard-meal-actions">
          <strong>{macroLabel(meal.calories)}<span>kcal</span></strong>
          {onEdit && (
            <button
              aria-label={`Edit ${meal.name}`}
              className="dashboard-meal-action-button"
              onClick={() => onEdit(meal)}
              type="button"
            >
              <Pencil aria-hidden="true" size={15} />
            </button>
          )}
          {onRemove && (
            <button
              aria-label={`Remove ${meal.name}`}
              className="dashboard-meal-action-button"
              onClick={() => onRemove(meal)}
              type="button"
            >
              <Trash2 aria-hidden="true" size={15} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function MealPlannerPage({
  addSuggestedMeal, meals, onLogMeal, onRemoveMeal, onEditMeal, suggestions, calorieGoal, consumed,
  dailyMealPlan, mealDistribution, onMealDistributionChange, onReplacePlannedMeal,
}) {
  return (
    <>
      <PageHeader
        action={<button className="dashboard-primary-button" onClick={onLogMeal} type="button"><CirclePlus size={18} /> Log Meal</button>}
        description="A flexible plan based on your nutrition goals, food preferences, and activity today."
        eyebrow="Your daily plan"
        title="Meal Planner"
      />
      <div className="dashboard-stat-strip">
        <StatCard label="Estimated daily target" value={calorieGoal !== null ? `${calorieGoal.toLocaleString()} kcal` : "Set profile"} />
        <StatCard label="Calories logged" value={Number.isFinite(consumed) ? `${consumed.toLocaleString()} kcal` : "Incomplete log"} />
        <StatCard label="Meals logged" value={String(meals.length)} />
      </div>
      <DailyMealPlanSection
        distribution={mealDistribution}
        onDistributionChange={onMealDistributionChange}
        onReplaceMeal={onReplacePlannedMeal}
        plan={dailyMealPlan}
      />
      <section className="dashboard-data-section">
        <SectionHeading eyebrow="Recommended next" title={suggestions.title} />
        <p className="dashboard-section-subtitle">{suggestions.subtitle}</p>
        <MealRecommendationList onAddMeal={addSuggestedMeal} suggestions={suggestions} />
      </section>
      <section className="dashboard-data-section">
        <SectionHeading eyebrow={`${meals.length} meals`} title="Today&apos;s log" />
        {meals.length
          ? <div className="dashboard-meal-grid">{meals.map((meal) => <MealCard key={meal.id} meal={meal} onEdit={onEditMeal} onRemove={onRemoveMeal} />)}</div>
          : <EmptyState text="Your meal log is empty. Add a recommendation or log your own meal." action={onLogMeal} actionLabel="Log a meal" />}
      </section>
    </>
  );
}

function RecipesPage({ catalog, onAddMeal, suggestions }) {
  return (
    <>
      <PageHeader description="Browse source-cited Indian recipes. Nutrition estimates are calculated from the mapped ingredients only; partial or unverified recipes are not used for recommendations." eyebrow="Cook something good" title="Recipes" />
      <section className="dashboard-data-section">
        <div className="dashboard-section-heading">
          <div><p className="dashboard-eyebrow">Recipe collection</p><h2>Indian recipes</h2></div>
          <span className="dashboard-meal-summary">{catalog.recipes.length} recipes</span>
        </div>
        {catalog.unavailableReason && <p className="dashboard-recipe-notice">{catalog.unavailableReason} Personalized recommendations remain limited to fully verified recipes.</p>}
        {catalog.recipes.length
          ? <div className="dashboard-recipe-grid">{catalog.recipes.map((recipe) => <RecipeCard key={recipe.id} recipe={recipe} />)}</div>
          : <p className="dashboard-recipe-notice">No recipes are currently available to browse.</p>}
        {suggestions.meals.some((slot) => slot.recommendation) && (
          <div className="dashboard-data-section">
            <SectionHeading eyebrow="Verified picks" title="Recommended for you" />
            <MealRecommendationList onAddMeal={onAddMeal} suggestions={suggestions} />
          </div>
        )}
      </section>
    </>
  );
}

function RecipeCard({ recipe }) {
  const nutrition = recipe.nutrition.available ? recipe.nutrition.perServing : null;
  const statusLabel = recipe.recommendable
    ? "Verified"
    : recipe.nutrition.available
      ? "Estimated / incomplete"
      : "Nutrition unavailable";
  const micronutrients = nutrition
    ? Object.entries(nutrition).filter(([key, value]) =>
      Number.isFinite(value) && !["calories", "protein", "carbohydrates", "fat", "fibre"].includes(key)
    )
    : [];
  const missingNutrients = [
    ...(recipe.nutrition.missingNutrients ?? []),
    ...Object.entries(nutrition ?? {})
      .filter(([, value]) => value === null)
      .map(([key]) => key),
  ].filter((key, index, values) => values.indexOf(key) === index);
  const displayNutrient = (value) => Number.isFinite(value)
    ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })
    : "Unavailable";

  return (
    <article className="dashboard-recipe-card">
      <div className="dashboard-recipe-card-header">
        <div>
          <p className="dashboard-eyebrow">{recipe.mealType.replace("-", " ")}</p>
          <h3>{recipe.name}</h3>
        </div>
        <span className={`dashboard-recipe-status${recipe.recommendable ? " is-verified" : ""}`}>{statusLabel}</span>
      </div>
      <p className="dashboard-recipe-serving">{recipe.portionSize}</p>
      <p className="dashboard-recipe-muted">
        Recipe status: {recipe.verificationStatus}; nutrition coverage: {recipe.nutritionCoverage};
        {" "}serving yield: {recipe.servingCountPrecision}; source status: {recipe.provenance.status};
        {" "}required nutrients available: {recipe.nutritionCompleteness.availableRequiredNutrientCount}/
        {recipe.nutritionCompleteness.requiredNutrientCount}.
      </p>
      {nutrition ? (
        <dl aria-label="Per-serving mapped-ingredient nutrition estimate" className="dashboard-recipe-nutrients">
          <div><dt>kcal*</dt><dd>{displayNutrient(nutrition.calories)}</dd></div>
          <div><dt>Protein*</dt><dd>{displayNutrient(nutrition.protein)} g</dd></div>
          <div><dt>Carbs*</dt><dd>{displayNutrient(nutrition.carbohydrates)} g</dd></div>
          <div><dt>Fat*</dt><dd>{displayNutrient(nutrition.fat)} g</dd></div>
        </dl>
      ) : <p className="dashboard-recipe-notice">Nutrition cannot be calculated from the available ingredient records.</p>}
      {micronutrients.length > 0 && (
        <details className="dashboard-recipe-micronutrients">
          <summary>Available micronutrients per serving ({micronutrients.length})</summary>
          <dl>
            {micronutrients.map(([key, value]) => (
              <div key={key}>
                <dt>{nutritionNutrientLabels[key] || key}</dt>
                <dd>{displayNutrient(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {missingNutrients.length > 0 && (
        <p className="dashboard-recipe-notice">
          Nutrients unavailable for this calculation: {missingNutrients.map((key) => nutritionNutrientLabels[key] || key).join(", ")}.
        </p>
      )}
      {recipe.nutrition.warnings.map((warning) => <p className="dashboard-recipe-notice" key={warning}>{warning}</p>)}
      {recipe.nutrition.errors.map((error) => <p className="dashboard-recipe-notice" key={error}>{error}</p>)}
      {!recipe.recommendable && recipe.verificationReasons.length > 0 && (
        <details className="dashboard-recipe-micronutrients">
          <summary>Verification gaps ({recipe.verificationReasons.length})</summary>
          <ul className="dashboard-recipe-instructions">
            {recipe.verificationReasons.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </details>
      )}
      <h4>Mapped ingredients</h4>
      <ul className="dashboard-recipe-ingredients">
        {recipe.ingredients.map((ingredient) => (
          <li key={ingredient.ingredientId}>
            {ingredient.name} - {ingredient.quantityGrams} g
            {ingredient.quantityPrecision !== "exact" && <span> (estimated from {ingredient.sourceQuantity})</span>}
            <span> — nutrition {ingredient.verificationStatus}; recipe match {ingredient.ingredientMatchStatus}</span>
            {ingredient.source.sourceReference && (
              <span> [<a href={ingredient.source.sourceUrl} rel="noreferrer" target="_blank">{ingredient.source.sourceReference}</a>]</span>
            )}
          </li>
        ))}
      </ul>
      {recipe.sourceIngredients.length > 0 && (
        <>
          <h4>Source ingredient list</h4>
          <p className="dashboard-recipe-muted">{recipe.sourceIngredients.join("; ")}</p>
        </>
      )}
      {recipe.unmappedIngredients.length > 0 && (
        <>
          <h4>Not included in nutrition calculation</h4>
          <p className="dashboard-recipe-muted">{recipe.unmappedIngredients.join(", ")}</p>
        </>
      )}
      <h4>Preparation</h4>
      <ol className="dashboard-recipe-instructions">
        {recipe.instructions.map((instruction, index) => <li key={`${recipe.id}-step-${index}`}>{instruction}</li>)}
      </ol>
      <p className="dashboard-recipe-muted">
        Dietary labels ({recipe.dietaryClassificationStatus}): {recipe.tags.length ? recipe.tags.join(", ") : "not classified"}.
        {" "}Allergen coverage ({recipe.allergenInformationStatus}): {recipe.allergens.length ? recipe.allergens.join(", ") : "not fully classified"}.
        {recipe.allergenInformationStatus !== "complete" && " Do not rely on this list for allergy safety; check the complete source composition."}
      </p>
      <p className="dashboard-recipe-footnote">* Estimate from mapped ingredients only; not a complete analysis of the prepared dish.</p>
      <a href={recipe.provenance.sourceUrl} rel="noreferrer" target="_blank">
        Source: {recipe.provenance.sourceName} - {recipe.provenance.sourceReference}
      </a>
    </article>
  );
}

function ActivityPage({ activity, fitness, onLogWorkout, workouts }) {
  const { connectionStatus, syncStatus, error, providerAvailable, daily, integration, lastSyncedAt } = fitness;
  const statusLabel = fitness.loading
    ? "Checking connection"
    : syncStatus === "denied"
      ? "Permission denied"
      : connectionStatus === "connected"
      ? "Connected"
      : connectionStatus === "expired"
        ? "Connection expired"
        : providerAvailable
          ? "Not connected"
          : "Setup required";
  const statusClass = connectionStatus === "connected" ? "connected" : connectionStatus === "expired" || syncStatus === "failed" || syncStatus === "denied" ? "error" : "";
  const syncLabel = {
    connecting: "Requesting permissions…",
    syncing: "Synchronizing…",
    success: "Sync successful",
    empty: "No data available",
    denied: "Permission denied",
    failed: "Synchronization failed",
  }[syncStatus];
  const displayMetric = (value, suffix = "") => value === null || value === undefined ? "--" : `${value.toLocaleString()}${suffix}`;
  const canDisconnect = providerAvailable && connectionStatus === "connected";
  const canSync = providerAvailable && !fitness.loading && !["connecting", "syncing", "disconnecting"].includes(syncStatus);

  return (
    <>
      <PageHeader action={<button className="dashboard-primary-button" onClick={onLogWorkout} type="button"><Plus size={17} /> Log activity</button>} description="Imported activity and your manual logs can inform today's meal suggestions. Provider data is shown only when the connected source supplies it." eyebrow="Movement & recovery" title="Activity" />
      <div className="dashboard-stat-strip">
        <StatCard
          label={activity.stepsAvailable ? `Steps / ${DAILY_STEP_REFERENCE_GOAL.toLocaleString()} reference` : "Steps / reference goal"}
          value={activity.stepsAvailable
            ? `${activity.steps.toLocaleString()} / ${DAILY_STEP_REFERENCE_GOAL.toLocaleString()}`
            : "--"}
        />
        <StatCard label="Active calories (imported)" value={displayMetric(daily?.activeCaloriesKcal, " kcal")} />
        <StatCard label="Workout duration" value={daily?.workoutDurationMinutes !== null && daily?.workoutDurationMinutes !== undefined ? `${daily.workoutDurationMinutes} min` : "--"} />
      </div>
      <section className="dashboard-data-section">
        <SectionHeading eyebrow="Fitness provider" title="Google Health API" />
        <article className="dashboard-fit-card">
          <div className="dashboard-fit-icon"><Activity size={24} /></div>
          <div className="dashboard-fit-content">
            <div className="dashboard-fit-title-row"><h3>Google Health</h3><span className={`dashboard-fit-status ${statusClass}`}>{statusLabel}</span></div>
            <p>With your consent, read-only activity access can include steps, active energy burned, exercise sessions, and distance from data available to your Google Health account. Active calories are not total daily energy expenditure.</p>
            {!providerAvailable && <p className="dashboard-fit-last-sync">Google Health server configuration is not available yet. Complete the Firebase Functions and Google OAuth setup before connecting. No provider connection is simulated.</p>}
            {providerAvailable && connectionStatus !== "connected" && <p className="dashboard-fit-last-sync">Google will ask you to authorize the activity-and-fitness read-only scope. The first sync imports the last 7 days; later syncs are user initiated.</p>}
            {connectionStatus === "connected" && (
              <>
                <p className="dashboard-fit-last-sync">
                  {lastSyncedAt ? `Last synchronized ${lastSyncedAt.toLocaleString()}` : "Connected; no successful sync recorded yet."}
                  {integration?.permissions?.length ? ` · Permissions: ${integration.permissions.join(", ")}` : ""}
                </p>
                <p className="dashboard-fit-last-sync">
                  Today: {displayMetric(daily?.steps, " steps")} · {displayMetric(daily?.activeCaloriesKcal, " active kcal")} · {daily?.distanceMeters == null ? "--" : `${(daily.distanceMeters / 1000).toFixed(2)} km`} · {displayMetric(daily?.averageHeartRateBpm, " bpm")} average heart rate
                </p>
              </>
            )}
            {syncLabel && <p aria-live="polite" className="dashboard-fit-last-sync">{syncLabel}</p>}
            {error && <p aria-live="polite" className="dashboard-fit-error">{error}</p>}
          </div>
          <div className="dashboard-fit-actions">
            {connectionStatus === "connected"
              ? <>
                  <button className="dashboard-primary-button" disabled={!canSync} onClick={fitness.sync} type="button">
                    {syncStatus === "syncing" ? "Syncing…" : syncStatus === "connecting" ? "Requesting…" : "Sync now"}
                  </button>
                  <button className="dashboard-secondary-button" disabled={!canDisconnect} onClick={fitness.disconnect} type="button">Disconnect</button>
                </>
              : <button className="dashboard-primary-button" disabled={!providerAvailable || fitness.loading || syncStatus === "connecting"} onClick={fitness.connect} type="button">
                  {syncStatus === "connecting" ? "Opening Google consent…" : providerAvailable ? "Connect & sync" : "Setup required"}
                </button>}
            {["failed", "denied", "empty"].includes(syncStatus) && providerAvailable && (
              <button className="dashboard-secondary-button" disabled={!canSync} onClick={fitness.sync} type="button">Try again</button>
            )}
          </div>
        </article>
        <div className="dashboard-stat-strip">
          <StatCard label="Imported distance" value={daily?.distanceMeters == null ? "--" : `${(daily.distanceMeters / 1000).toFixed(2)} km`} />
          <StatCard label="Average heart rate" value={displayMetric(daily?.averageHeartRateBpm, " bpm")} />
          <StatCard label="Provider workouts today" value={fitness.workouts.length.toLocaleString()} />
        </div>
      </section>
      <section className="dashboard-data-section">
        <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">Today&apos;s exercise</p><h2>Activity sessions</h2></div><button className="dashboard-secondary-button" onClick={onLogWorkout} type="button"><Plus size={16} /> Log activity</button></div>
        <p className="dashboard-section-subtitle">Imported sessions are read from Google Health; manually logged sessions are marked separately. Missing provider measurements remain unavailable.</p>
        {workouts.length ? (
          <div className="dashboard-workout-list">
            {[...workouts].reverse().map((workout) => (
              <article className="dashboard-workout-row" key={workout.id}>
                <span className="dashboard-info-icon"><Dumbbell size={18} /></span>
                <div><strong>{workout.label}</strong><p>{workout.minutes ?? "--"} min · {workout.steps ? `${workout.steps.toLocaleString()} steps · ` : ""}{workout.calories == null ? "--" : `${workout.calories} kcal`}{workout.averageHeartRateBpm == null ? "" : ` · avg ${workout.averageHeartRateBpm} bpm`}{workout.provider ? " · imported" : " · manual estimate"}</p></div>
                <time>{Number.isFinite(workout.time) ? new Date(workout.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "--"}</time>
              </article>
            ))}
          </div>
        ) : <EmptyState text="No imported or manually logged workouts are available for today." action={onLogWorkout} actionLabel="Log a workout" />}
      </section>
    </>
  );
}

function ProgressPage({
  currentWeight, onLogWeight, onEditWeight, targetWeight, userData, weightEntries, activity,
  waterHistory, waterHistoryError, onRetryWaterHistory,
}) {
  return (
    <>
      <PageHeader action={<button className="dashboard-primary-button" onClick={onLogWeight} type="button"><Weight size={17} /> Log Weight</button>} description="A snapshot of your progress and the profile targets you selected." eyebrow="Consistency over perfection" title="Progress" />
      <div className="dashboard-stat-strip">
        <StatCard label="Current weight" value={currentWeight ? `${currentWeight} kg` : "Not set"} />
        <StatCard label="Target weight" value={targetWeight ? `${targetWeight} kg` : "Not set"} />
        <StatCard label="Steps today" value={activity.stepsAvailable ? activity.steps.toLocaleString() : "--"} />
      </div>
      <section className="dashboard-data-section">
        <SectionHeading eyebrow="Starting profile" title="Your baseline" />
        <div className="dashboard-progress-grid">
          <article className="dashboard-info-card">
            <div className="dashboard-info-card-heading"><span className="dashboard-info-icon"><Weight size={18} /></span><div><h3>Weight journey</h3><p>{userData?.goal || userData?.lifestyleGoal || "Personal goal"}</p></div></div>
            <div className="dashboard-weight-comparison"><div><span>Starting/current</span><strong>{currentWeight || "--"} kg</strong></div><ChevronRight size={18} /><div><span>Target</span><strong>{targetWeight || "--"} kg</strong></div></div>
          </article>
          <article className="dashboard-info-card">
            <div className="dashboard-info-card-heading"><span className="dashboard-info-icon"><Flame size={18} /></span><div><h3>Activity today</h3><p>From workouts and connected data</p></div></div>
            <div className="dashboard-profile-facts"><span>{activity.stepsAvailable ? `${activity.steps.toLocaleString()} steps` : "-- steps"}</span><span>{activity.workoutMinutes === null ? "-- workout minutes" : `${activity.workoutMinutes} workout minutes`}</span><span>{activity.activeCaloriesKcal === null ? "-- active kcal" : `${activity.activeCaloriesKcal} active kcal`}</span></div>
          </article>
        </div>
      </section>
      <section className="dashboard-data-section">
        <SectionHeading eyebrow="Recent records" title="Hydration history" />
        <p className="dashboard-section-subtitle">Daily water totals recorded in your account for the last seven days.</p>
        {waterHistoryError ? (
          <p aria-live="polite" className="dashboard-history-error">
            {waterHistoryError}{" "}
            <button className="font-semibold underline" onClick={onRetryWaterHistory} type="button">Try again</button>
          </p>
        ) : waterHistory.length ? (
          <div aria-label="Hydration history for recent days" className="dashboard-water-history">
            {waterHistory.map((day) => (
              <article className="dashboard-water-history-row" key={day.date}>
                <time dateTime={day.date}>
                  {new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </time>
                <div
                  aria-label={`${day.waterGlasses} of 10 glasses`}
                  className="dashboard-water-history-track"
                  role="img"
                >
                  <span style={{ width: `${day.waterGlasses * 10}%` }} />
                </div>
                <strong>{day.waterGlasses}/10 glasses</strong>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState text="No recent hydration records are available." />
        )}
      </section>
      <section className="dashboard-data-section">
        <SectionHeading eyebrow="Recent entries" title="Weight history" />
        {weightEntries.length ? (
          <div className="dashboard-workout-list">
            {[...weightEntries].reverse().map((entry) => {
              const timestamp = Number(entry.time);
              const loggedAt = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp) : null;
              const hasValidDate = loggedAt !== null && Number.isFinite(loggedAt.getTime());
              return (
                <article className="dashboard-workout-row dashboard-weight-history-row" key={entry.id ?? entry.time}>
                  <span className="dashboard-info-icon"><Weight size={18} /></span>
                  <div><strong>{entry.weight} kg</strong><p>Weight entry</p></div>
                  <time dateTime={hasValidDate ? loggedAt.toISOString() : undefined}>
                    {hasValidDate
                      ? `${loggedAt.toLocaleDateString()} · ${loggedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                      : "--"}
                  </time>
                  {onEditWeight && (
                    <button
                      aria-label={`Edit weight entry ${entry.weight} kilograms`}
                      className="dashboard-meal-action-button dashboard-meal-edit"
                      onClick={() => onEditWeight(entry)}
                      type="button"
                    >
                      <Pencil aria-hidden="true" size={15} />
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        ) : <EmptyState text="No weight entries yet. Log your weight to start recording your progress." action={onLogWeight} actionLabel="Log weight" />}
      </section>
    </>
  );
}

function StatCard({ label, value }) {
  return <article className="dashboard-stat-card"><span>{label}</span><strong>{value}</strong></article>;
}

function EmptyState({ text, action, actionLabel }) {
  return <div className="dashboard-empty-meals"><p>{text}</p>{action && <button className="dashboard-secondary-button" onClick={action} type="button"><Plus size={15} /> {actionLabel}</button>}</div>;
}

function SectionHeading({ eyebrow, title }) {
  return <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">{eyebrow}</p><h2>{title}</h2></div></div>;
}

function NutrientProgress({ label, current, remaining, target, color }) {
  const progress = calculateProgressPercent(current, target);
  const currentLabel = current === null ? "--" : current;
  const targetLabel = target === null ? "--" : target;
  return (
    <div className="dashboard-nutrient">
      <div className="dashboard-nutrient-label">
        <span>{label}</span>
        <strong>{currentLabel}g / {targetLabel}g</strong>
      </div>
      <div aria-label={`${label} ${currentLabel} of ${targetLabel} grams`} className="dashboard-nutrient-track" role="img">
        <span className={`dashboard-nutrient-fill ${color}`} style={{ width: `${progress}%` }} />
      </div>
      <p className="dashboard-nutrient-remaining">
        {target === null
          ? "Recorded intake only; no target configured"
          : remaining === null
            ? "Remaining unavailable until logged macros are complete"
            : `${remaining}g remaining`}
      </p>
    </div>
  );
}
