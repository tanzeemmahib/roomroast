import Image, { type ImageProps } from "next/image";
import { getRoomRoastMascotAsset, type RoomRoastMascotVariant } from "@/lib/brand/assets";

type LockedImageProps = Omit<
  ImageProps,
  "src" | "alt" | "width" | "height" | "fill" | "loader" | "overrideSrc"
>;

export type RoomRoastMascotProps = LockedImageProps & {
  alt?: string;
  decorative?: boolean;
  variant?: RoomRoastMascotVariant;
};

export function RoomRoastMascot({
  alt,
  decorative = false,
  variant = "clean",
  ...imageProps
}: RoomRoastMascotProps) {
  const asset = getRoomRoastMascotAsset(variant);
  const accessibleAlt = decorative ? "" : alt?.trim() || asset.alt;

  return (
    <Image
      {...imageProps}
      src={asset.src}
      alt={accessibleAlt}
      width={asset.width}
      height={asset.height}
      aria-hidden={decorative || undefined}
      data-brand-asset={asset.id}
      data-brand-fallback="technical"
    />
  );
}
