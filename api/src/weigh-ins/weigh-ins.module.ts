import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { WeighIn } from './weigh-in.entity';
import { WeighInsController } from './weigh-ins.controller';
import { WeighInsService } from './weigh-ins.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([WeighIn]), AuthModule],
  controllers: [WeighInsController],
  providers: [WeighInsService],
})
export class WeighInsModule {}
