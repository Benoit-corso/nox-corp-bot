import { useEffect, useState } from "preact/hooks";

export interface Signal<T> {
  get value(): T;
  set value(next: T);
  peek(): T;
  subscribe(listener: (value: T) => void): () => void;
}

/**
 * Primitive réactive légère compatible Preact (zéro dépendance externe).
 */
export function signal<T>(initialValue: T): Signal<T> {
  let current = initialValue;
  const listeners = new Set<(value: T) => void>();

  return {
    get value(): T {
      return current;
    },
    set value(next: T) {
      if (Object.is(current, next)) return;
      current = next;
      for (const listener of listeners) {
        listener(current);
      }
    },
    peek(): T {
      return current;
    },
    subscribe(listener: (value: T) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Hook Preact abonnant un composant à un `Signal<T>` avec nettoyage automatique.
 */
export function useSignalValue<T>(sig: Signal<T>): T {
  const [val, setVal] = useState<T>(() => sig.peek());

  useEffect(() => {
    setVal(sig.peek());
    return sig.subscribe((next) => setVal(next));
  }, [sig]);

  return val;
}
