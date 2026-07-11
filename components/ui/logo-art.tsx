import Image from "next/image";

type LogoArtProps = {
  compact?: boolean;
  className?: string;
  preload?: boolean;
};

export function LogoArt({ compact = false, className = "", preload = false }: LogoArtProps) {
  return (
    <span className={`logo-art${compact ? " logo-art-compact" : ""}${className ? ` ${className}` : ""}`} aria-hidden="true">
      <Image
        src="/roomroast-logo-v2.png"
        alt=""
        width={1672}
        height={941}
        preload={preload}
        sizes={compact ? "42px" : "(max-width: 639px) 160px, 220px"}
      />
    </span>
  );
}
