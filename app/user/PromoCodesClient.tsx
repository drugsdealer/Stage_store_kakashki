"use client";

import React from "react";

type ActiveCode = {
  id: number;
  code: string;
  description?: string | null;
  discountType: "PERCENT" | "AMOUNT";
  percentOff?: number | null;
  amountOff?: number | null;
  minSubtotal?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
};

type OwnedTicket = {
  code: string;
  description?: string | null;
  type?: "PERCENT" | "AMOUNT";
  value?: number | null; // percentOff or amountOff
  startsAt?: string | null;
  endsAt?: string | null;
  claimedAt: string; // ISO
  usedAt?: string | null; // ISO
};

function fmtDate(s?: string | null) {
  if (!s) return "без срока";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString();
}

function classNames(...cn: (string | false | null | undefined)[]) {
  return cn.filter(Boolean).join(" ");
}

function Ticket({
  ticket,
  onUse,
}: {
  ticket: OwnedTicket;
  onUse?: (code: string) => void;
}) {
  const active = !ticket.usedAt;
  const label =
    ticket.type === "PERCENT" && ticket.value != null
      ? `−${ticket.value}%`
      : ticket.type === "AMOUNT" && ticket.value != null
      ? `−${ticket.value}₽`
      : "PROMO";

  return (
    <div
      className={classNames(
        "relative rounded-2xl border border-black/10 bg-white p-4 pr-8 shadow-sm transition",
        active ? "hover:shadow-md" : "opacity-70 grayscale"
      )}
    >
      {/* Перфорация (дырочки) */}
      <span
        aria-hidden
        className="absolute -left-3 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-gray-100 border border-zinc-200"
      />
      <span
        aria-hidden
        className="absolute -right-3 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-gray-100 border border-zinc-200"
      />

      {/* «Оторванный край» у использованных */}
      {!active && (
        <span
          aria-hidden
          className="absolute right-0 top-0 h-full w-10 bg-gray-100"
          style={{
            clipPath:
              "polygon(100% 0, 0 8%, 100% 16%, 0 24%, 100% 32%, 0 40%, 100% 48%, 0 56%, 100% 64%, 0 72%, 100% 80%, 0 88%, 100% 100%)",
          }}
        />
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-gray-500 mb-1">Промокод</div>
          <div className="text-2xl sm:text-3xl font-extrabold tracking-widest break-all">
            {ticket.code}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1">
              <span className="font-semibold text-black">{label}</span>
              {ticket.description ? (
                <span className="text-gray-500">· {ticket.description}</span>
              ) : null}
            </span>
            <span>с {fmtDate(ticket.startsAt)}</span>
            <span>до {fmtDate(ticket.endsAt)}</span>
          </div>
          {!active && ticket.usedAt && (
            <div className="mt-2 text-xs text-rose-600 font-semibold">
              Использован: {fmtDate(ticket.usedAt)}
            </div>
          )}
        </div>

        {active && onUse && (
          <button
            onClick={() => onUse(ticket.code)}
            className="shrink-0 rounded-xl bg-black text-white px-4 py-2 text-sm font-semibold hover:opacity-90"
          >
            Применить
          </button>
        )}
      </div>
    </div>
  );
}

export default function PromoCodesClient({
  userName,
  active,
  my,
}: {
  userName?: string;
  active: ActiveCode[];
  my: { code: string; usedAt: string }[];
}) {
  const [input, setInput] = React.useState("");
  const [info, setInfo] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  // локальное хранилище «мои промокоды» (до использования)
  const storageKey = React.useMemo(
    () => `promo:tickets:${userName || "anon"}`,
    [userName]
  );
  const [owned, setOwned] = React.useState<OwnedTicket[]>([]);
  const [usedLocal, setUsedLocal] = React.useState<{ code: string; usedAt: string }[]>(my);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setOwned(JSON.parse(raw));
    } catch {}
  }, [storageKey]);

  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(owned));
    } catch {}
  }, [owned, storageKey]);

  function mergeFromValidation(code: string, payload: any) {
    // ожидаем data.code = { type: 'percent'|'amount', value: number }, data.startsAt/endsAt
    const exists = owned.some((t) => t.code.toUpperCase() === code.toUpperCase());
    if (exists) return;
    const type = payload?.code?.type === "percent" ? "PERCENT" : payload?.code?.type === "amount" ? "AMOUNT" : undefined;
    const value = typeof payload?.code?.value === "number" ? payload.code.value : undefined;
    const startsAt = payload?.startsAt ?? payload?.code?.startsAt ?? null;
    const endsAt = payload?.endsAt ?? payload?.code?.endsAt ?? null;
    const description = payload?.description ?? null;
    const t: OwnedTicket = {
      code,
      type,
      value,
      startsAt: startsAt ?? null,
      endsAt: endsAt ?? null,
      description: description ?? null,
      claimedAt: new Date().toISOString(),
    };
    setOwned((prev) => [t, ...prev]);
  }

  async function validate(subtotal?: number) {
    setLoading(true);
    setInfo(null);
    setErr(null);
    try {
      const res = await fetch("/api/promocodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: input.trim(), subtotal }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErr(data?.error || "Неверный промокод");
      } else {
        const human =
          data.code.type === "percent"
            ? `${data.code.value}%`
            : `${data.code.value}₽`;
        setInfo(
          `Код принят: −${human}${
            data.newTotal ? `, итого: ${data.newTotal}₽` : ""
          }`
        );
        mergeFromValidation(input.trim(), data);
      }
    } catch {
      setErr("Ошибка сети");
    } finally {
      setLoading(false);
    }
  }

  async function redeem(codeArg?: string) {
    const code = (codeArg || input).trim();
    if (!code) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/promocodes/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErr(data?.error || "Не удалось активировать");
      } else {
        // пометим как использованный в локальном списке
        const usedAt = new Date().toISOString();
        setOwned((prev) =>
          prev.map((t) => (t.code.toUpperCase() === code.toUpperCase() ? { ...t, usedAt } : t))
        );
        setUsedLocal((prev) => [{ code, usedAt }, ...prev]);
        setInfo("Промокод активирован!");
      }
    } catch {
      setErr("Ошибка сети");
    } finally {
      setLoading(false);
    }
  }

  const onPick = (code: string) => {
    setInput(code);
    setInfo(null);
    setErr(null);
  };

  // Секции
  const activeOwned = owned.filter((t) => !t.usedAt);
  const usedAll = usedLocal.slice().sort((a, b) => +new Date(b.usedAt) - +new Date(a.usedAt));

  return (
    <div className="mt-6 grid grid-cols-1 gap-6">
      {/* Ввод кода */}
      <div className="rounded-2xl border border-black/10 bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-lg font-bold">Добавить промокод</div>
            {userName ? (
              <div className="text-xs text-gray-500">
                Пользователь: <span className="font-semibold">{userName}</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Например, WELCOME10"
            className="flex-1 rounded-xl border border-black/10 px-3 py-2 outline-none focus:ring-2 focus:ring-black/10"
          />
          <div className="flex gap-2">
            <button
              onClick={() => validate()}
              disabled={loading || !input.trim()}
              className="px-4 py-2 rounded-xl border border-black/10 hover:bg-black hover:text-white transition"
            >
              Проверить
            </button>
            <button
              onClick={() => redeem()}
              disabled={loading || !input.trim()}
              className="px-4 py-2 rounded-xl bg-black text-white hover:opacity-90 transition"
            >
              Применить
            </button>
          </div>
        </div>

        {info && <div className="mt-3 text-sm text-green-600">{info}</div>}
        {err && <div className="mt-3 text-sm text-red-600">{err}</div>}
      </div>

      {/* Мои промокоды (активные билеты) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="text-lg font-bold">Мои промокоды</div>
          {activeOwned.length > 0 && (
            <div className="text-xs text-gray-500">активных: {activeOwned.length}</div>
          )}
        </div>
        {activeOwned.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-6 text-center text-gray-500">
            Добавьте промокод — он появится здесь красивым «билетом».
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeOwned.map((t) => (
              <Ticket key={t.code} ticket={t} onUse={redeem} />
            ))}
          </div>
        )}
      </div>

      {/* Использованные — как «билеты» с оторванным краем */}
      <div>
        <div className="text-lg font-bold mb-3">Использованные</div>
        {usedAll.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-6 text-center text-gray-500">
            Здесь появятся использованные промокоды.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {usedAll.map((m) => (
              <Ticket
                key={`${m.code}-${m.usedAt}`}
                ticket={{ code: m.code, claimedAt: m.usedAt, usedAt: m.usedAt }}
              />
            ))}
          </div>
        )}
      </div>

      {/* (необязательно) Доступные промо от системы — можно скрыть, если не нужно */}
      {false && (
        <div>
          <div className="text-lg font-bold mb-3">Рекомендованные промо</div>
          {active.length === 0 ? (
            <div className="rounded-2xl border border-black/10 bg-white p-6 text-center text-gray-500">
              Пока нет активных промокодов
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {active.map((p) => {
                const label =
                  p.discountType === "PERCENT" && p.percentOff != null
                    ? `−${p.percentOff}%`
                    : p.discountType === "AMOUNT" && p.amountOff != null
                    ? `−${p.amountOff}₽`
                    : "Промо";
                return (
                  <button
                    key={p.id}
                    onClick={() => onPick(p.code)}
                    className="group rounded-2xl border border-black/10 bg-white p-4 text-left shadow-sm hover:shadow-md hover:-translate-y-0.5 transition"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-2xl font-extrabold">{label}</div>
                      <span className="px-2 py-1 rounded-full text-[10px] font-semibold bg-black text-white">
                        {p.code}
                      </span>
                    </div>
                    {p.description && (
                      <div className="text-sm text-gray-600 mt-2">{p.description}</div>
                    )}
                    {p.minSubtotal ? (
                      <div className="text-xs text-gray-400 mt-1">от {p.minSubtotal}₽</div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}