import { useSyncExternalStore } from 'react';
import { createHostUiLocalizer } from '../shared/host-ui-localization.cjs';
import catalog from '../shared/host-ui-en.json';

let enabled = false;
let locale = 'zh-CN';
const listeners = new Set<() => void>();
const missing = new Set<string>();
const subscribe = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback); }; };
const snapshot = () => enabled ? locale : 'zh-CN';
type NativeLocaleApi = {ready?: () => Promise<void>; getLocale?: () => string; setLocale: (locale:string) => Promise<unknown>; onLocale: (callback:(locale:string)=>void) => () => void};
const native = (window as Window & {hostUiLocalization?:NativeLocaleApi}).hostUiLocalization;
const localizer = createHostUiLocalizer(catalog, { onMissing: key => missing.add(key) });
export function hostUiReady() { return native?.ready?.() ?? Promise.resolve(); }
export function isNativeWindowsHost() { return Boolean(native) && /Windows NT/.test(navigator.userAgent); }
export function defaultHostUiLocale() {
  const value = native?.getLocale?.() || 'zh-CN';
  return /^en(?:-|$)/i.test(value) ? 'en' : ['zh-CN','zh-TW','fr','es','ja','ko','vi','ms'].includes(value) ? value : 'zh-CN';
}
export function setHostUiLocale(value: string, host = enabled) {
  const changed = locale !== value || enabled !== host;
  locale = value; enabled = host; localizer.setLocale(host ? value : 'zh-CN');
  if (changed) { listeners.forEach(listener => listener()); if (host && native) void native.setLocale(value).catch(() => {}); }
}
export function useHostUiLocale() {
  return useSyncExternalStore(subscribe, snapshot);
}
export function ht<T>(value: T): T { return localizer.text(value); }
export function hf(key: string, values: readonly unknown[]): string { return localizer.format(key, values); }
export function hs(text: string, before: boolean, after: boolean): string {
  const translated = ht(text);
  return localizer.english() ? `${before ? ' ' : ''}${translated}${after ? ' ' : ''}` : text;
}
export function hostMissingTerms() { return [...missing]; }

// Translate only recognized school-stage labels, preserving custom grade text.
const standardGrades = new Set(['家庭','幼儿园','幼儿园小班','幼儿园中班','幼儿园大班','托班','小班','中班','大班','学前','一年级','二年级','三年级','四年级','五年级','六年级','七年级','八年级','九年级','初一','初二','初三','高一','高二','高三','大学','本科','大一','大二','大三','大四','研究生','硕士','博士']);
export function hostGradeDisplayName(value: string) {
  const numbered = /^([1-9]|1[0-2])年级$/.exec(value);
  if (numbered) return hf('{0}年级', [numbered[1]]);
  return standardGrades.has(value) ? ht(value) : value;
}

native?.onLocale(value => { if (enabled) setHostUiLocale(value, true); });

// Only the built-in generic target has a program-owned display name.
export function hostTargetDisplayName(target: {id?: string; kind?: string; displayName: string} | null | undefined) {
  return target?.id === "generic" && (!target?.kind || target.kind === "generic") ? ht("通用 Agent") : target?.displayName;
}

export function hostProviderDisplayName(provider: {custom?: boolean; label: string}) {
  return provider.custom ? provider.label : ht(provider.label);
}
