import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { BodyDataController } from './body-data.controller';
import { BodyData } from './body-data.entity';
import { BodyDataService } from './body-data.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([BodyData]), AuthModule],
  controllers: [BodyDataController],
  providers: [BodyDataService],
})
export class BodyDataModule {}
