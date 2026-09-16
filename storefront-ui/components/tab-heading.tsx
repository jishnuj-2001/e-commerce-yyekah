"use client";

import Presence from "@/components/presence";

export default function TabHeading({
  childKey,
  eyebrow,
  title,
  dek,
}: {
  childKey: string;
  eyebrow?: string;
  title: string;
  dek?: string | null;
}) {
  return (
    <header className="account-panel-heading">
      {eyebrow ? (
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          {eyebrow}
        </p>
      ) : null}
      <Presence
        childKey={childKey}
        variant="fade-up"
        mode="cross"
        className="account-heading-presence"
      >
        <div>
          <h1
            className={`font-serif text-[1.85rem] tracking-tight text-ink sm:text-3xl lg:text-4xl ${
              eyebrow ? "mt-1" : ""
            }`}
          >
            {title}
          </h1>
          {dek ? (
            <p className="mt-2 text-sm leading-relaxed text-ink/50">{dek}</p>
          ) : null}
        </div>
      </Presence>
    </header>
  );
}
