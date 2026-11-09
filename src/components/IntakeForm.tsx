"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { submitIntake, type IntakeFormState } from "@/app/actions/intake";
import type { Car } from "@/lib/airtable";
import { FileInput } from "@/components/FileInput";

const inputClass =
  "w-full rounded-xl border border-[#E8DFD0] bg-white px-3.5 py-3 text-base text-[#1E3A4C] placeholder:text-[#B9AC98] transition-colors focus:border-[#FF6F4C] focus:outline-none focus:ring-2 focus:ring-[#FF6F4C]/30";
const labelClass = "mb-1.5 block text-sm font-semibold text-[#3E5566]";

// Todo lo que NO sea una foto se guarda en localStorage a medida que el
// cliente tipea, y se restaura si vuelve a abrir el formulario (recargó la
// página, se le cerró el navegador, etc.) - así nunca depende de que el
// envío salga bien a la primera para no perder lo que ya completó. Las fotos
// quedan afuera a propósito: un <input type="file"> nunca se puede
// re-popular por seguridad del navegador (ningún sitio puede "adivinar" un
// archivo del disco del usuario), así que no hay forma de persistirlas acá -
// y tampoco queremos documentos de identidad dando vueltas en el storage del
// navegador más tiempo del necesario.
const DRAFT_KEY = "rrentals-intake-draft-v1";
const DRAFT_FIELDS = [
  "firstName",
  "lastName",
  "dateOfBirth",
  "nationality",
  "phoneLocal",
  "whatsapp",
  "address",
  "carId",
  "rentalStartDate",
  "licenceNumber",
  "licenceIssuingCountry",
  "licenceExpiry",
  "passportNumber",
  "qldCrn",
  "licenceType",
] as const;

type Draft = Partial<Record<(typeof DRAFT_FIELDS)[number], string>>;

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    // Modo privado, cuota llena, localStorage deshabilitado - no bloquea el form.
    return {};
  }
}

