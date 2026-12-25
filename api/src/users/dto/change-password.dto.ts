import { IsNotEmpty, IsString } from 'class-validator';
import { IsNewPassword } from '../../auth/dto/auth.dto';

export class ChangePasswordDto {
  // Only checked to be there, so that a password from before the rule for new
  // ones can be changed
  @IsNotEmpty()
  @IsString()
  currentPassword!: string;

  @IsNewPassword()
  newPassword!: string;
}
