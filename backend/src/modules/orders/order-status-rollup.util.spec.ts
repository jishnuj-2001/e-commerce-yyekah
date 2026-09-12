import { FulfillmentPackStatus, OrderStatus } from '@prisma/client';
import { rollupOrderStatusFromPacks } from './order-status-rollup.util';

describe('rollupOrderStatusFromPacks', () => {
  it('does not overwrite a cancel request when pick completes', () => {
    const next = rollupOrderStatusFromPacks(
      [{ status: FulfillmentPackStatus.PACKING }],
      OrderStatus.CANCEL_REQUESTED,
    );
    expect(next).toBe(OrderStatus.CANCEL_REQUESTED);
  });

  it('does not overwrite a cancel request when a waybill is created', () => {
    const next = rollupOrderStatusFromPacks(
      [{ status: FulfillmentPackStatus.LABELLED }],
      OrderStatus.CANCEL_REQUESTED,
    );
    expect(next).toBe(OrderStatus.CANCEL_REQUESTED);
  });

  it('still rolls CONFIRMED → PACKED after pack complete', () => {
    const next = rollupOrderStatusFromPacks(
      [{ status: FulfillmentPackStatus.PACKED }],
      OrderStatus.CONFIRMED,
    );
    expect(next).toBe(OrderStatus.PACKED);
  });
});
