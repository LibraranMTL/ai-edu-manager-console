'use strict';
// Portable ZIP32, stored entries. Every byte is checked before installation.
// No external extractor, shell, absolute target paths or executable restore scripts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {crc32}=require('node:zlib');
const {pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');
const yauzl=require('yauzl');
const {isSameOrInside}=require('./host-migration.cjs');
const maxFile=100*1024*1024,maxTotal=3*1024**3,maxEntries=16000;
function need(b,code='invalid_package'){
  if(!b)throw Object.assign(Error(code),{code});
}
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function clean(s){
  need(typeof s==='string'&&s.length>0&&s.length<=240&&s!=='.'&&s!=='..'&&
    !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s)&&!/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s),'unsafe_path');
  return s;
}
function relative(s){
  need(typeof s==='string'&&s.length<1000);
  const p=s.split('/');need(p.length<=32);p.forEach(clean);return s;
}
function regular(file,dir=false){
  const st=fs.lstatSync(file);
  need(!st.isSymbolicLink()&&(dir?st.isDirectory():st.isFile()&&st.nlink===1),'unsafe_path');
  return st;
}
function rootOf(root){
  const absolute=path.resolve(root);
  regular(absolute,true);
  need(fs.realpathSync.native(absolute).toLowerCase()===absolute.toLowerCase(),'unsafe_path');
  return absolute;
}
function inside(root,name,create=false){
  const parts=relative(name).split('/'),leaf=parts.pop();
  let dir=rootOf(root);
  for(const part of parts){
    dir=path.join(dir,part);
    if(create&&!fs.existsSync(dir))fs.mkdirSync(dir,{mode:0o700});
    regular(dir,true);
  }
  const result=path.join(dir,leaf);
  need(isSameOrInside(root,result),'unsafe_path');
  return result;
}
function read(file,expected){
  const st=regular(file);
  need(st.size>0&&st.size<=maxFile,'file_size');
  const bytes=fs.readFileSync(file),now=regular(file);
  need(bytes.length===st.size&&st.ino===now.ino&&st.mtimeMs===now.mtimeMs&&(!expected||hash(bytes)===expected),'source_changed');
  return bytes;
}
function capacity(dir,bytes){
  const s=fs.statfsSync(dir);
  need(s.bavail*s.bsize>=bytes+16*1024*1024,'disk_full');
}
function walk(root,visit,skip){
  let total=0;
  function scan(dir,prefix){
    regular(dir,true);
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      need(++total<=50000,'too_many_files');
      const name=prefix+entry.name,file=path.join(dir,entry.name);
      if(entry.isSymbolicLink()){skip(name,'link');continue}
      if(entry.isDirectory()){
        if(entry.name.startsWith('.')||/^(node_modules|\$RECYCLE.BIN)$/i.test(entry.name)){skip(name,'system');continue}
        scan(inside(root,name),name+'/');
      }else if(entry.isFile()&&!entry.name.startsWith('.')){
        if(fs.lstatSync(file).nlink!==1){skip(name,'link');continue}
        visit(relative(name),file);
      }
    }
  }
  scan(rootOf(root),'');
}
async function writePackage(file,manifest,items,onProgress,beforePublish){
  const root=rootOf(path.dirname(file));
  need(!fs.existsSync(file)&&items.length<maxEntries,'target_exists');
  const tmp=path.join(root,'.'+crypto.randomUUID()+'.part');
  const handle=await fs.promises.open(tmp,'wx',0o600);
  let offset=0;
  const entries=[],seen=new Set();
  async function write(buf){
    need(offset+buf.length<maxTotal,'package_size');
    await handle.writeFile(buf);offset+=buf.length;
  }
  async function entry(name,bytes){
    const n=Buffer.from(relative(name)),key=name.normalize('NFC').toLowerCase();
    need(!seen.has(key)&&bytes.length>0&&bytes.length<=maxFile);
    seen.add(key);
    const header=Buffer.alloc(30),central=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(2048,6);
    header.writeUInt16LE(33,12);
    header.writeUInt32LE(crc32(bytes),14);header.writeUInt32LE(bytes.length,18);
    header.writeUInt32LE(bytes.length,22);header.writeUInt16LE(n.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);
    header.copy(central,6,4,30);central.writeUInt32LE(offset,42);
    entries.push(Buffer.concat([central,n]));
    await write(header);await write(n);await write(bytes);
  }
  try{
    const inventory=[];
    for(const item of items){
      const bytes=item.file?read(item.file,item.sha256):Buffer.from(item.text);
      await entry(item.path,bytes);
      inventory.push({path:item.path,size:bytes.length,sha256:hash(bytes),role:item.role,...item.info});
      onProgress?.(inventory.length,items.length);
    }
    const body=Buffer.from(JSON.stringify({...manifest,files:inventory},null,2));
    need(body.length<=16*1024**2,'manifest_size');
    await entry('manifest.json',body);await entry('manifest.sha256',Buffer.from(hash(body)));
    const start=offset;
    await write(Buffer.concat(entries));
    const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
    end.writeUInt32LE(offset-start,12);end.writeUInt32LE(start,16);
    await write(end);await handle.sync();await handle.close();
    // Publish only a completed file. Exclusive copy also works on exFAT volumes.
    beforePublish?.();
    await fs.promises.copyFile(tmp,file,fs.constants.COPYFILE_EXCL);
    const fd=await fs.promises.open(file,'r+');try{await fd.sync()}finally{await fd.close()}
    return {fileCount:items.length,bytes:offset,manifestHash:hash(body)};
  }finally{await handle.close().catch(()=>{});await fs.promises.rm(tmp,{force:true})}
}
async function unpack(file,stage,progress){
  need(regular(file).size<=maxTotal,'package_size');rootOf(stage);
  const zip=await new Promise((resolve,reject)=>yauzl.open(file,{lazyEntries:true,autoClose:false,strictFileNames:true},
    (e,z)=>e?reject(e):resolve(z)));
  const rows=new Map(),keys=new Set();
  let total=0;
  try{
    need(zip.entryCount>=2&&zip.entryCount<=maxEntries+1);
    await new Promise((resolve,reject)=>{
      zip.once('error',reject);zip.once('end',resolve);
      zip.on('entry',e=>{void (async()=>{
        const name=relative(e.fileName),key=name.normalize('NFC').toLowerCase();
        const n=e.uncompressedSize;
        need(!keys.has(key)&&n>0&&n<=maxFile&&e.compressionMethod===0&&!e.isEncrypted()&&
          (e.externalFileAttributes>>>28)!==10&&e.compressedSize===n);
        keys.add(key);total+=n;need(total<=maxTotal);
        capacity(stage,n);
        // Never extract using a path supplied by the package.
        const suffix=path.extname(name).toLowerCase();
        const target=path.join(stage,crypto.randomUUID()+(/^\.(pdf|png|jpe?g|webp|bmp|tiff?|docx|xlsx|pptx|ofd)$/.test(suffix)?suffix:'.bin'));
        const stream=await new Promise((ok,bad)=>zip.openReadStream(e,(err,s)=>err?bad(err):ok(s)));
        const sha=crypto.createHash('sha256');let count=0,crc=0;
        await pipeline(stream,new Transform({transform(b,_,cb){
          count+=b.length;
          if(count>n)return cb(Error('entry_size'));
          crc=crc32(b,crc);sha.update(b);cb(null,b);
        }}),fs.createWriteStream(target,{flags:'wx',mode:0o600}));
        need(count===n&&crc===e.crc32,'corrupt_package');
        rows.set(name,{file:target,size:n,sha256:sha.digest('hex')});
        progress?.(rows.size,zip.entryCount);zip.readEntry();
      })().catch(reject)});
      zip.readEntry();
    });
    const m=rows.get('manifest.json'),sum=rows.get('manifest.sha256');
    need(m&&sum&&m.size<=16*1024**2&&sum.size===64&&read(sum.file).toString()===m.sha256,'corrupt_package');
    const manifest=JSON.parse(read(m.file,m.sha256));
    need(manifest.schema==='edu.student.domains.v1'&&Array.isArray(manifest.files)&&manifest.files.length+2===rows.size);
    rows.delete('manifest.json');rows.delete('manifest.sha256');
    for(const item of manifest.files){
      const known=rows.get(item.path);
      need(known&&known.sha256===item.sha256&&known.size===item.size,'corrupt_package');
      rows.delete(item.path);item.file=known.file;
    }
    need(!rows.size);
    return {...manifest,fingerprint:m.sha256};
  }finally{zip.close()}
}
module.exports={writePackage,unpack,need,hash,regular,rootOf,read,clean,relative,inside,walk,capacity,maxFile};
