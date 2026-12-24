import { HASH_SEOUL_CARD_IMAGE, HASH_SEOUL_CARD_PREVIEW } from "@/lib/hash-seoul";

/** Hash Seoul's card picture. Its own small blurred copy is there from the first frame. */
export default function HashSeoulPicture({ alt, className }: { alt: string; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={HASH_SEOUL_CARD_IMAGE}
      alt={alt}
      width={1080}
      height={565}
      fetchPriority="high"
      className={className}
      style={{ backgroundImage: `url("${HASH_SEOUL_CARD_PREVIEW}")`, backgroundSize: "cover", backgroundPosition: "center" }}
    />
  );
}
