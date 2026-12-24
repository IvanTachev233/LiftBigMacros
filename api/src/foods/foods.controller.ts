import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SaveFoodDto } from './food.dto';
import { FoodsService } from './foods.service';

@UseGuards(JwtAuthGuard)
@Controller('foods')
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  @Get()
  list(@Request() req: AuthenticatedRequest) {
    return this.foods.list(req.user.id);
  }

  // Both before :id, which would take their names for an id
  @Get('recent')
  recent(@Request() req: AuthenticatedRequest) {
    return this.foods.lastLogged(req.user.id, 'recent');
  }

  @Get('frequent')
  frequent(@Request() req: AuthenticatedRequest) {
    return this.foods.lastLogged(req.user.id, 'frequent');
  }

  @Get(':id')
  get(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.foods.get(req.user.id, id);
  }

  @Post()
  create(@Request() req: AuthenticatedRequest, @Body() body: SaveFoodDto) {
    return this.foods.create(req.user.id, body);
  }

  @Put(':id')
  replace(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveFoodDto,
  ) {
    return this.foods.replace(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.foods.delete(req.user.id, id);
  }
}
