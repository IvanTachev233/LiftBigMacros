import {
  Body,
  Controller,
  ParseFilePipe,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EXPORT_LIMITS } from './export-upload';
import { ImportHistoryDto } from './history-import.dto';
import { HistoryImportService } from './history-import.service';

@UseGuards(JwtAuthGuard)
@Controller('imports')
export class HistoryImportController {
  constructor(private readonly imports: HistoryImportService) {}

  // The file is only held in memory, and gone after the answer
  @Post('history')
  @UseInterceptors(FileInterceptor('file', { limits: EXPORT_LIMITS }))
  importHistory(
    @Request() req: AuthenticatedRequest,
    // Refuses a request without a file
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
    @Body() { unmarkedDays }: ImportHistoryDto,
  ) {
    return this.imports.import(req.user.id, file.buffer, unmarkedDays);
  }
}
