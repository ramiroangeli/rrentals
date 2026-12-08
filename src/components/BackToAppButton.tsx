"use client";

import { useRouter } from "next/navigation";

// Solo se renderiza si el visitante tiene sesión (ver nuevo-alquiler/page.tsx)
// - para un inquilino real entrando por el link público esto no existe, no
// tiene a dónde "volver" dentro de la app y lo confundiría. router.back() en
// vez de un href fijo porque Ramiro puede llegar acá desde /sop, /dashboard,
// o donde sea - no hay una sola pantalla "anterior" correcta.
export function BackToAppButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="relative mb-3 inline-flex items-center gap-1 text-sm font-medium text-[#CBDDE5] hover:text-white"
    >
      ← Volver a la app
    </button>
  );
}
