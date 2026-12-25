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
import { FoodImportService } from './food-import.service';

// The export is well under 1 MB (draft — Ivan to confirm)
const MAX_FILE_BYTES = 10 * 1024 * 1024;

@UseGuards(JwtAuthGuard)
@Controller('imports')
export class FoodImportController {
  constructor(private readonly imports: FoodImportService) {}

  // The file is only held in memory, and gone after the answer
  @Post('foods')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }),
  )
  importFoods(
    @Request() req: AuthenticatedRequest,
    // Refuses a request without a file
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
  ) {
    return this.imports.import(req.user.id, file.buffer);
  }
}
