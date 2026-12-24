import { Body, Controller, Get, Put, Request, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SaveBodyDataDto } from './body-data.dto';
import { BodyDataService } from './body-data.service';

@UseGuards(JwtAuthGuard)
@Controller('users/me/body-data')
export class BodyDataController {
  constructor(private readonly bodyData: BodyDataService) {}

  @Get()
  get(@Request() req: AuthenticatedRequest) {
    return this.bodyData.get(req.user.id);
  }

  @Put()
  save(@Request() req: AuthenticatedRequest, @Body() data: SaveBodyDataDto) {
    return this.bodyData.save(req.user.id, data);
  }
}
