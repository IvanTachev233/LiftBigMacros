import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  AcceptCheckInDto,
  AnswerCheckInDto,
  CheckInDateParamDto,
} from './check-in.dto';
import { CheckInsService } from './check-ins.service';

@UseGuards(JwtAuthGuard)
@Controller('check-ins/:date')
export class CheckInsController {
  constructor(private readonly checkIns: CheckInsService) {}

  /** The check-in that waits, of the week that ended last before this day */
  @Get()
  waiting(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: CheckInDateParamDto,
  ) {
    return this.checkIns.waiting(req.user.id, date);
  }

  /** Answers the goal and the targets that hold from now on */
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: CheckInDateParamDto,
    @Body() seen: AcceptCheckInDto,
  ) {
    return this.checkIns.accept(req.user.id, date, seen);
  }

  /** Also how a check-in without a suggestion is done */
  @Post('decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  decline(
    @Request() req: AuthenticatedRequest,
    @Param() { date }: CheckInDateParamDto,
    @Body() seen: AnswerCheckInDto,
  ) {
    return this.checkIns.decline(req.user.id, date, seen);
  }
}
