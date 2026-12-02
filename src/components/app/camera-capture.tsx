"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Facing = "environment" | "user";

function cameraError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera access was blocked. Allow the camera for this site in your browser settings, or choose a photo instead.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device.";
  if (name === "NotReadableError") return "The camera is being used by another app. Close it and try again.";
  return "Could not start the camera.";
}

/**
 * Live camera preview with a shutter button, for computers and tablets where the
 * file picker can't open the camera directly. Gives back the photo as a JPEG File.
 */
export function CameraDialog({
  open,
  onOpenChange,
  onCapture,
  onChooseFile,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCapture: (file: File) => void;
  /** Fallback when the camera can't be used. */
  onChooseFile: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState(0);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setError(null);
      setReady(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't use the camera here. Choose a photo instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) setCameras(devices.filter((d) => d.kind === "videoinput").length);
      } catch (e) {
        if (!cancelled) setError(cameraError(e));
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, facing, stop]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        onCapture(new File([blob], "camera.jpg", { type: "image/jpeg" }));
        onOpenChange(false);
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 p-3 sm:max-w-2xl">
        <DialogHeader className="px-1 pt-1 pr-10">
          <DialogTitle>Take a photo</DialogTitle>
          <DialogDescription>Hold the part in good light and fill the frame.</DialogDescription>
        </DialogHeader>

        <div className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-black">
          {error ? (
            <p className="max-w-sm p-6 text-center text-sm text-white">{error}</p>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                onLoadedData={() => setReady(true)}
                className="size-full object-contain"
              />
              {!ready && <Loader2 className="absolute size-8 animate-spin text-white" aria-label="Starting camera" />}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            onClick={() => {
              onOpenChange(false);
              onChooseFile();
            }}
          >
            <ImagePlus /> Choose file
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-14 w-14 rounded-full p-0"
            onClick={capture}
            disabled={!ready || Boolean(error)}
            aria-label="Take photo"
          >
            <Camera className="size-6" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
            disabled={cameras < 2 || Boolean(error)}
            aria-label="Switch camera"
          >
            <SwitchCamera /> <span className="hidden sm:inline">Switch</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Phones and tablets open their own camera app from a file input; computers get the live preview. */
export function prefersNativeCamera() {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}
