export function Avatar({ name, src, size = 24 }: { name: string; src?: string | null; size?: number }) {
  const style = { width: size, height: size };
  return src ? (
    <img src={src} alt="" referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={style} />
  ) : (
    <span aria-hidden="true" className="shrink-0 rounded-full flex items-center justify-center font-display text-white bg-[#111]" style={{ ...style, fontSize: size * 0.55 }}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
