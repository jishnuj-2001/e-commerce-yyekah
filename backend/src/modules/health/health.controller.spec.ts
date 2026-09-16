import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const config = { get: jest.fn() };

  it('reports liveness without querying the database', () => {
    const prisma = { $queryRaw: jest.fn() };
    const controller = new HealthController(prisma as never, config as never);

    expect(controller.check()).toEqual({ status: 'ok' });
    expect(controller.liveness()).toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('uses the database for readiness', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const controller = new HealthController(prisma as never, config as never);

    await expect(controller.readiness()).resolves.toEqual({ status: 'ok' });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('returns unavailable when the database is not ready', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('offline')),
    };
    const controller = new HealthController(prisma as never, config as never);

    await expect(controller.readiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
