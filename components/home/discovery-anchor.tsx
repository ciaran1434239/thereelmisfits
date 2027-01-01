"use client";
import { useEffect } from "react";

// A direct link such as /#streaming may arrive before the Suspense boundary.
// Restore only known discovery anchors once their streamed HTML is mounted.
export function DiscoveryAnchor() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!["availability", "in-cinemas", "new-releases", "streaming", "watch", "coming-soon"].includes(id)) return;
    const frame = requestAnimationFrame(() => {
      if (window.location.hash === "#" + id)
        document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
