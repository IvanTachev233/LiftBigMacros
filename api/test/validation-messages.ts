import { ValidationPipe } from '@nestjs/common';
import type { BadRequestException, Type } from '@nestjs/common';
import { VALIDATION } from '../src/app.setup';

/** What the API's validation says about a body, as the 400 would list it. */
export async function messagesFor(
  dto: Type<object>,
  body: object,
): Promise<string[]> {
  const pipe = new ValidationPipe(VALIDATION);
  try {
    await pipe.transform(body, { type: 'body', metatype: dto });
    return [];
  } catch (error) {
    const answer = (error as BadRequestException).getResponse();
    return (answer as { message: string[] }).message;
  }
}
