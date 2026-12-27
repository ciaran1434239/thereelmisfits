'use client';

import { useState } from 'react';

export function Avatar({ name, src, size = 24 }: { name: string; src?: string | null; size?: number }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const style = { width: size, height: size };
  return src && failedSrc !== src ? (
    <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailedSrc(src)} className="shrink-0 rounded-full object-cover" style={style} />
  ) : (
    <span aria-hidden="true" className="shrink-0 rounded-full flex items-center justify-center font-bold text-white bg-[#111]" style={{ ...style, fontSize: size * 0.45 }}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
