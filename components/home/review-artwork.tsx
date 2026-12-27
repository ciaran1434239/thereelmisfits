'use client';

import { useState } from 'react';

export function ReviewArtwork({ src, title }: { src: string | null; title: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return <span className="absolute inset-0 grid place-items-center px-6 text-center text-sm font-semibold text-[#666]">{title}</span>;
  }
  return <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} className="absolute inset-0 h-full w-full object-cover" />;
}
