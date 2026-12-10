package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.UiSystemMessageTranslator
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class UiSystemMessageTranslatorTest {
    private val catalog = JSONObject(requireNotNull(javaClass.classLoader?.getResourceAsStream("edu-ui-en.json"))
        .bufferedReader(Charsets.UTF_8).use { it.readText() }).let { json ->
        json.keys().asSequence().associateWith { json.getString(it) }
    }
    private val translator = UiSystemMessageTranslator(catalog)

    @Test fun httpStudentSessionReceiptsTranslateOnlyKnownHostMessages() {
        assertEquals("HTTP 400: The student ID format or check digit is invalid. Enter it again or scan the code.",
            translator.translate("HTTP 400: 学生 ID 格式或校验位不正确，请重新输入或扫码。"))
        assertEquals("HTTP 502: provider 原始细节", translator.translate("HTTP 502: provider 原始细节"))
        assertEquals("Host activated: Platform edition", UiSystemMessageTranslator.format(
            catalog.getValue("主机已激活：{0}"), catalog.getValue("平台版")))
    }

    @Test fun persistedSystemErrorsAreLocalizedWithoutRewritingTheReceipt() {
        val receipt = JSONObject().put("message", "来源未在输入或检索回执中出现").put("state", "failed")
        val original = receipt.toString()
        assertEquals("The source is missing from the input or search receipts", translator.translate(receipt.getString("message")))
        assertEquals(original, receipt.toString())
        assertEquals("This provider does not support the verified search source contract", translator.translate("此供应商未接入真实搜索来源合同"))
    }

    @Test fun historicalProjectQueueCompletionIsEnglishAtTheDisplayBoundary() {
        val receipt = JSONObject().put("status", "completed").put("message", "已处理 1 份固定资料")
        val original = receipt.toString()
        assertEquals("Processed 1 pinned materials", translator.translate(receipt.getString("message")))
        assertEquals("Processed 12 pinned materials", translator.translate("已处理 12 份固定资料"))
        assertEquals(original, receipt.toString())
    }

    @Test fun dynamicFeedbackPreservesNamesQuotesAndPlaceholderCharacters() {
        val source = "已为 学生甲{0} 建立学生知识库、原始资料库和学情分析汇总。"
        val result = translator.translate(source)
        assertTrue(result.contains("学生甲{0}"))
        assertFalse(result.replace("学生甲{0}", "").any { it in '\u4e00'..'\u9fff' })
        assertEquals("学生甲的原始报告内容。", translator.translate("学生甲的原始报告内容。"))
        assertEquals("Provider returned CUSTOM_ERROR", translator.translate("Provider returned CUSTOM_ERROR"))
        assertNull(translator.translate(null))
    }

    @Test fun historicalAutomaticSummariesAndStudioDiagnosticsAreEnglish() {
        assertEquals("Processed 0 materials", translator.translate("处理 0 份"))
        assertEquals("Processed 12 materials; 3 groups did not complete", translator.translate("处理 12 份；未完成 3 组"))
        assertEquals("Card review failed; the original version is retained", translator.translate("卡片复核未通过，原版本保留"))
        val unknown = translator.translate("模型请求结果未知，未自动重试；请检查联网和任务诊断。")
        assertTrue(unknown.contains("unknown"))
        assertTrue(unknown.contains("not retried automatically"))
        assertFalse(unknown.any { it in '\u4e00'..'\u9fff' })
    }

    @Test fun projectQueueRecoveryMessagesKeepTheirNoRetryMeaning() {
        val messages = listOf("等待系统执行", "上次模型/写入结果未知，请核对知识文件和计费，不自动重试",
            "已核对本机检查点和固定来源并恢复产物；未再次调用模型", "上次执行结果未知，请核对资料和计费；不会自动重试",
            "正在使用固定资料版本生成知识候选", "项目资料消化失败", "用户已核对并结束未知任务；不自动重试",
            "用户授权固定资料单次重试；原结果仍为未知", "用户授权单次重试，等待系统执行",
            "项目学生关联在执行前变化，保留固定资料并停止自动消化", "自动任务未完成")
        messages.forEach { source ->
            val translated = translator.translate(source)
            assertNotEquals(source, translated)
            assertFalse(translated.any { it in '\u4e00'..'\u9fff' })
        }
        assertTrue(translator.translate(messages[1]).contains("no automatic retry"))
        assertTrue(translator.translate(messages[7]).contains("original result remains unknown"))
    }

    @Test fun genericLayoutTemplatesCannotTranslateArbitrarySourceContent() {
        val source = "中文原文 · 项目原文"
        assertEquals(source, translator.translate(source))
        val guarded = UiSystemMessageTranslator(mapOf("学生范围 {0} / {0}" to "Student scope {0} / {0}"))
        assertEquals("学生范围 甲 / 乙", guarded.translate("学生范围 甲 / 乙"))
        assertEquals("Student 学生甲{0} / project 项目甲{1}",
            UiSystemMessageTranslator.format("Student {1} / project {0}", "项目甲{1}", "学生甲{0}"))
    }

    @Test fun skinLayoutAutomationAndLearningFiltersHaveEnglishLabels() {
        val labels = UiSkin.entries.map { it.label } + UiLayoutMode.entries.map { it.label } +
            AutomationMode.entries.map { it.label } + LearningStudioService.moduleLabels.values +
            MentorTemplates.learningGroups + MentorTemplates.projectStages +
            listOf("queued", "running", "waiting_network", "waiting_quota", "needs_user", "unknown", "succeeded", "failed", "cancelled", "superseded").map(TaskCenterPolicy::label) +
            EducationPublicationPolicy.TEMPLATES.flatMap { listOf(it.name, it.description) } + listOf("每周行动建议", "已激活", "永久")
        labels.forEach {
            val english = requireNotNull(catalog[it]) { "Missing menu resource: $it" }
            assertFalse(english, english.any { char -> char in '\u4e00'..'\u9fff' })
        }
    }
}
