import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './auth.dto';

const errorsFor = async (dto: ClassConstructor<object>, body: object) =>
  (await validate(plainToInstance(dto, body))).map((e) => e.property);

const email = 'lifter@example.com';
const password = 'secret1';
const code = '123456';
const valid: [string, ClassConstructor<{ email: string }>, object][] = [
  ['RegisterDto', RegisterDto, { email, password }],
  ['LoginDto', LoginDto, { email, password }],
  ['VerifyEmailDto', VerifyEmailDto, { email, code }],
  ['ResendVerificationDto', ResendVerificationDto, { email }],
  ['ForgotPasswordDto', ForgotPasswordDto, { email }],
  [
    'ResetPasswordDto',
    ResetPasswordDto,
    { email, code, newPassword: password },
  ],
];

describe.each(valid)('%s', (_, dto, body) => {
  it('accepts its fields', async () => {
    expect(await errorsFor(dto, body)).toEqual([]);
  });

  it('rejects a missing email and a value that is not one email', async () => {
    for (const bad of [
      undefined,
      null,
      42,
      'not-an-email',
      [email],
      `${email},two@example.com`,
    ]) {
      expect(await errorsFor(dto, { ...body, email: bad })).toEqual(['email']);
    }
  });

  it('trims the email and puts it in lower case', async () => {
    const typed = { ...body, email: ' Lifter@Example.COM ' };
    expect(await errorsFor(dto, typed)).toEqual([]);
    expect(plainToInstance(dto, typed).email).toBe(email);
  });
});

describe.each([
  ['RegisterDto', RegisterDto, 'password', { email }],
  ['ResetPasswordDto', ResetPasswordDto, 'newPassword', { email, code }],
] as const)('a new password in %s', (_, dto, field, body) => {
  const errors = (value: unknown) =>
    errorsFor(dto, { ...body, [field]: value });

  it('needs at least 6 characters', async () => {
    expect(await errors('12345')).toEqual([field]);
    expect(await errors('123456')).toEqual([]);
  });

  it('is text', async () => {
    for (const value of [undefined, null, 1234567, ['secret1']]) {
      expect(await errors(value)).toEqual([field]);
    }
  });

  it('is at most the 72 bytes bcrypt reads', async () => {
    expect(await errors('a'.repeat(72))).toEqual([]);
    expect(await errors('a'.repeat(73))).toEqual([field]);
    // Two bytes each in UTF-8
    expect(await errors('é'.repeat(36))).toEqual([]);
    expect(await errors('é'.repeat(37))).toEqual([field]);
  });

  it('is taken as typed', () => {
    const typed = { ...body, [field]: ' Secret 1 ' };
    expect(plainToInstance<object, object>(dto, typed)).toMatchObject({
      [field]: ' Secret 1 ',
    });
  });
});

describe('the password in LoginDto', () => {
  it('only has to be there: a short one is a wrong one', async () => {
    expect(await errorsFor(LoginDto, { email, password: '1' })).toEqual([]);
    for (const bad of [undefined, '', 1234567]) {
      expect(await errorsFor(LoginDto, { email, password: bad })).toEqual([
        'password',
      ]);
    }
  });
});

describe.each([
  ['VerifyEmailDto', VerifyEmailDto, { email }],
  ['ResetPasswordDto', ResetPasswordDto, { email, newPassword: password }],
] as const)('the code in %s', (_, dto, body) => {
  it('can have any form, as a malformed one counts as a wrong entry', async () => {
    expect(await errorsFor(dto, { ...body, code: '12ab' })).toEqual([]);
  });

  it('is rejected when missing, empty, long or not text', async () => {
    for (const bad of [undefined, '', '1'.repeat(21), 123456]) {
      expect(await errorsFor(dto, { ...body, code: bad })).toEqual(['code']);
    }
  });
});

describe('RefreshTokenDto', () => {
  it('needs a token of at most 100 characters', async () => {
    const errors = (refresh_token?: unknown) =>
      errorsFor(RefreshTokenDto, { refresh_token });
    expect(await errors('token')).toEqual([]);
    expect(await errors()).toEqual(['refresh_token']);
    expect(await errors('')).toEqual(['refresh_token']);
    expect(await errors('x'.repeat(101))).toEqual(['refresh_token']);
  });
});
