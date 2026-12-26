import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DateParamDto } from '../common/calendar-date';
import { SaveGoalDto, StartDateParamDto } from './goal.dto';
import { GoalsService } from './goals.service';

@UseGuards(JwtAuthGuard)
@Controller('goals/:date')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  /** The goal and the targets that hold on any day, a past one too */
  @Get()
  on(@Request() req: AuthenticatedRequest, @Param() { date }: DateParamDto) {
    return this.goals.on(req.user.id, date);
  }

  @Put()
  save(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: StartDateParamDto,
    @Body() goal: SaveGoalDto,
  ) {
    return this.goals.save(req.user.id, date, goal);
  }

  /** For the warning, which shows while a speed is being chosen */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: StartDateParamDto,
    @Body() goal: SaveGoalDto,
  ) {
    return this.goals.preview(req.user.id, date, goal);
  }
}
