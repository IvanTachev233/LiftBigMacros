import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { FoodsModule } from '../foods/foods.module';
import { FoodSearchService } from './food-search.service';
import { Product } from './product.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([Product]), AuthModule, FoodsModule],
  controllers: [ProductsController],
  providers: [FoodSearchService, ProductsService],
})
export class ProductsModule {}
