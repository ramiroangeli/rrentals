import Airtable from "airtable";
import { cache } from "react";
import { unstable_cache, revalidateTag } from "next/cache";

// Airtable free: 1.000 llamadas de API por mes. Cachear las lecturas evita
// pedirle lo mismo a Airtable en cada carga de página - las escrituras
// (create/update/delete acá abajo) invalidan al toque con revalidateTag.
const CACHE_SECONDS = 60;

let cachedBase: Airtable.Base | null = null;

function getBase(): Airtable.Base {
  if (cachedBase) return cachedBase;

  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    throw new Error("Missing AIRTABLE_API_KEY or AIRTABLE_BASE_ID env vars");
  }

  cachedBase = new Airtable({ apiKey }).base(baseId);
  return cachedBase;
}

export const TABLES = {
  cars: "tblAgoBXaus4WO6HL",
  renters: "tblPjuPXsnyVXGWGv",
  contracts: "tbl0al2m5AAxICkq1",
  fines: "tblV4UHSM4LPhDX2Q",
  transactions: "tbl5F8QIIILh961Tt",
} as const;

export type Car = {
  id: string;
  rego: string;
  make: string;
  model: string;
};

// Deriva de listCarsFull (más abajo) en vez de pegarle a Airtable de nuevo:
// react cache() memoiza por función, así que dos funciones distintas that
// pidan la tabla cars siempre cuentan como 2 llamadas de red aunque pidan
// los mismos campos - por eso listCars() reusa el resultado de listCarsFull().
export async function listCars(): Promise<Car[]> {
  const cars = await listCarsFull();
  return cars.map(({ id, rego, make, model }) => ({ id, rego, make, model }));
}

// Definidas en su propio módulo, sin dependencias de Airtable/next-cache, para
// que los client components puedan importarlas directamente sin arrastrar
// código server-only al bundle del browser (ver categories.ts).
export {
  type TransactionType,
  SETUP_CATEGORIES,
  EXPENSE_CATEGORY_GROUPS,
  RENTAL_INCOME_CATEGORY,
  CATEGORIES,
} from "@/lib/categories";
import type { TransactionType } from "@/lib/categories";

export type NewTransaction = {
  carId: string;
  type: TransactionType;
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
};

// Compartido entre el form de carga y el de edición: valida un FormData y
// devuelve los datos listos para Airtable, o un mensaje de error para mostrar.
export function parseTransactionFormData(
  formData: FormData
): { data: NewTransaction } | { error: string } {
  const carId = formData.get("carId");
  const type = formData.get("type");
  const category = formData.get("category");
  const amountRaw = formData.get("amount");
  const date = formData.get("date");
  const notes = formData.get("notes");

  if (typeof carId !== "string" || !carId) return { error: "Elegí un auto." };
  if (type !== "Income" && type !== "Expense") return { error: "Elegí el tipo de movimiento." };
  if (typeof category !== "string" || !category) return { error: "Elegí una categoría." };
  if (typeof date !== "string" || !date) return { error: "Elegí una fecha." };

  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Ingresá un monto válido." };

  return {
    data: { carId, type, category, amount, date, notes: typeof notes === "string" ? notes : "" },
  };
}

export async function createTransaction(input: NewTransaction): Promise<string> {
  const record = await getBase()(TABLES.transactions).create(
    {
      Car: [input.carId],
      Type: input.type,
      Category: input.category,
      Amount: input.amount,
      Date: input.date,
      Notes: input.notes ?? "",
    },
    // typecast crea la opción de Category sola si es una categoría nueva
    // (ej. la primera vez que se usa una de las categorías de costo inicial).
    { typecast: true }
  );
  revalidateTag("transactions", { expire: 0 });
  return record.id;
}

export type TransactionFull = {
  id: string;
  carId: string;
  type: TransactionType;
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes: string;
};

function toTransactionFull(r: Airtable.Record<Airtable.FieldSet>): TransactionFull {
  return {
    id: r.id,
    carId: ((r.get("Car") as string[]) ?? [])[0] ?? "",
    type: r.get("Type") as TransactionType,
    category: (r.get("Category") as string) ?? "",
    amount: (r.get("Amount") as number) ?? 0,
    date: (r.get("Date") as string) ?? "",
    notes: (r.get("Notes") as string) ?? "",
  };
}

type TransactionRaw = {
  id: string;
  carIds: string[];
  type: TransactionType;
  category: string;
  amount: number;
  date: string;
  notes: string;
};

