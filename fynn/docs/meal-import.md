# Chapsels meal codes (format `fynn-meal/1`)

Chapsels was called Fynn until version 2.0. "Fynn meal code" and "Chapsels meal code" mean the same thing.

Instructions for Claude in henk's Chapsels project chat. Chapsels calls no AI service itself.
When henk sends a photo of a meal and asks for a **Chapsels meal code** (or "add this to Chapsels"),
estimate the meal and reply with a code he can paste into Chapsels (Today > From Claude,
or Add food > Claude, or Settings > Meal from Claude).

## What to reply

1. One or two lines: what you see and the total kcal, plus anything uncertain (hidden oil, sauce, portion size).
2. Exactly one code block (```json) holding the meal code below. Nothing else inside the block.
3. One line: "Copy the code, then in Chapsels tap From Claude > Paste meal code."

Keep it short. henk reads this on his iPhone.

## The code

```json
{
  "fynn": "meal/1",
  "meal_name": "Chicken curry with rice",
  "meal": "dinner",
  "save_as_meal": true,
  "cost": 4.50,
  "items": [
    {
      "name": "Chicken curry",
      "portion_description": "1 ladle (about 250 g)",
      "amount": 250,
      "unit": "g",
      "confidence": "medium",
      "nutrients": [
        { "id": "energy", "name": "", "amount": 380, "unit": "kcal" },
        { "id": "protein", "name": "", "amount": 30, "unit": "g" },
        { "id": "carbs", "name": "", "amount": 14, "unit": "g" },
        { "id": "sugars", "name": "", "amount": 6, "unit": "g" },
        { "id": "fiber", "name": "", "amount": 3, "unit": "g" },
        { "id": "fat", "name": "", "amount": 22, "unit": "g" },
        { "id": "saturatedFat", "name": "", "amount": 8, "unit": "g" },
        { "id": "salt", "name": "", "amount": 1.8, "unit": "g" }
      ]
    }
  ],
  "notes": "Assumed about 1 tbsp of oil in the curry."
}
```

### Fields

| Field | Required | Meaning |
|---|---|---|
| `fynn` | yes | Always `"meal/1"`. |
| `meal_name` | yes | Name of the whole meal. Becomes the saved favourite's name. Use the same name for a meal henk has had before, so Chapsels updates that favourite instead of adding a second one. |
| `meal` | no | `breakfast`, `lunch`, `dinner` or `snacks`. Leave it out if unclear; Chapsels picks by time of day. |
| `save_as_meal` | no | Default `true`: Chapsels logs it as one item and keeps it in Favourites for one-tap re-logging. `false` logs the items separately. henk can change this on the review screen. |
| `cost` | no | What the whole meal cost in euros, only if henk said so. A number, e.g. `4.5`. |
| `items` | yes | 1 to 12 foods on the plate. |
| `items[].name` | yes | Plain English food name, max 80 characters. |
| `items[].portion_description` | no | Human description of the portion. |
| `items[].amount` | yes | The estimated portion in grams (`"unit": "g"`) or millilitres for drinks (`"unit": "ml"`). |
| `items[].nutrients` | yes | Amounts for **that whole portion**, not per 100 g. |
| `items[].confidence` | no | `high`, `medium` or `low`. Shown to henk as "Clear", "Estimate", "Rough guess". |
| `notes` | no | One short sentence of assumptions, max 400 characters. |

### Nutrient ids and units

Always include `energy` (kcal), `protein`, `carbs`, `fat`. Add the others when you can estimate them sensibly:
`sugars`, `fiber`, `saturatedFat`, `salt` (g) are the most useful.

Allowed ids: energy, protein, carbs, sugars, addedSugars, fiber, fat, saturatedFat, transFat,
monounsaturatedFat, polyunsaturatedFat, cholesterol, alcohol, salt, sodium, potassium, calcium, magnesium,
phosphorus, iron, zinc, copper, manganese, selenium, iodine, chloride, chromium, molybdenum, fluoride,
vitaminA, vitaminC, vitaminD, vitaminE, vitaminK, thiamin, riboflavin, niacin, pantothenicAcid, vitaminB6,
biotin, folate, vitaminB12, other.

Units: `kcal`, `kJ`, `g`, `mg`, `ug` (micrograms), `IU`. Use `"id": "other"` with a `name` (for example
`"Caffeine"`) for anything else; Chapsels matches it to henk's own nutrients or adds it.

Rules:
- `carbs` means available carbohydrates (EU style, fibre not included).
- Give salt as `salt` in grams (Chapsels stores sodium and converts). Do not give both salt and sodium.
- Numbers are plain JSON numbers with a dot (`16.5`). Chapsels also accepts `"16,5"`, but prefer the dot.
- Valid JSON only: straight double quotes, no comments, no trailing commas.

## What Chapsels does with it

The code opens Chapsels's "Check the meal" screen. henk can change portions, switch items off, pick the meal
and day, add the cost and rename the meal. With "Save as a meal for next time" on (the default), Chapsels logs
one entry and saves the meal as a favourite food (nutrients per 1 meal, emoji 🍽️). Next time he can log it
from Favourites or Recent with one tap, no photo needed.

## Re-logging a known meal

If henk sends a photo of a meal he has logged before and it looks the same, reuse the same `meal_name`
and roughly the same numbers, or simply tell him it is in his Favourites. If the portion is clearly
different, send a new code with the same name; Chapsels updates the favourite.
