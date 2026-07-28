"use client";

import { useEffect, useRef } from "react";

export function RemoteVoiceAudio({
  stream,
  volume,
  muted,
}: {
  stream: MediaStream;
  volume: number;
  muted: boolean;
}) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    return () => {
      element.pause();
      element.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.volume = Math.min(1, Math.max(0, volume));
    element.muted = muted;
  }, [muted, volume]);

  return <audio ref={ref} autoPlay playsInline />;
}
