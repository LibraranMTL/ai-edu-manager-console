import { useSyncExternalStore } from 'react';
import { createHostUiLocalizer } from '../shared/host-ui-localization.cjs';

type LocaleApi = {ready: () => Promise<void>; getLocale: () => string; text: (value:unknown)=>unknown; format:(key:string,values:readonly unknown[])=>string; setLocale: (value:string) => Promise<{ok:boolean;locale?:string}>; onLocale: (callback:(value:string)=>void) => () => void};
const native = (window as Window & {hostUiLocalization?:LocaleApi}).hostUiLocalization;
const listeners = new Set<() => void>();
const missing = new Set<string>();
// The sandbox bootstrap supplies the same bounded catalogue used by native UI.
// Avoid embedding a second copy in the renderer's strict student package budget.
const localizer = createHostUiLocalizer({}, {onMissing: key => missing.add(key)});
const subscribe = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback); }; };
const snapshot = () => localizer.getLocale();
function apply(value:string) {
  if (value === snapshot()) return;
  localizer.setLocale(value);
  document.documentElement.lang = value;
  document.title = ht('AI教育管家 · Windows 学生终端');
  listeners.forEach(callback => callback());
}
export async function terminalUiReady() { await native?.ready(); apply(native?.getLocale() || 'zh-CN'); }
export async function changeTerminalUiLocale(value:string) {
  if (!['zh-CN','en'].includes(value)) return;
  if (native) { const result = await native.setLocale(value); if (result.ok) apply(result.locale || value); }
  else if(value === 'zh-CN') apply(value);
}
native?.onLocale(apply);
export function useHostUiLocale() { return useSyncExternalStore(subscribe, snapshot); }
export function ht<T>(value:T):T { return native ? native.text(value) as T : localizer.text(value); }
export function hf(key:string, values:readonly unknown[]):string { return native ? native.format(key,values) : localizer.format(key,values); }
export function hs(text:string, before:boolean, after:boolean):string { return localizer.english() ? `${before?' ':''}${ht(text)}${after?' ':''}` : text; }
export function hostMissingTerms() { return [...missing]; }
export function terminalTargetDisplayName(target:{type:string;name:string;domainIntent?:string}|null|undefined) {
  if(!target) return undefined;
  if(target.type==='student'&&target.domainIntent==='health') {
    const name=target.name.replace(/健康档案原始资料库$|原始资料库$/, '');
    return name+' · '+(localizer.english()?'Health source library':'健康档案原始资料库');
  }
  const suffix=target.type==='project'?'项目原始资料库':'原始资料库';
  return target.name.endsWith(suffix) ? hf(`{0}${suffix}`,[target.name.slice(0,-suffix.length)]) : target.name;
}
