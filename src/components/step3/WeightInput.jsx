export default function WeightInput({
  value,
  onChange,
  error,
}) {
  return (
    <div>
      <label htmlFor="targetWeight" className="block text-sm font-semibold uppercase text-gray-700 mb-3">
        Target Weight (kg)
      </label>

      <p id="targetWeight-hint" className="mb-3 text-sm text-gray-500">
        Optional. Leave blank if you do not have a target weight.
      </p>

      <div className="relative">

        <input
          id="targetWeight"
          type="number"
          name="targetWeight"
          min="25"
          max="350"
          step="any"
          value={value ?? ""}
          onChange={(e)=>onChange(e.target.value)}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={["targetWeight-hint", error ? "targetWeight-error" : null].filter(Boolean).join(" ")}
          className={`w-full rounded-2xl border bg-gray-100 px-6 py-5 text-3xl font-bold outline-none focus:ring-2 ${
            error
              ? "border-red-500 focus:ring-red-200"
              : "border-transparent focus:ring-green-600"
          }`}
        />

        <span className="absolute right-6 top-1/2 -translate-y-1/2 text-gray-400 font-bold">
          KG
        </span>

      </div>
      {error && (
        <p id="targetWeight-error" role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}