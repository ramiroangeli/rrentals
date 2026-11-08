"use client";

import { useId, useState } from "react";

// Vercel rechaza con 413 (FUNCTION_PAYLOAD_TOO_LARGE) cualquier request a
// este Server Action por encima de ~4.3mb, a nivel de infraestructura, ANTES
// de que llegue a Next.js - no hay config de next.config.ts que lo suba. Una
// sola foto de cámara sin comprimir ya puede superar eso, y el formulario
// pide hasta 3. Por eso cada imagen se redimensiona y recomprime acá, en el
// momento de elegirla, antes de que el navegador arme el multipart.
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.75;

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    // Si por lo que sea el resultado no pesa menos (ej. una imagen ya chica),
    // nos quedamos con el original en vez de arriesgar perder calidad al pedo.
    if (!blob || blob.size >= file.size) return file;

    const newName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], newName, { type: "image/jpeg" });
  } catch {
    // Si la compresión falla por lo que sea (navegador viejo, etc.), mejor
    // mandar el archivo tal cual que bloquear el envío del cliente.
    return file;
  }
}

export function FileInput({ name, label }: { name: string; label: string }) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      setFileName(null);
      return;
    }

    setBusy(true);
    const compressed = await compressImage(file);
    if (compressed !== file) {
      const transfer = new DataTransfer();
      transfer.items.add(compressed);
      input.files = transfer.files;
    }
    setFileName(compressed.name);
    setBusy(false);
  }

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold text-[#3E5566]">
        {label}
      </label>
      <label
        htmlFor={inputId}
        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-base transition-colors ${
          fileName
            ? "border-[#9FCBB8] bg-[#DCEEE7]"
            : "border-dashed border-[#D8CBB4] bg-white hover:border-[#FF6F4C]/50"
        }`}
      >
        <span className={`truncate ${fileName ? "text-[#1E3A4C]" : "text-[#B9AC98]"}`}>
          {busy ? "Procesando foto…" : fileName ? `📎 ${fileName}` : "Tap to attach photo"}
        </span>
        <span className="shrink-0 rounded-full bg-[#1E3A4C] px-2.5 py-1 text-xs font-semibold text-white">
          {fileName ? "Change" : "Choose"}
        </span>
      </label>
      <input
        id={inputId}
        type="file"
        name={name}
        accept="image/*"
        className="sr-only"
        onChange={handleChange}
      />
    </div>
  );
}
