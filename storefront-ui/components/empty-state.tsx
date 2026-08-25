import Link from "next/link";

type EmptyStateProps = {
  title: string;
  body?: string;
  action?: { href: string; label: string };
};

export default function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div className="py-16 text-center">
      <p className="font-serif text-2xl text-ink md:text-3xl">{title}</p>
      {body ? (
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
          {body}
        </p>
      ) : null}
      {action ? (
        <Link href={action.href} className="link-arrow mt-6 inline-flex">
          {action.label}
          <span aria-hidden>→</span>
        </Link>
      ) : null}
    </div>
  );
}
