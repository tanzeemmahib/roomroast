import type { ReactNode } from "react";
import Image, { type ImageProps } from "next/image";
import { getAvailableMascotReaction, type MascotReactionId } from "@/lib/brand/reactions";

type LockedImageProps = Omit<
  ImageProps,
  "src" | "alt" | "width" | "height" | "fill" | "loader" | "overrideSrc"
>;

export type MascotReactionProps = LockedImageProps & {
  reaction: MascotReactionId;
  alt?: string;
  decorative?: boolean;
  unavailableFallback?: ReactNode;
};

export function MascotReaction({
  reaction,
  alt,
  decorative = false,
  unavailableFallback = null,
  ...imageProps
}: MascotReactionProps) {
  const definition = getAvailableMascotReaction(reaction);

  if (!definition) {
    return unavailableFallback;
  }

  const accessibleAlt = decorative ? "" : alt?.trim() || definition.asset.alt;

  return (
    <Image
      {...imageProps}
      src={definition.asset.src}
      alt={accessibleAlt}
      width={definition.asset.width}
      height={definition.asset.height}
      aria-hidden={decorative || undefined}
      data-mascot-reaction={definition.id}
    />
  );
}
