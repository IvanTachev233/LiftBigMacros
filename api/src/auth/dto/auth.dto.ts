import { applyDecorators } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
} from 'class-validator';
import { normalizeEmail } from '../normalize-email';

// A password being chosen. bcrypt reads only the first 72 bytes, so a longer
// one is refused rather than cut short (draft — Ivan to confirm)
const IsNewPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(6),
    ValidateBy({
      name: 'fitsBcrypt',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && !bcrypt.truncates(value),
        defaultMessage: (args) =>
          `${args?.property} must be at most 72 bytes long`,
      },
    }),
  );

// Checked by the code service; a malformed code counts as a wrong one
const IsMailedCode = () =>
  applyDecorators(IsString(), IsNotEmpty(), MaxLength(20));

class EmailDto {
  // Accounts are stored under this form, so one address is one account
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail()
  email!: string;
}

export class RegisterDto extends EmailDto {
  @IsNewPassword()
  password!: string;
}

// No length checks: the service answers a password no account can have as it
// answers a wrong one
export class LoginDto extends EmailDto {
  @IsNotEmpty()
  @IsString()
  password!: string;
}

export class VerifyEmailDto extends EmailDto {
  @IsMailedCode()
  code!: string;
}

export class ResendVerificationDto extends EmailDto {}

export class ForgotPasswordDto extends EmailDto {}

export class ResetPasswordDto extends EmailDto {
  @IsMailedCode()
  code!: string;

  @IsNewPassword()
  newPassword!: string;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  refresh_token!: string;
}
