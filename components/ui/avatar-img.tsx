import { AvatarPlain } from "./avatar-plain";

interface AvatarImgProps {
  src: string | null | undefined;
  name: string;
  className?: string;
  fallbackClassName?: string;
}

export function AvatarImg({
  src,
  name,
  className = "w-10 h-10",
  fallbackClassName,
}: AvatarImgProps) {
  return (
    <AvatarPlain
      src={src}
      name={name}
      className={`${className} border-2 border-[#C8201F] shadow-[2px_2px_0_0_#FFFFFF]`}
      fallbackClassName={fallbackClassName}
    />
  );
}
