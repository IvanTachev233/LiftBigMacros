import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UsersService } from './users.service';

@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Get('me')
  me(@Request() req: AuthenticatedRequest) {
    return this.users.me(req.user);
  }

  // Answers with the tokens of a new session: those from before have ended
  @Post('me/password')
  @HttpCode(200)
  changePassword(
    @Request() req: AuthenticatedRequest,
    @Body() { currentPassword, newPassword }: ChangePasswordDto,
  ) {
    return this.auth.changePassword(req.user.id, currentPassword, newPassword);
  }
}
