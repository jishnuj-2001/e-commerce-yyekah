/** Enforced specs for collection hero background video (Zara-like full-bleed loop). */

export const HERO_VIDEO_MAX_BYTES = 40 * 1024 * 1024;
export const HERO_VIDEO_MIN_SEC = 6;
export const HERO_VIDEO_MAX_SEC = 25;
export const HERO_VIDEO_MIMES = ["video/mp4", "video/webm"] as const;

export const HERO_VIDEO_DESKTOP = {
  minWidth: 1280,
  minHeight: 720,
  orientation: "landscape" as const,
};

export const HERO_VIDEO_MOBILE = {
  minWidth: 720,
  minHeight: 1280,
  orientation: "portrait" as const,
};

export function heroVideoHint(kind: "desktop" | "mobile"): string {
  if (kind === "mobile") {
    return `Portrait MP4/WebM, 9:16, at least ${HERO_VIDEO_MOBILE.minWidth}×${HERO_VIDEO_MOBILE.minHeight}, ${HERO_VIDEO_MIN_SEC}–${HERO_VIDEO_MAX_SEC}s, under 40 MB. Mute loop.`;
  }
  return `Landscape MP4/WebM, 16:9, at least ${HERO_VIDEO_DESKTOP.minWidth}×${HERO_VIDEO_DESKTOP.minHeight}, ${HERO_VIDEO_MIN_SEC}–${HERO_VIDEO_MAX_SEC}s, under 40 MB. Mute loop.`;
}

function readVideoMeta(file: File): Promise<{
  duration: number;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => URL.revokeObjectURL(url);
    video.onloadedmetadata = () => {
      const duration = Number(video.duration) || 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      cleanup();
      resolve({ duration, width, height });
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("Could not read video metadata"));
    };
    video.src = url;
  });
}

export async function validateHeroVideoFile(
  file: File,
  kind: "desktop" | "mobile",
): Promise<string | null> {
  const mime = (file.type || "").toLowerCase();
  if (
    mime &&
    !HERO_VIDEO_MIMES.includes(mime as (typeof HERO_VIDEO_MIMES)[number])
  ) {
    return "Use MP4 or WebM only.";
  }
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext && ext !== "mp4" && ext !== "webm" && ext !== "m4v") {
    return "Use an .mp4 or .webm file.";
  }
  if (file.size > HERO_VIDEO_MAX_BYTES) {
    return "Video must be under 40 MB.";
  }
  let meta: { duration: number; width: number; height: number };
  try {
    meta = await readVideoMeta(file);
  } catch {
    return "Could not read the video. Export H.264 MP4 or VP9/AV1 WebM.";
  }
  if (
    meta.duration < HERO_VIDEO_MIN_SEC ||
    meta.duration > HERO_VIDEO_MAX_SEC
  ) {
    return `Duration must be ${HERO_VIDEO_MIN_SEC}–${HERO_VIDEO_MAX_SEC} seconds (got ${meta.duration.toFixed(1)}s).`;
  }
  if (kind === "desktop") {
    if (meta.width < meta.height) {
      return "Desktop hero must be landscape (wider than tall).";
    }
    if (
      meta.width < HERO_VIDEO_DESKTOP.minWidth ||
      meta.height < HERO_VIDEO_DESKTOP.minHeight
    ) {
      return `Desktop minimum ${HERO_VIDEO_DESKTOP.minWidth}×${HERO_VIDEO_DESKTOP.minHeight}.`;
    }
  } else {
    if (meta.height < meta.width) {
      return "Mobile hero must be portrait (taller than wide).";
    }
    if (
      meta.width < HERO_VIDEO_MOBILE.minWidth ||
      meta.height < HERO_VIDEO_MOBILE.minHeight
    ) {
      return `Mobile minimum ${HERO_VIDEO_MOBILE.minWidth}×${HERO_VIDEO_MOBILE.minHeight}.`;
    }
  }
  return null;
}
