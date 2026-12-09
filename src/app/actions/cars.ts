"use server";

import { revalidatePath } from "next/cache";
import { updateCarPaymentDay, updateCarStatus } from "@/lib/airtable";
import { PAYMENT_DAYS } from "@/lib/financials";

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

export async function setCarPaymentDay(formData: FormData): Promise<void> {
  const id = formData.get("id");
  const paymentDay = formData.get("paymentDay");
  if (typeof id !== "string" || !id) return;
  if (typeof paymentDay !== "string" || !(PAYMENT_DAYS as readonly string[]).includes(paymentDay)) {
    return;
  }

  await updateCarPaymentDay(id, paymentDay);
  revalidatePath("/dashboard");
}
