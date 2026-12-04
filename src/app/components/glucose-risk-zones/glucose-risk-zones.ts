import { type Plugin } from 'chart.js';
import { GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, GLUCOSE_HIGH_THRESHOLD, GLUCOSE_LOW_THRESHOLD } from '../../constant';

export function createGlucoseRiskZones(colors: CSSStyleDeclaration): Plugin<'line'> {
  const zones = [
    { min: -Infinity, max: GLUCOSE_LOW_THRESHOLD, color: colors.getPropertyValue('--color-chart-hypoglycemia').trim() },
    { min: GLUCOSE_HIGH_THRESHOLD, max: GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, color: colors.getPropertyValue('--color-chart-high').trim() },
    { min: GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, max: Infinity, color: colors.getPropertyValue('--color-chart-dangerously-high').trim() },
  ];
  return {
    id: 'glucoseRiskZones',
    beforeDraw: (chart) => {
      const { ctx, chartArea, scales } = chart;
      const scale = scales['y'];
      ctx.save();
      for (const zone of zones) {
        const lower = Math.max(zone.min, scale.min);
        const upper = Math.min(zone.max, scale.max);
        if (lower >= upper) continue;
        const top = scale.getPixelForValue(upper);
        const bottom = scale.getPixelForValue(lower);
        ctx.fillStyle = zone.color;
        ctx.fillRect(chartArea.left, top, chartArea.right - chartArea.left, bottom - top);
      }
      ctx.restore();
    },
  };
}
