import Link from "next/link";
import { getFeaturedCollection } from "@/lib/collections-api";
import CollectionMagazine from "@/components/collection-magazine";

export default async function HomePage() {
  let featured: Awaited<ReturnType<typeof getFeaturedCollection>> = null;
  try {
    featured = await getFeaturedCollection();
  } catch {
    featured = null;
  }

  if (featured) {
    return <CollectionMagazine collection={featured} />;
  }

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center bg-paper px-6 text-center">
      <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
        YYEKAH
      </p>
      <h1 className="mt-4 max-w-lg font-serif text-3xl text-ink md:text-4xl">
        The next collection is being prepared
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
        Browse the shop while we craft the next seasonal drop. Limited pieces —
        never restocked.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-8">
        <Link href="/shop" className="cta-link">
          Shop
        </Link>
        <Link href="/collections" className="cta-link-muted">
          Collections
        </Link>
      </div>
    </main>
  );
}