// Única lectura real de la tabla transactions - tanto listTransactionsFull()
// como listAllTransactions() derivan de acá en vez de pedirle lo mismo a
// Airtable dos veces con distinta forma. Cacheada entre requests (no solo
// dentro del mismo request como el cache() de react) para no gastar la cuota
// mensual de la API en cada carga de página; ver createTransaction /
// updateTransaction / deleteTransaction para la invalidación.
//
// Guarda objetos planos, no los Airtable.Record crudos de .all() - unstable_cache
// serializa lo que devuelve, y un Record perdería sus métodos (.get()) al pasar
// por ese round-trip.
const fetchTransactionRecords = unstable_cache(
  async (): Promise<TransactionRaw[]> => {
    const records = await getBase()(TABLES.transactions)
      .select({ fields: ["Car", "Type", "Category", "Amount", "Date", "Notes"] })
      .all();
    return records.map((r) => ({
      id: r.id,
      carIds: (r.get("Car") as string[]) ?? [],
      type: r.get("Type") as TransactionType,
      category: (r.get("Category") as string) ?? "",
      amount: (r.get("Amount") as number) ?? 0,
      date: (r.get("Date") as string) ?? "",
      notes: (r.get("Notes") as string) ?? "",
    }));
  },
  ["transaction-records"],
  { tags: ["transactions"], revalidate: CACHE_SECONDS }
);

const listTransactionRecords = cache(fetchTransactionRecords);

