import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AccountDeletionService } from './account-deletion.service';
import { AccountExport, AccountExportService } from './account-export.service';
import { DeleteAccountDto } from './dto/delete-account.dto';

/** What a user can do with all of their data at once */
@UseGuards(JwtAuthGuard)
@Controller('users/me')
export class AccountDataController {
  constructor(
    private readonly exports: AccountExportService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Get('export')
  @Header('Cache-Control', 'no-store')
  export(@Request() req: AuthenticatedRequest): Promise<AccountExport> {
    return this.exports.export(req.user.id);
  }

  // For good, with every row and session; 400 for another address
  @Delete()
  @HttpCode(204)
  delete(
    @Request() req: AuthenticatedRequest,
    @Body() { email }: DeleteAccountDto,
  ): Promise<void> {
    return this.deletion.delete(req.user.id, email);
  }
}
