import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DateRangeDto } from '../common/calendar-date';
import { ExpenditureService } from './expenditure.service';

@UseGuards(JwtAuthGuard)
@Controller('expenditure')
export class ExpenditureController {
  constructor(private readonly expenditure: ExpenditureService) {}

  /** `to` is the user's today, so that food planned for later isn't counted */
  @Get()
  series(@Request() req: AuthenticatedRequest, @Query() range: DateRangeDto) {
    return this.expenditure.series(req.user.id, range);
  }
}
