function stringValues(values) {
  return Array.isArray(values) ? values.filter((value) => typeof value === "string") : [];
}

export function toggleSelection(values, value) {
  const selected = stringValues(values);
  const unique = [...new Set(selected)];
  return unique.includes(value)
    ? unique.filter((item) => item !== value)
    : [...unique, value];
}

export function addCustomAllergy(selected, customAllergies, inputValue) {
  const selectedValues = stringValues(selected);
  const customValues = stringValues(customAllergies);
  const value = typeof inputValue === "string" ? inputValue.trim() : "";
  if (!value) return { selected: selectedValues, customAllergies: customValues, added: false, reason: "empty" };

  const normalizedValue = value.toLocaleLowerCase();
  const alreadySelected = [...selectedValues, ...customValues].some(
    (item) => item.trim().toLocaleLowerCase() === normalizedValue
  );
  if (alreadySelected) {
    return { selected: selectedValues, customAllergies: customValues, added: false, reason: "duplicate" };
  }

  return {
    selected: [...selectedValues, value],
    customAllergies: [...customValues, value],
    added: true,
    reason: null,
  };
}
