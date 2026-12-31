import { BREAKFAST_ID, currentBreakfast } from '@/data/standardBreakfast';
import { MEAL_LABELS } from '@/domain/dates';
import { describeRecipe, isStandardMeal } from '@/domain/recipe';
import type { FoodProduct } from '@/domain/types';
import { sortByName } from '@/screens/foods/search';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { Group, Row } from '@/ui/controls';
import { Page } from '@/ui/overlay';

/** Opens the right editor: the meal builder, or the food form for a meal without parts. */
export function editFood(product: FoodProduct): void {
  navigate.push(
    isStandardMeal(product) ? { name: 'mealEdit', productId: product.id } : { name: 'productEdit', productId: product.id },
  );
}

/** The user's own meals, without the breakfast, by name. */
export function ownMeals(products: readonly FoodProduct[]) {
  return sortByName(products).filter(isStandardMeal).filter((product) => product.id !== BREAKFAST_ID);
}

export function MyMealsPage() {
  const products = useApp((state) => state.products);
  const breakfast = currentBreakfast(products.find((product) => product.id === BREAKFAST_ID));
  return (
    <Page
      title="My meals"
      footer={
        <button type="button" className="btn btn--primary" onClick={() => navigate.push({ name: 'mealEdit' })}>
          New meal
        </button>
      }
    >
      <Group footer="Tap a meal to change what is in it. Days you already logged stay as they were.">
        {[breakfast, ...ownMeals(products)].map((meal) => (
          <Row
            key={meal.id}
            label={`${meal.emoji ?? '🍽️'} ${meal.name}`}
            sub={meal.recipe ? describeRecipe(meal.recipe.items) : undefined}
            value={MEAL_LABELS[meal.recipe?.meal ?? 'breakfast']}
            onClick={() => editFood(meal)}
          />
        ))}
      </Group>
    </Page>
  );
}
