'use client';

import { useEffect, useState } from 'react';

export function SearchBox({
  value,
  onDebouncedChange,
  placeholder,
  autoFocus = false,
}: {
  value: string;
  onDebouncedChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => onDebouncedChange(draft), 300);
    return () => clearTimeout(timer);
  }, [draft, onDebouncedChange]);

  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg">
        🔎
      </span>

      <input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        inputMode="search"
        // Don't autocorrect Ukrainian names into English words.
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className="input pl-12 text-base"
      />

      {draft ? (
        <button
          type="button"
          onClick={() => setDraft('')}
          aria-label="Очистити пошук"
          className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-sage-200 hover:bg-forest-700"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}
