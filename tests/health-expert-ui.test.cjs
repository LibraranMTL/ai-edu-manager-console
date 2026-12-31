'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http');
const browserModule=process.env.PLAYWRIGHT_MODULE,executable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
test('G2 receiver UI discards revoked previews and late responses after closing', {skip:!browserModule||!executable,timeout:75000},async t=>{
  const {chromium}=require(browserModule);
  const {build}=await import('vite');
  const root=path.join(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'expert-ui-build-'));
  let server,browser;
  t.after(async()=>{
    await browser?.close();
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
    fs.rmSync(out,{recursive:true,force:true});
  });
  await build({configFile:false,root,base:'./',logLevel:'error',build:{
    outDir:out,emptyOutDir:true,commonjsOptions:{include:[/node_modules/,/shared[\\\\/]host-ui-localization\\.cjs$/]},
    rollupOptions:{input:path.join(root,'tests/fixtures/expert-receiver-ui.html')}
  }});
  server=http.createServer((req,res)=>{
    const file=path.resolve(out,'.'+new URL(req.url,'http://localhost').pathname);
    if(!file.startsWith(out+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
    const type={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream';
    res.writeHead(200,{'content-type':type});fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true,executablePath:executable});
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const base='http://127.0.0.1:'+server.address().port;
  await page.goto(base+'/tests/fixtures/expert-receiver-ui.html');
  const panel=page.locator('details.health-records');
  await panel.locator('summary').click();
  await page.getByRole('button',{name:'查询有效授权'}).click();
  await page.getByRole('button',{name:'预览',exact:true}).click();
  await page.getByText('SYNTHETIC_REPORT_BODY',{exact:true}).waitFor();
  await page.evaluate(()=>window.revokeSynthetic());
  await page.getByText('SYNTHETIC_REPORT_BODY',{exact:true}).waitFor({state:'hidden',timeout:9000});
  assert.equal(await page.getByRole('button',{name:'预览',exact:true}).count(),0);
  await page.evaluate(()=>window.restoreSynthetic());
  await page.getByRole('button',{name:'查询有效授权'}).click();
  await page.evaluate(()=>window.delaySynthetic(650));
  await page.getByRole('button',{name:'预览',exact:true}).click();
  await panel.locator('summary').click();
  await page.waitForTimeout(850);
  await panel.locator('summary').click();
  assert.equal(await page.getByText('SYNTHETIC_REPORT_BODY',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'预览',exact:true}).count(),0);
  assert.deepEqual(errors,[]);
});
