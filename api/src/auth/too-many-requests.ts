import { HttpException, HttpStatus } from '@nestjs/common';

/** The 429 of every limit: the reason and the seconds until a retry */
export function tooManyRequests(
  reason: string,
  retryAfterSeconds: number,
): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message: `${reason}. Try again in ${retryAfterSeconds} s.`,
      retryAfterSeconds,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
