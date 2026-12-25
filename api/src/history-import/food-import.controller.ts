import {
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
import { FoodImportService } from './food-import.service';

@UseGuards(JwtAuthGuard)
@Controller('imports')
export class FoodImportController {
  constructor(private readonly imports: FoodImportService) {}

  // The file is only held in memory, and gone after the answer
  @Post('foods')
  @UseInterceptors(FileInterceptor('file', { limits: EXPORT_LIMITS }))
  importFoods(
    @Request() req: AuthenticatedRequest,
    // Refuses a request without a file
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
  ) {
    return this.imports.import(req.user.id, file.buffer);
  }
}
