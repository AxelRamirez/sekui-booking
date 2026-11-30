import Image from "next/image";
import { supabaseUrl } from "@/lib/supabase/env";

const OPTIMIZED_HOSTS = new Set(["images.unsplash.com"]);
try {
  if (supabaseUrl) OPTIMIZED_HOSTS.add(new URL(supabaseUrl).hostname);
} catch {
  // An invalid Supabase URL only means those photos are served as-is.
}

/** Whether next/image may resize this source (hosts allowed in next.config.ts). */
export function isOptimizable(src: string): boolean {
  if (src.startsWith("/")) return true;
  try {
    return OPTIMIZED_HOSTS.has(new URL(src).hostname);
  } catch {
    return false;
  }
}

/** Fills its (relative) parent with a photo. Shows the empty box when there is no source. */
export function Photo({
  src,
  alt,
  sizes = "100vw",
  preload = false,
  className = "",
}: {
  /** Full URL (media library, Unsplash…) or a path under /public. */
  src: string;
  alt: string;
  sizes?: string;
  preload?: boolean;
  className?: string;
}) {
  if (!src) return <div className={`absolute inset-0 bg-sunken ${className}`} aria-hidden />;

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      preload={preload}
      loading={preload ? "eager" : undefined}
      unoptimized={!isOptimizable(src)}
      className={`bg-sunken object-cover ${className}`}
    />
  );
}
