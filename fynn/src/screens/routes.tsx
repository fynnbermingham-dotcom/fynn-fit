import type { Overlay } from '@/state/router';
import { ProductDetail } from './foods/ProductDetail';
import { ProductEditor } from './foods/ProductEditor';
import { ImportMealPage } from './import/ImportMealPage';
import { NutrientDetail } from './insights/NutrientDetail';
import { AddFoodSheet } from './log/AddFoodSheet';
import { EntrySheet } from './log/EntrySheet';
import { LogSheet } from './log/LogSheet';
import { QuickAddSheet } from './log/QuickAddSheet';
import { MealBuilder } from './meals/MealBuilder';
import { MyMealsPage } from './meals/MyMealsPage';
import { WelcomeSheet } from './onboarding/WelcomeSheet';
import { MealReviewScreen } from './scan/MealReviewScreen';
import { ReviewScreen } from './scan/ReviewScreen';
import { ScanScreen } from './scan/ScanScreen';
import { AboutPage } from './settings/AboutPage';
import { AiSettingsPage } from './settings/AiSettingsPage';
import { CustomNutrientsPage } from './settings/CustomNutrientsPage';
import { DashboardPage } from './settings/DashboardPage';
import { DataPage } from './settings/DataPage';
import { GoalsPage } from './settings/GoalsPage';
import { InstallPage } from './settings/InstallPage';
import { UnitsPage } from './settings/UnitsPage';

/** Renders the page or sheet an overlay stands for. */
export function RouteView({ overlay }: { overlay: Overlay }) {
  if (overlay.kind === 'sheet') {
    const route = overlay.route;
    switch (route.name) {
      case 'addFood':
        return <AddFoodSheet target={route.target} />;
      case 'log':
        return <LogSheet route={route} />;
      case 'entry':
        return <EntrySheet entryId={route.entryId} />;
      case 'quickAdd':
        return <QuickAddSheet target={route.target} />;
      case 'welcome':
        return <WelcomeSheet />;
    }
  }
  const route = overlay.route;
  switch (route.name) {
    case 'scan':
      return <ScanScreen mode={route.mode} target={route.target} />;
    case 'review':
      return <ReviewScreen route={route} />;
    case 'mealReview':
      return <MealReviewScreen route={route} />;
    case 'importMeal':
      return <ImportMealPage target={route.target} />;
    case 'product':
      return <ProductDetail productId={route.productId} />;
    case 'productEdit':
      return <ProductEditor route={route} />;
    case 'myMeals':
      return <MyMealsPage />;
    case 'mealEdit':
      return <MealBuilder route={route} />;
    case 'nutrient':
      return <NutrientDetail nutrient={route.nutrient} />;
    case 'goals':
      return <GoalsPage />;
    case 'units':
      return <UnitsPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'customNutrients':
      return <CustomNutrientsPage />;
    case 'ai':
      return <AiSettingsPage />;
    case 'data':
      return <DataPage />;
    case 'install':
      return <InstallPage />;
    case 'about':
      return <AboutPage />;
  }
}
