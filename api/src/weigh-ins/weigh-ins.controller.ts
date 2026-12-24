import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DateParamDto, DateRangeDto } from '../common/calendar-date';
import { SaveWeighInDto } from './weigh-in.dto';
import { WeighInsService } from './weigh-ins.service';

@UseGuards(JwtAuthGuard)
@Controller()
export class WeighInsController {
  constructor(private readonly weighIns: WeighInsService) {}

  @Get('weigh-ins')
  list(@Request() req: AuthenticatedRequest, @Query() range: DateRangeDto) {
    return this.weighIns.list(req.user.id, range);
  }

  @Put('weigh-ins/:date')
  save(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: DateParamDto,
    @Body() { weightKg }: SaveWeighInDto,
  ) {
    return this.weighIns.save(req.user.id, date, weightKg);
  }

  @Delete('weigh-ins/:date')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: DateParamDto,
  ) {
    return this.weighIns.delete(req.user.id, date);
  }

  @Get('weight-series')
  series(@Request() req: AuthenticatedRequest, @Query() range: DateRangeDto) {
    return this.weighIns.series(req.user.id, range);
  }
}