function saveDraft(form: HTMLFormElement) {
  try {
    const data = new FormData(form);
    const draft: Draft = {};
    for (const field of DRAFT_FIELDS) {
      const value = data.get(field);
      if (typeof value === "string" && value) draft[field] = value;
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Idem arriba - guardar el borrador es un extra, no algo de lo que depender.
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // nada que hacer si ni el removeItem anda
  }
}

function Field({
  label,
  children,
  optional = false,
}: {
  label: string;
  children: React.ReactNode;
  optional?: boolean;
}) {
  return (
    <div>
      <label className={labelClass}>
        {label}
        {optional && <span className="font-normal text-[#9C8D78]"> (optional)</span>}
      </label>
      {children}
    </div>
  );
}

function Section({
  number,
  badge,
  title,
  subtitle,
  children,
}: {
  number: number;
  badge: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-[#E8DFD0] bg-[#FFFDF9] p-5 shadow-[0_2px_10px_rgba(30,58,76,0.06)]">
      <div className="mb-4 flex items-center gap-3">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-[#1E3A4C]"
          style={{ backgroundColor: badge }}
        >
          {number}
        </span>
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#1E3A4C]">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-[#9C8D78]">{subtitle}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function IntakeForm({ cars, minStartDate }: { cars: Car[]; minStartDate: string }) {
  const [state, setState] = useState<IntakeFormState>(undefined);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [licenceType, setLicenceType] = useState<"Australian" | "International">("Australian");
  const [restoredDraft, setRestoredDraft] = useState(false);

  // Restaura el borrador recién en el cliente, después de montar - así el
  // primer render coincide con el del servidor (sin esto, React tira un
  // warning de hidratación porque el server nunca vio localStorage).
  useEffect(() => {
    const draft = loadDraft();
    const form = formRef.current;
    if (!form || Object.keys(draft).length === 0) return;

    for (const field of DRAFT_FIELDS) {
      const value = draft[field];
      if (!value) continue;
      const el = form.elements.namedItem(field);
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
        el.value = value;
      }
    }
    // Sincroniza estado de React con algo externo (localStorage) después de
    // montar - es exactamente el caso de uso que los effects cubren.
    setLicenceType(draft.licenceType === "International" ? "International" : "Australian");
    setRestoredDraft(true);
  }, []);

  useEffect(() => {
    if (state?.success) clearDraft();
  }, [state?.success]);

  function handleFormChange() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (formRef.current) saveDraft(formRef.current);
    }, 400);
  }

  function handleStartOver() {
    clearDraft();
    formRef.current?.reset();
    setLicenceType("Australian");
    setRestoredDraft(false);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      try {
        const result = await submitIntake(undefined, formData);
        setState(result);
      } catch {
        // Falla de red, timeout, lo que sea: NUNCA dejamos que esto navegue
        // o recargue la página - a propósito no usamos <form action={...}>,
        // que ante un fallo de infraestructura (ej. el 413 que rechazó este
        // mismo formulario antes) puede terminar en una navegación nativa
        // del navegador y borrar todo. Acá el error queda contenido en
        // React: los campos y las fotos ya elegidas siguen intactos.
        setState({
          error:
            "No pudimos enviar tu solicitud por un problema de conexión. Tus datos y fotos siguen acá - probá de nuevo en un momento.",
        });
      }
    });
  }

  if (state?.success) {
    return (
      <div className="rounded-3xl border border-[#E8DFD0] bg-[#FFFDF9] p-8 text-center shadow-[0_2px_10px_rgba(30,58,76,0.06)]">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#DCEEE7] text-2xl">
          🌴
        </div>
        <p className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#1E3A4C]">
          Application received!
        </p>
        <p className="mt-2 text-sm leading-relaxed text-[#6B5D4F]">
          We&apos;ll review your details and send you the rental agreement to sign shortly.
        </p>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onChange={handleFormChange} className="space-y-4">
      {restoredDraft && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[#DCEBF5] px-4 py-2.5 text-xs font-medium text-[#1E3A4C]">
          <span>We recovered the details you entered before. Please re-attach your photos.</span>
          <button
            type="button"
            onClick={handleStartOver}
            className="shrink-0 underline decoration-dotted underline-offset-2"
          >
            Start over
          </button>
        </div>
      )}

      <Section number={1} badge="#DCEEE7" title="Personal details">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name(s)">
            <input type="text" name="firstName" required className={inputClass} />
          </Field>
          <Field label="Last name(s)">
            <input type="text" name="lastName" required className={inputClass} />
          </Field>
        </div>
        <Field label="Date of birth">
          <input
            type="date"
            name="dateOfBirth"
            required
            lang="en-AU"
            className={inputClass}
          />
        </Field>
        <Field label="Nationality">
          <input type="text" name="nationality" required className={inputClass} />
        </Field>
        <Field label="Phone number">
          <div className="flex items-stretch gap-2">
            <span className="flex shrink-0 items-center rounded-xl border border-[#E8DFD0] bg-[#F3ECDD] px-3.5 text-base font-semibold text-[#6B5D4F]">
              +61
            </span>
            <input
              type="tel"
              name="phoneLocal"
              required
              placeholder="412 345 678"
              className={inputClass}
            />
          </div>
        </Field>
        <Field label="WhatsApp number" optional>
          <input
            type="tel"
            name="whatsapp"
            placeholder="Include country code if different from above"
            className={inputClass}
          />
        </Field>
        <Field label="Australian address">
          <input type="text" name="address" required className={inputClass} />
        </Field>
      </Section>

      <Section number={2} badge="#FBE4D8" title="Rental">
        <Field label="Vehicle">
          <select name="carId" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Select a vehicle
            </option>
            {cars.map((car) => (
              <option key={car.id} value={car.id}>
                {car.rego} - {car.make} {car.model}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Rental start date">
          <input
            type="date"
            name="rentalStartDate"
            required
            min={minStartDate}
            lang="en-AU"
            className={inputClass}
          />
        </Field>
      </Section>

      <Section number={3} badge="#DCEBF5" title="Licence & ID">
        <Field label="Driver's licence number">
          <input type="text" name="licenceNumber" required className={inputClass} />
        </Field>
        <Field label="Licence issuing country">
          <input
            type="text"
            name="licenceIssuingCountry"
            required
            placeholder="e.g. Australia, Spain, Argentina"
            className={inputClass}
          />
        </Field>
        <Field label="Licence expiry date" optional>
          <input type="date" name="licenceExpiry" lang="en-AU" className={inputClass} />
        </Field>
        <Field label="Passport number" optional>
          <input type="text" name="passportNumber" className={inputClass} />
        </Field>
        <Field label="Queensland CRN">
          <input
            type="text"
            name="qldCrn"
            required
            inputMode="numeric"
            pattern="[0-9]{9}"
            maxLength={9}
            title="9 digits"
            placeholder="9-digit number"
            className={inputClass}
          />
        </Field>
      </Section>

      <Section
        number={4}
        badge="#FDF0D5"
        title="Documents"
        subtitle="Australian licence: front + back. International licence: front + back + CRN photo."
      >
        <Field label="Licence type">
          <select
            name="licenceType"
            value={licenceType}
            onChange={(e) => setLicenceType(e.target.value as "Australian" | "International")}
            className={inputClass}
          >
            <option value="Australian">Australian driver&apos;s licence</option>
            <option value="International">International driver&apos;s licence</option>
          </select>
        </Field>

        {licenceType === "Australian" ? (
          <>
            <FileInput name="auLicenceFrontPhoto" label="Australian licence - front" />
            <FileInput name="auLicenceBackPhoto" label="Australian licence - back" />
          </>
        ) : (
          <>
            <FileInput name="intlLicenceFrontPhoto" label="International licence - front" />
            <FileInput name="intlLicenceBackPhoto" label="International licence - back" />
            <FileInput name="crnPhoto" label="Queensland CRN photo" />
          </>
        )}
      </Section>

      {state?.error && (
        <p className="rounded-xl bg-[#FBE4D8] px-4 py-2.5 text-sm font-medium text-[#B94B2A]">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-[#FF6F4C] px-4 py-4 text-base font-bold text-white shadow-[0_4px_14px_rgba(255,111,76,0.35)] transition-all hover:bg-[#F0603D] hover:shadow-[0_6px_18px_rgba(255,111,76,0.45)] disabled:opacity-50"
      >
        {pending ? "Submitting..." : "Submit application"}
      </button>
    </form>
  );
}
