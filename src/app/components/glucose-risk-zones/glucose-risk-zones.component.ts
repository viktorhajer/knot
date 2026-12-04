import { Component } from '@angular/core';
import { GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD, GLUCOSE_HIGH_THRESHOLD, GLUCOSE_LOW_THRESHOLD } from '../../constant';

@Component({
  selector: 'app-glucose-risk-zones',
  template: `
    <div class="risk-zones" aria-label="Vércukorszint-tartományok">
      <span><i class="risk-zone-hypoglycemia" aria-hidden="true"></i>{{ low }} alatt: Hipoglikémia veszélye</span>
      <span><i class="risk-zone-high" aria-hidden="true"></i>{{ high }}–{{ dangerouslyHigh }}: Magas</span>
      <span><i class="risk-zone-dangerously-high" aria-hidden="true"></i>{{ dangerouslyHigh }} felett: Veszélyesen magas</span>
      <span>(mmol/L)</span>
    </div>
  `,
  styleUrl: './glucose-risk-zones.component.scss',
})
export class GlucoseRiskZonesComponent {
  private readonly numberFormat = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 20 });
  protected readonly low = this.numberFormat.format(GLUCOSE_LOW_THRESHOLD);
  protected readonly high = this.numberFormat.format(GLUCOSE_HIGH_THRESHOLD);
  protected readonly dangerouslyHigh = this.numberFormat.format(GLUCOSE_DANGEROUSLY_HIGH_THRESHOLD);
}
