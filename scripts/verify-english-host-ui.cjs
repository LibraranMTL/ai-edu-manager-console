// Native Electron acceptance using synthetic data in an independent QA profile.
// Requires this machine's existing license, installed Playwright and local Ollama.
// Keeps resource cooldowns; three reports can take more than twenty minutes.
// Native file-picker selection is supplied by the harness. Import, AI, publication
// and export use the real host services. Confirmed evidence is an explicit fixture.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const option = (name) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : process.argv[i + 1];
};
const required = (name) => {
  const value = option(name);
  if (!value) throw Error(name + " is required");
  return path.resolve(value);
};
const { _electron } = require(required("--playwright-module"));
const output = required("--candidate"), profile = required("--profile"), production = path.join(process.env.APPDATA, "edu-manager-launcher");
if (profile === production || profile.startsWith(production + path.sep) || production.startsWith(profile + path.sep) || profile === output || profile.startsWith(output + path.sep)) throw Error("Use an independent QA profile outside the candidate and production directories");
if (fs.existsSync(profile) && !fs.existsSync(path.join(profile, "english-synthetic-qa.json"))) throw Error("Refusing to reuse a profile without the synthetic QA marker");
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, "english-synthetic-qa.json"), JSON.stringify({ synthetic: true }));
assert.ok(fs.existsSync(path.join(output, "english-host-build.json")), "Candidate must have a build manifest");
const stored = JSON.parse(fs.readFileSync(path.join(production, "settings.json")));
fs.writeFileSync(path.join(profile, "settings.json"), JSON.stringify({ license: stored.license, taskAutomationEnabled: false, usageMode: "host", captureVisionConsent: { enabled: false }, licenseActivationAutoResumeDisabled: true }));
fs.copyFileSync(path.join(production, "host-identity.json"), path.join(profile, "host-identity.json"));
const sample = path.join(profile, "bridge-experiment.md");
fs.writeFileSync(sample, "# Synthetic bridge experiment\n\nThe synthetic learner built a paper bridge and recorded three loads: 100g, 200g and 300g. The third load bent the bridge. This is a synthetic test fixture, not a real student record.\n");
const findings = { outputs: [], profile, candidate: output, startedAt: (/* @__PURE__ */ new Date()).toISOString(), steps: [], errors: [] };
(async () => {
  let app;
  try {
    app = await _electron.launch({ executablePath: path.join(output, "AI Education Manager Console.exe"), args: ["--qa-isolated", "--user-data-dir=" + profile], env: { ...process.env, ELECTRON_RUN_AS_NODE: void 0, EDU_DISABLE_TASK_SCHEDULER: "1" }, timeout: 6e4 });
    app.process().stderr.on("data", (chunk) => {
      const line = chunk.toString();
      if (/Task dispatch paused|Uncaught|ReferenceError/.test(line)) console.log(line.slice(-1e3));
    });
    await app.evaluate(({ app: app2, shell }, root) => {
      const original = app2.getPath.bind(app2);
      app2.getPath = (name) => ["documents", "downloads", "desktop"].includes(name) ? root : original(name);
      shell.showItemInFolder = () => {
      };
    }, profile);
    const page = await app.firstWindow();
    page.setDefaultTimeout(6e4);
    page.on("pageerror", (e) => findings.errors.push(e.message));
    await page.waitForLoadState("domcontentloaded");
    await page.evaluate(() => localStorage.setItem("edu-manager-launcher.language.v1", "en"));
    await page.reload();
    await page.getByRole("heading", { name: "Your learning workspace", exact: true }).waitFor();
    const prior = await page.evaluate(() => window.hostLearningWorkflow.action({ action: "students", uiLocale: "en" }));
    if (prior.students?.length) {
      await page.locator("#workflow-step-1 > label select").selectOption(prior.students[0].id);
    } else {
      await page.locator("summary").filter({ hasText: "Create a student record" }).click();
      await page.getByLabel("Student name", { exact: true }).fill("Synthetic EN Pilot R2");
      await page.getByLabel("Grade / stage", { exact: true }).fill("Grade 8");
      await page.getByRole("button", { name: "Create record", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#workflow-step-1 select").value !== "");
    }
    const list = await page.evaluate(() => window.hostLearningWorkflow.action({ action: "students", uiLocale: "en" }));
    assert.equal(list.students.length, 1);
    const student = list.students[0];
    findings.studentId = student.id;
    findings.steps.push({ step: "create", ok: true });
    console.log("Created synthetic student");
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, sample);
    await page.getByRole("button", { name: "Choose files", exact: true }).click();
    await page.getByText("Imported or already present: 1", { exact: true }).waitFor();
    findings.steps.push({ step: "import", ok: true });
    console.log("Imported original English material");
    await page.evaluate(() => {
      window.__dispatchEvents = [];
      (() => {
        const prior2 = window.onNativeTaskCenterChanged;
        window.onNativeTaskCenterChanged = (value) => {
          window.__dispatchEvents.push(value);
          prior2?.(value);
        };
      })();
    });
    const ctl = async (action, input) => JSON.parse(await page.evaluate(([action2, input2]) => window.AndroidBridge.agentControlAction(action2, input2), [action, input]));
    const config = await ctl("saveLlmApi", { settings: { revision: fs.existsSync(path.join(profile, "llm-api/provider.json")) ? JSON.parse(fs.readFileSync(path.join(profile, "llm-api/provider.json"))).revision : 0, protocol: "openai-chat", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen4:35b-a3b" } });
    assert.equal(config.ok, true, config.message);
    const global = await ctl("saveGlobal", { settings: { ...require("../electron/agent-control-plane.cjs").globalDefaults(), version: fs.existsSync(path.join(profile, "agent-control/policies.json")) ? JSON.parse(fs.readFileSync(path.join(profile, "agent-control/policies.json"))).global.version : 0, enabled: true, order: ["llm-api"], providerModes: { "llm-api": "automatic_preferred", workbuddy: "disabled", codex: "disabled" }, desktopHandoff: false } });
    assert.equal(global.ok, true, global.message);
    console.log("Isolated executor policy configured");
    const verify = await ctl("verify", { providerId: "llm-api" });
    findings.apiVerification = verify.ok;
    console.log("Local API verified:", verify.ok);
    await page.getByRole("button", { name: "Start processing", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("#workflow-step-3 button").disabled);
    let digest;
    const digestDeadline = Date.now() + 12e5;
    do {
      digest = await page.evaluate((id) => window.hostLearningWorkflow.action({ action: "status", studentId: id, uiLocale: "en" }), student.id);
      if (["completed", "needs_help"].includes(digest.userStatus)) break;
      await new Promise((r) => setTimeout(r, 2e3));
    } while (Date.now() < digestDeadline);
    findings.steps.push({ step: "digest", ok: digest.ok, status: digest.userStatus, diagnostic: digest.diagnostic });
    console.log("Digest status:", digest.userStatus, digest.diagnostic || "");
    assert.equal(digest.userStatus, "completed", "Native material processing did not complete");
    await page.getByRole('button', {name:'Refresh progress', exact:true}).click();
    await page.locator('#workflow-step-3').getByText('Completed', {exact:true}).waitFor();
    const native = JSON.parse(await page.evaluate(() => window.AndroidBridge.getStudents()));
    const full = native.students.find((s) => s.id === student.id);
    assert.ok(path.resolve(full.rootPath).startsWith(path.resolve(profile) + path.sep));
    const growth = path.join(full.summaryPath, "\u6210\u957F\u6A21\u578B", "growth-index.json");
    fs.mkdirSync(path.dirname(growth), { recursive: true });
    if (!fs.existsSync(growth)) fs.writeFileSync(growth, JSON.stringify({ schema: "edu-manager.growth-index.v1", studentId: student.id, sourceFingerprint: "synthetic-en-evidence-v1", evidence: [{ id: "synthetic-bridge-evidence", status: "confirmed", title: "Synthetic bridge experiment", observation: "The synthetic learner recorded three loads in a bridge experiment.", sourcePath: path.join(full.rawPath, "bridge-experiment.md"), createdAt: "2026-12-07T00:00:00.000Z" }] }));
    findings.growthFixture = "Explicit synthetic confirmed evidence with a real imported source; not inferred or published from production records.";
    for (const reportId of ["profile", "changes", "stage"]) {
      await page.locator("#workflow-step-4 select").selectOption(reportId);
      await page.getByRole("button", { name: "Generate / update", exact: true }).click();
      await page.waitForFunction(() => !document.querySelector("#workflow-step-4 button").disabled);
      console.log("Report generation requested");
      const deadline = Date.now() + 12e5;
      let report;
      while (Date.now() < deadline) {
        report = await page.evaluate(([id, reportId2]) => Promise.race([window.hostLearningWorkflow.action({ action: "read", studentId: id, reportId: reportId2, uiLocale: "en" }), new Promise((_, reject) => setTimeout(() => reject(Error("Report read timed out")), 2e4))]), [student.id, reportId]);
        if (report.status === "published") break;
        await new Promise((r) => setTimeout(r, 2e3));
      }
      findings.reportStatus = report?.status;
      findings.reportDiagnostic = report?.diagnostic;
      console.log("Dispatch results:", JSON.stringify(await page.evaluate(() => window.__dispatchEvents.map((value) => {
        try {
          return JSON.parse(value).dispatchResult;
        } catch {
          return null;
        }
      }).filter(Boolean).map((result) => ({ ok: result.ok, code: result.code, deferred: result.deferred })))));
      console.log("Report status:", report?.status, report?.diagnostic || "");
      if (report?.status !== "published") {
        const task = JSON.parse(await page.evaluate(() => window.AndroidBridge.getTaskPage("{}")));
        findings.taskDiagnostic = task.tasks?.filter((t) => t.kind === "learning_profile").map((t) => ({ status: t.status, error: t.error, detail: t.detail }));
        throw Error("Report was not published");
      }
      assert.match(report.content, /report_locale: en/);
      assert.doesNotMatch(report.content, /[\u4e00-\u9fff]/u);
      await page.getByRole("button", { name: "Read report", exact: true }).click();
      await page.locator(".workflow-report").waitFor();
      assert.equal(await page.locator('.workflow-report').innerText().then(value=>value.includes('student_id:')), false);
      await page.getByText(({profile:'Learning profile',changes:'Learning changes',stage:'Stage summary'})[reportId]+': Published',{exact:true}).waitFor();
      findings.steps.push({ step: "report", reportId, ok: true });
      await page.getByRole("button", { name: "Markdown", exact: true }).click();
      await page.locator(".workflow-path").waitFor();
      const md = (await page.locator(".workflow-path").innerText()).replace(/^Saved to: /, "");
      findings.markdown = md;
      assert.match(md, /\.md$/);
      assert.ok(fs.existsSync(md));
      assert.match(fs.readFileSync(md, "utf8"), /report_locale: en/);
      await page.getByRole("button", { name: "PDF", exact: true }).click();
      await page.waitForFunction(() => document.querySelector(".workflow-path")?.textContent.endsWith(".pdf"));
      findings.pdf = (await page.locator(".workflow-path").innerText()).replace(/^Saved to: /, "");
      assert.ok(fs.readFileSync(findings.pdf).subarray(0, 5).equals(Buffer.from("%PDF-")));
      findings.outputs.push({reportId, markdown: md, pdf: findings.pdf, pdfBytes: fs.statSync(findings.pdf).size});
      findings.steps.push({ step: "export", reportId, ok: true });
    }
    await page.screenshot({ path: path.join(output, "english-e2e-desktop.png"), fullPage: true, scale: "device" });
    await app.evaluate(({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setMinimumSize(360, 480); window.setContentSize(620, 850);
    });
    await page.screenshot({ path: path.join(output, "english-e2e-narrow.png"), fullPage: true, scale: 'device' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await page.locator(".workflow-header-actions select").selectOption("zh-CN");
    await page.getByRole("heading", { name: "\u5B66\u751F\u5B66\u4E60\u5DE5\u4F5C\u53F0", exact: true }).waitFor();
    findings.chineseSwitch = true;
    await page.locator('.workflow-header-actions select').selectOption('en');
    await page.getByRole('heading',{name:'Your learning workspace',exact:true}).waitFor();
    findings.nativeZoom = [];
    for (const zoom of [1.25, 1.5]) {
      await app.evaluate(({BrowserWindow}, factor) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(factor), zoom);
      await page.evaluate(() => { document.documentElement.style.scrollBehavior='auto'; window.scrollTo({top:0,behavior:'instant'}); });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const capture = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      fs.writeFileSync(path.join(output, 'english-e2e-zoom-'+zoom+'.png'), Buffer.from(capture, 'base64'));
      await page.locator('#workflow-step-4').evaluate(element => element.scrollIntoView({block:'start',behavior:'instant'}));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const reportCapture = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      fs.writeFileSync(path.join(output, 'english-e2e-zoom-'+zoom+'-reports.png'), Buffer.from(reportCapture, 'base64'));
      const viewport = await page.evaluate(() => ({width:window.innerWidth, scrollWidth:document.documentElement.scrollWidth, dpr:window.devicePixelRatio}));
      findings.nativeZoom.push({zoom,...viewport});
      assert.equal(viewport.scrollWidth > viewport.width, false);
    }
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
    assert.equal(findings.errors.length, 0);
    findings.ok = true;
  } catch (e) {
    process.exitCode = 1;
    findings.failure = e.message;
    console.error(e.message);
  } finally {
    findings.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    fs.writeFileSync(path.join(output, "ui-e2e.json"), JSON.stringify(findings, null, 2));
    if (app) {
      const child = app.process();
      let timer;
      await Promise.race([app.close(), new Promise((resolve) => {
        timer = setTimeout(() => {
          child.kill();
          resolve();
        }, 1e4);
      })]);
      clearTimeout(timer);
    }
    console.log(JSON.stringify(findings));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
