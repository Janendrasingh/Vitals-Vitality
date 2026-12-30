import { CheckCircle, Circle } from "lucide-react";

export default function DietCard({
  title,
  description,
  icon,
  selected,
  onClick,
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`relative w-full text-left cursor-pointer rounded-3xl border p-6 transition-all duration-300 hover:shadow-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200
      ${
        selected
          ? "border-green-700 shadow-md"
          : "border-gray-200 hover:border-green-300"
      }`}
    >
      {/* Check Circle */}

      <span className="absolute top-5 right-5">
        {selected ? (
          <CheckCircle
            size={22}
            className="text-green-700 fill-green-700 text-white"
          />
        ) : (
          <Circle size={22} className="text-gray-300" />
        )}
      </span>

      {/* Icon */}

      <span
        className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl
        ${
          selected
            ? "bg-green-700 text-white"
            : "bg-green-100"
        }`}
      >
        {icon}
      </span>

      {/* Title */}

      <span className="mt-6 block text-2xl font-bold">
        {title}
      </span>

      {/* Description */}

      <span className="mt-3 block text-gray-500 leading-7">
        {description}
      </span>
    </button>
  );
}