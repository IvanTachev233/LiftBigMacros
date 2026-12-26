import {
  Controller,
  Get,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DateRangeDto } from '../common/calendar-date';
import { PeriodDto, ValueParamDto } from './nutrition.dto';
import { NutritionService } from './nutrition.service';

@UseGuards(JwtAuthGuard)
@Controller('nutrition')
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

  /** The sums of one day, or the daily average of a longer period */
  @Get()
  period(@Request() req: AuthenticatedRequest, @Query() period: PeriodDto) {
    return this.nutrition.period(req.user.id, period);
  }

  /** The calories and macros of each day */
  @Get('days')
  intake(@Request() req: AuthenticatedRequest, @Query() range: DateRangeDto) {
    return this.nutrition.intake(req.user.id, range);
  }

  /** One value of each day */
  @Get('days/:value')
  valueByDay(
    @Request() req: AuthenticatedRequest,
    @Param() { value }: ValueParamDto,
    @Query() range: DateRangeDto,
  ) {
    return this.nutrition.valueByDay(req.user.id, value, range);
  }
}
