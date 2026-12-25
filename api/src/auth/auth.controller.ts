import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { REGISTRATION_OPEN } from './registration-open';
import { RegistrationOpenGuard } from './registration-open.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    @Inject(REGISTRATION_OPEN) private registrationOpen: boolean,
  ) {}

  // Whether anyone can register, so the app can say so before they type
  @Get('registration')
  @Header('Cache-Control', 'no-store')
  registration() {
    return { open: this.registrationOpen };
  }

  // Registers a new user; mails a code to confirm the email. 403
  // REGISTRATION_CLOSED while registration is closed
  @Post('register')
  @UseGuards(RegistrationOpenGuard)
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // Confirms the email with the mailed code; signs in
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.email, dto.code);
  }

  // Mails a new confirmation code (same answer for any email, except that an
  // unverified account can get 429 or 503)
  @Post('resend-verification')
  @HttpCode(204)
  async resendVerification(@Body() dto: ResendVerificationDto): Promise<void> {
    await this.authService.resendVerification(dto.email);
  }

  // Mails a password reset code to a verified account (same answer for any
  // email)
  @Post('forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<void> {
    await this.authService.forgotPassword(dto.email);
  }

  // Sets a new password with the mailed code; signs out every device
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.authService.resetPassword(dto.email, dto.code, dto.newPassword);
  }

  // Signs in; 403 EMAIL_NOT_VERIFIED mails a new code, 429 after too many wrong
  // passwords
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // New access and refresh token for a refresh token; 401 when the session ended
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refresh_token);
  }

  // Ends the refresh token's session (same answer for any token)
  @Post('logout')
  @HttpCode(204)
  async logout(@Body() dto: RefreshTokenDto): Promise<void> {
    await this.authService.logout(dto.refresh_token);
  }
}
