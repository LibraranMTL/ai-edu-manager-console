'use strict';
const {AsyncLocalStorage}=require('node:async_hooks');
const {createHostUiLocalizer}=require('../shared/host-ui-localization.cjs');
const catalog=require('../shared/project-report-en.json');
const context=new AsyncLocalStorage(),english=createHostUiLocalizer(catalog,{locale:'en'});
const withReportLocale=(locale,work)=>context.run({locale},work);
const programText=value=>context.getStore()?.locale==='en'?english.text(value):value;
const programFormat=(key,values)=>context.getStore()?.locale==='en'?english.format(key,values):key.replace(/\{(\d+)\}/g,(token,index)=>index<values.length?String(values[index]??''):token);
module.exports={withReportLocale,programText,programFormat};
