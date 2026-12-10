import {useSyncExternalStore} from 'react';
import {createHostUiLocalizer} from '../shared/host-ui-localization.cjs';
import catalog from '../shared/secondary-ui-en.json';
const listeners=new Set<()=>void>();
const localizer=createHostUiLocalizer(catalog,{locale:localStorage.getItem('edu-ui-locale')||'zh-CN'});
document.documentElement.lang=localizer.getLocale();
const subscribe=(callback:()=>void)=>{listeners.add(callback);return()=>{listeners.delete(callback);};};
const snapshot=()=>localizer.getLocale();
const native=(window as Window&{hostUiLocalization?:{ready?:()=>Promise<void>;getLocale?:()=>string;onLocale?:(callback:(locale:string)=>void)=>void}}).hostUiLocalization;
void native?.ready?.().then(()=>{const locale=native.getLocale?.();if(locale){localizer.setLocale(locale);document.documentElement.lang=locale;listeners.forEach(callback=>callback());}});
native?.onLocale?.(locale=>{localizer.setLocale(locale);document.documentElement.lang=locale;listeners.forEach(callback=>callback());});
export const ht=<T,>(value:T):T=>localizer.text(value);
export const hf=(key:string,values:readonly unknown[])=>localizer.format(key,values);
export function useUiLocale(){return useSyncExternalStore(subscribe,snapshot);}
export function LanguageControl(){const locale=useUiLocale();return <label>{ht('界面语言')} <select aria-label={ht('界面语言')} value={locale} onChange={event=>{
  const value=event.target.value;if(!['zh-CN','en'].includes(value))return;
  localizer.setLocale(value);localStorage.setItem('edu-ui-locale',value);document.documentElement.lang=value;
  const native=(window as Window&{hostUiLocalization?:{setLocale:(value:string)=>Promise<unknown>}}).hostUiLocalization;
  void native?.setLocale(value);listeners.forEach(callback=>callback());
}}><option value="zh-CN">中文</option><option value="en">English</option></select></label>;}
