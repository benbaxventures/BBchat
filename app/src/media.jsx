// Live mode: photos and voice notes in chats. Files are stored in the backend's private
// "chat-media" bucket and shown through short-lived signed links (see backend/api.js).
// These are real components (rendered as elements), so they can use hooks.
import React from "react";
import { baseType, mediaUrl } from "./backend/api.js";

/** A signed link for a stored file (or null while it loads, or if it can't be fetched). */
function useMediaUrl(path) {
  const [url, setUrl] = React.useState(null);
  React.useEffect(() => {
    if (!path) return;
    let alive = true;
    mediaUrl(path)
      .then((u) => alive && setUrl(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [path]);
  return url;
}

export function MediaImage({ path, localUrl, caption }) {
  const remote = useMediaUrl(localUrl ? null : path);
  const src = localUrl || remote;
  return (
    <figure className="m-0">
      {src ? (
        <a href={src} target="_blank" rel="noopener noreferrer">
          <img
            src={src}
            alt={caption || "Photo"}
            loading="lazy"
            className="block rounded-xl max-h-72 w-full object-cover bg-black/5"
          />
        </a>
      ) : (
        <div
          className="h-40 w-56 max-w-full rounded-xl bg-black/5 grid place-items-center text-xs text-[var(--muted)]"
          role="img"
          aria-label="Photo loading"
        >
          Loading photo…
        </div>
      )}
      {caption && <figcaption className="mt-1">{caption}</figcaption>}
    </figure>
  );
}

export function VoiceNote({ path, localUrl, durationMs }) {
  const remote = useMediaUrl(localUrl ? null : path);
  const src = localUrl || remote;
  const secs = durationMs ? Math.max(1, Math.round(durationMs / 1000)) : null;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true">🎤</span>
      {src ? (
        <audio
          controls
          preload="metadata"
          src={src}
          aria-label={secs ? `Voice message, ${secs} seconds` : "Voice message"}
          className="h-9 max-w-[220px]"
        />
      ) : (
        <span className="text-xs text-[var(--muted)]">Loading voice note…</span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- recording

const RECORDING_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export const recordingSupported = () =>
  typeof window !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia) &&
  typeof window.MediaRecorder !== "undefined";

/**
 * Start recording from the microphone (asks for permission the first time).
 * Returns { started, stop(): Promise<{ blob, durationMs }>, cancel() }.
 */
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = RECORDING_TYPES.find((t) =>
    window.MediaRecorder.isTypeSupported?.(t),
  );
  const recorder = new window.MediaRecorder(
    stream,
    mimeType ? { mimeType } : undefined,
  );
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data?.size) chunks.push(e.data);
  };
  const started = Date.now();
  const release = () => stream.getTracks().forEach((t) => t.stop());
  recorder.start(250);
  return {
    started,
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = () => {
          release();
          const type = baseType(recorder.mimeType || mimeType || "audio/webm");
          resolve({
            blob: new Blob(chunks, { type }),
            durationMs: Date.now() - started,
          });
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      recorder.stop();
    },
  };
}
