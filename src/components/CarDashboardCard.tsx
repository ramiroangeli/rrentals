import Link from "next/link";
import { PAYMENT_DAYS, paymentDayLabel, type CarFinancials } from "@/lib/financials";
import { formatCurrency, formatDateAU } from "@/lib/format";
import { CategoryBreakdown } from "@/components/CategoryBreakdown";
import { Stat } from "@/components/Stat";
import { markCarAvailable, setCarPaymentDay } from "@/app/actions/cars";

const AVAILABLE_STATUS = "Disponible";

const ACCENTS = [
  "before:bg-teal-500",
  "before:bg-amber-500",
  "before:bg-sky-500",
  "before:bg-rose-500",
] as const;

// El día de pago cambia con cada cliente (y a veces a mitad del alquiler), por
// eso se edita desde acá en vez de solo a mano en Airtable.
function PaymentDayForm({ car }: { car: CarFinancials }) {
  return (
    <form action={setCarPaymentDay} className="mb-4 flex items-center gap-2 text-sm">
      <input type="hidden" name="id" value={car.id} />
      <label htmlFor={`payment-day-${car.id}`} className="text-zinc-500 dark:text-zinc-400">
        Día de pago
      </label>
      <select
        id={`payment-day-${car.id}`}
        name="paymentDay"
        defaultValue={car.paymentDay ?? ""}
        className="rounded-lg border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        {!car.paymentDay && <option value="">-</option>}
        {PAYMENT_DAYS.map((day) => {
          const label = paymentDayLabel(day);
          return (
            <option key={day} value={day}>
              {label.charAt(0).toUpperCase() + label.slice(1)}
            </option>
          );
        })}
      </select>
      <button
        type="submit"
        className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
      >
        Guardar
      </button>
    </form>
  );
}

function RegoBanner({ car }: { car: CarFinancials }) {
  const { regoStatus, regoExpiry } = car;

  if (regoStatus.level === "ok" || regoStatus.level === "unknown") return null;

  const isExpired = regoStatus.level === "expired";
  const dateLabel = regoExpiry ? formatDateAU(regoExpiry) : "";

  return (
    <div
      className={`mb-4 rounded-lg px-3 py-2 text-sm font-semibold ${
        isExpired
          ? "bg-red-600 text-white"
          : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
      }`}
    >
      {isExpired
        ? `REGO VENCIDA - venció el ${dateLabel} (hace ${regoStatus.daysAgo} días)`
        : `Rego vence el ${dateLabel} (en ${regoStatus.daysLeft} días)`}
    </div>
  );
}

export function CarDashboardCard({
  car,
  accentIndex = 0,
  periodStats,
}: {
  car: CarFinancials;
  accentIndex?: number;
  periodStats?: { income: number; expense: number; net: number };
}) {
  const hasInvestment = car.totalInvested > 0;
  const progressPct = hasInvestment
    ? Math.min(Math.max(car.breakevenProgress, 0), 1) * 100
    : 0;
  const progressLabel = hasInvestment
    ? `${Math.round(car.breakevenProgress * 100)}%`
    : null;
  const accent = ACCENTS[accentIndex % ACCENTS.length];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4 pl-5 shadow-sm before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:content-[''] dark:border-zinc-800 dark:bg-zinc-950 ${accent}`}
    >
      <RegoBanner car={car} />

      <div className="mb-3 flex items-start justify-between gap-2">
        <Link
          href={`/dashboard/${car.id}`}
          className="text-lg font-semibold text-zinc-900 hover:underline dark:text-zinc-50"
        >
          {car.rego} - {car.make} {car.model}
        </Link>

        {car.status === AVAILABLE_STATUS ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            Disponible
          </span>
        ) : (
          <form action={markCarAvailable}>
            <input type="hidden" name="id" value={car.id} />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
            >
              Marcar disponible
            </button>
          </form>
        )}
      </div>

      <PaymentDayForm car={car} />

      <div className="mb-4 grid grid-cols-2 gap-4">
        <Stat
          label="Invertido"
          value={hasInvestment ? formatCurrency(car.totalInvested) : "-"}
          breakdown={
            car.setupCost > 0 ? (
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Compra {formatCurrency(car.basePrice)} + costos iniciales{" "}
                {formatCurrency(car.setupCost)}
              </div>
            ) : undefined
          }
        />
        <Stat
          label="Neto"
          value={formatCurrency(car.net)}
          tone={car.net >= 0 ? "positive" : "negative"}
        />
        <Stat
          label="Ingresos"
          value={formatCurrency(car.totalIncome)}
          breakdown={<CategoryBreakdown items={car.incomeBreakdown} />}
        />
        <Stat
          label="Gastos"
          value={formatCurrency(car.totalExpense)}
          breakdown={<CategoryBreakdown items={car.expenseBreakdown} />}
        />
      </div>

      {hasInvestment ? (
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Progreso a breakeven</span>
            <span className="font-medium">{progressLabel}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className={`h-full rounded-full ${car.breakevenReached ? "bg-emerald-500" : "bg-zinc-900 dark:bg-white"}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {car.breakevenReached && car.breakevenDate && (
            <p className="mt-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
              Breakeven alcanzado el {formatDateAU(car.breakevenDate)}
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-400">
          Cargá el costo de compra (total_invested) en Airtable para ver el progreso a breakeven.
        </p>
      )}

      {periodStats && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-900">
          <span className="text-zinc-500 dark:text-zinc-400">Período seleccionado</span>
          <span className="tabular-nums text-zinc-600 dark:text-zinc-300">
            +{formatCurrency(periodStats.income)} / -{formatCurrency(periodStats.expense)}
          </span>
          <span
            className={`font-semibold tabular-nums ${
              periodStats.net >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-red-600 dark:text-red-400"
            }`}
          >
            {formatCurrency(periodStats.net)}
          </span>
        </div>
      )}
    </div>
  );
}
