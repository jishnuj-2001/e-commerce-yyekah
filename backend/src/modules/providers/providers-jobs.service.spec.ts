import { ProvidersJobsService } from './providers-jobs.service';

describe('ProvidersJobsService', () => {
  it('does not overlap provider polls', async () => {
    let release!: () => void;
    const refresh = new Promise<void>((resolve) => {
      release = resolve;
    });
    const providers = {
      refreshAll: jest.fn().mockReturnValue(refresh),
      refreshS3Inventory: jest.fn(),
    };
    const jobs = new ProvidersJobsService(providers as never);

    const first = jobs.pollProviders();
    await jobs.pollProviders();
    expect(providers.refreshAll).toHaveBeenCalledTimes(1);

    release();
    await first;
    await jobs.pollProviders();
    expect(providers.refreshAll).toHaveBeenCalledTimes(2);
  });

  it('does not start daily inventory while another poll runs', async () => {
    let release!: () => void;
    const providers = {
      refreshAll: jest.fn().mockReturnValue(
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      ),
      refreshS3Inventory: jest.fn(),
    };
    const jobs = new ProvidersJobsService(providers as never);

    const poll = jobs.pollProviders();
    await jobs.refreshS3Inventory();
    expect(providers.refreshS3Inventory).not.toHaveBeenCalled();
    release();
    await poll;
  });
});
