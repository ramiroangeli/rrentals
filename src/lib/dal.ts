import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { decrypt, COOKIE_NAME } from "@/lib/session";

export const verifySession = cache(async () => {
  const cookie = (await cookies()).get(COOKIE_NAME)?.value;
  const session = await decrypt(cookie);

  if (!session?.authenticated) {
    redirect("/login");
  }

  return { authenticated: true as const };
});

// A diferencia de verifySession, nunca redirige - sirve para "espiar" si hay
// sesión en páginas públicas (ej. /nuevo-alquiler) donde un visitante sin
// login es el caso normal, no un error.
export const isAuthenticated = cache(async (): Promise<boolean> => {
  const cookie = (await cookies()).get(COOKIE_NAME)?.value;
  const session = await decrypt(cookie);
  return Boolean(session?.authenticated);
});
