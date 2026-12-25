import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../app.setup';
import { AuthService } from '../auth/auth.service';
import { JwtStrategy } from '../auth/jwt.strategy';
import { User } from '../auth/user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const SECRET = 'unit-test-secret';
const USER: User = {
  id: 'b6f7c1de-0000-4000-8000-000000000001',
  email: 'a@example.com',
  passwordHash: 'made-up-hash',
  tokenVersion: 2,
  failedPasswordAttempts: 0,
  passwordLockedUntil: null,
  emailVerifiedAt: new Date('2026-01-01'),
  createdAt: new Date('2026-01-01'),
};

// The route over HTTP behind the real token check, with the users table faked
describe('GET /api/users/me', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  beforeAll(async () => {
    const find = () => Promise.resolve(USER);
    const module = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [UsersController],
      providers: [
        UsersService,
        JwtStrategy,
        { provide: AuthService, useValue: {} },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_SECRET: SECRET }),
        },
        {
          provide: getRepositoryToken(User),
          useValue: { findOne: find, findOneByOrFail: find },
        },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    jwt = module.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const getMe = (token?: string) => {
    const get = request(app.getHttpServer()).get('/api/users/me');
    return token ? get.set('Authorization', `Bearer ${token}`) : get;
  };
  const claims = { sub: USER.id, email: USER.email, ver: 2 };

  it('returns the id and email of the caller, and nothing else', async () => {
    const res = await getMe(jwt.sign(claims)).expect(200);
    expect(res.body).toEqual({ id: USER.id, email: USER.email });
  });

  it('refuses a request without a token', async () => {
    await getMe().expect(401);
  });

  it('refuses an expired, foreign or revoked token', async () => {
    await getMe(jwt.sign(claims, { expiresIn: -1 })).expect(401);
    await getMe(jwt.sign(claims, { secret: 'another' })).expect(401);
    await getMe(jwt.sign({ ...claims, ver: 1 })).expect(401);
  });
});
