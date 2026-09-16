"use client";

import { useEffect, useRef, useState } from "react";
import { FadeImage } from "@/components/fade-image";

export function MagazineMedia({
  videoUrl,
  imageUrl,
  alt = "",
  className = "",
  imageClassName = "object-cover",
  sizes = "100vw",
  kenBurns = false,
  priority = false,
  preload = "auto",
  startAt = 0,
}: {
  videoUrl?: string | null;
  imageUrl?: string | null;
  alt?: string;
  className?: string;
  imageClassName?: string;
  sizes?: string;
  kenBurns?: boolean;
  priority?: boolean;
  preload?: "none" | "metadata" | "auto";
  startAt?: number;
}) {
  const video = String(videoUrl || "").trim();
  const still = String(imageUrl || "").trim();
  const [failed, setFailed] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [inView, setInView] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const retries = useRef(0);
  const sought = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setFailed(false);
    setHasFrame(false);
    retries.current = 0;
    sought.current = false;
  }, [video]);

  const playVideo = Boolean(video) && !failed && !reduce;
  const showStill = Boolean(still) && !playVideo;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0, rootMargin: "240px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [playVideo]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    el.playsInline = true;
    el.setAttribute("playsinline", "true");
    el.setAttribute("webkit-playsinline", "true");
    el.setAttribute("x-webkit-airplay", "deny");
    const eager = preload === "auto";
    if (playVideo && (inView || eager)) {
      if (el.readyState >= 2) setHasFrame(true);
      const run = el.play();
      if (run) void run.catch(() => {});
    } else if (!eager) {
      el.pause();
    }
  }, [playVideo, inView, preload]);

  function markFrame() {
    setHasFrame(true);
    const el = videoRef.current;
    if (!el || sought.current) return;
    const dur = el.duration;
    if (!startAt || !Number.isFinite(dur) || dur < startAt + 1) return;
    if (el.currentTime > 0.35) return;
    sought.current = true;
    el.currentTime = Math.min(startAt, dur * 0.2);
  }

  return (
    <div ref={wrapRef} className={`relative overflow-hidden bg-ink/5 ${className}`}>
      {playVideo ? (
        <video
          ref={videoRef}
          className={`magazine-loop-video pointer-events-none absolute inset-0 z-0 h-full w-full object-cover ${imageClassName}`}
          src={video}
          muted
          loop
          playsInline
          autoPlay
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          preload={preload}
          onLoadedData={markFrame}
          onCanPlay={markFrame}
          onPlaying={markFrame}
          onError={() => {
            const el = videoRef.current;
            if (el && retries.current < 2) {
              retries.current += 1;
              el.load();
              const run = el.play();
              if (run) void run.catch(() => {});
              return;
            }
            setFailed(true);
          }}
        />
      ) : null}
      {showStill ? (
        <div
          className="pointer-events-none absolute inset-0 z-[1]"
          aria-hidden
        >
          <FadeImage
            src={still}
            alt={alt}
            fill
            priority={priority}
            className={`${imageClassName} ${
              kenBurns && !reduce ? "magazine-kenburns" : ""
            }`}
            sizes={sizes}
          />
        </div>
      ) : playVideo && !hasFrame ? (
        <div
          className="skeleton-shimmer pointer-events-none absolute inset-0 z-[1]"
          aria-hidden
        />
      ) : null}
      {!still && !playVideo ? (
        <div className="absolute inset-0 bg-[var(--paper-muted,#efe8dc)]" />
      ) : null}
    </div>
  );
}
