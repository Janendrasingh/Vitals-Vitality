export default function InputField({
  label,
  name,
  type,
  placeholder,
  value,
  onChange,
  error,
  required = false,
  min,
  max,
  step,
  maxLength,
}) {
  return (
    <div className="flex flex-col">

      <label
        htmlFor={name}
        className="mb-2 text-sm font-semibold text-gray-700"
      >
        {label}
      </label>

      <input
        id={name}
        name={name}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        min={min}
        max={max}
        step={step}
        maxLength={maxLength}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`
          w-full
          rounded-xl
          border
          ${error ? "border-red-500" : "border-gray-200"}
          bg-gray-50
          px-4
          py-3
          text-gray-700
          outline-none

          transition-all
          duration-300

          ${error ? "focus:border-red-500 focus:ring-red-100" : "focus:border-green-500"}
          focus:ring-4
          ${error ? "" : "focus:ring-green-100"}
        `}
      />

      {error && (
        <p id={`${name}-error`} role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}