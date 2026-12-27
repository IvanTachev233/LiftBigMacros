import { applyDecorators } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateBy,
} from 'class-validator';
import { normalizeEmail } from '../normalize-email';
import {
  MIN_PASSWORD_LENGTH,
  missingPasswordParts,
  PASSWORD_PARTS,
  type PasswordPart,
} from '../password-rule';

// (wording: confirmed by Ivan, 2026-12-24)
const PART_MESSAGES: Record<PasswordPart, string> = {
  length: `must have at least ${MIN_PASSWORD_LENGTH} characters`,
  uppercase: 'must contain an uppercase letter',
  lowercase: 'must contain a lowercase letter',
  digit: 'must contain a digit',
  other: 'must contain a character that is not a letter or a digit',
};

// One check per part, so that the answer lists all that is missing. What isn't
// text passes here, as IsString says so already
const HasPasswordPart = (part: PasswordPart) =>
  ValidateBy({
    name: `passwordPart-${part}`,
    validator: {
      validate: (value: unknown) =>
        typeof value !== 'string' ||
        !missingPasswordParts(value).includes(part),
      defaultMessage: (args) => `${args?.property} ${PART_MESSAGES[part]}`,
    },
  });

// A password being chosen. bcrypt reads only the first 72 bytes, so a longer
// one is refused rather than cut short (confirmed by Ivan, 2026-12-24)
export const IsNewPassword = () =>
  applyDecorators(
    IsString(),
    ...PASSWORD_PARTS.map(HasPasswordPart),
    ValidateBy({
      name: 'fitsBcrypt',
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !bcrypt.truncates(value),
        defaultMessage: (args) =>
          `${args?.property} must be at most 72 bytes long`,
      },
    }),
  );

// Checked by the code service; a malformed code counts as a wrong one
const IsMailedCode = () =>
  applyDecorators(IsString(), IsNotEmpty(), MaxLength(20));

export class EmailDto {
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

// Only checked to be there, so an account with a password from before the rule
// for new ones still logs in. The service answers a password no account can
// have as it answers a wrong one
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
