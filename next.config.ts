import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // El límite real que importa es el de la infraestructura de Vercel: ahí
    // arriba de los Server Actions, rechaza con 413 (FUNCTION_PAYLOAD_TOO_LARGE)
    // cualquier request de más de ~4.3mb ANTES de que llegue a Next.js - y
    // eso no se puede subir desde acá. Por eso FileInput.tsx comprime cada
    // foto en el navegador antes de adjuntarla. Estos dos de abajo son solo
    // un margen de seguridad por debajo de ese techo (el default de Next es
    // 1mb para Server Actions y 10mb para lo que bufferea proxy.ts - son dos
    // límites separados, hay que subir los dos).
    serverActions: {
      bodySizeLimit: "8mb",
    },
    proxyClientMaxBodySize: "8mb",
  },
};

export default nextConfig;
