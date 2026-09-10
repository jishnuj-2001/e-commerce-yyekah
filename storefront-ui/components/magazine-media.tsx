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
}) {
  const video = String(videoUrl || "").trim();
  const still = String(imageUrl || "").trim();
  const [failed, setFailed] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [inView, setInView] = useState(false);
  const [live, setLive] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setFailed(false);
    setLive(false);
  }, [video]);

  const playVideo = Boolean(video) && !failed && !reduce;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.08, rootMargin: "160px 0px" },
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
    if (playVideo && inView) {
      const run = el.play();
      if (run) void run.catch(() => {});
    } else {
      el.pause();
      setLive(false);
    }
  }, [playVideo, inView]);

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
          onPlaying={() => setLive(true)}
          onError={() => {
            setFailed(true);
            setLive(false);
          }}
        />
      ) : null}
      {still ? (
        <div
          className={`pointer-events-none absolute inset-0 z-[1] transition-opacity duration-500 ${
            live ? "opacity-0" : "opacity-100"
          }`}
          aria-hidden={live || undefined}
        >
          <FadeImage
            src={still}
            alt={alt}
            fill
            priority={priority}
            className={`${imageClassName} ${
              kenBurns && !live && !reduce ? "magazine-kenburns" : ""
            }`}
            sizes={sizes}
          />
        </div>
      ) : playVideo && !live ? (
        <div
          className="pointer-events-none absolute inset-0 z-[1] bg-[var(--paper-muted,#efe8dc)]"
          aria-hidden
        />
      ) : null}
      {!still && !playVideo ? (
        <div className="absolute inset-0 bg-[var(--paper-muted,#efe8dc)]" />
      ) : null}
    </div>
  );
}
