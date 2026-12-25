import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LogCopiesService } from './log-copies.service';
import { CopyEntriesDto } from './log-copy.dto';

@UseGuards(JwtAuthGuard)
@Controller('log-copies')
export class LogCopiesController {
  constructor(private readonly copies: LogCopiesService) {}

  @Post()
  copy(@Request() req: AuthenticatedRequest, @Body() body: CopyEntriesDto) {
    return this.copies.copy(req.user.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  undo(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.copies.undo(req.user.id, id);
  }
}
