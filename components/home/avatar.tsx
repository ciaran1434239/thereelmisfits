import { AvatarPlain } from "@/components/ui/avatar-plain";
export function Avatar({
  name,
  src,
  size = 24,
}: {
  name: string;
  src?: string | null;
  size?: number;
}) {
  return (
    <AvatarPlain
      name={name}
      src={src}
      decorative
      lazy
      className=""
      style={{ width: size, height: size, fontSize: Math.min(size * 0.45, 28) }}
    />
  );
}
