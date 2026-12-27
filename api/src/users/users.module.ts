import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { User } from '../auth/user.entity';
import { AccountDataController } from './account-data.controller';
import { AccountDeletionService } from './account-deletion.service';
import { AccountExportService } from './account-export.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs, and changes passwords
  imports: [TypeOrmModule.forFeature([User]), AuthModule],
  controllers: [UsersController, AccountDataController],
  providers: [UsersService, AccountExportService, AccountDeletionService],
})
export class UsersModule {}
