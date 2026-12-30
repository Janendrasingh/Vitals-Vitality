import assert from "node:assert/strict";
import test from "node:test";
import { addCustomAllergy, toggleSelection } from "./preferences.js";

test("preference selections toggle without adding duplicate values", () => {
  assert.deepEqual(toggleSelection(["Vegan", "Keto"], "Vegan"), ["Keto"]);
  assert.deepEqual(toggleSelection(["Vegan", "Vegan"], "Keto"), ["Vegan", "Keto"]);
  assert.deepEqual(toggleSelection(undefined, "Rice"), ["Rice"]);
});

test("custom allergies are trimmed and duplicates of selected allergies are rejected", () => {
  const added = addCustomAllergy(["Dairy"], [], "  Sesame  ");
  assert.deepEqual(added, {
    selected: ["Dairy", "Sesame"],
    customAllergies: ["Sesame"],
    added: true,
    reason: null,
  });

  const duplicateDefault = addCustomAllergy(["Dairy"], [], " dairy ");
  assert.equal(duplicateDefault.added, false);
  assert.equal(duplicateDefault.reason, "duplicate");
  assert.deepEqual(duplicateDefault.selected, ["Dairy"]);

  const duplicateCustom = addCustomAllergy(["Sesame"], ["Sesame"], "SESAME");
  assert.equal(duplicateCustom.added, false);
  assert.equal(duplicateCustom.reason, "duplicate");
  assert.deepEqual(duplicateCustom.customAllergies, ["Sesame"]);
});

test("empty optional allergy input does not create a selection", () => {
  assert.deepEqual(addCustomAllergy([], [], "  "), {
    selected: [],
    customAllergies: [],
    added: false,
    reason: "empty",
  });
});
