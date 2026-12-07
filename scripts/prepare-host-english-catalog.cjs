'use strict';
// Development-time translation only. The shipped UI reads the reviewed local JSON.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const option = (name, fallback) => { const at = process.argv.indexOf(name); return at < 0 ? fallback : process.argv[at + 1]; };
const input = path.resolve(option('--input', path.join(root, 'docs/delivery/windows-host-localization-source-contract-20261207.json')));
const output = path.resolve(option('--output', path.join(root, 'shared/host-ui-en.json')));
const size = Number(option('--batch', '120'));
const maxCharacters = Number(option('--max-characters', '12000'));
const model = option('--model', 'qwen4:35b-a3b');
const limit = Number(option('--limit', '0'));
const preserve = new Set(require('../shared/host-localization-policy.json').preserveLiterals.map(row => row.source));
const protectedTokens = require('../shared/host-localization-policy.json').protectedTokens;
const inputValue = JSON.parse(fs.readFileSync(input, 'utf8'));
const sourceRows = Array.isArray(inputValue) ? inputValue : [...inputValue.required,...inputValue.systemKeys,...inputValue.native.required,...inputValue.nativeSystemKeys];
const sources = [...new Set(sourceRows.map(row => typeof row === 'string' ? row : row.source))].filter(key => !preserve.has(key));
const catalog = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {};
Object.assign(catalog, require('../shared/host-ui-en-overrides.json'));
const slots = value => [...value.matchAll(/\{\d+\}/g)].map(match => match[0]).sort().join('|');
const stripProtected = value => protectedTokens.reduce((text,token)=>text.split(token).join(''),value);
const validTranslation = (source,value) => typeof value === 'string' && value.trim() && !/[\u3400-\u9fff]/u.test(stripProtected(value)) && slots(source) === slots(value) && protectedTokens.every(token=>!source.includes(token)||value.includes(token));
const pending = sources.filter(key => !validTranslation(key,catalog[key]));
const requiredFile = path.join(root, '.tmp/host-localization-source-edits.json');
const required = fs.existsSync(requiredFile) ? new Set(JSON.parse(fs.readFileSync(requiredFile, 'utf8')).required) : new Set();
if (fs.existsSync(requiredFile)) for (const term of JSON.parse(fs.readFileSync(requiredFile, 'utf8')).systemKeys || []) required.add(term);
const nativeRequiredFile = path.join(root, '.tmp/host-native-localization-manifest.json');
if (fs.existsSync(nativeRequiredFile)) for (const term of JSON.parse(fs.readFileSync(nativeRequiredFile, 'utf8')).required) required.add(term);
const committedManifest = path.join(root,'docs/delivery/windows-host-localization-source-contract-20261207.json');
const committed = fs.existsSync(committedManifest) ? JSON.parse(fs.readFileSync(committedManifest,'utf8')) : {};
const direct = new Set([...(committed.required||[]),...(committed.native?.required||[])]);
const system = new Set(committed.systemKeys||[]), nativeSystem = new Set(committed.nativeSystemKeys||[]);
const priority = key => direct.has(key) ? 3 : system.has(key) || required.has(key) ? 2 : nativeSystem.has(key) ? 1 : 0;
pending.sort((a, b) => priority(b) - priority(a));
const control = path.join(root, '.tmp/host-translation-control.json');
const write = () => {
  Object.assign(catalog, JSON.parse(fs.readFileSync(path.join(root,'shared/host-ui-en-overrides.json'),'utf8')));
  fs.writeFileSync(output + '.next', JSON.stringify(Object.fromEntries(Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))), null, 2) + '\n');
  fs.renameSync(output + '.next', output);
};
async function translate(chunk) {
  const masks = chunk.map(source => {
    const values=[];let masked=source;
    for(const token of protectedTokens)if(masked.includes(token)){const marker=`{${100000+values.length}}`;values.push({marker,token});masked=masked.split(token).join(marker);}
    return {source:masked,values};
  });
  const properties = Object.fromEntries(chunk.map((_, index) => [String(index), { type: 'string' }]));
  const schema = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  const response = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(240000), headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, stream: false, temperature: 0, reasoning_effort: 'none', max_tokens: 16384,
      response_format: { type: 'json_schema', json_schema: { name: 'host_ui_translation', strict: true, schema } },
      messages: [{ role: 'system', content: 'Translate Chinese desktop application UI into concise, accurate English. Return only the requested JSON object. Translate every entry; do not omit warnings, negate permissions, or change uncertainty. Preserve every numbered placeholder such as {0} exactly once per original occurrence. Keep product and tool names, IDs, URLs, literal code, and file extensions unchanged. Product AI教育管家 = AI Education Manager; 学情 = learning progress; 消化资料 = process materials; 原始资料 = original materials; 成长模型 = growth model; 学习卡 = learning card; 学业规划 = academic planning; 收件箱 = inbox; 工作区 = workspace; 执行器 = executor; 已确认 = confirmed; 待确认 = pending confirmation; 观察中 = under observation; 执行未知 = execution status unknown. Never output Chinese characters. Keep punctuation that belongs to a code or placeholder; use natural English punctuation elsewhere.' },
        { role: 'user', content: JSON.stringify(Object.fromEntries(masks.map((row, index) => [String(index), row.source]))) }] }),
  });
  if (!response.ok) throw Error(`Local translation HTTP ${response.status}`);
  const reply = await response.json();
  if (reply.choices?.[0]?.finish_reason !== 'stop') throw Error('Incomplete translation response');
  const values = JSON.parse(reply.choices[0].message.content);
  const valid = [], invalid = [];
  chunk.forEach((source, index) => {
    let text = values[String(index)];
    if(typeof text==='string')for(const {marker,token}of masks[index].values)text=text.split(marker).join(token);
    if (!validTranslation(source,text)) invalid.push(source);
    else valid.push([source, text.trim()]);
  });
  return { valid, invalid };
}
(async () => {
  let done = 0;
  for (let offset = 0; offset < pending.length && (!limit || done < limit);) {
    let announced = false;
    while (fs.existsSync(control) && JSON.parse(fs.readFileSync(control, 'utf8')).pause) {
      if (!announced) { console.log(JSON.stringify({ paused: true, translated: Object.keys(catalog).length })); announced = true; }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    let chunk = pending.slice(offset, Math.min(offset + size, limit ? offset + limit - done : pending.length));
    let characters = 0;
    chunk = chunk.filter((key, index) => { characters += key.length; return index === 0 || characters <= maxCharacters; });
    console.log(JSON.stringify({ starting: offset, keys: chunk.length, characters: chunk.reduce((n,key)=>n+key.length,0) }));
    let remaining = chunk;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await translate(remaining);
        Object.assign(catalog, Object.fromEntries(result.valid)); write(); remaining = result.invalid;
        if (!remaining.length) break;
        if (attempt === 2) throw Error(`Untranslated source entries: ${JSON.stringify(remaining)}`);
      }
      catch (error) { console.error(`Batch ${offset}, attempt ${attempt + 1}: ${error.message}`); if (attempt === 2) throw error; }
    }
    done += chunk.length;
    offset += chunk.length;
    console.log(JSON.stringify({ translated: Object.keys(catalog).length, total: sources.length, batch: chunk.length }));
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
