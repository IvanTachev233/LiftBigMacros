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
import { SaveRecipeDto } from './recipe.dto';
import { RecipesService } from './recipes.service';

@UseGuards(JwtAuthGuard)
@Controller('recipes')
export class RecipesController {
  constructor(private readonly recipes: RecipesService) {}

  @Get()
  list(@Request() req: AuthenticatedRequest) {
    return this.recipes.list(req.user.id);
  }

  @Get(':id')
  get(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recipes.get(req.user.id, id);
  }

  @Post()
  create(@Request() req: AuthenticatedRequest, @Body() body: SaveRecipeDto) {
    return this.recipes.create(req.user.id, body);
  }

  @Put(':id')
  replace(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveRecipeDto,
  ) {
    return this.recipes.replace(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recipes.delete(req.user.id, id);
  }
}
