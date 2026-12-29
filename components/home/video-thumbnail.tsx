'use client';
import { useState } from 'react';
import { ReviewArtwork } from './review-artwork';

// Some videos have only lower-resolution thumbnails. Try the largest versions
// first, including rejecting YouTube's small placeholder response.
const versions = ['maxresdefault', 'hq720', 'sddefault', 'hqdefault'];

function Thumbnail({
  video,
  still,
  title,
}: {
  video: string;
  still: string | null;
  title: string;
}) {
  const [index, setIndex] = useState(0);
  const version = versions[index];
  if (!version) return <ReviewArtwork src={still} title={title} />;
  const next = () =>
    setIndex((current) => (current === index ? current + 1 : current));
  return (
    <img
      key={version}
      className="youtube-thumbnail"
      alt=""
      src={'https://i.ytimg.com/vi/' + video + '/' + version + '.jpg'}
      loading="lazy"
      decoding="async"
      onError={next}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth <= 120) next();
      }}
    />
  );
}

export function VideoThumbnail({
  video,
  still,
  title,
}: {
  video: string | null;
  still: string | null;
  title: string;
}) {
  if (!video) return <ReviewArtwork src={still} title={title} />;
  return <Thumbnail key={video} video={video} still={still} title={title} />;
}
