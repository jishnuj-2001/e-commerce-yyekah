import { Injectable } from '@nestjs/common';

export type RequestAudience = 'staff' | 'customer' | 'public';

export type RequestVolumeCounts = {
  staff: number;
  customer: number;
  public: number;
};

export type RequestVolumeSnapshot = {
  last15m: RequestVolumeCounts;
  last24h: RequestVolumeCounts;
};

function empty(): RequestVolumeCounts {
  return { staff: 0, customer: 0, public: 0 };
}

function add(a: RequestVolumeCounts, b: RequestVolumeCounts): RequestVolumeCounts {
  return {
    staff: a.staff + b.staff,
    customer: a.customer + b.customer,
    public: a.public + b.public,
  };
}

@Injectable()
export class RequestVolumeService {
  private readonly buckets = new Map<string, RequestVolumeCounts>();

  private bucketKey(at = new Date()) {
    const d = new Date(at);
    d.setSeconds(0, 0);
    d.setMilliseconds(0);
    d.setMinutes(d.getMinutes() - (d.getMinutes() % 15));
    return d.toISOString();
  }

  hit(audience: RequestAudience) {
    const key = this.bucketKey();
    const row = this.buckets.get(key) ?? empty();
    row[audience] += 1;
    this.buckets.set(key, row);
    this.prune();
  }

  snapshot(): RequestVolumeSnapshot {
    this.prune();
    const now = this.buckets.get(this.bucketKey()) ?? empty();
    let last24h = empty();
    for (const row of this.buckets.values()) {
      last24h = add(last24h, row);
    }
    return { last15m: now, last24h };
  }

  private prune() {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const key of this.buckets.keys()) {
      if (new Date(key).getTime() < cutoff) this.buckets.delete(key);
    }
  }
}