export const listTransactionsFull = cache(async (): Promise<TransactionFull[]> => {
  const records = await listTransactionRecords();
  return records
    .map((r) => ({
      id: r.id,
      carId: r.carIds[0] ?? "",
      type: r.type,
      category: r.category,
      amount: r.amount,
      date: r.date,
      notes: r.notes,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
});

export const getTransaction = cache(async (id: string): Promise<TransactionFull | null> => {
  try {
    const record = await getBase()(TABLES.transactions).find(id);
    return toTransactionFull(record);
  } catch {
    return null;
  }
});

export async function updateTransaction(id: string, input: NewTransaction): Promise<void> {
  await getBase()(TABLES.transactions).update(
    id,
    {
      Car: [input.carId],
      Type: input.type,
      Category: input.category,
      Amount: input.amount,
      Date: input.date,
      Notes: input.notes ?? "",
    },
    { typecast: true }
  );
  revalidateTag("transactions", { expire: 0 });
}

export async function deleteTransaction(id: string): Promise<void> {
  await getBase()(TABLES.transactions).destroy(id);
  revalidateTag("transactions", { expire: 0 });
}

export type CarFull = {
  id: string;
  rego: string;
  make: string;
  model: string;
  year: number | null;
  vin: string | null;
  weeklyRate: number;
  regoExpiry: string | null; // YYYY-MM-DD
  totalInvested: number;
  purchaseDate: string | null; // YYYY-MM-DD
  paymentDay: string | null; // "L".."D" (ver PAYMENT_DAYS en financials.ts)
  status: string | null; // "Rented", "Disponible", etc. - se edita a mano en Airtable
};

// Cacheada entre requests con tag "cars" - un cambio de status hecho a mano
// en Airtable (ver comentario de arriba) puede tardar hasta CACHE_SECONDS en
// reflejarse, ya que esa edición no pasa por acá y no dispara revalidateTag.
const fetchCarsFull = unstable_cache(
  async (): Promise<CarFull[]> => {
    const records = await getBase()(TABLES.cars)
      .select({
        fields: [
          "REGO",
          "make",
          "model",
          "year",
          "VIN",
          "weekly_rate",
          "rego_expiry",
          "total_invested",
          "purchase_date",
          "payment_day",
          "status",
        ],
        sort: [{ field: "REGO", direction: "asc" }],
      })
      .all();

    return records.map((r) => ({
      id: r.id,
      rego: (r.get("REGO") as string) ?? "",
      make: (r.get("make") as string) ?? "",
      model: (r.get("model") as string) ?? "",
      year: (r.get("year") as number) ?? null,
      vin: (r.get("VIN") as string) ?? null,
      weeklyRate: (r.get("weekly_rate") as number) ?? 0,
      regoExpiry: (r.get("rego_expiry") as string) ?? null,
      totalInvested: (r.get("total_invested") as number) ?? 0,
      purchaseDate: (r.get("purchase_date") as string) ?? null,
      paymentDay: (r.get("payment_day") as string) ?? null,
      status: (r.get("status") as string) ?? null,
    }));
  },
  ["cars-full"],
  { tags: ["cars"], revalidate: CACHE_SECONDS }
);

export const listCarsFull = cache(fetchCarsFull);

// A diferencia del resto de "status" de este archivo (editado a mano en
// Airtable, ver comentario arriba de fetchCarsFull), este sí lo escribe la
// app - desde el botón "Marcar disponible" del dashboard.
export async function updateCarStatus(id: string, status: string): Promise<void> {
  await getBase()(TABLES.cars).update(id, { status }, { typecast: true });
  revalidateTag("cars", { expire: 0 });
}

// Lo escribe la app desde la aprobación de un contrato y desde el selector de
// día de pago de cada auto en el dashboard.
export async function updateCarPaymentDay(id: string, paymentDay: string): Promise<void> {
  await getBase()(TABLES.cars).update(id, { payment_day: paymentDay });
  revalidateTag("cars", { expire: 0 });
}

export type TransactionRecord = {
  carIds: string[];
  type: TransactionType;
  category: string;
  amount: number;
  date: string; // YYYY-MM-DD
};

export const listAllTransactions = cache(async (): Promise<TransactionRecord[]> => {
  const records = await listTransactionRecords();
  return records
    .map((r) => ({
      carIds: r.carIds,
      type: r.type,
      category: r.category,
      amount: r.amount,
      date: r.date,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
});

export type RenterRecord = {
  id: string;
  name: string;
  driveFolderUrl: string | null;
};

export type RenterFull = {
  id: string;
  name: string;
  address: string;
  nationality: string;
  phone: string;
  whatsapp: string | null;
  passportNumber: string | null;
  licenceNumber: string;
  licenceIssuingCountry: string;
  licenceExpiry: string | null; // YYYY-MM-DD
  qldCrn: string;
  dateOfBirth: string | null; // YYYY-MM-DD
  driveFolderUrl: string | null;
};

const RENTER_FIELDS = [
  "name",
  "address",
  "nationality",
  "phone",
  "whatsapp",
  "passport_number",
  "licence_number",
  "licence_issuing_country",
  "licence_expiry",
  "QLD_CRN",
  "date_of_birth",
  "drive_folder_url",
];

// Única lectura real de la tabla renters - listRenters() (vista liviana, usada
// por los selects de auto/contrato) deriva de acá en vez de pedirle a Airtable
// lo mismo dos veces, mismo patrón que cars y transactions. Cacheada entre
// requests con tag "renters"; createRenter la invalida al toque.
//
// "whatsapp" es un campo que se agregó después y puede no existir todavía en
// la base (Airtable tira error ante cualquier campo desconocido en el select,
// no lo ignora solo). Si falla por eso puntual, reintenta sin pedirlo, para
// que el resto de la app no se caiga mientras tanto.
const fetchRentersFull = unstable_cache(
  async (): Promise<RenterFull[]> => {
    let records;
    try {
      records = await getBase()(TABLES.renters).select({ fields: RENTER_FIELDS }).all();
    } catch (e) {
      if (e instanceof Error && e.message.includes("whatsapp")) {
        records = await getBase()(TABLES.renters)
          .select({ fields: RENTER_FIELDS.filter((f) => f !== "whatsapp") })
          .all();
      } else {
        throw e;
      }
    }

    return records.map((r) => ({
      id: r.id,
      name: (r.get("name") as string) ?? "",
      address: (r.get("address") as string) ?? "",
      nationality: (r.get("nationality") as string) ?? "",
      phone: (r.get("phone") as string) ?? "",
      whatsapp: (r.get("whatsapp") as string) ?? null,
      passportNumber: (r.get("passport_number") as string) ?? null,
      licenceNumber: (r.get("licence_number") as string) ?? "",
      licenceIssuingCountry: (r.get("licence_issuing_country") as string) ?? "",
      licenceExpiry: (r.get("licence_expiry") as string) ?? null,
      qldCrn: r.get("QLD_CRN") != null ? String(r.get("QLD_CRN")) : "",
      dateOfBirth: (r.get("date_of_birth") as string) ?? null,
      driveFolderUrl: (r.get("drive_folder_url") as string) ?? null,
    }));
  },
  ["renters-full"],
  { tags: ["renters"], revalidate: CACHE_SECONDS }
);

export const listRentersFull = cache(fetchRentersFull);

export async function listRenters(): Promise<RenterRecord[]> {
  const renters = await listRentersFull();
  return renters.map(({ id, name, driveFolderUrl }) => ({ id, name, driveFolderUrl }));
}

export const getRenter = cache(async (id: string): Promise<RenterFull | null> => {
  const renters = await listRentersFull();
  return renters.find((r) => r.id === id) ?? null;
});

export type NewRenter = {
  name: string;
  address: string;
  nationality: string;
  phone: string;
  whatsapp: string | null;
  passportNumber: string | null;
  licenceNumber: string;
  licenceIssuingCountry: string;
  licenceExpiry: string | null; // YYYY-MM-DD
  qldCrn: string;
  dateOfBirth: string; // YYYY-MM-DD
  driveFolderUrl: string | null;
};

export async function createRenter(input: NewRenter): Promise<string> {
  const fields: Partial<Airtable.FieldSet> = {
    name: input.name,
    address: input.address,
    nationality: input.nationality,
    phone: input.phone,
    licence_number: input.licenceNumber,
    licence_issuing_country: input.licenceIssuingCountry,
    date_of_birth: input.dateOfBirth,
  };
  if (input.whatsapp) fields.whatsapp = input.whatsapp;
  if (input.passportNumber) fields.passport_number = input.passportNumber;
  if (input.licenceExpiry) fields.licence_expiry = input.licenceExpiry;
  if (input.driveFolderUrl) fields.drive_folder_url = input.driveFolderUrl;
  if (input.qldCrn) fields.QLD_CRN = Number(input.qldCrn);

  try {
    const record = await getBase()(TABLES.renters).create(fields, { typecast: true });
    revalidateTag("renters", { expire: 0 });
    return record.id;
  } catch (e) {
    // Mismo caso que en listRentersFull: si "whatsapp" todavía no existe como
    // campo, no perdemos el resto de la solicitud del inquilino por eso.
    if (fields.whatsapp && e instanceof Error && e.message.includes("whatsapp")) {
      const { whatsapp: _whatsapp, ...rest } = fields;
      const record = await getBase()(TABLES.renters).create(rest, { typecast: true });
      revalidateTag("renters", { expire: 0 });
      return record.id;
    }
    throw e;
  }
}

export type ContractRecord = {
  id: string;
  contractId: string;
  renterIds: string[];
  carIds: string[];
  startDate: string | null;
  endDate: string | null;
  weeklyRate: number;
  bond: number;
  status: string;
  driveFolderUrl: string | null;
  documentsUrl: string | null;
  signedName: string | null;
  signedAt: string | null;
  kmStart: number | null;
  kmEnd: number | null;
  returnDate: string | null; // YYYY-MM-DD, fecha real de devolución
};

// Cacheada entre requests con tag "contracts". createContract calcula el
// próximo CTR-XXX con una lectura propia sin cachear (ver más abajo) para no
// arriesgarse a repetir un ID si dos contratos se crean dentro de la misma
// ventana de CACHE_SECONDS.
const fetchContracts = unstable_cache(
  async (): Promise<ContractRecord[]> => {
    const records = await getBase()(TABLES.contracts)
      .select({
        fields: [
          "contract_id",
          "Renter",
          "Car",
          "start_date",
          "estimated_end_date",
          "weekly_rate",
          "bond",
          "contract_status",
          "drive_folder_url",
          "documents_url",
          "signed_name",
          "signed_at",
          "km_start",
          "km_end",
          "return_date",
        ],
        sort: [{ field: "start_date", direction: "desc" }],
      })
      .all();

    return records.map((r) => ({
      id: r.id,
      contractId: (r.get("contract_id") as string) ?? "",
      renterIds: (r.get("Renter") as string[]) ?? [],
      carIds: (r.get("Car") as string[]) ?? [],
      startDate: (r.get("start_date") as string) ?? null,
      endDate: (r.get("estimated_end_date") as string) ?? null,
      weeklyRate: (r.get("weekly_rate") as number) ?? 0,
      bond: (r.get("bond") as number) ?? 0,
      status: (r.get("contract_status") as string) ?? "-",
      driveFolderUrl: (r.get("drive_folder_url") as string) ?? null,
      documentsUrl: (r.get("documents_url") as string) ?? null,
      signedName: (r.get("signed_name") as string) ?? null,
      signedAt: (r.get("signed_at") as string) ?? null,
      kmStart: (r.get("km_start") as number) ?? null,
      kmEnd: (r.get("km_end") as number) ?? null,
      returnDate: (r.get("return_date") as string) ?? null,
    }));
  },
  ["contracts-full"],
  { tags: ["contracts"], revalidate: CACHE_SECONDS }
);

export const listContracts = cache(fetchContracts);

export const getContract = cache(async (id: string): Promise<ContractRecord | null> => {
  const contracts = await listContracts();
  return contracts.find((c) => c.id === id) ?? null;
});

// Por contract_id ("CTR-008"), no por el recordId de Airtable - lo usa la
// página de documentos, que vive en una URL legible por contract_id.
export const getContractByContractId = cache(
  async (contractId: string): Promise<ContractRecord | null> => {
    const contracts = await listContracts();
    return contracts.find((c) => c.contractId === contractId) ?? null;
  }
);

// "CTR-001", "CTR-002"... - sigue la numeración que ya se venía usando a mano.
function nextContractId(existingIds: string[]): string {
  const numbers = existingIds
    .map((id) => /^CTR-(\d+)$/.exec(id))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));
  const next = (numbers.length > 0 ? Math.max(...numbers) : 0) + 1;
  return `CTR-${String(next).padStart(3, "0")}`;
}

export type NewContract = {
  renterId: string;
  carId: string;
  startDate: string; // YYYY-MM-DD
  weeklyRate: number;
  bond: number;
  status: string;
};

// Lectura sin cachear, a propósito: createContract la usa para calcular el
// próximo CTR-XXX y necesita ver el último contrato creado, aunque haya sido
// hace 1 segundo - reusar listContracts() (cacheado) podría repetir un ID si
// dos contratos se crean dentro de la misma ventana de CACHE_SECONDS.
async function fetchContractIdsFresh(): Promise<string[]> {
  const records = await getBase()(TABLES.contracts)
    .select({ fields: ["contract_id"] })
    .all();
  return records.map((r) => (r.get("contract_id") as string) ?? "");
}

export async function createContract(
  input: NewContract
): Promise<{ id: string; contractId: string }> {
  const existingIds = await fetchContractIdsFresh();
  const contractId = nextContractId(existingIds);

  const record = await getBase()(TABLES.contracts).create(
    {
      contract_id: contractId,
      Renter: [input.renterId],
      Car: [input.carId],
      start_date: input.startDate,
      weekly_rate: input.weeklyRate,
      bond: input.bond,
      contract_status: input.status,
    },
    // typecast crea el valor "Pendiente" de contract_status la primera vez que se usa.
    { typecast: true }
  );
  revalidateTag("contracts", { expire: 0 });
  return { id: record.id, contractId };
}

export async function updateContractStatus(id: string, status: string): Promise<void> {
  await getBase()(TABLES.contracts).update(id, { contract_status: status }, { typecast: true });
  revalidateTag("contracts", { expire: 0 });
}

// Tarifa semanal y bond se definen juntos al aprobar el contrato - el intake
// solo precarga weekly_rate con la tarifa del auto.
export async function updateContractTerms(
  id: string,
  terms: { weeklyRate?: number; bond?: number }
): Promise<void> {
  const fields: Airtable.FieldSet = {};
  if (terms.weeklyRate !== undefined) fields.weekly_rate = terms.weeklyRate;
  if (terms.bond !== undefined) fields.bond = terms.bond;
  if (Object.keys(fields).length === 0) return;
  await getBase()(TABLES.contracts).update(id, fields);
  revalidateTag("contracts", { expire: 0 });
}

export async function updateContractDocumentsUrl(id: string, documentsUrl: string): Promise<void> {
  await getBase()(TABLES.contracts).update(id, { documents_url: documentsUrl });
  revalidateTag("contracts", { expire: 0 });
}

// Lectura+escritura sin cachear a propósito (no pasa por listContracts): es un
// log de errores de storage, no hace falta que compita con el revalidate de
// CACHE_SECONDS del resto de la tabla.
export async function appendContractNote(id: string, note: string): Promise<void> {
  const record = await getBase()(TABLES.contracts).find(id);
  const existing = (record.get("notes") as string) ?? "";
  const line = `[${new Date().toISOString()}] ${note}`;
  await getBase()(TABLES.contracts).update(id, {
    notes: existing ? `${existing}\n${line}` : line,
  });
  revalidateTag("contracts", { expire: 0 });
}

export async function signContract(
  id: string,
  signedName: string,
  signedAt: string
): Promise<void> {
  await getBase()(TABLES.contracts).update(id, { signed_name: signedName, signed_at: signedAt });
  revalidateTag("contracts", { expire: 0 });
}

export async function updateContractKmStart(id: string, kmStart: number): Promise<void> {
  await getBase()(TABLES.contracts).update(id, { km_start: kmStart });
  revalidateTag("contracts", { expire: 0 });
}

export async function markContractReturned(
  id: string,
  kmEnd: number,
  returnDate: string
): Promise<void> {
  await getBase()(TABLES.contracts).update(
    id,
    { km_end: kmEnd, return_date: returnDate, contract_status: "Finalizado" },
    // typecast crea el valor "Finalizado" de contract_status la primera vez que se usa.
    { typecast: true }
  );
  revalidateTag("contracts", { expire: 0 });
}
