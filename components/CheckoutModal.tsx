"use client";

import { useRouter } from "next/navigation";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { YMaps, Map as YMap, Placemark } from "@pbe/react-yandex-maps";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle, XCircle, User, ClipboardCheck, CreditCard, Smile, ShoppingCart } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useUser } from "@/user/UserContext";
import { useDiscount } from "@/context/DiscountContext";

const steps = ["ФИО", "Подтверждение", "Оплата", "Ответ"];

export default function CheckoutModal({ visible, onClose }: { visible: boolean, onClose: () => void }) {
  const [step, setStep] = useState(0);
  const showModal = visible;
  const router = useRouter();
  const [error, setError] = useState(false);

  // ——— Checkout helpers ———
  type CheckoutItem = {
    productItemId?: number | null;
    productId?: number | null;
    quantity: number;
    price?: number;
  };

  const [paying, setPaying] = useState(false);

  
  const cartCtx: any = useCart();
  const { discount } = useDiscount();
  const cartItems = cartCtx?.cartItems ?? [];
  const { user, login, logout } = useUser();

  const isSaved = (it: any) =>
    Boolean(it?.saved === true || it?.isSaved === true || it?.deferred === true || it?.status === 'saved');

  const activeCartItems = useMemo(() => (cartItems as any[]).filter((i) => !isSaved(i)), [cartItems]);
  // Учитываем скидки при расчёте цены позиции
  const num = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const getUnitPrice = (it: any) => {
    const q = num(it?.quantity) || 1;

    const n = (v: any) => {
      const numVal = Number(v);
      return Number.isFinite(numVal) ? numVal : NaN;
    };

    // Попытка взять финальную цену
    const final = n(it?.finalPrice ?? it?.priceAfterDiscount ?? it?.discountPrice ?? it?.salePrice);
    if (Number.isFinite(final)) return final;

    // Попытка рассчитать вручную из оригинальной цены и процента скидки
    const orig = n(it?.origPrice ?? it?.originalPrice ?? it?.basePrice ?? it?.oldPrice);
    const perc = n(it?.discountPercent ?? it?.discount);
    if (Number.isFinite(orig) && Number.isFinite(perc) && perc > 0) {
      return Math.round((orig * (100 - perc)) / 100);
    }

    // Попытка взять обычную цену
    const rawPrice = n(it?.price);
    if (Number.isFinite(rawPrice)) return rawPrice;

    // Последний fallback — оригинальная цена
    if (Number.isFinite(orig)) return orig;

    return 0;
  };
  const activeCount = useMemo(() => activeCartItems.length, [activeCartItems]);
  const activeTotal = useMemo(
    () => activeCartItems.reduce((sum: number, it: any) => {
      const q = num(it?.quantity) || 1;
      const unit = getUnitPrice(it);
      return sum + unit * q;
    }, 0),
    [activeCartItems]
  );
  const discountedTotal = useMemo(() => {
    const subtotal = activeTotal;
    const discounted = discount > 0 ? subtotal * (1 - discount) : subtotal;
    return Math.max(0, +discounted.toFixed(2));
  }, [activeTotal, discount]);

  /**
   * Строим позиции из корзины (без сетевых запросов).
   * Собирает productItemId и productId, даже если вариант отсутствует.
   */
  const buildCheckoutItemsSync = (): (CheckoutItem & { _raw?: any })[] => {
    const result: (CheckoutItem & { _raw?: any })[] = [];
    for (const it of activeCartItems as any[]) {
      const rawId =
        (it as any)?.productItemId ??
        (it as any)?.variantId ??
        (it as any)?.itemId ??
        (it as any)?.skuId ??
        null;

      const rawProductId =
        (it as any)?.productId ??
        (it as any)?.product?.id ??
        (it as any)?.id ??
        (it as any)?.product?.productId ??
        null;

      const qty = Number((it as any)?.quantity ?? 1);
      const price = Number((it as any)?.price);

      const productItemIdNum = rawId != null ? Number(rawId) : NaN;
      const productIdNum = rawProductId != null ? Number(rawProductId) : NaN;

      result.push({
        productItemId: Number.isFinite(productItemIdNum) ? productItemIdNum : null,
        productId: Number.isFinite(productIdNum) ? productIdNum : null,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        price: Number.isFinite(price) ? price : undefined,
        _raw: it,
      });
    }
    return result;
  };

  /**
   * Если у позиций нет productItemId, пытаемся вычислить его по productId + size через /api/products/[id].
   * На сервере обычно лежит разрез: Product -> ProductItem(sizeLabel).
   * Функция стала более «толстой»: она понимает разные варианты схемы ответа
   * и пытается найти id варианта даже при отличающихся названиях полей.
   */
  const resolveMissingProductItemIds = async (items: (CheckoutItem & { _raw?: any })[]) => {
    const toNum = (v: any) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : NaN;
    };

    const norm = (s: string) => s.trim().toLowerCase();

    const toResolve = items.filter(
      (i) => !(typeof i.productItemId === 'number' && Number.isFinite(i.productItemId))
    );
    if (!toResolve.length) return items;

    // Группируем по productId, чтобы не дергать один и тот же продукт много раз
    const groups = new Map<number, { idx: number; item: CheckoutItem & { _raw?: any } }[]>();

    for (let idx = 0; idx < items.length; idx++) {
      const i = items[idx];
      if (typeof i.productItemId === 'number' && Number.isFinite(i.productItemId)) continue;

      const raw = i._raw || {};
      const productId = toNum(
        (raw as any)?.productId ??
          (raw as any)?.product?.id ??
          (raw as any)?.id ??
          (raw as any)?.product?.productId ??
          i.productId ??
          NaN
      );

      if (!Number.isFinite(productId)) continue;

      // Сохраняем productId в сам элемент, чтобы fallback мог уйти с ним
      i.productId = productId;

      const arr = groups.get(productId) || [];
      arr.push({ idx, item: i });
      groups.set(productId, arr);
    }

    // тянем продукты и ищем нужные размеры
    for (const [productId, list] of Array.from(groups.entries())) {
      try {
        const res = await fetch(`/api/products/${productId}`, { cache: 'no-store', credentials: 'include' });
        if (!res.ok) throw new Error(`GET /api/products/${productId} -> ${res.status}`);
        const data = await res.json().catch(() => ({} as any));

        // Поддерживаем несколько возможных полей с вариантами
        let variants: any[] = [];
        const pushAll = (arr: any) => {
          if (Array.isArray(arr)) variants.push(...arr);
        };
        pushAll(data?.product?.items);
        pushAll(data?.product?.productItems);
        pushAll(data?.items);
        pushAll(data?.productItems);
        pushAll(data?.product?.variants);

        // На всякий случай фильтруем от пустых
        variants = variants.filter(Boolean);

        if (!variants.length) {
          console.warn('[checkout] product has no variants', { productId, data });
          continue;
        }

        for (const { idx, item } of list) {
          const raw = item._raw || {};
          const sizeLabelRaw =
            (raw as any)?.sizeLabel ??
            (raw as any)?.size ??
            (raw as any)?.selectedSize ??
            (raw as any)?.variant?.size ??
            null;

          const want = sizeLabelRaw ? norm(String(sizeLabelRaw)) : '';
          const wantDigits = want.replace(/\D/g, '');

          const getLabel = (v: any): string => {
            const cand =
              v?.sizeLabel ??
              v?.label ??
              v?.name ??
              v?.size?.label ??
              v?.sizeCl?.label ??
              '';
            return norm(String(cand));
          };

          let match: any = null;
          if (want) {
            match = variants.find((v) => {
              const lbl = getLabel(v);
              if (!lbl) return false;
              if (lbl === want) return true;
              // Без пробелов
              if (lbl.replace(/\s+/g, '') === want.replace(/\s+/g, '')) return true;
              // Только цифры
              const lblDigits = lbl.replace(/\D/g, '');
              if (wantDigits && lblDigits && lblDigits === wantDigits) return true;
              return false;
            });
          }

          // запасной вариант — берём первый
          if (!match && variants.length > 0) {
            match = variants[0];
          }

          // Вынимаем id из разных возможных полей
          let resolvedId = toNum(
            match?.id ??
              match?.productItemId ??
              match?.itemId ??
              match?.variantId ??
              match?.product_item_id ??
              match?.productitemid
          );

          // Ещё одна попытка — найти любое поле, оканчивающееся на `id`
          if (!Number.isFinite(resolvedId) && match && typeof match === 'object') {
            for (const k of Object.keys(match)) {
              if (/id$/i.test(k)) {
                const n = toNum((match as any)[k]);
                if (Number.isFinite(n)) {
                  resolvedId = n;
                  break;
                }
              }
            }
          }

          if (Number.isFinite(resolvedId)) {
            items[idx].productItemId = resolvedId;
          } else {
            console.warn('[checkout] could not resolve variant id', { productId, match, raw });
          }
        }
      } catch (e) {
        console.warn('[checkout] resolveMissingProductItemIds failed for product', productId, e);
      }
    }
    return items;
  };

  const handlePay = async (method: 'sbp' | 'card') => {
    if (paying) return;
    setPaying(true);
    try {
      // 1) Собираем и доопределяем позиции
      let items = buildCheckoutItemsSync();
      items = await resolveMissingProductItemIds(items);

      // 2) Отбрасываем то, что так и не удалось доопределить
      const ready = items.filter(
        (i) =>
          (typeof i.productItemId === 'number' && Number.isFinite(i.productItemId)) ||
          (typeof i.productId === 'number' && Number.isFinite(i.productId))
      );
      if (!ready.length) {
        console.error('[checkout] nothing to send, unresolved items', { cartItems, items });
        setError(true);
        alert('Некорректные товары в корзине');
        return;
      }

      // 3) Формируем полезную нагрузку
      const payload = {
        items: ready.map((it: any) => {
          const { productItemId, productId, quantity, _raw } = it || {};
          const raw: any = _raw || {};
          const base: any = { quantity };
          // Используем getUnitPrice для цены
          base.price = getUnitPrice(raw);
          if (typeof productItemId === 'number' && Number.isFinite(productItemId)) {
            base.productItemId = productItemId;
          } else if (typeof productId === 'number' && Number.isFinite(productId)) {
            base.productId = productId;
          }
          const orig = Number(raw?.origPrice);
          const disc = Number(raw?.discountPercent ?? raw?.discount);
          if (Number.isFinite(orig)) base.origPrice = orig;
          if (Number.isFinite(disc)) base.discountPercent = disc;
          if (typeof raw?.name === 'string') base.name = raw.name;
          if (typeof raw?.brandLogo === 'string') base.brandLogo = raw.brandLogo;
          return base;
        }),
        address: address || '',
        phone: phone || '',
        fullName: fio || '',
        email: email || '',
        method,
      };

      // 4) Делаем запрос
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.error('[checkout] failed:', res.status, text);
        setError(true);
        alert('Ошибка создания заказа: ' + res.status);
        return;
      }

      // 5) Разбираем ответ
      const data = await res.json().catch(() => ({} as any));
      const orderId = data?.orderId ?? data?.id;
      const token = data?.token;

      try { localStorage.removeItem('checkoutState'); } catch {}

      if (orderId) {
        try {
          document.cookie = `last_order_id=${orderId}; Max-Age=900; Path=/`;
          localStorage.setItem('pendingPurchasedScope', 'active-only');
        } catch {}
        router.push(`/mock-bank?orderId=${orderId}`);
        return;
      }
      if (token) {
        try { localStorage.setItem('pendingPurchasedScope', 'active-only'); } catch {}
        router.push(`/mock-bank?token=${encodeURIComponent(token)}`);
        return;
      }

      alert('Не удалось получить номер заказа. Попробуйте ещё раз.');
    } catch (e) {
      console.error('[checkout] exception:', e);
      setError(true);
      alert('Не удалось оформить заказ. Попробуйте еще раз.');
    } finally {
      setPaying(false);
    }
  };

  useEffect(() => {
    const queryStatus = new URLSearchParams(window.location.search).get("status");
    if (queryStatus === "success") {
      setStep(3); // Перейти на шаг "Ответ"
      try {
        if (cartCtx?.clearActive) cartCtx.clearActive();
        else if (cartCtx?.removePurchased) cartCtx.removePurchased();
        else if (cartCtx?.setCartItems) {
          const onlySaved = (cartItems as any[]).filter((i: any) => isSaved(i));
          cartCtx.setCartItems(onlySaved);
        }
        localStorage.removeItem('pendingPurchasedScope');
      } catch {}
    } else if (queryStatus === "failed") {
      setError(true); // Показать ошибку
      setStep(3);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Address states
  const [address, setAddress] = useState(() => localStorage.getItem("address") || "");
  const [addressError, setAddressError] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [coordinates, setCoordinates] = useState<[number, number] | null>(null);
  const [detectedCity, setDetectedCity] = useState("");
  const [isGeocoding, setIsGeocoding] = useState(false);

  // new states for city and modals
  const [city, setCity] = useState("");
  const [showMoscowInfo, setShowMoscowInfo] = useState(false);
  const [showRussiaInfo, setShowRussiaInfo] = useState(false);

  const [showDetails, setShowDetails] = useState(false);

  const [orderId, setOrderId] = useState(() => {
    const saved = localStorage.getItem("orderId");
    if (saved) return saved;
    const generated = `#${Math.floor(100000 + Math.random() * 900000)}`;
    localStorage.setItem("orderId", generated);
    return generated;
  });
  const [fio, setFio] = useState(() => localStorage.getItem("fio") || "");
  const [email, setEmail] = useState(() => localStorage.getItem("email") || "");
  const [phone, setPhone] = useState(() => localStorage.getItem("phone") || "");
  const [agree, setAgree] = useState(false);

  // Восстановление состояния из localStorage при монтировании
  useEffect(() => {
    const saved = localStorage.getItem("checkoutState");
    if (saved) {
      const parsed = JSON.parse(saved);
      setStep(parsed.step ?? 0);
      setFio(parsed.fio ?? "");
      setEmail(parsed.email ?? "");
      setPhone(parsed.phone ?? "");
      setAgree(parsed.agree ?? false);
      setOrderId(parsed.orderId ?? `#${Math.floor(100000 + Math.random() * 900000)}`);
    }
  }, []);
  useEffect(() => {
    if (user && !user.isGuest) {
      setFio(user.name ?? "");
      setEmail(user.email ?? "");
      setPhone(user.phone ?? "");
    }
  }, [user]);
  useEffect(() => {
    localStorage.setItem("fio", fio);
  }, [fio]);

  useEffect(() => {
    localStorage.setItem("email", email);
  }, [email]);

  useEffect(() => {
    localStorage.setItem("phone", phone);
  }, [phone]);

  useEffect(() => {
    localStorage.setItem("address", address);
  }, [address]);

  // Сохранение состояния в localStorage при изменении ключевых полей
  useEffect(() => {
    const state = {
      step,
      fio,
      email,
      phone,
      agree,
      orderId
    };
    localStorage.setItem("checkoutState", JSON.stringify(state));
    localStorage.setItem("orderId", orderId);
  }, [step, fio, email, phone, agree, orderId]);
  const [fioError, setFioError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [showDomains, setShowDomains] = useState(false);
  const [agreeError, setAgreeError] = useState(false);

  const emailDomains = useMemo(() => ["gmail.com", "yahoo.com", "outlook.com", "mail.ru", "icloud.com", "yandex.ru"], []);

  const fioExamples = ["Иванов Иван Иванович", "Сергеев Сергей Сергеевич", "Петров Пётр Петрович"];
  const [fioPlaceholder, setFioPlaceholder] = useState("");
  const fioIndex = useRef(0);
  const charIndex = useRef(0);
  const direction = useRef<"forward" | "backward">("forward");
  

  useEffect(() => {
    const interval = setInterval(() => {
      const current = fioExamples[fioIndex.current];
      if (direction.current === "forward") {
        setFioPlaceholder(current.slice(0, charIndex.current + 1));
        charIndex.current++;
        if (charIndex.current > current.length) {
          direction.current = "backward";
          setTimeout(() => {}, 1000);
        }
      } else {
        setFioPlaceholder(current.slice(0, charIndex.current - 1));
        charIndex.current--;
        if (charIndex.current <= 0) {
          direction.current = "forward";
          fioIndex.current = (fioIndex.current + 1) % fioExamples.length;
        }
      }
    }, 150);
    return () => clearInterval(interval);
  }, []);

  const geocodeAddress = useCallback(async (addr: string) => {
  if (!addr.trim()) return "";
  setIsGeocoding(true);
  try {
    const response = await fetch(
      `https://geocode-maps.yandex.ru/1.x/?apikey=6ff09043-a633-4dfc-aee3-96794db4de23&format=json&geocode=${encodeURIComponent(addr)}`
    );
    const data = await response.json();
    const found = data?.response?.GeoObjectCollection?.featureMember?.[0];
    if (found) {
      const components = found.GeoObject.metaDataProperty?.GeocoderMetaData?.Address?.Components || [];
      const cityComponent = components.find((c: any) => c.kind === "locality" || c.kind === "province");
      if (cityComponent) {
        setDetectedCity(cityComponent.name);
        return cityComponent.name;
      }
    }
  } catch (error) {
    console.error("Ошибка геокодирования:", error);
  } finally {
    setIsGeocoding(false);
  }
  return "";
}, []);

  // Функция для обработки клика по карте
  const handleMapClick = async (e: any) => {
    const coords = e.get("coords");
    setCoordinates(coords);
    try {
      const response = await fetch(
        `https://geocode-maps.yandex.ru/1.x/?apikey=6ff09043-a633-4dfc-aee3-96794db4de23&format=json&geocode=${coords[1]},${coords[0]}`
      );
      const data = await response.json();
      const found = data?.response?.GeoObjectCollection?.featureMember?.[0];
      if (found) {
        const fullAddress = found.GeoObject.name;
        setAddress(fullAddress);
      }
    } catch (error) {
      console.error("Ошибка геокодирования:", error);
    }
  };

  const goNext = async () => {
    if (step === 0 && address.trim().length < 5) {
      setAddressError(true);
      return;
    } else {
      setAddressError(false);
    }
    if (step === 0) {
      const words = fio.trim().split(" ");
      if (words.length < 3) {
        setFioError(true);
        return;
      }
      setFioError(false);

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        setEmailError(true);
        return;
      }
      setEmailError(false);

      if (!/^\+7\s\d{3}\s\d{3}-\d{2}-\d{2}$/.test(phone)) {
        setPhoneError(true);
        return;
      }
      setPhoneError(false);

      if (!agree) {
        setAgreeError(true);
        return;
      }
      setAgreeError(false);
      // Если пользователь не вошел, создаём гостевой профиль
      if (!user) {
        login({
          name: fio,
          email: email,
          phone: phone,
          isGuest: true
        });
      }
    }
    if (step < 3) setStep(step + 1);
    // Переход на mock-bank выполняется только после успешного создания заказа в handlePay()
  };

  const goBack = () => {
    if (step > 0) setStep(step - 1);
  };

  const renderStepContent = () => {
    if (showMap) return null;
    switch (step) {
      case 0:
        return (
          <motion.div
            key="step0"
            initial={{ x: 100, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -100, opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-4"
          >
            <h3 className="text-xl font-bold">Давайте познакомимся</h3>
            {(user && !user.isGuest && fio === user.name && email === user.email && phone === user.phone) && (
              <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                <CheckCircle size={18} />
                <span>Ваши данные вставлены из профиля</span>
              </div>
            )}
            <label htmlFor="address" className="block text-sm font-medium text-gray-700 mb-1">Адрес доставки</label>
            <div className="relative w-full">
              <input
                id="address"
                type="text"
                placeholder="Вы можете ввести адрес вручную или воспользоваться картой ---&gt;"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={`w-full p-2 border rounded placeholder-gray-400 ${addressError ? 'border-red-500' : ''}`}
              />
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.4, ease: "easeInOut" }}
                className="mt-3 px-6 py-4 border border-red-400 bg-red-100/70 text-red-900 rounded-2xl shadow-md flex items-center justify-between relative overflow-hidden"
              >
                <div className="flex items-center gap-3 text-sm font-medium">
                  <span className="text-lg">🚚</span>
                  <span>Условия доставки по Москве и РФ.</span>
                </div>
                <button
                  onClick={() => setShowRussiaInfo(true)}
                  className="ml-4 relative text-sm font-semibold text-black hover:text-black transition group"
                >
                  Подробнее
                  <motion.span
                    layoutId="underline"
                    className="block h-0.5 bg-black absolute left-0 bottom-0 w-0 group-hover:w-full transition-all duration-300"
                  />
                </button>
                <motion.div
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  transition={{ duration: 1.2, ease: "easeInOut" }}
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none"
                />
              </motion.div>
              <span
                onClick={() => setShowMap(true)}
                className="absolute right-3 top-2 cursor-pointer text-xl"
                title="Открыть карту"
              >
                🗺️
              </span>
            </div>
            {addressError && (
              <p className="text-sm text-red-500 mt-1">Введите корректный адрес</p>
            )}
            {user && !user.isGuest && (
              <div className="text-xs text-green-600 font-medium mb-1">
                ✅ Данные подставлены из профиля
              </div>
            )}
            <input
              type="text"
              placeholder={fioPlaceholder}
              value={fio}
              onChange={(e) => setFio(e.target.value)}
              className={`w-full p-2 border rounded placeholder-gray-400 ${fioError ? 'border-red-500' : ''}`}
            />
            {fioError && (
              <p className="text-sm text-red-500 mt-1">Пожалуйста, введите полное ФИО</p>
            )}
            <div className="relative w-full">
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (e.target.value.includes("@")) {
                    setShowDomains(true);
                  } else {
                    setShowDomains(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && showDomains) {
                    const [name, partial] = email.split("@");
                    const filtered = emailDomains.filter((domain) => domain.startsWith(partial));
                    if (filtered.length > 0) {
                      setEmail(`${name}@${filtered[0]}`);
                      setShowDomains(false);
                    }
                  }
                }}
                onBlur={() => setTimeout(() => setShowDomains(false), 200)}
                className={`w-full p-2 border rounded pr-8 ${emailError ? 'border-red-500' : ''}`}
              />
              <div className="absolute right-2 top-2.5 text-gray-400 cursor-pointer group z-10">
                <span className="peer">ℹ️</span>
                <div className="absolute right-0 bottom-full mb-2 w-60 text-xs bg-gray-700 text-white p-2 rounded shadow-lg opacity-0 peer-hover:opacity-100 transition-opacity duration-300 z-50 text-left pointer-events-none">
                  На данный электронный адрес будет выслано письмо о заказе и его содержимом.
                </div>
              </div>
              {showDomains && (
                <ul className="absolute z-40 mt-1 w-full bg-white border border-gray-300 rounded shadow text-sm max-h-40 overflow-y-auto">
                  {(() => {
                    const [name, partial] = email.split("@");
                    const filtered = emailDomains.filter((domain) => domain.startsWith(partial));
                    return filtered.map((domain) => (
                      <li
                        key={domain}
                        className="px-3 py-1 hover:bg-gray-100 cursor-pointer"
                        onClick={() => {
                          setEmail(`${name}@${domain}`);
                          setShowDomains(false);
                        }}
                      >
                        {name}@{domain}
                      </li>
                    ));
                  })()}
                </ul>
              )}
              {emailError && (
                <p className="text-sm text-red-500 mt-1">Введите корректный электронный адрес</p>
              )}
            </div>
            <div className="relative w-full">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-lg">🇷🇺</div>
              <input
                type="tel"
                placeholder="+7 123 456-78-90"
                value={phone}
                onChange={(e) => {
                  let digits = e.target.value.replace(/\D/g, "");
                  if (digits.startsWith("8")) digits = "7" + digits.slice(1);
                  if (!digits.startsWith("7")) digits = "7" + digits;
                  let formatted = "+7";
                  if (digits.length > 1) formatted += " " + digits.slice(1, 4);
                  if (digits.length >= 4) formatted += " " + digits.slice(4, 7);
                  if (digits.length >= 7) formatted += "-" + digits.slice(7, 9);
                  if (digits.length >= 9) formatted += "-" + digits.slice(9, 11);
                  setPhone(formatted);
                }}
                className={`w-full pl-10 p-2 border rounded ${phoneError ? 'border-red-500' : ''}`}
              />
            </div>
            {phoneError && (
              <p className="text-sm text-red-500 mt-1">Введите корректный номер телефона</p>
            )}
            <div className="text-xs text-gray-600 mt-2">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  className="accent-black mt-0.5"
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                />
                <span>
                  Я согласен(а) с{" "}
                  <a
                    href="/privacy"
                    target="_blank"
                    className="text-black underline-offset-4 hover:underline transition-all duration-200"
                  >
                    обработкой персональных данных
                  </a>{" "}
                  и{" "}
                  <a
                    href="/offer"
                    target="_blank"
                    className="text-black underline-offset-4 hover:underline transition-all duration-200"
                  >
                    публичной офертой
                  </a>
                </span>
              </label>
              {agreeError && (
                <p className="text-sm text-red-500 mt-1">Пожалуйста, подтвердите согласие</p>
              )}
            </div>
            <button onClick={goNext} className="w-full py-2 bg-black text-white rounded">Продолжить</button>
          </motion.div>
        );
      case 1:
        return (
          <motion.div
            key="step1"
            initial={{ x: 100, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -100, opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-4"
          >
            <h3 className="text-xl font-bold">Проверьте заказ</h3>
            <div className="space-y-2">
              <p>Товаров к оплате: {activeCount}</p>
              <p>Сумма к оплате: {discountedTotal.toLocaleString()} ₽</p>
              {cartItems.length > activeCount && (
                <p className="text-xs text-gray-500">* Отложенные товары не включены в оплату</p>
              )}
              <div className="group inline-block">
                <button
                  onClick={() => setShowDetails(!showDetails)}
                  className="relative text-sm text-black transition"
                >
                  {showDetails ? "Скрыть товары" : "Показать товары"}
                  <span
                    className="absolute left-0 -bottom-0.5 h-0.5 w-full scale-x-0 bg-black transition-transform duration-300 origin-left group-hover:scale-x-100"
                  />
                </button>
              </div>
              <AnimatePresence initial={false}>
                {showDetails && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <ul className="border p-2 rounded max-h-40 overflow-y-auto text-sm space-y-1 mt-2">
                      {activeCartItems.map((item, idx) => (
                        <li key={idx} className="flex justify-between">
                          <span>{item.name} × {item.quantity ?? 1}</span>
                          {(() => {
                            const q = Number(item?.quantity ?? 1);
                            const unit = getUnitPrice(item);
                            // Цена с учётом глобальной скидки
                            const total = (unit * q) * (discount > 0 ? (1 - discount) : 1);
                            const orig = num((item as any)?.origPrice ?? (item as any)?.oldPrice ?? (item as any)?.basePrice ?? (item as any)?.originalPrice);
                            const perc = num((item as any)?.discountPercent ?? (item as any)?.discount);
                            const hadDisc = Number.isFinite(orig) && Number.isFinite(perc) && perc > 0 && Math.round((orig * (100 - perc)) / 100) !== unit;
                            const origTotal = hadDisc ? orig * q : 0;
                            return (
                              <span>
                                {hadDisc || discount > 0 ? (
                                  <span className="line-through text-gray-400 mr-2">
                                    {(discount > 0 ? (unit * q) : origTotal).toLocaleString()} ₽
                                  </span>
                                ) : null}
                                <span>{total.toLocaleString()} ₽</span>
                              </span>
                            );
                          })()}
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="flex justify-between">
              <button onClick={goBack} className="py-2 px-4 border rounded">Назад</button>
              <button onClick={goNext} className="py-2 px-4 bg-black text-white rounded">К оплате</button>
            </div>
          </motion.div>
        );
      case 2:
        return (
          <motion.div
            key="step2"
            initial={{ x: 100, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -100, opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-4"
          >
            <h3 className="text-xl font-bold mb-4">Каким способом вам удобнее оплатить?</h3>
            {activeCount === 0 && (
              <p className="text-sm text-red-600 -mt-2">В корзине нет активных товаров для оплаты. Отложенные позиции не оплачиваются.</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                onClick={() => handlePay('sbp')}
                disabled={paying || activeCount === 0}
                className={`flex items-center justify-center gap-2 py-3 px-4 rounded text-white transition ${paying ? 'opacity-60 cursor-not-allowed' : 'hover:opacity-90'} bg-[#14174d]`}
              >
                <img src="/img/сбп.png" alt="СБП" className="h-10 w-auto" />
                <span>{paying ? 'Обработка...' : 'Оплатить через СБП'}</span>
              </button>
              <button
                onClick={() => handlePay('card')}
                disabled={paying || activeCount === 0}
                className={`flex items-center justify-center gap-2 py-3 px-4 rounded border transition ${paying ? 'opacity-60 cursor-not-allowed' : 'hover:bg-black hover:text-white'} bg-white text-black`}
              >
                <span role="img" aria-label="card">💳</span>
                <span>{paying ? 'Обработка...' : 'Оплатить банковской картой'}</span>
              </button>
            </div>
            {error && <p className="text-red-600 text-sm mt-3">❌ Оплата не прошла, попробуйте ещё раз.</p>}
          </motion.div>
        );
      case 3:
        return (
          <motion.div
            key="step3"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="text-center space-y-4"
          >
            <CheckCircle className="w-12 h-12 text-green-600 mx-auto" />
            <h3 className="text-xl font-bold">Спасибо за заказ!</h3>
            <p className="text-gray-600">Мы свяжемся с вами в ближайшее время.</p>
            <button
              onClick={() => {
                onClose();
                localStorage.removeItem("checkoutState");
              }}
              className="mt-4 px-4 py-2 bg-black text-white rounded"
            >
              Закрыть
            </button>
          </motion.div>
        );
    }
  };


  return showModal ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className={`absolute left-50 -translate-x-1/2 top-12 text-center z-[60] max-w-xl w-full px-4 transition-all duration-300`}
        >
          <h2 className="text-3xl font-extrabold text-black tracking-wide drop-shadow-md text-center max-w-2xl mx-auto">
            {showMap ? "Выберите адрес" : "Оформление заказа"}
          </h2>
          <p className="text-base font-semibold text-gray-600 mt-1">
            {showMap
              ? address
                ? `Выбранный адрес: ${address}`
                : "Нажмите на карту, чтобы выбрать адрес"
              : `Ваш номер заказа: ${orderId}`}
          </p>
        </motion.div>
      <div className="bg-white rounded-xl shadow-xl flex w-full max-w-4xl overflow-hidden relative">
        {/* Кнопка закрытия */}
        <button
          onClick={onClose}
          className="absolute top-4 right-6 text-gray-500 hover:text-black text-3xl z-[70]"
          aria-label="Закрыть оформление"
        >
          ×
        </button>
        {/* Левая панель шагов */}
        <div className="w-1/3 bg-gray-50 p-6 flex flex-col items-start gap-6">
          {(() => {
            const stepIcons = [User, ClipboardCheck, CreditCard, Smile];
            return steps.map((label, index) => {
              const Icon = stepIcons[index];
              const isActive = index === step;
              const isPassed = index < step;
              return (
                <div key={index} className="flex items-center gap-3 relative w-full">
                  <div className={`relative`}>
                    <div className={`w-6 h-6 rounded-full transition-all duration-300 border-2 flex items-center justify-center ${
                      index <= step ? 'bg-green-500 border-green-500 text-white' : 'bg-white border-gray-300 text-gray-400'
                    }`}>
                      <Icon size={14} />
                    </div>
                    {/* connecting line */}
                    {index < steps.length - 1 && (
                      <div className="absolute left-1/2 -translate-x-1/2 top-6 w-1 h-10 bg-gray-300 overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{
                            y: step > index ? 0 : -40,
                            opacity: step > index ? 1 : 0
                          }}
                          transition={{ duration: 0.5 }}
                          className="absolute top-0 left-0 w-full h-full flex justify-center items-center"
                        >
                          <ShoppingCart size={70} className="text-green-500" />
                        </motion.div>
                      </div>
                    )}
                  </div>
                  <span className={`text-sm ${isActive ? 'font-bold text-black' : 'text-gray-500'}`}>{label}</span>
                </div>
              );
            });
          })()}
        </div>

        {/* Правая панель с анимацией */}
        <div className="flex-1 p-6 relative">
          <AnimatePresence mode="wait">
            {renderStepContent()}
          </AnimatePresence>
          <AnimatePresence>
            {showMap && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.3 }}
                className="fixed inset-0 z-50 bg-black bg-opacity-40 backdrop-blur-sm flex items-center justify-center p-4"
              >
                <div className="bg-white p-4 rounded-xl relative w-full max-w-2xl h-[500px]">
                  <button
                    onClick={() => setShowMap(false)}
                    className="absolute top-3 right-4 text-gray-500 hover:text-black text-2xl"
                  >
                    ×
                  </button>
                  <YMaps query={{ apikey: "6ff09043-a633-4dfc-aee3-96794db4de23" }}>
                    <YMap
                      defaultState={{ center: [55.751574, 37.573856], zoom: 9 }}
                      width="100%"
                      height="100%"
                      onClick={handleMapClick}
                    >
                      {coordinates && <Placemark geometry={coordinates} />}
                    </YMap>
                  </YMaps>
                  <button
                    className="mt-4 px-4 py-2 bg-black text-white rounded w-full"
                    onClick={() => {
                      if (!address || address.trim().length < 5) {
                        setAddressError(true);
                        return;
                      }
                      setAddressError(false);
                      setShowMap(false);
                    }}
                  >
                    Подтвердить адрес
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    {/* Модальные окна для доставки */}
    {showMoscowInfo && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.3 }}
          className="bg-white p-6 rounded shadow-xl max-w-md w-full relative"
        >
          <button
            onClick={() => setShowMoscowInfo(false)}
            className="absolute top-2 right-3 text-2xl text-gray-500 hover:text-black"
          >
            ×
          </button>
          <h3 className="text-lg font-bold mb-3 text-center">Доставка по Москве и области</h3>
          <ul className="text-sm space-y-2 list-disc pl-5 text-gray-700">
            <li>
              <strong>Самовывоз</strong> доступен по адресу: Москва, ул. Примерная, д. 10. Уточните доступность по телефону.
            </li>
            <li>
              <strong>Курьерская доставка</strong> по Москве — <span className="font-semibold">499 ₽</span>.
            </li>
          </ul>
        </motion.div>
      </div>
    )}
    {showRussiaInfo && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.3 }}
          className="bg-white p-6 rounded-xl shadow-xl max-w-xl w-full relative"
        >
          <button
            onClick={() => setShowRussiaInfo(false)}
            className="absolute top-2 right-3 text-2xl text-gray-500 hover:text-black"
          >
            ×
          </button>
          <h3 className="text-2xl font-bold mb-4 text-center">Условия доставки по Москве и РФ</h3>
          <div className="space-y-4 text-gray-800 text-sm">
            <div>
              <h4 className="text-lg font-semibold text-black mb-1">📦 Доставка по Москве:</h4>
              <p className="leading-relaxed">
                Мы предлагаем два удобных варианта получения вашего заказа в пределах Москвы:
              </p>
              <ul className="list-disc ml-5 mt-1">
                <li>
                  <strong>Самовывоз</strong> — доступен по адресу: Москва, ул. Примерная, д. 10. График работы с 10:00 до 21:00.
                </li>
                <li>
                  <strong>Курьерская доставка</strong> — осуществляется по городу Москве. Стоимость услуги — <strong>499 ₽</strong>. Курьер доставит ваш заказ до двери в удобное для вас время.
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-lg font-semibold text-black mb-1">🚚 Доставка по России:</h4>
              <p className="leading-relaxed">
                После поступления вашего заказа в Москву, наш менеджер свяжется с вами. Далее вы сможете выбрать любую транспортную компанию, которая осуществит доставку в ваш регион.
                <br />
                Организация и стоимость доставки по России осуществляется <strong>за счёт клиента</strong> и по его выбору.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 mt-6">
              <img src="/img/CDEK_logo.svg.png" alt="СДЭК" className="h-8 object-contain" />
              <img src="/img/berry.png" alt="Boxberry" className="h-8 object-contain" />
              <img src="/img/post.png" alt="Почта России" className="h-8 object-contain" />
              <img src="/img/pek.png" alt="ПЭК" className="h-8 object-contain" />
            </div>
            <p className="text-xs text-gray-500 mt-2">Если у вас остались вопросы, свяжитесь с нашей службой поддержки — мы с радостью поможем вам!</p>
          </div>
        </motion.div>
      </div>
    )}
    </div>
  ) : null;
}