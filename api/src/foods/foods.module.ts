import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { FoodsController } from './foods.controller';
import { FoodsService } from './foods.service';
import { OwnFoodServing } from './own-food-serving.entity';
import { OwnFood } from './own-food.entity';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([OwnFood, OwnFoodServing]), AuthModule],
  controllers: [FoodsController],
  providers: [FoodsService],
  exports: [FoodsService],
})
export class FoodsModule {}
