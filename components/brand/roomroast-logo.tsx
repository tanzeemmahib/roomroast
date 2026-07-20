import Image, { type ImageProps } from "next/image";
import { ROOMROAST_LOGO_ASSET } from "@/lib/brand/assets";

type LockedImageProps = Omit<
  ImageProps,
  "src" | "alt" | "width" | "height" | "fill" | "loader" | "overrideSrc"
>;

export type RoomRoastLogoProps = LockedImageProps & {
  alt?: string;
  decorative?: boolean;
};

export function RoomRoastLogo({ alt, decorative = false, ...imageProps }: RoomRoastLogoProps) {
  const accessibleAlt = decorative ? "" : alt?.trim() || ROOMROAST_LOGO_ASSET.alt;

  return (
    <Image
      {...imageProps}
      src={ROOMROAST_LOGO_ASSET.src}
      alt={accessibleAlt}
      width={ROOMROAST_LOGO_ASSET.width}
      height={ROOMROAST_LOGO_ASSET.height}
      aria-hidden={decorative || undefined}
      data-brand-asset={ROOMROAST_LOGO_ASSET.id}
    />
  );
}
