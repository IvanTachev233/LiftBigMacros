import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

import { AuthGuard } from './core/auth.guard';
import { BodyDataGuard } from './core/body-data.guard';
import { SetupGuard } from './core/setup.guard';
import { SignedOutGuard } from './core/signed-out.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  {
    path: 'login',
    canActivate: [SignedOutGuard],
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canActivate: [SignedOutGuard],
    loadComponent: () => import('./pages/register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'verify-email',
    canActivate: [SignedOutGuard],
    loadComponent: () => import('./pages/verify-email/verify-email.page').then((m) => m.VerifyEmailPage),
  },
  {
    path: 'forgot-password',
    canActivate: [SignedOutGuard],
    loadComponent: () => import('./pages/forgot-password/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    path: 'setup',
    canActivate: [AuthGuard, SetupGuard],
    loadComponent: () => import('./pages/setup/setup.page').then((m) => m.SetupPage),
  },
  // Beside the tabs, so they open over them, without the tab bar
  ...['library/foods/new', 'library/foods/:id'].map((path) => ({
    path,
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/library/food-editor.page').then((m) => m.FoodEditorPage),
  })),
  ...['library/recipes/new', 'library/recipes/:id'].map((path) => ({
    path,
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/library/recipe-editor.page').then((m) => m.RecipeEditorPage),
  })),
  ...[true, false].map((edit) => ({
    path: edit ? 'plan/edit-goal' : 'plan/new-goal',
    data: { edit },
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/plan/goal-setup.page').then((m) => m.GoalSetupPage),
  })),
  {
    path: 'plan/goals/:since',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/plan/past-goal.page').then((m) => m.PastGoalPage),
  },
  {
    path: 'check-in',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/check-in/check-in.page').then((m) => m.CheckInPage),
  },
  // What the Dashboard's cards open, by the ids of the cards
  {
    path: 'charts/expenditure',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/expenditure.page').then((m) => m.ExpenditurePage),
  },
  {
    path: 'charts/weight-trend',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/weight-trend.page').then((m) => m.WeightTrendPage),
  },
  {
    path: 'charts/scale-weight',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/scale-weight.page').then((m) => m.ScaleWeightPage),
  },
  {
    path: 'charts/energy-balance',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/energy-balance.page').then((m) => m.EnergyBalancePage),
  },
  {
    path: 'charts/goal-progress',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/goal-progress.page').then((m) => m.GoalProgressPage),
  },
  {
    path: 'charts/macros',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/macros.page').then((m) => m.MacrosPage),
  },
  ...['weigh-ins', 'food-logging'].map((habit) => ({
    path: `habits/${habit}`,
    data: { habit },
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/trends/habit.page').then((m) => m.HabitPage),
  })),
  {
    path: 'nutrition',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/nutrition/nutrition.page').then((m) => m.NutritionPage),
  },
  {
    path: 'nutrition/:value',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/nutrition/nutrient.page').then((m) => m.NutrientPage),
  },
  {
    path: 'more/account',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/account.page').then((m) => m.AccountPage),
  },
  {
    path: 'more/delete-account',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/delete-account.page').then((m) => m.DeleteAccountPage),
  },
  {
    path: 'more/body-data',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/body-data.page').then((m) => m.BodyDataPage),
  },
  {
    path: 'more/appearance',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/appearance.page').then((m) => m.AppearancePage),
  },
  {
    path: 'more/nutrition-targets',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/nutrition-targets.page').then((m) => m.NutritionTargetsPage),
  },
  {
    path: 'more/about',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/about.page').then((m) => m.AboutPage),
  },
  {
    path: 'more/import',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/import.page').then((m) => m.ImportPage),
  },
  {
    path: 'more/export',
    canActivate: [AuthGuard, BodyDataGuard],
    loadComponent: () => import('./pages/more/export.page').then((m) => m.ExportPage),
  },
  {
    path: '',
    canActivate: [AuthGuard],
    // On each change of tab, where canActivate runs only when the tabs open
    canActivateChild: [BodyDataGuard],
    loadComponent: () => import('./pages/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./pages/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      { path: 'log', loadComponent: () => import('./pages/log/log.page').then((m) => m.LogPage) },
      { path: 'library', loadComponent: () => import('./pages/library/library.page').then((m) => m.LibraryPage) },
      { path: 'plan', loadComponent: () => import('./pages/plan/plan.page').then((m) => m.PlanPage) },
      { path: 'more', loadComponent: () => import('./pages/more/more.page').then((m) => m.MorePage) },
    ],
  },
  // An unknown address opens the Dashboard instead of a blank page (draft — Ivan to confirm)
  { path: '**', redirectTo: 'dashboard' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
