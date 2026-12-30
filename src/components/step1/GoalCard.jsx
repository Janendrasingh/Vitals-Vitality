export default function GoalCard({
  title,
  description,
  icon,
  active,
  onClick,
  id,
  describedBy,
}) {
  return (
    <button
      id={id}
      type="button"
      aria-pressed={active}
      aria-describedby={describedBy}
      onClick={onClick}
      className={`w-full text-left rounded-2xl p-6 cursor-pointer border transition-all duration-300
      hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200

      ${
        active
          ? "border-green-600 bg-green-50 shadow-lg"
          : "border-gray-200 bg-white hover:border-green-400"
      }`}
    >
      <span className="block text-2xl">{icon}</span>

      <span className="block mt-3 font-bold text-lg">
        {title}
      </span>

      <span className="block mt-2 text-sm text-gray-500">
        {description}
      </span>
    </button>
  );
}