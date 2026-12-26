import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SaveDashboardDto } from './dashboard.dto';
import { DashboardService } from './dashboard.service';

@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  get(@Request() req: AuthenticatedRequest) {
    return this.dashboard.get(req.user.id);
  }

  @Put()
  save(
    @Request() req: AuthenticatedRequest,
    @Body() { groups }: SaveDashboardDto,
  ) {
    return this.dashboard.save(req.user.id, groups);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(@Request() req: AuthenticatedRequest) {
    return this.dashboard.reset(req.user.id);
  }
}
