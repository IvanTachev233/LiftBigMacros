import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FoodSearchDto } from './food-search.dto';
import { FoodSearchService } from './food-search.service';
import { ProductsService } from './products.service';

@UseGuards(JwtAuthGuard)
@Controller()
export class ProductsController {
  constructor(
    private readonly foodSearch: FoodSearchService,
    private readonly products: ProductsService,
  ) {}

  @Get('food-search')
  search(@Request() req: AuthenticatedRequest, @Query() { q }: FoodSearchDto) {
    return this.foodSearch.search(req.user.id, q);
  }

  @Post('products/:barcode/copy')
  copy(
    @Request() req: AuthenticatedRequest,
    @Param('barcode') barcode: string,
  ) {
    return this.products.copy(req.user.id, barcode);
  }
}
