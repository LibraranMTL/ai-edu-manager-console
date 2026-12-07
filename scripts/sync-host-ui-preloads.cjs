'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {exposeHostUiLocale}=require('../electron/host-ui-preload.cjs');
const {createHostUiLocalizer}=require('../shared/host-ui-localization.cjs');
const root=path.resolve(__dirname,'..');
const files=['preload','quick-capture-preload','quick-photo-preload','companion-popover-preload','learning-mode-ui-preload','windows-teacher-host-preload','windows-teacher-connection-preload'];
const block=`\n// BEGIN HOST UI LOCALE\n(${exposeHostUiLocale.toString()})(require('electron'), (${createHostUiLocalizer.toString()}));\n// END HOST UI LOCALE\n`;
for(const name of files){const file=path.join(root,'electron',name+'.cjs');const source=fs.readFileSync(file,'utf8');if(!/\n\/\/ BEGIN HOST UI LOCALE/.test(source))throw Error('Missing explicit generated block: '+name);const next=source.replace(/\n\/\/ BEGIN HOST UI LOCALE[\s\S]*?\/\/ END HOST UI LOCALE\s*$/,()=>block);new vm.Script(next,{filename:file});fs.writeFileSync(file,next);}
for(const name of ['host-ui-native.js','windows-teacher-host-ui.js','windows-teacher-connection.js'])fs.copyFileSync(path.join(root,'public',name),path.join(root,'electron',name));
console.log('Synchronized seven sandbox preload blocks and three native UI assets.');
