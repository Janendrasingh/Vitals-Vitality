import { useState } from "react";
import AllergyChip from "./AllergyChip";
import {
  addCustomAllergy as addCustomAllergySelection,
  toggleSelection as togglePreferenceSelection,
} from "../../onboarding/preferences.js";

export default function AllergySection({ selected, customAllergies, onChange }) {
  const selectedAllergies = Array.isArray(selected) ? selected : [];
  const customAllergyValues = Array.isArray(customAllergies) ? customAllergies : [];
  const defaultAllergies = [
    { id: 1, name: "Dairy", icon: "🥛" },
    { id: 2, name: "Peanuts", icon: "🥜" },
    { id: 3, name: "Shellfish", icon: "🦪" },
    { id: 4, name: "Soy", icon: "🌱" },
    { id: 5, name: "Honey", icon: "🍯" },
  ];

  const [showInput, setShowInput] = useState(false);

  const [customValue, setCustomValue] = useState("");
  const [customError, setCustomError] = useState("");

  const toggleAllergy = (name) => {
    onChange(
      togglePreferenceSelection(selectedAllergies, name),
      customAllergyValues
    );
  };

  const handleAddCustomAllergy = () => {
    if (!customValue.trim()) {
      setCustomError("Enter an allergy or intolerance.");
      return;
    }
    const result = addCustomAllergySelection(selectedAllergies, customAllergyValues, customValue);
    if (!result.added) {
      setCustomError("This allergy or intolerance is already selected.");
      return;
    }
    onChange(result.selected, result.customAllergies);

    setCustomValue("");
    setCustomError("");
    setShowInput(false);
  };

  const removeCustom = (name) => {
    onChange(
      selectedAllergies.filter((item) => item !== name),
      customAllergyValues.filter((item) => item !== name)
    );
  };

  const clearAll = () => {
    onChange([], []);
  };

  return (
    <div className="mt-10">

      <div className="flex justify-between items-center mb-6">

        <h2 className="text-2xl font-bold">
          Allergies & Intolerances
        </h2>

        <button
          type="button"
          onClick={clearAll}
          className="text-green-700 font-semibold hover:underline"
        >
          Clear All
        </button>

      </div>

      {/* Default Chips */}

      <div className="flex flex-wrap gap-4">

        {defaultAllergies.map((item) => (
          <AllergyChip
            key={item.id}
            label={item.name}
            icon={item.icon}
            active={selectedAllergies.includes(item.name)}
            onClick={() => toggleAllergy(item.name)}
          />
        ))}

        {/* Other */}

        <button
          type="button"
          onClick={() => {
            setShowInput((visible) => !visible);
            setCustomError("");
          }}
          aria-expanded={showInput}
          aria-controls="custom-allergy-entry"
          className="px-5 py-3 rounded-full border border-gray-300 bg-white hover:border-green-600 hover:bg-green-50 transition"
        >
          + Other
        </button>

      </div>

      {/* Input */}

      {showInput && (

        <div id="custom-allergy-entry" className="mt-6 flex gap-3 flex-wrap">

          <label htmlFor="custom-allergy-input" className="sr-only">
            Custom allergy name
          </label>
          <input
            id="custom-allergy-input"
            type="text"
            value={customValue}
            placeholder="Enter allergy..."
            maxLength={100}
            aria-invalid={customError ? "true" : undefined}
            aria-describedby={customError ? "custom-allergy-error" : undefined}
            onChange={(e) => {
              setCustomValue(e.target.value);
              if (customError) setCustomError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddCustomAllergy();
              }
            }}
            className="flex-1 min-w-[220px] border rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-green-500"
          />
          {customError && (
            <p id="custom-allergy-error" role="alert" className="basis-full text-sm text-red-700">
              {customError}
            </p>
          )}

          <button
            type="button"
            onClick={handleAddCustomAllergy}
            className="px-6 py-3 rounded-xl bg-green-700 text-white hover:bg-green-800 transition"
          >
            Add
          </button>

        </div>

      )}

      {/* Custom Chips */}

      {customAllergyValues.length > 0 && (

        <div className="mt-6">

          <p className="text-sm text-gray-500 mb-3">
            Custom Allergies
          </p>

          <div className="flex flex-wrap gap-3">

            {customAllergyValues.map((item) => (

              <button
                type="button"
                key={item}
                onClick={() => removeCustom(item)}
                aria-label={`Remove custom allergy ${item}`}
                className="bg-orange-500 text-white rounded-full px-5 py-2 hover:bg-red-500 transition"
              >
                {item} ✕
              </button>

            ))}

          </div>

        </div>

      )}

    </div>
  );
}
