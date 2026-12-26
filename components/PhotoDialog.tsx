"use client";
import { useEffect, useRef, useState } from "react";

// The camera button in the chat: take a photo with the live camera, or choose a saved picture.
// getUserMedia gives the same live preview on phones and laptops (a file input's capture attribute does nothing on laptops).
// The camera starts only when the user taps "Take a photo", and is switched off as soon as this closes.
export function PhotoDialog({ onPhoto, onClose }: { onPhoto: (source: File | HTMLVideoElement) => Promise<void>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    alive.current = true;
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (stream && video.current) video.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  async function openCamera() {
    setNote("Opening the camera…");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } }); // back camera on phones
      if (!alive.current) return s.getTracks().forEach((t) => t.stop()); // closed while the browser was asking
      setStream(s);
      setNote("");
    } catch (e) {
      const name = (e as Error).name;
      setNote(name === "NotAllowedError" ? "The camera is blocked. Allow it in the address bar, or choose from your gallery."
        : name === "NotFoundError" ? "No camera found on this device. Choose from your gallery."
        : "Couldn't open the camera. Choose from your gallery.");
    }
  }
  async function use(source: File | HTMLVideoElement | null | undefined) {
    if (!source) return;
    await onPhoto(source);
    onClose();
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Add a food photo" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl border border-steam bg-kadai p-5 text-rice backdrop:bg-black/60">
      <h2 className="font-display text-xl font-bold">Add a food photo</h2>
      <p className="mt-1 text-sm text-dust">Genie names the dish and finds it, or something close.</p>
      {stream && (
        <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} aria-label="Live camera" className="mt-4 aspect-[4/3] w-full rounded-2xl bg-black object-contain" />
      )}
      {note && <p role="status" className="mt-3 text-sm">{note}</p>}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => use(e.target.files?.[0])} />
      <div className="mt-4 grid grid-cols-1 gap-2 text-sm font-semibold">
        <button type="button" disabled={!!stream && !ready} onClick={() => (stream ? use(video.current) : openCamera())} className="press rounded-full bg-haldi py-3 text-ink disabled:opacity-50">
          {stream ? "Take this photo" : "📷 Take a photo"}
        </button>
        <button type="button" onClick={() => file.current?.click()} className="press rounded-full border border-steam py-3">🖼️ Choose from gallery</button>
        <button type="button" onClick={() => dialog.current?.close()} className="py-2 font-normal text-dust">Cancel</button>
      </div>
    </dialog>
  );
}
