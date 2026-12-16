"use client";

import { useId, useState } from "react";
import { submitCustomerDocument } from "@/app/actions/upload";

const MAX_BYTES = 10 * 1024 * 1024;
const SHRINK_ABOVE = 1.5 * 1024 * 1024;
const MAX_SIDE = 2600;

// Phone photos are large: scale them down so they upload quickly. Re-encoding also drops the photo's location data.
// Anything the browser can't read is sent as is and checked on the server.
async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < SHRINK_ABOVE) return file;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

type Props = { token: string; kind: string; traveler: number | null; name: string; received: boolean; rejected: string | null; allowMore: boolean };

export function UploadRow({ token, kind, traveler, name, received, rejected, allowMore }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const body = await shrink(file);
      if (body.size > MAX_BYTES) {
        setError("הקובץ גדול מ-10MB");
        return;
      }
      const fd = new FormData();
      fd.set("token", token);
      fd.set("kind", kind);
      if (traveler != null) fd.set("traveler", String(traveler));
      fd.set("file", body, file.name);
      const res = await submitCustomerDocument(fd);
      if (!res?.ok) setError(res?.error ?? "אירעה שגיאה, נסו שוב");
    } catch {
      setError("ההעלאה נכשלה. בדקו את החיבור לאינטרנט ונסו שוב");
    } finally {
      setBusy(false);
      // Lets the same file be picked again
      input.value = "";
    }
  }

  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium">{name}</div>
          {received && <div className="text-sm font-medium text-brand-700">✓ התקבל</div>}
        </div>
        {(!received || allowMore) && (
          <label
            htmlFor={id}
            className={`${received ? "btn-ghost" : "btn-primary"} min-h-11 shrink-0 cursor-pointer px-4 focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2 ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            {busy ? "מעלה…" : received ? "הוספת קובץ" : rejected ? "העלאה מחדש" : "צילום / בחירת קובץ"}
            {/* HEIC is left out on purpose: iPhones then convert the photo to JPEG, which every browser can show */}
            <input id={id} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busy} aria-label={`${name}: בחירת קובץ`} onChange={(e) => send(e.currentTarget)} />
          </label>
        )}
      </div>
      {rejected && !error && <p className="mt-1.5 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">צריך לשלוח שוב: {rejected}</p>}
      {error && <p className="mt-1.5 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}
