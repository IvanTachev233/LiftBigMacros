import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { NutrientTarget } from './nutrient-target.entity';
import { NutrientTargetsController } from './nutrient-targets.controller';
import { NutrientTargetsService } from './nutrient-targets.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([NutrientTarget]), AuthModule],
  controllers: [NutrientTargetsController],
  providers: [NutrientTargetsService],
})
export class NutrientTargetsModule {}
