'use client';
import { useState } from 'react';
import { ReviewArtwork } from './review-artwork';

export function VideoThumbnail({
  video,
  still,
  title,
}: {
  video: string | null;
  still: string | null;
  title: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!video || failed === video)
    return <ReviewArtwork src={still} title={title} />;
  // YouTube sometimes serves a 120px placeholder with a successful response.
  return (
    <img
      alt=""
      src={'https://i.ytimg.com/vi/' + video + '/hqdefault.jpg'}
      loading="lazy"
      onError={() => setFailed(video)}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth <= 120) setFailed(video);
      }}
    />
  );
}
