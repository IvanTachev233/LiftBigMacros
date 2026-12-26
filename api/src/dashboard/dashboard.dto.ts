import { ValidateBy } from 'class-validator';
import { isLayout, type DashboardGroup } from './dashboard-layout';

export class SaveDashboardDto {
  @ValidateBy({
    name: 'isLayout',
    validator: {
      validate: isLayout,
      defaultMessage: () =>
        'A Dashboard has each of its groups once, and no card twice',
    },
  })
  groups!: DashboardGroup[];
}
