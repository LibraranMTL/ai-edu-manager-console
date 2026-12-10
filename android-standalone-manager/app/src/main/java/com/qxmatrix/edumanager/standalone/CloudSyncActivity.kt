package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.TerminalUiLocale

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.util.concurrent.Executors

/** User-facing cloud scope, delivery receipts, explicit originals and candidate inbox. */
class CloudSyncActivity : Activity() {
    private lateinit var studentId: String
    private lateinit var palette: UiPalette
    private lateinit var status: TextView
    private lateinit var list: LinearLayout
    private var expertIntent = false
    private var sourcePage = ""
    private var reportType = ""
    private var reportRevision = ""
    private var suggestedCategories = emptyList<String>()
    private val worker = Executors.newSingleThreadExecutor()
    private var generation = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        com.qxmatrix.terminallearning.TerminalUiLocale.initialize(this)
        studentId = intent.getStringExtra(EXTRA_STUDENT_ID).orEmpty()
        expertIntent = intent.getBooleanExtra(EXTRA_EXPERT_INTENT, false)
        sourcePage = intent.getStringExtra(EXTRA_SOURCE_PAGE).orEmpty()
        reportType = intent.getStringExtra(EXTRA_REPORT_TYPE).orEmpty()
        reportRevision = intent.getStringExtra(EXTRA_REPORT_REVISION).orEmpty()
        suggestedCategories = intent.getStringArrayListExtra(EXTRA_SUGGESTED_CATEGORIES).orEmpty().filter { it in CATEGORY_ORDER }
        if (studentId.isBlank()) { finish(); return }
        val ui = UiPreferences(this); ui.applyOrientation(this); palette = ui.palette()
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(14), dp(16), dp(12)); setBackgroundColor(palette.page) }
        status = text(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取云同步状态…"), 21f); root.addView(status)
        if (expertIntent) {
            root.addView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(18), dp(14), dp(18), dp(14))
                YouthUi.applyExpertCard(this, palette)
                addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.t("请求真人专家解读咨询"), 20f).apply { setTextColor(android.graphics.Color.rgb(25, 50, 74)) })
                val reportContext = if (reportType.isBlank()) "" else TerminalUiLocale.f("\n报告：{1} · 修订：{0}" , reportRevision.ifBlank { TerminalUiLocale.t("尚未生成") }, reportType)
                val suggested = if (suggestedCategories.isEmpty()) "" else TerminalUiLocale.f("\n建议资料范围：{0}" , suggestedCategories.joinToString("、", transform = ::categoryLabel))
                val origin = when (sourcePage) { "android_report" -> TerminalUiLocale.t("教育档案"); "android_project" -> TerminalUiLocale.t("项目成果"); else -> TerminalUiLocale.t("学情工作台首页") }
                addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.f("来自{0}。请核对当前学生和各类资料范围；平台会在用户授权后派遣专家一对一解读咨询。本页不会自动创建咨询单。{1}{2}", origin, reportContext, suggested), 14f).apply { setTextColor(android.graphics.Color.rgb(55, 65, 81)) })
            })
        }
        root.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.t("各类资料分别选择并确认授权。原始照片、录音、视频和本地知识库不会自动镜像。"), 13f))
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生基础信息字段预览")) { showProfilePreview() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择资料同步范围")) { showScopeDialog() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("逐项选择学习资料原件")) { showMaterialDialog() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择并确认上传报告版本")) { showReportVersions() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("关闭资料上传授权")) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("关闭后续上传？"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机立即停止后续上传，并在联网后同步关闭云端上传开关。已上传或已下载的资料不会自动删除。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认关闭")) { _, _ -> worker.execute {
                    val result = runCatching { CloudReportSync(this).setUpload(studentId, false) }
                    runOnUiThread { result.onSuccess { refresh() }.onFailure { message(TerminalUiLocale.t("关闭未完成"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请重试")) } }
                } }.show()
        })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端成果收件箱")) { showInbox() })
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("受限远程 Agent 任务")) { showRemoteAgentActions() })
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(ScrollView(this).apply { addView(list) }, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(button(com.qxmatrix.terminallearning.TerminalUiLocale.t("返回")) { finish() })
        setContentView(root)
        if (expertIntent) root.post { showScopeDialog() }
    }

    override fun onResume() { super.onResume(); refresh() }
    override fun onPause() { generation++; super.onPause() }
    override fun onDestroy() { generation++; worker.shutdownNow(); super.onDestroy() }

    private fun refresh() {
        val request = ++generation
        worker.execute {
            val result = runCatching {
                val student = StudentIndexRepository(this).requireExact(studentId)
                Triple(student, CloudReportSync(this).status(studentId), CloudSyncReceiptStore(this).list(studentId).take(100))
            }
            runOnUiThread {
                if (request != generation || isFinishing || isDestroyed) return@runOnUiThread
                list.removeAllViews()
                result.onSuccess { (student, cloud, receipts) ->
                    status.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 云同步", student.name)
                    val expiry = if (cloud.authorizationExpiresAt == CloudUploadAuthorizationPolicy.UNTIL_REVOKED) TerminalUiLocale.t("直到关闭授权") else if (cloud.authorizationExpiresAt > 0) java.text.DateFormat.getDateTimeInstance().format(java.util.Date(cloud.authorizationExpiresAt)) else TerminalUiLocale.t("尚未确认")
                    list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.f("自动同步：{0}\n基础字段：{1}\n资料类别：{2}\n用途：{3}\n有效至：{4}\n最近送达：{5}{6}", if (cloud.enabled) com.qxmatrix.terminallearning.TerminalUiLocale.t("已开启") else com.qxmatrix.terminallearning.TerminalUiLocale.t("已关闭"), cloud.profileFields.map(::profileFieldLabel).joinToString("、").ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("未选择") }, cloud.materialCategories.map(::categoryLabel).joinToString("、").ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("未选择") }, if (cloud.authorizationPurpose == "expert_interpretation") com.qxmatrix.terminallearning.TerminalUiLocale.t("真人专家解读咨询") else com.qxmatrix.terminallearning.TerminalUiLocale.t("云端文档同步"), expiry, if (cloud.lastSyncAt > 0) java.text.DateFormat.getDateTimeInstance().format(java.util.Date(cloud.lastSyncAt)) else com.qxmatrix.terminallearning.TerminalUiLocale.t("尚无"), if (cloud.lastError.isBlank()) "" else TerminalUiLocale.f("\n最近同步未完成：{0}" , TerminalUiLocale.systemMessage(cloud.lastError))), 15f))
                    list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.t("同步结果"), 18f))
                    if (receipts.isEmpty()) list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无回执。"), 14f))
                    receipts.forEach { row -> list.addView(text("${receiptLabel(row.optString("status"))} · ${row.optString("time")}\n${TerminalUiLocale.systemMessage(row.optString("detail"))}", 14f)) }
                }.onFailure { status.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("云同步状态读取失败"); list.addView(text(com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原记录保留"), 14f)) }
            }
        }
    }

    private fun showProfilePreview() {
        worker.execute {
            val result = runCatching {
                val student = StudentIndexRepository(this).requireExact(studentId)
                val allowed = CloudReportSync(this).status(studentId).profileFields
                listOf("displayName" to student.name, "grade" to student.grade, "school" to student.school, "learningGoal" to student.goal,
                    "currentRegion" to student.planningProfile.currentRegion, "birthday" to student.planningProfile.birthDate)
                    .filter { it.first in allowed }
                    .filter { it.second.isNotBlank() }.joinToString("\n") { "${profileFieldLabel(it.first)}：${it.second}" }
            }
            runOnUiThread { AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("开启云同步后发送的基础字段"))
                .setMessage(result.getOrElse { TerminalUiLocale.f("读取失败：{0}" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)) }.ifBlank { TerminalUiLocale.t("当前没有可发送的非空基础字段。健康资料不在此范围，仍需独立许可。") } + TerminalUiLocale.t("\n\n健康资料默认关闭，不随这些字段发送。"))
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("知道了"), null).show() }
        }
    }

    private fun showScopeDialog() {
        val sync = CloudReportSync(this); val cloud = sync.status(studentId)
        if (!cloud.configured) { message(TerminalUiLocale.t("尚未开通"), TerminalUiLocale.t("请先从学情报告的云端菜单开通当前学生。")) ; return }
        val fieldIds = CloudUploadAuthorizationPolicy.PROFILE_FIELDS
        val ids = fieldIds.map { "profile:$it" } + CATEGORY_ORDER.map { "category:$it" }
        val checked = BooleanArray(ids.size) { ids[it] in cloud.materialCategories }
        ids.forEachIndexed { index, id -> checked[index] = when {
            id.startsWith("profile:") -> id.removePrefix("profile:") in cloud.profileFields
            else -> id.removePrefix("category:") in cloud.materialCategories
        } }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择本次授权范围（学习资料原件须另行逐项选择）"))
            .setMultiChoiceItems(ids.map { id -> if (id.startsWith("profile:")) TerminalUiLocale.f("基础信息 · {0}" , profileFieldLabel(id.removePrefix("profile:"))) else TerminalUiLocale.f("资料 · {0}" , categoryLabel(id.removePrefix("category:"))) }.toTypedArray(), checked) { _, which, value -> checked[which] = value }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认许可")) { _, _ ->
                val selectedFields = ids.filterIndexed { index, id -> checked[index] && id.startsWith("profile:") }
                    .map { it.removePrefix("profile:") }.toMutableSet().apply { if (isNotEmpty()) add("displayName") }
                val selectedCategories = ids.filterIndexed { index, id -> checked[index] && id.startsWith("category:") }
                    .map { it.removePrefix("category:") }.toSet()
                confirmUploadAuthorization(sync, selectedFields, selectedCategories)
            }.show()
    }

    private fun confirmUploadAuthorization(sync: CloudReportSync, fields: Set<String>, categories: Set<String>) {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认上传授权"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅上传所选范围内的资料。规划总览和学前阶段报告授权90天后到期，届时需重新确认；其他既有类别可持续至关闭授权。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("授权并开始上传")) { _, _ ->
                val expiresAt = if (categories.any { it in setOf("planning_overview", "preschool_stage_report") }) System.currentTimeMillis() + 90L * 24 * 60 * 60 * 1000 else CloudUploadAuthorizationPolicy.UNTIL_REVOKED
                val purpose = if (expertIntent) "expert_interpretation" else "document_sync"
                worker.execute {
                    val result = runCatching { sync.setUploadScope(studentId, fields, categories, purpose, expiresAt) }
                    runOnUiThread { result.onSuccess { refresh() }.onFailure { message(TerminalUiLocale.t("许可未更新"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原许可保持不变")) } }
                }
            }.show()
    }

    private fun showReportVersions() {
        worker.execute {
            val result=runCatching { CloudReportSync(this).reportUploadVersions(studentId) }
            runOnUiThread { result.onSuccess { versions->
                if(versions.isEmpty()){message(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无报告"),com.qxmatrix.terminallearning.TerminalUiLocale.t("请先生成并保存报告。"));return@onSuccess}
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择报告版本"))
                    .setItems(versions.map { it.optString("title")+" · "+it.optString("createdAt")+" · "+it.optString("reportLocale") }.toTypedArray()){_,index->
                        val selected=versions[index]
                        AlertDialog.Builder(this).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认上传选定版本？")+"\n"+selected.optString("title"))
                            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"),null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认")){_,_->worker.execute {
                                val uploaded=runCatching { CloudReportSync(this).uploadReportVersion(studentId,selected.getString("id")) }
                                runOnUiThread { uploaded.onSuccess { refresh() }.onFailure { message(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传未完成"),com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) } }
                            }}.show()
                    }.show()
            }.onFailure { message(com.qxmatrix.terminallearning.TerminalUiLocale.t("读取失败"),com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) } }
        }
    }
    private fun showMaterialDialog() {
        val sync = CloudReportSync(this); val cloud = sync.status(studentId)
        if ("learning_material" !in cloud.materialCategories) { message(TerminalUiLocale.t("尚未授权学习资料"), TerminalUiLocale.t("请先在资料同步范围中开启“学习资料”。")) ; return }
        worker.execute {
            val result = runCatching { FileAssetService(this).materials(studentId).take(200) to sync.selectedRawMaterials(studentId) }
            runOnUiThread {
                result.onFailure { message(TerminalUiLocale.t("资料读取失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原选择保持不变")) }.onSuccess { (materials, selected) ->
                    if (materials.isEmpty()) { message(TerminalUiLocale.t("没有学习资料"), TerminalUiLocale.t("请先导入资料。")) ; return@onSuccess }
                    val checked = BooleanArray(materials.size) { materials[it].optString("id") in selected }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("逐项选择原件（最大 20 MB/份）"))
                        .setMultiChoiceItems(materials.map { "${it.optString("fileName")} · ${it.optLong("size") / 1024} KB" }.toTypedArray(), checked) { _, which, value -> checked[which] = value }
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存选择")) { _, _ -> worker.execute {
                            val saved = runCatching { materials.forEachIndexed { index, item -> sync.selectRawMaterial(studentId, item.getString("id"), checked[index]) } }
                            runOnUiThread { saved.onSuccess { refresh() }.onFailure { message(TerminalUiLocale.t("选择未完整保存"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请重试")) } }
                        } }.show()
                }
            }
        }
    }

    private fun showInbox() {
        val sync = CloudReportSync(this)
        if (!sync.cloudInboxEnabled(studentId)) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("开通成果收件箱"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("这会为本机另建只读许可。上传许可不会自动产生读取许可；远程 Agent 结果仍只作为候选，必须再次确认学生、来源和内容。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("开通")) { _, _ -> worker.execute {
                    val result = runCatching { sync.enableCloudInbox(studentId) }
                    runOnUiThread { result.onSuccess { message(TerminalUiLocale.t("已开通"), TerminalUiLocale.t("现在可以查看发给本机的候选成果。")) }.onFailure { message(TerminalUiLocale.t("开通失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("上传许可未改变")) } }
                } }.show()
            return
        }
        worker.execute {
            val result = runCatching { sync.listCloudInbox(studentId) }
            runOnUiThread {
                result.onFailure { message(TerminalUiLocale.t("收件箱读取失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("本地知识未改变")) }.onSuccess { rows ->
                    if (rows.isEmpty()) { message(TerminalUiLocale.t("成果收件箱"), TerminalUiLocale.t("当前没有待确认成果。")) ; return@onSuccess }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择候选成果"))
                        .setItems(rows.map { "${it.optString("provider")} · ${it.optString("taskType")} · ${it.optString("status")}" }.toTypedArray()) { _, which -> leaseAndReview(rows[which]) }.show()
                }
            }
        }
    }

    private fun leaseAndReview(summary: JSONObject) {
        val sync = CloudReportSync(this); val submissionId = summary.getString("submissionId")
        worker.execute {
            val result = runCatching { sync.leaseCloudInbox(studentId, submissionId) }
            runOnUiThread {
                result.onFailure { message(TerminalUiLocale.t("候选读取失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("本地知识未改变")) }.onSuccess { leased ->
                    val payload = leased.optJSONObject("payload") ?: JSONObject()
                    val projectId = leased.optString("projectId")
                    val projectValid = projectId.isBlank() || ProjectRepository(this).list().any { it.id == projectId && studentId in it.studentIds }
                    if (!projectValid) {
                        worker.execute { runCatching { sync.settleCloudInbox(studentId, submissionId, leased.getString("leaseId"), false, "项目范围不属于当前学生") } }
                        message(TerminalUiLocale.t("成果已隔离"), TerminalUiLocale.t("项目范围与当前学生不一致，未写入候选知识。"))
                        return@onSuccess
                    }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认学生、来源和候选内容"))
                        .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("学生：{0}\n来源：{1}\n项目：{2}\n指纹：{3}\n\n{4}", StudentIndexRepository(this).requireExact(studentId).name, leased.optString("provider"), projectId.ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("无") }, leased.optString("contentSha256"), payload.toString(2).take(3000)))
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂不接收"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存为候选")) { _, _ -> worker.execute {
                            val saved = runCatching {
                                val row = ScopedContentRepository(this).insertInboxCandidate(studentId, submissionId, leased.optString("provider"), payload, leased.getString("contentSha256"), projectId)
                                sync.settleCloudInbox(studentId, submissionId, leased.getString("leaseId"), true)
                                row
                            }
                            runOnUiThread { saved.onSuccess { message(TerminalUiLocale.t("已保存为候选"), TerminalUiLocale.t("未直接修改成长模型、报告或已确认知识。")) }.onFailure { message(TerminalUiLocale.t("保存未完成"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原知识保持不变")) } }
                        } }.show()
                }
            }
        }
    }

    private fun showRemoteAgentActions() {
        val sync = CloudReportSync(this)
        if (!sync.cloudInboxEnabled(studentId)) { message(TerminalUiLocale.t("尚未开通成果收件箱"), TerminalUiLocale.t("远程 Agent 必须使用独立只读许可并把结果送入候选收件箱。请先开通成果收件箱。")) ; return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("受限远程 Agent"))
            .setItems(arrayOf(TerminalUiLocale.t("发起 15 分钟只读任务"), TerminalUiLocale.t("查看任务状态"))) { _, which -> if (which == 0) issueRemoteAgent() else showRemoteAgentStatuses() }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).show()
    }

    private fun issueRemoteAgent() {
        val sync = CloudReportSync(this); val cloud = sync.status(studentId)
        val choices = listOf(TerminalUiLocale.t("资料整理建议") to "material_digest_candidate", TerminalUiLocale.t("规划候选核验") to "planning_candidate_review", TerminalUiLocale.t("学习卡片草案") to "learning_card_candidate")
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择任务（只读）"))
            .setItems(choices.map { it.first }.toTypedArray()) { _, which ->
                val taskType = choices[which].second
                val providers = listOf("codex" to "Codex", "workbuddy" to "WorkBuddy")
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择远程执行器")).setItems(providers.map { it.second }.toTypedArray()) providerChoice@{ _, providerIndex ->
                    val categories = cloud.materialCategories
                    if (categories.isEmpty()) { message(TerminalUiLocale.t("没有可读资料范围"), TerminalUiLocale.t("请先选择至少一类云同步资料并等待送达。")) ; return@providerChoice }
                    worker.execute {
                        val result = runCatching { sync.issueRemoteAgentSession(studentId, providers[providerIndex].first, taskType, categories) }
                        runOnUiThread {
                            result.onFailure { message(TerminalUiLocale.t("任务未发起"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("许可未扩大")) }.onSuccess { session ->
                                val handoff = JSONObject().put("service", sync.serviceAddress()).put("sessionId", session.getString("sessionId"))
                                    .put("sessionToken", session.getString("sessionToken")).put("provider", session.getString("provider"))
                                    .put("taskId", session.getString("taskId")).put("executionId", session.getString("executionId"))
                                    .put("taskType", session.getString("taskType")).put("expiresAt", session.getLong("expiresAt"))
                                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("任务会话已创建"))
                                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("会话 15 分钟后失效，只能读取所选学生与资料类别；结果只能提交到候选收件箱。将下面的临时任务交给受信任的 Windows 或云端执行器。"))
                                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享临时任务")) { _, _ ->
                                        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_TEXT, handoff.toString()), TerminalUiLocale.t("发送给远程执行器")))
                                    }.show()
                            }
                        }
                    }
                }.show()
            }.show()
    }

    private fun showRemoteAgentStatuses() {
        val sync = CloudReportSync(this)
        worker.execute {
            val result = runCatching { sync.remoteAgentStatuses(studentId) }
            runOnUiThread {
                result.onFailure { message(TerminalUiLocale.t("状态读取失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("不会重新发起任务")) }.onSuccess { rows ->
                    if (rows.isEmpty()) { message(TerminalUiLocale.t("远程任务"), TerminalUiLocale.t("本机还没有发起过远程任务。")) ; return@onSuccess }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("远程任务状态"))
                        .setItems(rows.map { "${it.optString("taskType")} · ${it.optString("status")}\n${it.optString("sessionId").takeLast(12)}" }.toTypedArray()) { _, which ->
                            val row = rows[which]; AlertDialog.Builder(this).setTitle(row.optString("taskType"))
                                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("状态：{0}\n创建：{1}\n到期：{2}\n成果：{3}", row.optString("status"), java.util.Date(row.optLong("createdAt")), java.util.Date(row.optLong("expiresAt")), row.optString("resultSubmissionId").ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未提交") }))
                                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("撤销未完成会话")) { _, _ -> worker.execute {
                                    val revoked = runCatching { sync.revokeRemoteAgentSession(studentId, row.getString("sessionId")) }
                                    runOnUiThread { revoked.onSuccess { message(TerminalUiLocale.t("撤销请求已记录"), TerminalUiLocale.t("已完成或已入收件箱的成果不会被删除。")) }.onFailure { message(TerminalUiLocale.t("撤销失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请刷新状态")) } }
                                } }.show()
                        }.show()
                }
            }
        }
    }

    private fun categoryLabel(id: String) = MaterialCategoryContract.label(id,getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN")=="en")
    private fun profileFieldLabel(id: String) = com.qxmatrix.terminallearning.TerminalUiLocale.t(when (id) { "displayName" -> "姓名"; "grade" -> "年级"; "school" -> "学校"; "learningGoal" -> "学习目标"; "currentRegion" -> "地区"; "phone" -> "电话"; "email" -> "邮箱"; "birthday" -> "生日"; "address" -> "地址"; "guardian" -> "监护人"; else -> id })
    private fun receiptLabel(status: String) = com.qxmatrix.terminallearning.TerminalUiLocale.t(when (status) { "queued" -> "等待发送"; "network_recovered" -> "网络恢复"; "delivered" -> "已送达"; "withdrawn" -> "已撤回后续发送"; "failed" -> "同步未完成"; else -> status })
    private fun message(title: String, body: String) { AlertDialog.Builder(this).setTitle(title).setMessage(body).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("知道了"), null).show() }
    private fun text(value: String, size: Float) = TextView(this).apply { text = value; textSize = size; setTextColor(palette.text); setPadding(0, dp(8), 0, dp(8)) }
    private fun button(label: String, action: () -> Unit) = Button(this).apply { text = label; YouthUi.applyButton(this, palette, YouthButtonRole.COMPACT); setOnClickListener { action() } }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        const val EXTRA_STUDENT_ID = "student_id"
        const val EXTRA_EXPERT_INTENT = "expert_intent"
        const val EXTRA_SOURCE_PAGE = "source_page"
        const val EXTRA_REPORT_TYPE = "report_type"
        const val EXTRA_REPORT_REVISION = "report_revision"
        const val EXTRA_SUGGESTED_CATEGORIES = "suggested_categories"
        private val CATEGORY_ORDER = MaterialCategoryContract.ids
    }
}
