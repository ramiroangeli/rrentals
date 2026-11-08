import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Default es 1mb. El formulario de nuevo alquiler sube hasta 3 fotos en
    // un solo submit, directo de la cámara del celular sin comprimir - una
    // sola foto de un teléfono moderno ya puede pesar 8-12mb, así que con 2-3
    // 10mb se quedaba corto.
    serverActions: {
      bodySizeLimit: "50mb",
    },
    // Van las dos juntas a propósito: proxy.ts corre en (casi) todas las
    // rutas, incluida /nuevo-alquiler, y Next.js bufferea el body de esa
    // request ANTES de que llegue al Server Action - con su propio límite
    // default de 10mb, separado del de arriba. Si solo se sube
    // serverActions.bodySizeLimit, el body igual se trunca acá a los 10mb de
    // siempre: el multipart queda inválido ("Unexpected end of form") y la
    // request explota con 500 sin dejar rastro ni en los logs de la app ni
    // en el backup de Blob.
    proxyClientMaxBodySize: "50mb",
  },
};

export default nextConfig;
