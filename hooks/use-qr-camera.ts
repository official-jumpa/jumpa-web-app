"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureViewfinder, createDecoder } from "@/lib/qr-decode";

/** How often a frame is read. Faster than this buys nothing and costs battery. */
const SCAN_MS = 180;

export type CameraPhase = "starting" | "scanning" | "denied" | "unsupported";

/**
 * Runs the back camera and reads QR codes inside the viewfinder. The stream is
 * released on unmount, so the camera is only ever on while a scanner is mounted.
 * `paused` keeps the picture but stops reading, e.g. while a sheet is open.
 */
export function useQrCamera({
  paused,
  onRead,
}: {
  paused: boolean;
  onRead: (raw: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [phase, setPhase] = useState<CameraPhase>("starting");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  // Read through refs, so a new callback or a pause never restarts the camera.
  const pausedRef = useRef(paused);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    pausedRef.current = paused;
    onReadRef.current = onRead;
  }, [paused, onRead]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");

    const release = () => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPhase("unsupported");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          // Bank codes are dense; at a browser's default 640×480 they often can't be read.
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (err) {
        if (stopped) return;
        const name = err instanceof Error ? err.name : "";
        setPhase(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "denied"
            : "unsupported",
        );
        return;
      }
      if (stopped) return release();

      const track = stream.getVideoTracks()[0] ?? null;
      trackRef.current = track;
      try {
        const able = track?.getCapabilities?.() as
          | { torch?: boolean }
          | undefined;
        setTorchSupported(Boolean(able?.torch));
      } catch {
        setTorchSupported(false);
      }

      const video = videoRef.current;
      if (!video) return release();
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Autoplay quirks — playsInline handles mobile.
      }
      if (stopped) return;
      setPhase("scanning");

      const decode = await createDecoder();
      if (stopped) return;

      // One read at a time: the next capture would redraw the canvas mid-decode.
      let reading = false;
      timer = window.setInterval(async () => {
        const viewfinder = viewfinderRef.current;
        if (stopped || reading || pausedRef.current || !viewfinder) return;
        if (!captureViewfinder(video, viewfinder, canvas)) return;
        reading = true;
        const found = await decode(canvas).finally(() => {
          reading = false;
        });
        if (found && !stopped && !pausedRef.current) onReadRef.current(found);
      }, SCAN_MS);
    };

    void start();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      trackRef.current = null;
      release();
    };
  }, []);

  const toggleTorch = useCallback(async () => {
    const next = !torchOn;
    try {
      await trackRef.current?.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }, [torchOn]);

  return {
    videoRef,
    viewfinderRef,
    phase,
    torch: {
      available: torchSupported && phase === "scanning",
      on: torchOn,
      toggle: toggleTorch,
    },
  };
}
