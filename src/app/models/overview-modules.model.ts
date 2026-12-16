export interface OverviewModules {
  warnings: boolean;
  variability: boolean;
  estimatedHbA1c: boolean;
  tir: boolean;
  sleepCorrelation: boolean;
  topMealSpikes: boolean;
  glucoseCurves: boolean;
  mealPattern: boolean;
  postprandialJump: boolean;
  dailyTrend: boolean;
  weeklyTrend: boolean;
}

export const DEFAULT_OVERVIEW_MODULES: OverviewModules = {
  warnings: true,
  variability: true,
  estimatedHbA1c: true,
  tir: true,
  sleepCorrelation: true,
  topMealSpikes: true,
  glucoseCurves: true,
  mealPattern: true,
  postprandialJump: true,
  dailyTrend: true,
  weeklyTrend: true,
};
