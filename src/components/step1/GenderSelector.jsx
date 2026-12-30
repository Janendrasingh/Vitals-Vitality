export default function GenderSelector({ value, onChange, error }) {

  const genders = ["Male", "Female", "Non-Binary"];

  return (
    <fieldset
      className="mt-8"
      aria-invalid={error ? "true" : undefined}
      aria-describedby={error ? "gender-error" : undefined}
    >
      <legend className="text-lg font-semibold mb-4">
        Biological Gender
      </legend>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {genders.map((item) => (
          <button
            key={item}
            id={`gender-option-${item}`}
            type="button"
            aria-pressed={value === item}
            onClick={() => onChange(item)}
            className={`
              py-3 px-6
              rounded-full
              font-medium
              transition-all
              duration-300
              border-2
              focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200

              ${
                value === item
                  ? "bg-[#2B7C32] text-white border-green-600 shadow-lg scale-105"
                  : "bg-white text-gray-700 border-gray-300 hover:border-green-500 hover:bg-green-50"
              }
            `}
          >
            {item}
          </button>
        ))}
      </div>

      {error && (
        <p id="gender-error" role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {value && (
        <p className="mt-4 text-green-600 font-medium">
          Selected Gender: <span className="font-bold">{value}</span>
        </p>
      )}
    </fieldset>
  );
}
