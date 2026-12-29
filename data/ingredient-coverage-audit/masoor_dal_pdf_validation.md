# Masoor Dal PDF validation

## 1) PDF existence and readability

- Expected file: `data/recipe-source-snapshots/masoor-dal.pdf`
- Result: Present and readable.
- File size: 1,868,512 bytes.
- Valid PDF: Yes. The file header is valid and the PDF parsed successfully using a PDF reader.
- Page count: 26 pages.
- Text extraction: Successful. Extracted title, recipe metadata, and ingredient text were read from the document.

## 2) Publisher and recipe identification

The PDF clearly identifies the publisher and recipe title:

- Publisher: Swasthi's Recipes
- Recipe title: Masoor Dal Recipe (Red Lentil Dal)
- Author: Swasthi Shreekanth
- Published/updated: April 6, 2025
- Source URL: https://www.indianhealthyrecipes.com/masoor-dal-recipe/?utm_source=chatgpt.com

Support for this finding appears on:

- Page 1: title, author, update date, and source URL
- Page 13: ingredient card for the recipe
- Footer at page 1/26 and repeated footer text across the capture

This confirms the PDF is a browser-generated PDF of the original publisher page and does identify the original publisher and recipe.

## 3) Comparison against the application record

Application record checked: `src/nutrition/database/recipes.js` -> `masoor-dal`

The PDF ingredient card is on page 13. The application recipe lists these source ingredients (as written in the record):

1. ½ cup (95 grams) masoor dal (red lentils)
2. 2 tablespoons (23 grams) moong dal (optional)
3. 2 medium tomatoes (½ to ¾ cup), deseeded and chopped
4. 1 green chili (optional)
5. 1¼ to 1½ cup water
6. 1 to 2 tablespoon ghee (or 1 tbsp oil or 2 tbsps butter)
7. 1 dried red chili, broken
8. 2 garlic cloves, chopped
9. ¼ teaspoon mustard seeds (optional)
10. ½ teaspoon cumin seeds
11. 1 pinch asafoetida (hing)
12. ½ teaspoon salt, adjust to taste
13. ¼ to ½ teaspoon Kashmiri red chili powder
14. ¼ teaspoon turmeric
15. ⅛ teaspoon garam masala
16. ½ teaspoon kasuri methi (dried fenugreek leaves)
17. 2 tablespoons coriander leaves, finely chopped, to garnish
18. 1 to 2 tablespoons lemon juice, to serve

## 4) Exact matches and discrepancies

- Total ingredients compared: 18
- Exact matches: 14
- Quantity/preparation differences: 4

Exact matches were found for the majority of the listed ingredients. The source card and application record align on quantities and preparation for ingredients such as masoor dal, tomato, green chili, cumin seeds, turmeric, garlic, salt, coriander leaves, lemon juice, and the fat alternatives.

The unresolved or non-exact areas are:

1. Water (page 13): The PDF includes `1¼ to 1½ cup water` with an additional Instant Pot/moong dal adjustment note. The application record omits that branch from the source wording.
2. Kashmiri red chili powder (page 13): The PDF specifies `¼ to ½ teaspoon Kashmiri red chili powder (use up to ¾ for heat adjust to taste)`. The application record keeps the base range but omits the extra heat-adjustment note.
3. Garam masala (page 13): The PDF includes `⅛ teaspoon garam masala (more if you want)`. The application source wording is the base quantity only.
4. Kasuri methi (page 13): The PDF explicitly says to add kasuri methi as an optional ingredient in the method; the application record captures the ingredient but not the optional-use qualification in the same way.

These are wording and optionality differences rather than a different core recipe, but they reduce the level of exact source fidelity in the application record.

## 5) Missing or ambiguous ingredient identities

The PDF does not identify any ingredient as absent from the recipe. However, the application recipe still lists several ingredients as unmapped or not supported by the ingredient database:

- optional moong dal
- water
- ghee or oil or butter
- mustard seeds
- asafoetida
- Kashmiri red chili powder
- garam masala
- kasuri methi
- lemon juice

This matters because the recipe remains incomplete for reliable recommendation purposes even though the source PDF validates the original ingredient list.

## 6) Verification status conclusion

The PDF establishes source provenance and ingredient wording for the Masoor Dal recipe, but it does not by itself establish recipe verification in the app. The application recipe remains estimated/incomplete because:

- some source ingredients are still unmapped in the ingredient database,
- some quantities and preparation notes are approximate or optional,
- ingredient-specific nutritional records are not fully verified for all items,
- the recipe is still excluded from verified recommendations under the project’s fail-closed validation rules.

Therefore:

- PDF source evidence: present and readable.
- Publisher and recipe title: confirmed.
- Recipe verification: not eligible under the current project rules.

## 7) Evidence summary

- PDF file: `data/recipe-source-snapshots/masoor-dal.pdf`
- Reader validation: successful
- Page(s) supporting provenance: page 1
- Page(s) supporting ingredient list: page 13
- Comparison result: 14 exact matches out of 18 items, with 4 remaining non-exact source wording/optionality differences
- Recommendation eligibility: not eligible for verified recommendation with the current app data
