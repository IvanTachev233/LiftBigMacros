import { BadRequestException } from '@nestjs/common';
import { ExportLayoutError } from './export-sheet';

/** The export is well under 1 MB (draft — Ivan to confirm) */
export const EXPORT_LIMITS = { fileSize: 10 * 1024 * 1024, files: 1 };

/** What a reader makes of the uploaded file, or a 400 with what is wrong */
export async function readUpload<T>(
  file: Buffer,
  reader: (file: Buffer) => Promise<T>,
): Promise<T> {
  try {
    return await reader(file);
  } catch (error) {
    if (!(error instanceof ExportLayoutError)) throw error;
    // To the user only: the message can repeat a cell of the file, and Nest
    // logs no 400
    throw new BadRequestException(error.message);
  }
}
