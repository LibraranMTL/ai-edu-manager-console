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

    @Test fun persistedSystemErrorsAreLocalizedWithoutRewritingTheReceipt() {
        val receipt = JSONObject().put("message", "来源未在输入或检索回执中出现").put("state", "failed")
        val original = receipt.toString()
        assertEquals("The source is missing from the input or search receipts", translator.translate(receipt.getString("message")))
        assertEquals(original, receipt.toString())
        assertEquals("This provider does not support the verified search source contract", translator.translate("此供应商未接入真实搜索来源合同"))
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
