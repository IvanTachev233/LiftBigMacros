import {
  HttpException,
  INestApplication,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { QueryFailedError } from 'typeorm';
import { configureApp } from '../app.setup';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { REGISTRATION_OPEN } from './registration-open';

// The routes over HTTP with the service faked; test/*.e2e-spec.ts run them on
// a database
describe('AuthController', () => {
  let app: INestApplication<App>;
  const pair = { access_token: 'access', refresh_token: 'refresh' };
  const signedIn = { ...pair, user: { id: 'id-1', email: 'a@example.com' } };
  const service = {
    register: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerification: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  };

  const start = async (registrationOpen: boolean) => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: service },
        { provide: REGISTRATION_OPEN, useValue: registrationOpen },
      ],
    }).compile();
    const started = module.createNestApplication<INestApplication<App>>();
    configureApp(started);
    await started.listen(0, '127.0.0.1');
    return started;
  };

  beforeAll(async () => {
    app = await start(true);
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/auth/${path}`).send(body);
  // As typed; the service gets it trimmed and in lower case
  const email = ' A@Example.com ';

  it('POST register answers 201 with what comes next', async () => {
    const next = { verificationRequired: true, email: 'a@example.com' };
    service.register.mockResolvedValueOnce(next);
    const res = await post('register', {
      email,
      password: 'Secret-1',
      role: 'ADMIN',
    }).expect(201);
    expect(res.body).toEqual(next);
    // Only the fields the route names
    expect({ ...(service.register.mock.calls[0] as object[])[0] }).toEqual({
      email: 'a@example.com',
      password: 'Secret-1',
    });
  });

  it('GET registration answers whether registration is open', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/auth/registration')
      .expect(200);
    expect(res.body).toEqual({ open: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  describe('while registration is closed', () => {
    let closedApp: INestApplication<App>;

    beforeAll(async () => {
      closedApp = await start(false);
    });

    afterAll(async () => {
      await closedApp.close();
    });

    it('GET registration says so', async () => {
      const res = await request(closedApp.getHttpServer())
        .get('/api/auth/registration')
        .expect(200);
      expect(res.body).toEqual({ open: false });
    });

    it('POST register answers 403 before it looks at the body', async () => {
      for (const body of [{ email, password: 'Secret-12' }, {}]) {
        const res = await request(closedApp.getHttpServer())
          .post('/api/auth/register')
          .send(body)
          .expect(403);
        expect(res.body).toEqual({
          statusCode: 403,
          code: 'REGISTRATION_CLOSED',
          message: 'Registration is closed.',
        });
      }
      expect(service.register).not.toHaveBeenCalled();
    });

    it('POST login still reaches the service', async () => {
      service.login.mockResolvedValueOnce(signedIn);
      await request(closedApp.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: 'Secret-12' })
        .expect(200);
    });
  });

  it('POST verify-email answers 200 with the tokens and the user', async () => {
    service.verifyEmail.mockResolvedValueOnce(signedIn);
    const res = await post('verify-email', { email, code: '123456' }).expect(
      200,
    );
    expect(res.body).toEqual(signedIn);
    expect(service.verifyEmail).toHaveBeenCalledWith('a@example.com', '123456');
  });

  it('POST resend-verification answers 204 without a body', async () => {
    const res = await post('resend-verification', { email }).expect(204);
    expect(res.text).toBe('');
    expect(service.resendVerification).toHaveBeenCalledWith('a@example.com');
  });

  it('POST forgot-password answers 204 without a body', async () => {
    const res = await post('forgot-password', { email }).expect(204);
    expect(res.text).toBe('');
    expect(service.forgotPassword).toHaveBeenCalledWith('a@example.com');
  });

  it('POST reset-password answers 204 without a body', async () => {
    const res = await post('reset-password', {
      email,
      code: '123456',
      newPassword: 'New-secret-1',
    }).expect(204);
    expect(res.text).toBe('');
    expect(service.resetPassword).toHaveBeenCalledWith(
      'a@example.com',
      '123456',
      'New-secret-1',
    );
  });

  it('POST login answers 200 with the tokens and the user', async () => {
    service.login.mockResolvedValueOnce(signedIn);
    const res = await post('login', { email, password: 'secret1' }).expect(200);
    expect(res.body).toEqual(signedIn);
    expect(service.login).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'a@example.com', password: 'secret1' }),
    );
  });

  it('POST refresh answers 200 with a new pair, 401 for an ended session', async () => {
    service.refresh.mockResolvedValueOnce(pair);
    const res = await post('refresh', { refresh_token: 'old' }).expect(200);
    expect(res.body).toEqual(pair);
    expect(service.refresh).toHaveBeenCalledWith('old');

    service.refresh.mockRejectedValueOnce(new UnauthorizedException());
    await post('refresh', { refresh_token: 'old' }).expect(401);
  });

  it('POST logout answers 204 without a body', async () => {
    const res = await post('logout', { refresh_token: 'old' }).expect(204);
    expect(res.text).toBe('');
    expect(service.logout).toHaveBeenCalledWith('old');
  });

  it.each(['code', 'sign-in'])(
    'has no POST %s: codes do not sign in',
    async (path) => {
      await post(path, { email, code: '123456' }).expect(404);
    },
  );

  const at = { email: 'a@example.com' };
  it.each([
    ['register', at],
    ['register', { password: 'Secret-1' }],
    ['register', { ...at, password: '12345' }],
    ['register', { ...at, password: 'Secret-1' + 'a'.repeat(65) }],
    ['verify-email', at],
    ['verify-email', { code: '123456' }],
    ['resend-verification', {}],
    ['forgot-password', { email: 'not-an-email' }],
    ['reset-password', { ...at, code: '123456' }],
    ['reset-password', { ...at, newPassword: 'New-secret-1' }],
    [
      'reset-password',
      { ...at, code: '1', newPassword: 'Secret-1' + 'a'.repeat(65) },
    ],
    ['login', at],
    ['login', { password: 'secret1' }],
    ['refresh', {}],
    ['logout', {}],
  ])('POST %s refuses the body %j with 400', async (path, body) => {
    await post(path, body).expect(400);
    for (const method of Object.values(service)) {
      expect(method).not.toHaveBeenCalled();
    }
  });

  it('answers a failed query exactly like any other unexpected error', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const answers: request.Response[] = [];
    for (const error of [
      new Error('odd'),
      new QueryFailedError('SELECT 1', [], new Error('connection lost')),
    ]) {
      service.refresh.mockRejectedValueOnce(error);
      answers.push(await post('refresh', { refresh_token: 'old' }).expect(500));
    }
    expect(answers[1].text).toBe(answers[0].text);
    expect(answers[1].type).toBe(answers[0].type);
  });

  it('leaves HTTP errors as they are, and does not log them', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const body = { statusCode: 429, message: 'Wait', retryAfterSeconds: 30 };
    service.refresh.mockRejectedValueOnce(new HttpException(body, 429));
    const res = await post('refresh', { refresh_token: 'old' }).expect(429);
    expect(res.body).toEqual(body);
    expect(logged).not.toHaveBeenCalled();
  });

  it('answers a failed query with 500 and logs it without its values', async () => {
    const logged = (['log', 'warn', 'error'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(),
    );
    service.refresh.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT INTO "user"("email", "passwordHash") VALUES ($1, $2)',
        ['a@example.com', 'the-password-hash'],
        Object.assign(new Error('value of a@example.com is odd'), {
          code: '08006',
        }),
      ),
    );

    const res = await post('refresh', { refresh_token: 'old' }).expect(500);

    expect(res.body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
    const calls = logged.flatMap((spy) => spy.mock.calls as unknown[][]).flat();
    const output = calls
      .map((value) =>
        value instanceof Error
          ? `${value.stack} ${JSON.stringify(value)}`
          : String(value),
      )
      .join('\n');
    expect(output).toContain('QueryFailedError');
    expect(output).toContain('08006');
    expect(output).not.toContain('a@example.com');
    expect(output).not.toContain('the-password-hash');
  });
});
