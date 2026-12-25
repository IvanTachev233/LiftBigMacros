import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DateParamDto } from '../common/calendar-date';
import { FoodLogService } from './food-log.service';
import {
  ChangeEntryDto,
  LogFoodDto,
  LogQuickAddDto,
  LogRecipeDto,
  PartlyLoggedDto,
} from './log-entry.dto';

@UseGuards(JwtAuthGuard)
@Controller()
export class FoodLogController {
  constructor(private readonly log: FoodLogService) {}

  @Get('days/:date')
  day(@Request() req: AuthenticatedRequest, @Param() { date }: DateParamDto) {
    return this.log.day(req.user.id, date);
  }

  @Put('days/:date/partly-logged')
  markPartlyLogged(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: DateParamDto,
    @Body() { partlyLogged }: PartlyLoggedDto,
  ) {
    return this.log.markPartlyLogged(req.user.id, date, partlyLogged);
  }

  @Post('log-entries/food')
  logFood(@Request() req: AuthenticatedRequest, @Body() body: LogFoodDto) {
    return this.log.logFood(req.user.id, body);
  }

  @Post('log-entries/recipe')
  logRecipe(@Request() req: AuthenticatedRequest, @Body() body: LogRecipeDto) {
    return this.log.logRecipe(req.user.id, body);
  }

  @Post('log-entries/quick-add')
  quickAdd(@Request() req: AuthenticatedRequest, @Body() body: LogQuickAddDto) {
    return this.log.quickAdd(req.user.id, body);
  }

  @Patch('log-entries/:id')
  change(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeEntryDto,
  ) {
    return this.log.change(req.user.id, id, body);
  }

  @Delete('log-entries/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.log.delete(req.user.id, id);
  }
}
