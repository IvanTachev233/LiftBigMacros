import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NutrientParamDto, SaveNutrientTargetDto } from './nutrient-target.dto';
import { NutrientTargetsService } from './nutrient-targets.service';

@UseGuards(JwtAuthGuard)
@Controller('nutrient-targets')
export class NutrientTargetsController {
  constructor(private readonly targets: NutrientTargetsService) {}

  @Get()
  all(@Request() req: AuthenticatedRequest) {
    return this.targets.all(req.user.id);
  }

  @Put(':nutrient')
  save(
    @Request() req: AuthenticatedRequest,
    @Param() { nutrient }: NutrientParamDto,
    @Body() target: SaveNutrientTargetDto,
  ) {
    return this.targets.save(req.user.id, nutrient, target);
  }

  /** Every nutrient back to its default */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  resetAll(@Request() req: AuthenticatedRequest) {
    return this.targets.reset(req.user.id);
  }

  @Delete(':nutrient')
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(
    @Request() req: AuthenticatedRequest,
    @Param() { nutrient }: NutrientParamDto,
  ) {
    return this.targets.reset(req.user.id, nutrient);
  }
}
