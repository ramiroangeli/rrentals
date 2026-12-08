"use server";

import { revalidatePath } from "next/cache";
import { updateCarStatus } from "@/lib/airtable";

// Mismo valor que AVAILABLE_STATUS en nuevo-alquiler/page.tsx - el filtro que
// decide qué autos aparecen en el formulario público.
const AVAILABLE_STATUS = "Disponible";

export async function markCarAvailable(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;

  await updateCarStatus(id, AVAILABLE_STATUS);
  revalidatePath("/dashboard");
  revalidatePath("/nuevo-alquiler");
}
