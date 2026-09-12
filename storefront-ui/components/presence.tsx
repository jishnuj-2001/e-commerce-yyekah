"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/await-at-least";

export const PRESENCE_MS = 420;

export type PresenceVariant =
  | "inward-left"
  | "inward-right"
  | "inward-top"
  | "inward-bottom"
  | "fade"
  | "fade-up";

type PresenceProps = {
  childKey: string;
  children: ReactNode;
  variant?: PresenceVariant;
  /** wait = leave finishes before enter. cross = overlap in the same box. */
  mode?: "wait" | "cross";
  className?: string;
};

/**
 * Keep the outgoing node mounted until leave CSS ends, then enter the incoming.
 * Direction variants stay inside the parent clip (8–16px + fade).
 */
export default function Presence({
  childKey,
  children,
  variant = "fade-up",
  mode = "wait",
  className = "",
}: PresenceProps) {
  const nodes = useRef(new Map<string, ReactNode>());
  nodes.current.set(childKey, children);

  const activeRef = useRef(childKey);
  const [activeKey, setActiveKey] = useState(childKey);
  const [leaveKey, setLeaveKey] = useState<string | null>(null);
  const [visible, setVisible] = useState<string[]>([childKey]);

  useEffect(() => {
    if (childKey === activeRef.current) return;
    const prev = activeRef.current;

    if (prefersReducedMotion()) {
      activeRef.current = childKey;
      setActiveKey(childKey);
      setLeaveKey(null);
      setVisible([childKey]);
      return;
    }

    if (mode === "wait") {
      setLeaveKey(prev);
      setVisible([prev]);
      const t = window.setTimeout(() => {
        activeRef.current = childKey;
        setActiveKey(childKey);
        setLeaveKey(null);
        setVisible([childKey]);
      }, PRESENCE_MS);
      return () => window.clearTimeout(t);
    }

    activeRef.current = childKey;
    setLeaveKey(prev);
    setActiveKey(childKey);
    setVisible([prev, childKey]);
    const t = window.setTimeout(() => {
      setLeaveKey(null);
      setVisible([childKey]);
    }, PRESENCE_MS);
    return () => window.clearTimeout(t);
  }, [childKey, mode]);

  return (
    <div
      className={`presence presence--${variant}${
        mode === "cross" ? " presence--cross" : ""
      } ${className}`.trim()}
    >
      {visible.map((key) => (
        <div
          key={key}
          className={`presence-item ${
            key === leaveKey ? "is-leave" : "is-enter"
          }`}
        >
          {key === activeKey && key === childKey
            ? children
            : nodes.current.get(key)}
        </div>
      ))}
    </div>
  );
}
