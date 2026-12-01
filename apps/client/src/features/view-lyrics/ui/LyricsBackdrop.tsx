import { useEffect, useRef } from "react";
import { Kawarp } from "@kawarp/core";

export function LyricsBackdrop({
  imageUrl,
  playing,
}: {
  imageUrl: string;
  playing: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Kawarp | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;

    let effect: Kawarp;
    try {
      effect = new Kawarp(element, {
        blurPasses: 7,
        animationSpeed: 1,
        warpIntensity: 1,
        saturation: 1,
        tintIntensity: 0,
        transitionDuration: 1400,
      });
    } catch {
      return; // The blurred cover remains visible without WebGL.
    }

    renderer.current = effect;
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      if (!clientWidth || !clientHeight) return;
      const scale = Math.min(0.75, 1280 / Math.max(clientWidth, clientHeight));
      element.width = Math.max(1, Math.round(clientWidth * scale));
      element.height = Math.max(1, Math.round(clientHeight * scale));
      effect.resize();
    });
    observer.observe(element);

    const stop = () => {
      renderer.current = null;
      observer.disconnect();
      effect.dispose();
    };
    const handleContextLost = () => {
      element.hidden = true;
      stop();
    };
    element.addEventListener("webglcontextlost", handleContextLost, {
      once: true,
    });
    return () => {
      element.removeEventListener("webglcontextlost", handleContextLost);
      stop();
    };
  }, []);

  useEffect(() => {
    const effect = renderer.current;
    if (!playing || !effect) return;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      if (motion.matches) effect.stop();
      else effect.start();
    };
    motion.addEventListener("change", updateMotion);
    updateMotion();
    return () => {
      motion.removeEventListener("change", updateMotion);
      effect.stop();
    };
  }, [playing]);

  useEffect(() => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        renderer.current?.loadImageElement(image);
      } catch {
        // Keep the blurred cover if the texture cannot be uploaded.
      }
    };
    image.src = imageUrl;
    return () => {
      image.onload = null;
    };
  }, [imageUrl]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 opacity-30 forced-colors:hidden"
    >
      <img
        src={imageUrl}
        alt=""
        className="absolute inset-0 size-full scale-125 object-cover blur-3xl"
      />
      <canvas
        className={`absolute inset-0 size-full motion-reduce:hidden ${playing ? "" : "hidden"}`}
        ref={canvas}
      />
    </div>
  );
}
