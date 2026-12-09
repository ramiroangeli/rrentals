"use server";

import { revalidatePath } from "next/cache";
import {
  getContract,
  updateContractTerms,
  updateCarPaymentDay,
  updateContractStatus,
  updateContractKmStart,
  updateCarStatus,
  markContractReturned,
} from "@/lib/airtable";
import { PAYMENT_DAYS } from "@/lib/financials";

// Mismo valor que usan intake.ts y actions/cars.ts para este mismo campo.
const AVAILABLE_STATUS = "Disponible";

export async function approveContract(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;

  // Un campo vacío llega como "" y Number("") es 0 - se ignora en vez de
  // pisar el valor guardado con 0.
  const toAmount = (raw: FormDataEntryValue | null): number | undefined => {
    if (typeof raw !== "string" || raw.trim() === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  await updateContractTerms(id, {
    weeklyRate: toAmount(formData.get("weeklyRate")),
    bond: toAmount(formData.get("bond")),
  });
  await updateContractStatus(id, "Active");

  // El día de pago vive en el auto (de ahí lo leen las alarmas de cobro), y
  // cada auto tiene un solo cliente activo a la vez.
  const paymentDay = formData.get("paymentDay");
  if (typeof paymentDay === "string" && (PAYMENT_DAYS as readonly string[]).includes(paymentDay)) {
    const contract = await getContract(id);
    const carId = contract?.carIds[0];
    if (carId) {
      await updateCarPaymentDay(carId, paymentDay);
      revalidatePath("/dashboard");
    }
  }

  revalidatePath("/contratos");
}

export async function rejectContract(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;

  await updateContractStatus(id, "Rechazado");

  // El intake marca el auto como alquilado apenas entra la solicitud (ver
  // intake.ts); si se rechaza, nunca hubo alquiler real, así que el auto
  // vuelve solo a estar disponible.
  const contract = await getContract(id);
  const carId = contract?.carIds[0];
  if (carId) {
    await updateCarStatus(carId, AVAILABLE_STATUS);
    revalidatePath("/dashboard");
    revalidatePath("/nuevo-alquiler");
  }

  revalidatePath("/contratos");
}

export async function setKmStart(formData: FormData): Promise<void> {
  const id = formData.get("id");
  const kmStart = Number(formData.get("kmStart"));
  if (typeof id !== "string" || !id) return;
  if (!Number.isFinite(kmStart) || kmStart < 0) return;

  await updateContractKmStart(id, kmStart);
  revalidatePath("/contratos");
}

export async function returnContract(formData: FormData): Promise<void> {
  const id = formData.get("id");
  const kmEnd = Number(formData.get("kmEnd"));
  const returnDate = formData.get("returnDate");
  if (typeof id !== "string" || !id) return;
  if (!Number.isFinite(kmEnd) || kmEnd < 0) return;
  if (typeof returnDate !== "string" || !returnDate) return;

  await markContractReturned(id, kmEnd, returnDate);
  revalidatePath("/contratos");
}
