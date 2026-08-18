'use client';

import { useEffect } from 'react';

/**
 * Реєстрація service worker.
 *
 * ⚠️ Один із небагатьох випадків, коли useEffect потрібен беззаперечно:
 * це синхронізація із зовнішньою системою браузера, а не обчислення.
 * І він має виконатись рівно один раз — тому порожній масив залежностей.
 *
 * ⚠️ Тільки в продакшені. У режимі розробки SW кешував би чанки Next
 * і показував старий код після кожної правки — класичне «я змінила файл,
 * а нічого не змінилось», на яке можна витратити пів дня.
 *
 * Компонент нічого не рендерить. Це нормально: у React компонент може
 * існувати лише заради ефекту.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    // Реєструємо після load, щоб не конкурувати за мережу з першим рендером.
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Мовчки: непрацюючий SW не має ламати застосунок.
        // Він відповідає за прискорення, а не за функціональність.
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register);
      // Cleanup — знімаємо слухач. Без цього при кожному монтуванні
      // додається ще один, і вони накопичуються.
      return () => window.removeEventListener('load', register);
    }

    return undefined;
  }, []);

  return null;
}
