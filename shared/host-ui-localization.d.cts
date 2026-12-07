export function createHostUiLocalizer(catalog: Record<string, string>, options?: {locale?: string; onMissing?: (key: string) => void}): {
  text<T>(value: T): T;
  format(key: string, values?: readonly unknown[]): string;
  getLocale(): string;
  setLocale(value: string): void;
  english(): boolean;
};
