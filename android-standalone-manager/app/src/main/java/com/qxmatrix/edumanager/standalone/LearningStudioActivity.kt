package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.TerminalUiLocale

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.View
import android.widget.*
import org.json.JSONObject
import java.util.concurrent.Executors

/** Student-scoped reference suggestions. Technical receipts and immutable history stay behind details. */
class LearningStudioActivity : Activity() {
    private lateinit var studentId: String
    private lateinit var palette: UiPalette
    private lateinit var list: LinearLayout
    private lateinit var status: TextView
    private lateinit var identity: TextView
    private lateinit var moduleFilter: Spinner
    private val worker = Executors.newSingleThreadExecutor()
    private var mode = MODE_SUGGESTIONS
    private var offset = 0
    private var generation = 0
    private var running = false
    private var answerVersion: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        com.qxmatrix.terminallearning.TerminalUiLocale.initialize(this)
        studentId = intent.getStringExtra(EXTRA_STUDENT_ID).orEmpty()
        if (studentId.isBlank()) { finish(); return }
        mode = normalizeMode(savedInstanceState?.getString(STATE_MODE) ?: intent.getStringExtra(EXTRA_INITIAL_MODE))
        offset = savedInstanceState?.getInt(STATE_OFFSET, 0) ?: 0
        val ui = UiPreferences(this); palette = ui.palette(); ui.applyOrientation(this)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(16, 12, 16, 12)
            setBackgroundColor(palette.page)
        }
        status = text(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取智能参考建议…"), 18f); root.addView(status)
        root.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.t("系统根据当前学生资料自动更新参考建议。建议只用于启发和安排下一步，不替用户作决定。"), 14f))

        val firstTabs = LinearLayout(this)
        firstTabs.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("为你生成的建议")) { switchMode(MODE_SUGGESTIONS) }, LinearLayout.LayoutParams(0, -2, 1f))
        firstTabs.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("今日学习与下一步")) { switchMode(MODE_TODAY) }, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(firstTabs)
        val secondTabs = LinearLayout(this)
        secondTabs.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("我的进展")) { switchMode(MODE_PROGRESS) }, LinearLayout.LayoutParams(0, -2, 1f))
        secondTabs.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("历史建议")) { switchMode(MODE_HISTORY) }, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(secondTabs)

        val labels = listOf(TerminalUiLocale.t("全部类别")) + LearningStudioService.moduleLabels.values.map { TerminalUiLocale.t(it) }
        moduleFilter = Spinner(this).apply {
            adapter = ArrayAdapter(this@LearningStudioActivity, android.R.layout.simple_spinner_dropdown_item, labels)
        }
        root.addView(moduleFilter)
        val requestedModule = savedInstanceState?.getString(STATE_MODULE) ?: intent.getStringExtra("module")
        LearningStudioService.moduleLabels.keys.indexOf(requestedModule).takeIf { it >= 0 }?.let { moduleFilter.setSelection(it + 1) }
        moduleFilter.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                if (::list.isInitialized) { offset = 0; refresh() }
            }
            override fun onNothingSelected(parent: AdapterView<*>?) = Unit
        }

        val controls = LinearLayout(this)
        controls.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("建议设置")) { showSuggestionSettings() }, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("立即更新")) {
            StudioAutomation.enqueueCheck(this, studentId)
            status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("已安排更新；可以继续使用应用，完成后会自动显示")
        }, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(controls)
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("从公共模板添加学习卡")) { showPublicLearningCards() })

        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(list)
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一页")) { offset += PAGE_SIZE; refresh() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("返回")) { finish() })

        val shell = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(palette.page) }
        identity = text(com.qxmatrix.terminallearning.TerminalUiLocale.f("当前学生：{0}", studentId), 18f); shell.addView(identity)
        shell.addView(ScrollView(this).apply { addView(root) }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(shell)

        worker.execute {
            val name = runCatching { StudentIndexRepository(this).requireExact(studentId).name }
            runOnUiThread { if (current()) identity.text = name.fold({ TerminalUiLocale.f("当前学生：{0}" , it) }, { TerminalUiLocale.t("学生档案读取失败") }) }
        }
        refresh()
    }

    override fun onDestroy() { generation++; worker.shutdownNow(); super.onDestroy() }
    override fun onResume() { super.onResume(); if (::studentId.isInitialized && !current()) finish() }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(STATE_MODE, mode)
        outState.putString(STATE_MODULE, selectedModule())
        outState.putInt(STATE_OFFSET, offset)
        super.onSaveInstanceState(outState)
    }

    private fun current() = !isFinishing && !isDestroyed &&
        getSharedPreferences(MainActivity.UI_CONTEXT_PREFS, MODE_PRIVATE)
            .getString(MainActivity.KEY_CURRENT_STUDENT_ID, "") == studentId

    private fun text(value: String, size: Float = 15f) = TextView(this).apply {
        text = value; textSize = size; setTextColor(palette.text); setPadding(8, 8, 8, 8)
    }
    private fun button(value: String, action: () -> Unit) = Button(this).apply {
        text = value; minHeight = 48
        setOnClickListener { if (current()) action() else finish() }
    }
    private fun switchMode(next: String) { mode = next; offset = 0; refresh() }
    private fun selectedModule(): String = if (!::moduleFilter.isInitialized || moduleFilter.selectedItemPosition <= 0) ""
        else LearningStudioService.moduleLabels.keys.elementAt(moduleFilter.selectedItemPosition - 1)

    private fun refresh() {
        if (!current()) { finish(); return }
        if (running || !::list.isInitialized) return
        val request = ++generation; val wantedMode = mode; val module = selectedModule(); val start = offset
        worker.execute {
            val result = runCatching { loadRows(ScopedContentRepository(this), wantedMode, module, start) }
            val diagnostic = runCatching {
                val db = BusinessDatabase.get(this)
                val key = if (module in ResearchUpdatePolicy.modules) "research-update:$studentId:$module" else "reference-update:$studentId:$module"
                if (module.isBlank()) null else db.tasks().metadata(key)?.let(::JSONObject)?.let { receipt ->
                    if (receipt.optString("state") in setOf("queued", "failed", "waiting_receipt")) receipt.optString("message").ifBlank { TerminalUiLocale.t("等待核对上次请求结果") } else null
                }
            }.getOrNull()
            runOnUiThread {
                if (request != generation || !current()) return@runOnUiThread
                list.removeAllViews()
                result.onSuccess { rows ->
                    status.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · {1} 项 · 第 {2} 页", modeLabel(wantedMode), rows.size, start / PAGE_SIZE + 1)
                    if (rows.isEmpty()) list.addView(text(emptyMessage(wantedMode)))
                    if (!diagnostic.isNullOrBlank()) list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.f("生成状态：{0}", TerminalUiLocale.systemMessage(diagnostic))))
                    rows.forEach { row ->
                        list.addView(button(rowLabel(row)) { details(row.id) })
                    }
                }.onFailure {
                    status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("暂时无法读取；原有记录已保留")
                    list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请稍后重试")))
                }
            }
        }
    }

    private fun loadRows(repo: ScopedContentRepository, wantedMode: String, module: String, start: Int): List<ScopedContentEntity> {
        val rows = when (wantedMode) {
            MODE_TODAY -> repo.list(studentId, listOf("artifact", "action"), 100).filter { row ->
                (row.kind == "artifact" && payloadModule(row) == "cards") || (row.kind == "action" && row.state in setOf("planned", "doing"))
            }
            MODE_PROGRESS -> repo.list(studentId, listOf("attempt", "review", "action", "action_event"), 100)
            MODE_HISTORY -> repo.list(studentId, listOf("artifact", "favorite", "draft", "decision"), 100)
            else -> repo.list(studentId, listOf("artifact"), 100).distinctBy(::payloadModule)
        }
        return rows.filter { module.isBlank() || payloadModule(it) == module }.drop(start).take(PAGE_SIZE)
    }

    private fun payloadModule(row: ScopedContentEntity): String = runCatching {
        val payload = JSONObject(row.payload)
        payload.optString("module").ifBlank {
            payload.optJSONObject("candidateSnapshot")?.optString("module")
                ?: payload.optJSONObject("evidenceSnapshot")?.optString("module").orEmpty()
        }
    }.getOrDefault("")

    private fun rowLabel(row: ScopedContentEntity): String {
        val sourceLeadOnly = row.kind == "artifact" && runCatching {
            LearningStudioPolicy.researchIsSourceLeadOnly(JSONObject(row.payload))
        }.getOrDefault(false)
        val kind = when (row.kind) {
            "artifact" -> if (sourceLeadOnly) TerminalUiLocale.t("来源线索") else if (payloadModule(row) == "cards") TerminalUiLocale.t("学习卡片") else TerminalUiLocale.t("参考建议")
            "favorite" -> TerminalUiLocale.t("已留存")
            "attempt" -> TerminalUiLocale.t("学习记录")
            "review" -> TerminalUiLocale.t("历史反馈")
            "action" -> TerminalUiLocale.t("下一步")
            "action_event" -> TerminalUiLocale.t("进展记录")
            "decision" -> TerminalUiLocale.t("不感兴趣")
            "draft" -> TerminalUiLocale.t("项目灵感")
            else -> TerminalUiLocale.t("记录")
        }
        val state = when (row.state) {
            "candidate", "available" -> if (payloadModule(row) in ResearchUpdatePolicy.modules) TerminalUiLocale.t("待核验") else TerminalUiLocale.t("可参考")
            "pending_review", "reviewed", "recorded" -> TerminalUiLocale.t("已记录")
            "planned" -> TerminalUiLocale.t("待开始")
            "doing" -> TerminalUiLocale.t("进行中")
            "done" -> TerminalUiLocale.t("已完成")
            "paused" -> TerminalUiLocale.t("已暂停")
            "ignored" -> TerminalUiLocale.t("不再显示")
            "restored" -> TerminalUiLocale.t("已恢复")
            "saved" -> TerminalUiLocale.t("已留存")
            "needs_user" -> TerminalUiLocale.t("项目灵感")
            else -> row.state
        }
        return "${row.title} · $kind · $state\n${row.updatedAt}"
    }

    private fun details(id: String) {
        worker.execute {
            val result = runCatching { ScopedContentRepository(this).exact(studentId, id) }
            runOnUiThread {
                if (!current()) return@runOnUiThread
                result.onSuccess { row -> showDetails(row) }
                    .onFailure { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("暂时无法打开；原记录仍保留") }
            }
        }
    }

    private fun showDetails(row: ScopedContentEntity) {
        val actions = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val payload = runCatching { JSONObject(row.payload) }.getOrNull()
        val content = when {
            row.kind == "attempt" && payload != null -> LearningStudioPolicy.readableAttempt(payload)
            row.kind in setOf("artifact", "favorite") && payload != null -> readable(payload)
            else -> row.payload.take(60_000)
        }
        actions.addView(text(content))
        val dialog = AlertDialog.Builder(this).setTitle(row.title)
            .setView(ScrollView(this).apply { addView(actions) }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).create()

        if (row.kind == "artifact" && payload != null) {
            val module = payload.optString("module")
            if (module == "cards") {
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("提交文字作答")) { dialog.dismiss(); answerText(row.id) })
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("提交作答文件（本地归档）")) {
                    answerVersion = row.id
                    startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type = "*/*"; addCategory(Intent.CATEGORY_OPENABLE) }, ANSWER_FILE)
                    dialog.dismiss()
                })
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享题目（无答案）")) {
                    val clean = LearningStudioPolicy.questionsOnly(payload)
                    startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, clean), TerminalUiLocale.t("分享练习题")))
                })
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打印题目／存为PDF（无答案）")) {
                    (getSystemService(PRINT_SERVICE) as android.print.PrintManager).print(TerminalUiLocale.t("学习练习"), QuestionsPrintAdapter(this, payload), null)
                })
            } else {
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择一项作为下一步")) { dialog.dismiss(); chooseNextStep(row) })
                if (module == "topics") actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("据此创建项目")) { dialog.dismiss(); chooseProjectIdea(row) })
                actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享参考摘要到云端")) { dialog.dismiss(); previewCloudSummary(row.id) })
            }
            actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("留存这份建议")) {
                dialog.dismiss(); background(TerminalUiLocale.t("正在留存…"), refreshAfter = true) {
                    ScopedContentRepository(this).favorite(studentId, row.id); TerminalUiLocale.t("已留存；历史版本不会被覆盖")
                }
            })
        } else if (row.kind == "favorite") {
            actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消留存")) {
                dialog.dismiss(); background(TerminalUiLocale.t("正在更新…"), refreshAfter = true) {
                    ScopedContentRepository(this).removeFavorite(studentId, row.id); TerminalUiLocale.t("已取消留存；历史建议仍保留")
                }
            })
        } else if (row.kind == "decision" && row.state == "ignored") {
            actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("重新显示这项建议")) {
                dialog.dismiss(); background(TerminalUiLocale.t("正在恢复…"), refreshAfter = true) {
                    ScopedContentRepository(this).restoreIgnored(studentId, row.id); TerminalUiLocale.t("已恢复显示")
                }
            })
        } else if (row.kind == "draft") {
            actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("据此创建项目")) {
                startActivity(Intent(this, MainActivity::class.java).putExtra("studioDraftId", row.id).putExtra("studioStudentId", studentId))
                dialog.dismiss()
            })
        } else if (row.kind == "action") {
            actions.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("更新我的进展")) { dialog.dismiss(); progressAction(row) })
        }
        dialog.show()
    }

    private fun chooseNextStep(row: ScopedContentEntity) {
        val items = JSONObject(row.payload).getJSONObject("result").getJSONArray("items")
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择一项参考建议"))
            .setItems(Array(items.length()) { items.getJSONObject(it).optString("title", TerminalUiLocale.f("建议 {0}", it + 1)) }) { _, index ->
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("接下来怎么处理？"))
                    .setItems(arrayOf(TerminalUiLocale.t("加入下一步"), TerminalUiLocale.t("不感兴趣"))) { _, action ->
                        background(TerminalUiLocale.t("正在保存…"), refreshAfter = true) {
                            val repo = ScopedContentRepository(this)
                            if (action == 0) { repo.adopt(studentId, row.id, index); TerminalUiLocale.t("已加入下一步") }
                            else { repo.ignore(studentId, row.id, index); TerminalUiLocale.t("以后不再优先显示这项建议") }
                        }
                    }.show()
            }.show()
    }

    private fun chooseProjectIdea(row: ScopedContentEntity) {
        val items = JSONObject(row.payload).getJSONObject("result").getJSONArray("items")
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择项目灵感"))
            .setItems(Array(items.length()) { items.getJSONObject(it).optString("title", TerminalUiLocale.f("项目灵感 {0}", it + 1)) }) { _, index ->
                background(TerminalUiLocale.t("正在准备项目…")) {
                    val draft = ScopedContentRepository(this).draft(studentId, row.id, index)
                    runOnUiThread {
                        if (current()) startActivity(Intent(this, MainActivity::class.java)
                            .putExtra("studioDraftId", draft.id).putExtra("studioStudentId", studentId))
                    }
                    TerminalUiLocale.t("已准备可编辑项目")
                }
            }.show()
    }

    private fun answerText(version: String) {
        val answer = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("写下作答"); minLines = 3 }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("提交文字作答")).setView(answer)
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存作答")) { _, _ ->
                val value = answer.text.toString()
                background(TerminalUiLocale.t("保存作答…"), refreshAfter = true) {
                    require(value.isNotBlank()) { "作答不能为空" }
                    ScopedContentRepository(this).attempt(studentId, version, JSONObject().put("text", value))
                    TerminalUiLocale.t("作答已保存并回流；参考建议和报告会在处理完成后更新")
                }
            }.show()
    }

    private fun showPublicLearningCards() {
        if (running) { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("已有操作处理中"); return }
        running = true; status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取已签名的公共学习卡…")
        worker.execute {
            val result = runCatching { PublicLearningCardService(this).available(studentId) }
            runOnUiThread {
                running = false
                if (!current()) return@runOnUiThread
                result.onFailure { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("暂时无法读取公共学习卡：{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)) }.onSuccess { choices ->
                    if (choices.isEmpty()) {
                        status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前年级暂无适用的公共学习卡")
                        return@onSuccess
                    }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择公共学习卡"))
                        .setItems(choices.map { "${it.subject} · ${it.locale} · ${it.prompt}" }.toTypedArray()) { _, index ->
                            val choice = choices[index]
                            mode = MODE_TODAY; offset = 0
                            background(TerminalUiLocale.t("正在创建学生专属学习卡…"), refreshAfter = true) {
                                PublicLearningCardService(this).instantiate(studentId, choice.templateRevision)
                                TerminalUiLocale.t("学习卡已加入今日学习；公共模板本身未写入学生档案")
                            }
                        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
                }
            }
        }
    }

    private fun progressAction(row: ScopedContentEntity) {
        val panel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val states = arrayOf("planned", "doing", "done", "paused")
        val choice = Spinner(this).apply {
            adapter = ArrayAdapter(this@LearningStudioActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf(TerminalUiLocale.t("待开始"), TerminalUiLocale.t("进行中"), TerminalUiLocale.t("已完成"), TerminalUiLocale.t("暂时搁置")))
            setSelection(states.indexOf(row.state).coerceAtLeast(0))
        }
        val note = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("补充说明（选填）"); minLines = 2 }
        panel.addView(choice); panel.addView(note)
        val operation = java.util.UUID.randomUUID().toString()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("更新我的进展")).setView(panel)
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存")) { _, _ ->
                val next = states[choice.selectedItemPosition]
                val reason = note.text.toString().trim().ifBlank { "用户更新进展" }
                background(TerminalUiLocale.t("保存进展…"), refreshAfter = true) {
                    ScopedContentRepository(this).actionProgress(studentId, row.id, row.state, next, reason, operation)
                    StudioAutomation.enqueueCheck(this, studentId)
                    TerminalUiLocale.t("进展已保存；系统会自动更新相关建议")
                }
            }.show()
    }

    private fun showSuggestionSettings() {
        worker.execute {
            val state = runCatching { Triple(StudioAutomation(this).enabled(studentId),
                ResearchUpdateService(this).networkEnabled(studentId), LearningReminderStore(this).enabled(studentId)) }
            runOnUiThread {
                if (!current()) return@runOnUiThread
                state.onFailure { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("暂时无法读取设置") }.onSuccess { (enabled, network, reminder) ->
                    // Huawei's AlertDialog implementation drops setItems when it is combined
                    // with setMessage. Keep all controls in a concrete, touch-sized view instead.
                    val panel = LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(18, 8, 18, 4)
                        addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.f("自动建议：{0}\n联网参考：{1}\n学习提醒：{2}", if (enabled) com.qxmatrix.terminallearning.TerminalUiLocale.t("已开启") else com.qxmatrix.terminallearning.TerminalUiLocale.t("已关闭"), if (network) com.qxmatrix.terminallearning.TerminalUiLocale.t("已允许") else com.qxmatrix.terminallearning.TerminalUiLocale.t("未允许"), if (reminder) com.qxmatrix.terminallearning.TerminalUiLocale.t("已开启") else com.qxmatrix.terminallearning.TerminalUiLocale.t("已关闭")), 17f))
                    }
                    var dialog: AlertDialog? = null
                    fun settingButton(label: String, action: () -> Unit) {
                        panel.addView(button(label) { dialog?.dismiss(); action() },
                            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
                    }
                    settingButton(if (enabled) TerminalUiLocale.t("关闭智能参考建议") else TerminalUiLocale.t("开启智能参考建议")) {
                        if (enabled) background(TerminalUiLocale.t("正在关闭…")) {
                                StudioAutomation(this).setEnabled(studentId, false); TerminalUiLocale.t("已关闭自动更新；已有建议继续保留")
                            } else confirmEnableAutomation()
                    }
                    settingButton(if (network) TerminalUiLocale.t("关闭联网参考建议") else TerminalUiLocale.t("允许联网参考建议")) {
                        if (network) background(TerminalUiLocale.t("正在关闭联网更新…")) {
                                ResearchUpdateService(this).setNetworkEnabled(studentId, false); TerminalUiLocale.t("已关闭联网更新；已有建议继续保留")
                            } else confirmNetworkPermission()
                    }
                    settingButton(if (reminder) TerminalUiLocale.t("关闭自动学习提醒") else TerminalUiLocale.t("开启自动学习提醒")) {
                        if (reminder) background(TerminalUiLocale.t("正在关闭提醒…")) {
                                LearningReminderStore(this).setEnabled(studentId, false); TerminalUiLocale.t("已关闭学习提醒")
                            } else confirmLearningReminder()
                    }
                    settingButton(TerminalUiLocale.t("立即更新")) { StudioAutomation.enqueueCheck(this, studentId); status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("已安排更新") }
                    dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("智能参考建议设置"))
                        .setView(panel).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("返回"), null).show()
                }
            }
        }
    }

    private fun confirmEnableAutomation() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("开启智能参考建议"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("系统会在资料、学习结果或项目信息变化后自动更新建议，并每月检查一次。建议仅供参考，不会替你报名、申请或修改档案。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("开启")) { _, _ ->
                background(TerminalUiLocale.t("正在开启…")) { StudioAutomation(this).setEnabled(studentId, true); TerminalUiLocale.t("已开启；系统将在后台分批更新") }
            }.show()
    }

    private fun confirmNetworkPermission() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("允许联网参考建议"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("联网时仅发送脱敏后的学习档案、年级、目标和必要结构化依据；不默认上传原始文件、照片、录音、完整对话或完整知识库。你可以随时关闭。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("允许")) { _, _ ->
                background(TerminalUiLocale.t("正在保存许可…")) {
                    StudioAutomation(this).setEnabled(studentId, true)
                    ResearchUpdateService(this).setNetworkEnabled(studentId, true)
                    TerminalUiLocale.t("已允许；八类参考建议将按额度分批自动更新")
                }
            }.show()
    }

    private fun confirmLearningReminder() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("开启自动学习提醒"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("每天最多提醒一次未完成的学习卡片和下一步。提醒只读取本地状态，不联网，也不会触发模型调用。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("开启")) { _, _ ->
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFICATION_PERMISSION)
                } else enableLearningReminder()
            }.show()
    }

    private fun enableLearningReminder() = background(TerminalUiLocale.t("正在开启提醒…")) {
        LearningReminderStore(this).setEnabled(studentId, true); TerminalUiLocale.t("已开启自动学习提醒")
    }

    private fun previewCloudSummary(versionId: String) {
        worker.execute {
            val prepared = runCatching { CloudSummaryService(this).prepare(studentId, versionId) }
            runOnUiThread {
                if (!current()) return@runOnUiThread
                prepared.onFailure { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("云分享未开始：{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)) }.onSuccess { preview ->
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享参考摘要"))
                        .setView(ScrollView(this).apply { addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.f("仅上传以下摘要；原件、完整档案、作答和本机路径不上传。\n\n{0}", preview.text))) })
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认上传")) { _, _ ->
                            if (current()) background(TerminalUiLocale.t("正在上传参考摘要…")) { CloudSummaryService(this).publish(preview) }
                        }.show()
                }
            }
        }
    }

    private fun readable(payload: JSONObject): String = buildString {
        val module = payload.optString("module")
        appendLine(TerminalUiLocale.f("{0} · {1}" , TerminalUiLocale.t(LearningStudioService.moduleLabels[module] ?: "参考建议"), payload.optString("createdAt")))
        appendLine(TerminalUiLocale.t("以下内容仅供参考，不替用户作决定。"))
        if (module in ResearchUpdatePolicy.modules) {
            val grade = payload.optJSONObject("inputSnapshot")?.optJSONObject("profile")?.optString("grade").orEmpty()
            appendLine(TerminalUiLocale.f("当前年级：{0}。搜索摘要仅供核对，报名资格、地区、年龄、时间及适用性须以主办方或机构最新原文为准。" , grade.ifBlank { TerminalUiLocale.t("未填写") }))
        }
        if (LearningStudioPolicy.researchIsSourceLeadOnly(payload)) {
            appendLine(TerminalUiLocale.t("来源线索不足以形成完整建议；标题可能是检索页面而非具体项目，资格、日期和适用性均须查证。"))
        }
        TerminalUiLocale.systemMessage(ResearchUpdatePolicy.expiryLabel(payload)).takeIf(String::isNotBlank)?.let { appendLine(it) }
        val items = payload.optJSONObject("result")?.optJSONArray("items") ?: return@buildString
        for (i in 0 until items.length()) {
            appendLine("\n${i + 1}.")
            val item = items.getJSONObject(i)
            val visibleFields = if (module == "cards") listOf("question") else LearningStudioPolicy.fields[module].orEmpty()
            visibleFields.forEach { field -> appendLine("$field：${item.optString(field)}") }
        }
        if (module == "cards") appendLine(TerminalUiLocale.t("\n答案与解析不会在作答前显示。"))
        appendLine(TerminalUiLocale.t("\n查看依据与历史"))
        val sources = payload.optJSONArray("sources")
        if (sources != null) for (i in 0 until sources.length()) {
            val source = sources.getJSONObject(i)
            val snapshot = payload.optJSONObject("inputSnapshot") ?: JSONObject()
            if (IndependentSearchPolicy.contradictsGrade(snapshot, SearchEvidence(source.optString("title"),
                    source.optString("url"), source.optString("excerpt")))) {
                appendLine(TerminalUiLocale.t("已隐藏明确不符合当前年级的来源；原记录保留。"))
                continue
            }
            appendLine("${source.optString("title")}\n${source.optString("url")}\n" + TerminalUiLocale.f("检索时间 {0}", source.optString("retrievedAt")))
            source.optString("excerpt").takeIf { it.isNotBlank() }?.let { appendLine(TerminalUiLocale.f("检索摘要（待核验）：{0}", it)) }
        }
        if (module in setOf("competitions", "pathways", "schools")) appendLine(TerminalUiLocale.t("请以官方最新通知为准。"))
    }

    private fun background(message: String, refreshAfter: Boolean = false, action: () -> String) {
        if (running) { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("已有操作处理中"); return }
        running = true; status.text = message
        worker.execute {
            val result = runCatching(action)
            runOnUiThread {
                running = false
                if (!current()) return@runOnUiThread
                status.text = result.map { TerminalUiLocale.systemMessage(it) }.getOrElse { TerminalUiLocale.f("操作暂未完成；原有记录已保留：{0}" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)) }
                if (refreshAfter) refresh()
            }
        }
    }

    @Deprecated("Legacy Activity result API")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != ANSWER_FILE || resultCode != RESULT_OK || !current()) return
        val uri = data?.data ?: return; val version = answerVersion ?: return; answerVersion = null
        background(TerminalUiLocale.t("校验并归档作答文件…"), refreshAfter = true) {
            val name = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) it.getString(0) else null
            } ?: error("无法读取文件名")
            val bytes = requireNotNull(contentResolver.openInputStream(uri)).use { it.readBytesBounded(AnswerFilePolicy.MAX_BYTES) }
            val mime = AnswerFilePolicy.validate(name, bytes)
            val imported = FileAssetService(this).importValidatedBytes(studentId, name, bytes, mime, "学习卡片作答", uri.toString())
            ScopedContentRepository(this).attempt(studentId, version,
                JSONObject().put("material", imported.getJSONObject("material")).put("sha256", ScopedContentPolicy.hash(bytes)))
            TerminalUiLocale.t("作答文件已归档并回流；参考建议和报告会在处理完成后更新")
        }
    }

    @Deprecated("Legacy permission result API")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != NOTIFICATION_PERMISSION || !current()) return
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) enableLearningReminder()
        else status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("未开启通知权限；其他功能不受影响")
    }

    private fun normalizeMode(value: String?): String = when (value) {
        MODE_TODAY, "action" -> MODE_TODAY
        MODE_PROGRESS, "attempt", "review", "action_event" -> MODE_PROGRESS
        MODE_HISTORY, "search", "favorite", "draft", "decision" -> MODE_HISTORY
        else -> MODE_SUGGESTIONS
    }
    private fun modeLabel(value: String) = when (value) {
        MODE_TODAY -> TerminalUiLocale.t("今日学习与下一步")
        MODE_PROGRESS -> TerminalUiLocale.t("我的进展")
        MODE_HISTORY -> TerminalUiLocale.t("历史建议")
        else -> TerminalUiLocale.t("为你生成的建议")
    }
    private fun emptyMessage(value: String) = when (value) {
        MODE_TODAY -> TerminalUiLocale.t("今天暂无待办。开启智能参考建议后，学习卡片和下一步会自动出现在这里。")
        MODE_PROGRESS -> TerminalUiLocale.t("完成学习卡片或更新下一步后，这里会显示进展。")
        MODE_HISTORY -> TerminalUiLocale.t("尚无历史建议；新建议生成后会自动保留版本。")
        else -> TerminalUiLocale.t("建议正在准备。请确认已开启智能参考建议；已有资料完成整理后会自动更新。")
    }

    companion object {
        const val EXTRA_STUDENT_ID = "studentId"
        const val EXTRA_INITIAL_MODE = "initialMode"
        private const val MODE_SUGGESTIONS = "suggestions"
        private const val MODE_TODAY = "today"
        private const val MODE_PROGRESS = "progress"
        private const val MODE_HISTORY = "history"
        private const val STATE_MODE = "studio_mode"
        private const val STATE_MODULE = "studio_module"
        private const val STATE_OFFSET = "studio_offset"
        private const val ANSWER_FILE = 804
        private const val NOTIFICATION_PERMISSION = 805
        private const val PAGE_SIZE = 50
    }
}
