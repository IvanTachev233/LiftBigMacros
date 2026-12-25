import { IsEnum, IsOptional } from 'class-validator';
import { UnmarkedDays } from './history-import-plan';

/** The fields sent next to the file */
export class ImportHistoryDto {
  // Only needed when the export has days without a mark
  @IsOptional()
  @IsEnum(UnmarkedDays, {
    message: `unmarkedDays must be ${Object.values(UnmarkedDays).join(' or ')}`,
  })
  unmarkedDays?: UnmarkedDays;
}
