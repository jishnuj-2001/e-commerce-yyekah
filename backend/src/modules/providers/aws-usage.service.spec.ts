import { AwsUsageService } from './aws-usage.service';

describe('AwsUsageService S3 inventory cadence', () => {
  const makeService = () => {
    const config = {
      get: jest.fn((key: string) =>
        key === 'MEDIA_BUCKET' ? 'media-test' : undefined,
      ),
    };
    const prisma = {
      providerUsageSnapshot: {
        findFirst: jest.fn().mockResolvedValue({
          metrics: {
            s3: {
              sizeBytes: 123,
              objectCount: 2,
              byPrefix: [{ prefix: 'products', bytes: 123, objects: 2 }],
            },
          },
        }),
      },
    };
    const service = new AwsUsageService(
      config as never,
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const internals = service as unknown as {
      getClient(): { send: jest.Mock };
      listBucketUsage(bucket: string): Promise<{
        sizeBytes: number;
        objectCount: number;
        byPrefix: { prefix: string; bytes: number; objects: number }[];
      }>;
    };
    jest
      .spyOn(internals, 'getClient')
      .mockReturnValue({ send: jest.fn().mockResolvedValue({}) });
    return { service, prisma, internals };
  };

  it('reuses persisted inventory during frequent metrics polling', async () => {
    const { service, prisma, internals } = makeService();
    const list = jest.spyOn(internals, 'listBucketUsage');

    const result = await service.pollS3();

    expect(list).not.toHaveBeenCalled();
    expect(prisma.providerUsageSnapshot.findFirst).toHaveBeenCalledTimes(1);
    expect(result.metrics.byPrefix).toEqual([
      { prefix: 'products', bytes: 123, objects: 2 },
    ]);
  });

  it('lists objects only for an explicit inventory refresh', async () => {
    const { service, internals } = makeService();
    const list = jest.spyOn(internals, 'listBucketUsage').mockResolvedValue({
      sizeBytes: 50,
      objectCount: 1,
      byPrefix: [{ prefix: 'brand', bytes: 50, objects: 1 }],
    });

    await service.refreshS3Inventory();

    expect(list).toHaveBeenCalledTimes(1);
  });
});
