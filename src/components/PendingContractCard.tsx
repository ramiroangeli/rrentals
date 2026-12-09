import type { CarFull, ContractRecord, RenterFull } from "@/lib/airtable";
import { formatCurrency, formatDateAU } from "@/lib/format";
import { approveContract, rejectContract } from "@/app/actions/contracts";
import { CollapsibleContract } from "@/components/ContractSummaryRow";
import { PAYMENT_DAYS, paymentDayLabel } from "@/lib/financials";

const INPUT_CLASS =
  "w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Día de la semana de start_date ("2026-12-09" -> "X"), en el formato de
// payment_day. Es el default del día de pago: el alquiler se paga por
// adelantado desde el día que arranca.
function weekdayCode(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return ["D", "L", "M", "X", "J", "V", "S"][date.getUTCDay()];
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-zinc-900 dark:text-zinc-50">{value}</div>
    </div>
  );
}

export function PendingContractCard({
  contract,
  renter,
  car,
}: {
  contract: ContractRecord;
  renter: RenterFull | undefined;
  car: CarFull | undefined;
}) {
  const carLabel = car ? `${car.rego} - ${car.make} ${car.model}` : "-";
  const defaultPaymentDay = weekdayCode(contract.startDate) ?? car?.paymentDay ?? "";

  return (
    <CollapsibleContract
      defaultOpen
      tone="pending"
      contractId={contract.contractId}
      renterName={renter?.name ?? "-"}
      carLabel={carLabel}
      startDate={contract.startDate}
      endDate={contract.endDate}
      status="Pendiente"
    >
      <div className="mb-3 grid grid-cols-2 gap-3 text-sm">
        <Detail label="Nacionalidad" value={renter?.nationality || "-"} />
        <Detail
          label="Fecha de nacimiento"
          value={renter?.dateOfBirth ? formatDateAU(renter.dateOfBirth) : "-"}
        />
        <Detail label="Teléfono" value={renter?.phone || "-"} />
        <Detail label="CRN" value={renter?.qldCrn || "-"} />
        <div className="col-span-2">
          <Detail label="Dirección" value={renter?.address || "-"} />
        </div>
        <div className="col-span-2">
          <Detail
            label="Licencia"
            value={
              renter
                ? `${renter.licenceNumber} - ${renter.licenceIssuingCountry}` +
                  (renter.licenceExpiry ? ` (vence ${formatDateAU(renter.licenceExpiry)})` : "")
                : "-"
            }
          />
        </div>
        {renter?.passportNumber && <Detail label="Pasaporte" value={renter.passportNumber} />}
        <Detail
          label="Inicio de alquiler"
          value={contract.startDate ? formatDateAU(contract.startDate) : "-"}
        />
        <Detail label="Semanal" value={formatCurrency(contract.weeklyRate)} />
      </div>

      {(contract.documentsUrl ?? renter?.driveFolderUrl) && (
        <a
          href={contract.documentsUrl ?? renter?.driveFolderUrl ?? "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-3 block text-sm font-medium text-teal-700 underline dark:text-teal-400"
        >
          Ver documentos adjuntos →
        </a>
      )}

      <form action={approveContract} className="space-y-3">
        <input type="hidden" name="id" value={contract.id} />
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Semanal (AUD)</label>
            <input
              type="number"
              name="weeklyRate"
              step="0.01"
              min="0"
              defaultValue={contract.weeklyRate || undefined}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Bond (AUD)</label>
            <input
              type="number"
              name="bond"
              step="0.01"
              min="0"
              defaultValue={contract.weeklyRate ? contract.weeklyRate * 2 : undefined}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Día de pago</label>
            <select name="paymentDay" defaultValue={defaultPaymentDay} className={INPUT_CLASS}>
              <option value="">-</option>
              {PAYMENT_DAYS.map((day) => (
                <option key={day} value={day}>
                  {capitalize(paymentDayLabel(day))}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Aprobar
        </button>
      </form>
      <form action={rejectContract} className="mt-2">
        <input type="hidden" name="id" value={contract.id} />
        <button type="submit" className="text-xs text-red-600 underline">
          Rechazar
        </button>
      </form>
    </CollapsibleContract>
  );
}
