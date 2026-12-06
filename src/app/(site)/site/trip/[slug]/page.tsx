import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTripPage, SITE_URL, tripPath } from "@/lib/site/data";
import { isValidPreview } from "@/lib/site/preview";
import { textOf } from "@/lib/site/sanitize";
import { TripView } from "@/components/site/trip-view";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

async function load({ params, searchParams }: Props) {
  const slug = decode((await params).slug);
  const preview = isValidPreview(`trip:${slug}`, (await searchParams).preview);
  return getTripPage(slug, preview);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const trip = await load(props);
  if (!trip) return {};
  const title = trip.seoTitle || textOf(trip.page.banner.title) || trip.publicName || trip.internalName;
  const description = trip.seoDescription || textOf(trip.page.banner.subTitle) || undefined;
  const image = trip.ogImage || trip.page.banner.image || trip.cardImage || undefined;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `${SITE_URL}${tripPath(trip.slug!)}` },
    openGraph: { title, description, images: image ? [image] : undefined, type: "website" },
    robots: trip.published ? undefined : { index: false, follow: false },
  };
}

export default async function TripPage(props: Props) {
  const trip = await load(props);
  if (!trip) notFound();
  return <TripView trip={trip} />;
}
