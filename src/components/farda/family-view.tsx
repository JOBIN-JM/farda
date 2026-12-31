import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Plus, Trash2, Users } from "lucide-react";
import { monthDaysOfKey, monthKeyOf, todayKey, type DayKey } from "@/lib/farda/calendar";
import { formatDecimal, formatNumber } from "@/lib/farda/format";
import { householdRemainingQty, createFamilyUsage } from "@/lib/farda/family";
import { describeSchedule, type Recurrence, type Schedule } from "@/lib/farda/schedule";
import { oneOffsOn } from "@/lib/farda/one-off";
import { flowsFor, stockAt } from "@/lib/farda/stock";
import { useItems, usePlan } from "@/lib/farda/store";
import { Card, EmptyState } from "./ui";

const inputClass = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-ink outline-none focus:border-primary";
const weekdays = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
type Frequency = "weekdays" | "every-n-days" | "monthly";

function ScheduleFields({
  initial,
  today,
  portionLabel,
  onSave,
  onCancel,
}: {
  initial?: Schedule;
  today: DayKey;
  portionLabel: string;
  onSave: (schedule: Schedule) => void;
  onCancel: () => void;
}) {
  const [frequency, setFrequency] = useState<Frequency>(initial?.recurrence.kind ?? "weekdays");
  const [qty, setQty] = useState(String(initial?.qty ?? 1));
  const [days, setDays] = useState<number[]>(initial?.recurrence.kind === "weekdays" ? initial.recurrence.days : [0, 1, 2, 3, 4, 5, 6]);
  const [interval, setInterval] = useState(String(initial?.recurrence.kind === "every-n-days" ? initial.recurrence.n : 2));
  const [dayOfMonth, setDayOfMonth] = useState(String(initial?.recurrence.kind === "monthly" ? initial.recurrence.dayOfMonth : 1));

  const qtyValid = qty.trim() !== "" && Number.isInteger(Number(qty)) && Number(qty) >= 0 && Number(qty) <= 99_999;
  const intervalValid = frequency !== "every-n-days" || (interval.trim() !== "" && Number.isInteger(Number(interval)) && Number(interval) >= 1 && Number(interval) <= 365);
  const dayValid = frequency !== "monthly" || (dayOfMonth.trim() !== "" && Number.isInteger(Number(dayOfMonth)) && Number(dayOfMonth) >= 1 && Number(dayOfMonth) <= 31);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qtyValid || !intervalValid || !dayValid || (frequency === "weekdays" && days.length === 0)) return;
    const amount = Math.floor(Number(qty));
    let recurrence: Recurrence;
    if (frequency === "every-n-days") recurrence = { kind: "every-n-days", n: Math.max(1, Math.min(365, Math.floor(Number(interval)) || 1)), anchor: initial?.recurrence.kind === "every-n-days" ? initial.recurrence.anchor : today };
    else if (frequency === "monthly") recurrence = { kind: "monthly", dayOfMonth: Math.max(1, Math.min(31, Math.floor(Number(dayOfMonth)) || 1)) };
    else recurrence = { kind: "weekdays", days: [...days].sort((a, b) => a - b) };
    const next: Schedule = { ...initial, recurrence, qty: amount };
    if (frequency !== "weekdays" || Number(qty) !== initial?.qty) delete next.qtyByWeekday;
    onSave(next);
  }

  return (
    <form className="mt-3 space-y-3 rounded-xl bg-bg p-3" onSubmit={save}>
      <label className="block space-y-1 text-sm text-muted">
        مقدار هر بار مصرف ({portionLabel})
        <input className={inputClass} type="number" min="0" max="99999" step="1" value={qty} onChange={(event) => setQty(event.target.value)} />
      </label>
      <label className="block space-y-1 text-sm text-muted">
        زمان‌بندی
        <select className={inputClass} value={frequency} onChange={(event) => setFrequency(event.target.value as Frequency)}>
          <option value="weekdays">روزهای هفته</option>
          <option value="every-n-days">هر چند روز</option>
          <option value="monthly">ماهانه</option>
        </select>
      </label>
      {frequency === "weekdays" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="روزهای مصرف">
          {weekdays.map((label, index) => (
            <button key={index} type="button" aria-pressed={days.includes(index)} onClick={() => setDays((current) => current.includes(index) ? current.filter((day) => day !== index) : [...current, index])} className={`min-h-11 min-w-11 rounded-xl border text-sm font-bold ${days.includes(index) ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted"}`}>
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {frequency === "every-n-days" ? (
        <label className="block space-y-1 text-sm text-muted">فاصله به روز
          <input className={inputClass} type="number" min="1" max="365" value={interval} onChange={(event) => setInterval(event.target.value)} />
        </label>
      ) : null}
      {frequency === "monthly" ? (
        <label className="block space-y-1 text-sm text-muted">روز ماه
          <input className={inputClass} type="number" min="1" max="31" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)} />
        </label>
      ) : null}
      {frequency === "weekdays" && days.length === 0 ? <p className="text-xs text-danger">حداقل یک روز را انتخاب کن.</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={!qtyValid || !intervalValid || !dayValid || (frequency === "weekdays" && days.length === 0)} className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary">ذخیره برنامه</button>
        <button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">انصراف</button>
      </div>
    </form>
  );
}

export function FamilyView({ onBack, onOpenBasket }: { onBack: () => void; onOpenBasket: () => void }) {
  const members = usePlan((state) => state.familyMembers);
  const addMember = usePlan((state) => state.addFamilyMember);
  const removeMember = usePlan((state) => state.removeFamilyMember);
  const renameMember = usePlan((state) => state.renameFamilyMember);
  const setFamilySchedule = usePlan((state) => state.setFamilySchedule);
  const items = useItems();
  const schedules = usePlan((state) => state.schedules);
  const qty = usePlan((state) => state.qty);
  const counts = usePlan((state) => state.stockCounts);
  const purchases = usePlan((state) => state.purchases);
  const oneOffs = usePlan((state) => state.oneOffs);
  const [today, setToday] = useState<DayKey | null>(null);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [activeMember, setActiveMember] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState("");
  const [editingSchedule, setEditingSchedule] = useState<{ memberId: string; itemId: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => setToday(todayKey()), []);
  const monthDays = useMemo(() => today ? monthDaysOfKey(monthKeyOf(today)) : [], [today]);
  const need = useMemo(() => today ? householdRemainingQty({ members, fixedQty: qty, schedules, oneOffs, monthDays, from: today, items }) : {}, [members, qty, schedules, oneOffs, monthDays, today, items]);
  const flows = useMemo(() => {
    if (!today) return [];
    const familyUsage = createFamilyUsage(members);
    return flowsFor({ items, schedules, fixedQty: qty, counts, purchases }).map((flow) => ({
      ...flow,
      usage: (day: DayKey) => flow.usage(day) + familyUsage(flow.item.id, day) + oneOffsOn(oneOffs, day).filter((use) => use.itemId === flow.item.id).reduce((sum, use) => sum + use.qty, 0),
    }));
  }, [items, schedules, qty, counts, purchases, members, oneOffs, today]);
  const stockById = useMemo(() => today ? Object.fromEntries(flows.map((flow) => [flow.item.id, stockAt(flow, today) / (flow.item.portion?.perUnit ?? 1)])) : {}, [flows, today]);
  const totals = Object.entries(need).map(([id, amount]) => {
    const item = items.find((entry) => entry.id === id);
    const stock = stockById[id] ?? 0;
    return item ? { item, amount, stock, shortage: Math.max(0, amount - stock) } : null;
  }).filter((entry): entry is NonNullable<typeof entry> => entry !== null).sort((a, b) => b.shortage - a.shortage);
  const shortageCount = totals.filter((entry) => entry.shortage > 0).length;

  function addNewMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = addMember(name);
    if (id) {
      setName("");
      setAdding(false);
      setActiveMember(id);
    }
  }

  return (
    <div className="space-y-4 pb-16">
      <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-2 text-sm font-bold text-primary">
        <ArrowRight className="size-4" /> بازگشت به خانه
      </button>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-title font-bold">همراهان</h2>
            <p className="mt-1 text-sm text-muted">برنامه مصرف هر همراه جداست؛ موجودی خانه بین همه مشترک است.</p>
          </div>
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary"><Users className="size-6" /></div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm text-muted">{formatNumber(members.length)} همراه</span>
          <button type="button" onClick={() => setAdding((value) => !value)} className="flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary"><Plus className="size-4" /> افزودن همراه</button>
        </div>
        {adding ? (
          <form onSubmit={addNewMember} className="mt-3 flex gap-2">
            <input autoFocus className={inputClass} value={name} maxLength={40} onChange={(event) => setName(event.target.value)} placeholder="نام همراه" aria-label="نام همراه" />
            <button type="submit" disabled={!name.trim() || members.length >= 30} className="min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-40">ثبت</button>
          </form>
        ) : null}
        {members.length === 0 ? (
          <div className="mt-4"><EmptyState icon={<Users className="size-6" />} text="هنوز همراهی ثبت نشده. برای شروع، همراهان خانه را اضافه کن." /></div>
        ) : (
          <div className="mt-4 space-y-3">
            {members.map((member) => {
              const isOpen = activeMember === member.id;
              const memberItems = Object.entries(member.schedules).map(([id, schedule]) => ({ item: items.find((entry) => entry.id === id), schedule, id })).filter((entry) => entry.item);
              const availableItems = items.filter((item) => item.portion && (!member.schedules[item.id] || (editingSchedule?.memberId === member.id && editingSchedule.itemId === item.id)));
              return (
                <section key={member.id} className="rounded-2xl border border-line p-3">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setActiveMember(isOpen ? null : member.id)} aria-expanded={isOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-start">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-extrabold text-primary">{member.name.slice(0, 1)}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{member.name}</span><span className="block text-xs text-muted">{formatNumber(memberItems.length)} قلم در برنامه</span></span>
                    </button>
                    <button type="button" onClick={() => { setRenaming(member.id); setRenameName(member.name); setActiveMember(member.id); }} className="min-h-11 px-2 text-xs font-bold text-primary">تغییر نام</button>
                    <button type="button" onClick={() => setConfirmDelete(confirmDelete === member.id ? null : member.id)} className="flex min-h-11 items-center gap-1 rounded-xl px-2 text-xs font-bold text-danger" aria-label={`حذف ${member.name}`}><Trash2 className="size-4" /> {confirmDelete === member.id ? "تأیید حذف" : "حذف"}</button>
                  </div>
                  {renaming === member.id ? (
                    <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); renameMember(member.id, renameName); setRenaming(null); }}>
                      <input className={inputClass} value={renameName} maxLength={40} onChange={(event) => setRenameName(event.target.value)} aria-label="نام جدید همراه" />
                      <button type="submit" disabled={!renameName.trim()} className="min-h-11 rounded-xl bg-primary px-3 text-xs font-bold text-on-primary disabled:opacity-40">ذخیره</button>
                      <button type="button" onClick={() => setRenaming(null)} className="min-h-11 px-2 text-xs font-bold">لغو</button>
                    </form>
                  ) : null}
                  {confirmDelete === member.id ? <p className="mt-2 rounded-lg bg-danger/10 p-2 text-xs text-danger">با تأیید، برنامه مصرف این همراه هم پاک می‌شود. <button type="button" onClick={() => { removeMember(member.id); setConfirmDelete(null); }} className="font-bold underline">حذف همراه</button></p> : null}
                  {isOpen ? (
                    <div className="mt-3 border-t border-line pt-3">
                      {memberItems.length ? <div className="space-y-2">
                        {memberItems.map(({ id, item, schedule }) => item ? (
                          <div key={id} className="flex items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2">
                            <div className="min-w-0"><p className="truncate text-sm font-bold">{item.name}</p><p className="text-xs leading-5 text-muted">{describeSchedule(schedule, item.portion!.label)}</p></div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button type="button" onClick={() => { setSelectedItem(id); setEditingSchedule({ memberId: member.id, itemId: id }); }} className="min-h-10 px-2 text-xs font-bold text-primary">ویرایش</button>
                              <button type="button" onClick={() => setFamilySchedule(member.id, id, null)} className="min-h-10 px-2 text-xs font-bold text-danger">حذف</button>
                            </div>
                          </div>
                        ) : null)}
                      </div> : <p className="text-sm text-muted">برای این همراه هنوز برنامه مصرفی ثبت نشده است.</p>}
                      {availableItems.length ? (
                        <div className="mt-3">
                          <label className="mb-1 block text-sm text-muted" htmlFor={`family-item-${member.id}`}>افزودن قلم به برنامه</label>
                          <select id={`family-item-${member.id}`} className={inputClass} value={selectedItem} onChange={(event) => { setSelectedItem(event.target.value); setEditingSchedule(null); }}>
                            <option value="">انتخاب قلم</option>
                            {availableItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </select>
                        </div>
                      ) : null}
                      {selectedItem && today && availableItems.some((item) => item.id === selectedItem) && (!editingSchedule || editingSchedule.memberId === member.id) ? (
                        <ScheduleFields key={`${member.id}-${selectedItem}-${editingSchedule ? "edit" : "new"}`} today={today} portionLabel={items.find((item) => item.id === selectedItem)?.portion?.label ?? "واحد مصرف"} initial={editingSchedule ? member.schedules[selectedItem] : undefined} onCancel={() => { setSelectedItem(""); setEditingSchedule(null); }} onSave={(schedule) => { setFamilySchedule(member.id, selectedItem, schedule); setSelectedItem(""); setEditingSchedule(null); }} />
                      ) : null}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-title font-bold">نیاز کل خانه تا پایان ماه</h2>
        <p className="mt-1 text-sm text-muted">برنامه جاری خانه و برنامه همراهان با هم جمع شده و از موجودی مشترک کم می‌شود.</p>
        {today ? totals.length ? (
          <div className="mt-3 space-y-3">
            {totals.map(({ item, amount, stock, shortage }) => (
              <div key={item.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-2"><span className="font-bold">{item.name}</span><span className="text-sm font-bold tabular-nums">{formatDecimal(amount, 2)} {item.unit}</span></div>
                <div className="mt-1 flex flex-wrap justify-between gap-1 text-xs text-muted"><span>موجودی فعلی: {formatDecimal(stock, 2)} {item.unit}</span><span className={shortage > 0 ? "font-bold text-danger" : "text-primary"}>{shortage > 0 ? `کسری ${formatDecimal(shortage, 2)} ${item.unit}` : "موجودی کافی است"}</span></div>
              </div>
            ))}
            <p className="text-sm font-bold">{shortageCount ? `${formatNumber(shortageCount)} قلم کسری دارد.` : "برای نیاز ثبت‌شده، موجودی کافی است."}</p>
            <button type="button" onClick={onOpenBasket} className="min-h-11 w-full rounded-xl border border-line px-4 text-sm font-bold text-primary">مشاهده سبد خرید</button>
          </div>
        ) : <p className="mt-3 text-sm text-muted">با ثبت برنامه مصرف همراهان، نیاز ماهانه و کسری موجودی اینجا نمایش داده می‌شود.</p> : <div className="mt-3 h-24 animate-pulse rounded-xl bg-bg" />}
      </Card>
    </div>
  );
}
