import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { DashboardController } from './dashboard.controller';
import { Dashboard } from './dashboard.entity';
import { DashboardService } from './dashboard.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([Dashboard]), AuthModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
