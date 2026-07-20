export type PublicImageSource = `/${string}`;

export type RuntimeImageAsset = Readonly<{
  src: PublicImageSource;
  width: number;
  height: number;
  alt: string;
  format: "png";
  hasAlpha: true;
}>;

export type BrandAssetAvailability = Readonly<{
  state: "available";
  role: "technical-fallback";
  approvedVisualMatch: false;
  reason: string;
}>;

export type BrandImageAsset = RuntimeImageAsset &
  Readonly<{
    id: string;
    availability: BrandAssetAvailability;
  }>;

const TECHNICAL_FALLBACK: BrandAssetAvailability = {
  state: "available",
  role: "technical-fallback",
  approvedVisualMatch: false,
  reason:
    "The approved reference image has a baked-in checkerboard and cannot be used as a transparent runtime asset.",
};

export const ROOMROAST_LOGO_ASSET = {
  id: "roomroast-logo-v2",
  src: "/roomroast-logo-v2.png",
  width: 1672,
  height: 941,
  alt: "RoomRoast",
  format: "png",
  hasAlpha: true,
  availability: TECHNICAL_FALLBACK,
} as const satisfies BrandImageAsset;

export const ROOMROAST_MASCOT_ASSETS = {
  clean: {
    id: "roomroast-jester-mascot-clean",
    src: "/roomroast-jester-mascot-clean.png",
    width: 1024,
    height: 1024,
    alt: "RoomRoast jester mascot",
    format: "png",
    hasAlpha: true,
    availability: TECHNICAL_FALLBACK,
  },
  expressive: {
    id: "roomroast-jester-mascot",
    src: "/roomroast-jester-mascot.png",
    width: 1024,
    height: 1024,
    alt: "RoomRoast jester mascot surrounded by celebratory sparks",
    format: "png",
    hasAlpha: true,
    availability: TECHNICAL_FALLBACK,
  },
} as const satisfies Readonly<Record<string, BrandImageAsset>>;

export type RoomRoastMascotVariant = keyof typeof ROOMROAST_MASCOT_ASSETS;

export function getRoomRoastMascotAsset(variant: RoomRoastMascotVariant = "clean"): BrandImageAsset {
  return ROOMROAST_MASCOT_ASSETS[variant];
}
