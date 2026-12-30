import { useState } from "react";
import ProgressBar from "../components/common/ProgressBar";
import InputField from "../components/step1/InputField";
import GenderSelector from "../components/step1/GenderSelector";
import ActivityCard from "../components/step1/ActivityCard";
import GoalCard from "../components/step1/GoalCard";
import Button from "../components/common/Button";
import { runIfProfileValid, updateFieldErrors, validateCoreProfile } from "../onboarding/profileValidation.js";

import smoothie from "../assets/FirstStepBG.webp";
import smoothie480 from "../assets/FirstStepBG-480.webp";
import smoothie768 from "../assets/FirstStepBG-768.webp";

export default function FirstStep({ step, nextStep, formData, setFormData, onReturnDashboard }) {
  const [errors, setErrors] = useState({});

  const goals = [
    {
      title: "Weight Loss",
      description: "Calorie deficit focus",
      icon: "📉",
    },
    {
      title: "Muscle Gain",
      description: "High protein synthesis",
      icon: "⚡",
    },
    {
      title: "Maintenance",
      description: "Sustainable health",
      icon: "⚖️",
    },
  ];

  const activities = [
    {
      title: "Sedentary",
      description: "Minimal movement, office-based work.",
      icon: "🪑",
    },
    {
      title: "Moderate",
      description: "Moving 3–5 times a week consistently.",
      icon: "🚶",
    },
    {
      title: "Very Active",
      description: "High intensity training almost daily.",
      icon: "🏋️",
    },
  ];

  const handleFieldChange = (field, value) => {
    const updatedProfile = { ...formData, [field]: value };
    setFormData((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => updateFieldErrors(previous, field, updatedProfile, validateCoreProfile));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    handleFieldChange(name, value);
  };

  const focusFirstError = (field) => {
    const optionIds = {
      gender: "gender-option-Male",
      activity: "activity-option-Sedentary",
      goal: "goal-option-Weight-Loss",
    };
    document.getElementById(optionIds[field] || field)?.focus();
  };

  const handleNextStep = () => {
    const result = runIfProfileValid(formData, validateCoreProfile, nextStep);
    if (!result.isValid) {
      setErrors(result.errors);
      focusFirstError(Object.keys(result.errors)[0]);
    }
  };

  const handleReturnDashboard = () => {
    const result = runIfProfileValid(formData, validateCoreProfile, onReturnDashboard);
    if (!result.isValid) {
      setErrors(result.errors);
      focusFirstError(Object.keys(result.errors)[0]);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center items-center p-6">
      <div className="w-full max-w-7xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col lg:flex-row">
        {/* ================= LEFT PANEL ================= */}

        <div className="lg:w-2/5 bg-liner-to-br from-green-50 to-white p-10 flex flex-col">
          <h1 className="text-4xl font-extrabold text-green-700">
            Vitals & Vitality
          </h1>

          <img
            src={smoothie}
            srcSet={`${smoothie480} 480w, ${smoothie768} 768w, ${smoothie} 1448w`}
            sizes="(min-width: 768px) 384px, 320px"
            alt="Smoothie"
            width={1448}
            height={1086}
            decoding="async"
            fetchPriority="high"
            className="w-80 md:w-96 mt-86 mx-auto rounded-3xl rotate-6 transition-all duration-500 hover:rotate-0 hover:-translate-y-3 hover:scale-105 hover:shadow-[0_40px_80px_rgba(0,0,0,0.35)]"
          />

          <h2 className="mt-10 text-4xl font-bold leading-tight">
            Your journey to a <br />
            <span className="text-green-600">balanced</span> life begins
            <br />
            here.
          </h2>

          <p className="mt-5 text-gray-500 text-lg">
            Personalized nutrition and wellness
            <br />
            tracking designed for your unique biology.
          </p>
        </div>

        {/* ================= RIGHT PANEL ================= */}

        <div className="flex-1 p-6 md:p-10 lg:p-16">
          <ProgressBar step={step} />

          <h1 className="mt-10 text-4xl md:text-5xl lg:text-6xl font-bold leading-tight">
            Welcome to
            <br />
            Vitals & Vitality
          </h1>

          <p className="mt-5 text-gray-500">
            Let's create your personalized blueprint. Tell us a bit
            <br />
            about yourself to get started.
          </p>

          {/* ================= INPUTS ================= */}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            <InputField
              label="Full Name"
              name="fullName"
              type="text"
              placeholder=""
              value={formData.fullName}
              onChange={handleChange}
              error={errors.fullName}
              required
              maxLength={100}
            />

            <InputField
              label="Age"
              name="age"
              type="number"
              placeholder="25"
              value={formData.age}
              onChange={handleChange}
              error={errors.age}
              required
              min={18}
              max={100}
              step={1}
            />

            <InputField
              label="Weight (kg)"
              name="weight"
              type="number"
              placeholder="70"
              value={formData.weight}
              onChange={handleChange}
              error={errors.weight}
              required
              min={25}
              max={350}
              step="any"
            />

            <InputField
              label="Height (cm)"
              name="height"
              type="number"
              placeholder="175"
              value={formData.height}
              onChange={handleChange}
              error={errors.height}
              required
              min={90}
              max={250}
              step="any"
            />
          </div>

          {/* ================= GENDER ================= */}

          <GenderSelector
            value={formData.gender}
            error={errors.gender}
            onChange={(gender) => handleFieldChange("gender", gender)}
          />

          {/* ================= ACTIVITY ================= */}

          <fieldset
            className="mt-10"
            aria-invalid={errors.activity ? "true" : undefined}
            aria-describedby={errors.activity ? "activity-error" : undefined}
          >
            <legend className="font-semibold text-lg mb-4">Activity Level</legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {activities.map((activity) => (
                <ActivityCard
                  key={activity.title}
                  id={`activity-option-${activity.title.replace(/\s+/g, "-")}`}
                  title={activity.title}
                  description={activity.description}
                  icon={activity.icon}
                  active={formData.activity === activity.title}
                  describedBy={errors.activity ? "activity-error" : undefined}
                  onClick={() => handleFieldChange("activity", activity.title)}
                />
              ))}
            </div>
            {errors.activity && (
              <p id="activity-error" role="alert" className="mt-2 text-sm text-red-700">
                {errors.activity}
              </p>
            )}
          </fieldset>

          {/* ================= GOALS ================= */}

          <fieldset
            className="mt-10"
            aria-invalid={errors.goal ? "true" : undefined}
            aria-describedby={errors.goal ? "goal-error" : undefined}
          >
            <legend className="font-semibold text-lg mb-4">Primary Goal</legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {goals.map((goal) => (
                <GoalCard
                  key={goal.title}
                  id={`goal-option-${goal.title.replace(/\s+/g, "-")}`}
                  title={goal.title}
                  description={goal.description}
                  icon={goal.icon}
                  active={formData.goal === goal.title}
                  describedBy={errors.goal ? "goal-error" : undefined}
                  onClick={() => handleFieldChange("goal", goal.title)}
                />
              ))}
            </div>
            {errors.goal && (
              <p id="goal-error" role="alert" className="mt-2 text-sm text-red-700">
                {errors.goal}
              </p>
            )}
          </fieldset>

          {/* ================= BUTTONS ================= */}

          <div className="flex justify-between items-center mt-12">
            {onReturnDashboard ? (
              <button
                className="text-gray-500 hover:text-green-600 transition"
                onClick={handleReturnDashboard}
                type="button"
              >
                Back to Dashboard
              </button>
            ) : (
              <span />
            )}

            <Button onClick={handleNextStep} />
          </div>
        </div>
      </div>
    </div>
  );
}
