/** Public consignee tracking page (track-v2 URLs 404 on the current Delhivery site). */
export function delhiveryPublicTrackUrl(awb: string): string {
  const id = awb.trim();
  return `https://www.delhivery.com/track/package/${encodeURIComponent(id)}`;
}
