import { MONEY_UNITS, type MoneyUnit } from "@/lib/farda/money-input";

const SHORT: Record<MoneyUnit, string> = { toman: "تومان", thousand: "هزار", million: "میلیون", usd: "دلار" };

/** Which unit the number in a price box is in: toman, thousand toman, million toman or dollars. */
export function MoneyUnitPicker({
  value,
  onChange,
  units,
}: {
  value: MoneyUnit;
  onChange: (unit: MoneyUnit) => void;
  /** Offer only these units (default: all four). */
  units?: readonly MoneyUnit[];
}) {
  const shown = MONEY_UNITS.filter((unit) => !units || units.includes(unit.id));
  return (
    <div
      role="group"
      aria-label="واحد پول"
      className="grid gap-1 rounded-xl border border-line bg-surface p-1"
      style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
    >
      {shown.map((unit) => (
        <button
          key={unit.id}
          type="button"
          aria-pressed={value === unit.id}
          aria-label={unit.label}
          onClick={() => onChange(unit.id)}
          className={`min-h-10 rounded-lg px-1 text-sm font-bold ${value === unit.id ? "bg-primary text-on-primary" : "text-muted"}`}
        >
          {SHORT[unit.id]}
        </button>
      ))}
    </div>
  );
}
