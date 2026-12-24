import Image from "next/image";

export default function LearningOrbitMark({ size = 26 }: { size?: number }) {
  return (
    <Image
      className="learning-orbit-mark"
      src="/brand/spacex-mark-20261222.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      unoptimized
      style={{ flexShrink: 0, objectFit: "contain", filter: "drop-shadow(0 0 1px #060d1e)" }}
    />
  );
}
