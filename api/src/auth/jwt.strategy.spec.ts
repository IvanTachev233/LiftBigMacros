import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import type { JwtPayload } from './auth-user.interface';
import { JwtStrategy } from './jwt.strategy';
import type { User } from './user.entity';

const payload: JwtPayload = {
  sub: 'b6f7c1de-0000-4000-8000-000000000001',
  email: 'a@example.com',
  ver: 2,
};

describe('JwtStrategy', () => {
  const findOne = jest.fn();
  const strategy = new JwtStrategy(
    new ConfigService({ JWT_SECRET: 'unit-test-secret' }),
    { findOne } as unknown as Repository<User>,
  );

  afterEach(() => jest.clearAllMocks());

  it('gives the request the id and email of the token', async () => {
    findOne.mockResolvedValue({ id: payload.sub, tokenVersion: 2 });

    await expect(strategy.validate(payload)).resolves.toEqual({
      id: payload.sub,
      email: 'a@example.com',
    });
  });

  it('refuses a revoked token', async () => {
    findOne.mockResolvedValue({ id: payload.sub, tokenVersion: 3 });

    await expect(strategy.validate(payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('refuses a token whose account is gone', async () => {
    findOne.mockResolvedValue(null);

    await expect(strategy.validate(payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
