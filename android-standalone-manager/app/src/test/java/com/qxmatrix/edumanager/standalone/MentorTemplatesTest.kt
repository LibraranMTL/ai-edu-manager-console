package com.qxmatrix.edumanager.standalone

import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject

class MentorTemplatesTest {
    private fun englishCatalog(): Map<String, String> {
        val catalog = JSONObject(requireNotNull(javaClass.classLoader?.getResourceAsStream("edu-ui-en.json"))
            .bufferedReader(Charsets.UTF_8).use { it.readText() })
        return catalog.keys().asSequence().associateWith { catalog.getString(it) }
    }

    @Test fun everyEnglishActionIncludesTheEntireProtocolAndPreservesOriginalScope() {
        val catalog = englishCatalog()
        val translate = { value: String ->
            if (value.any { it in '\u4e00'..'\u9fff' }) requireNotNull(catalog[value]) { "Missing English prompt resource: $value" }
            else catalog[value] ?: value
        }
        val studentName = "学生甲{0}"
        val projectName = "项目甲{1}"
        var checked = 0
        fun verify(prompt: String, protocol: HostMentorAction, project: Boolean) {
            assertTrue(prompt.contains(studentName))
            assertTrue(prompt.contains("student-a"))
            if (project) { assertTrue(prompt.contains(projectName)); assertTrue(prompt.contains("project-a")) }
            val owned = prompt.replace(studentName, "").replace(projectName, "")
            assertFalse("Untranslated English prompt: $owned", owned.any { it in '\u4e00'..'\u9fff' })
            assertTrue(prompt.contains("Respond in English"))
            assertTrue(prompt.contains(translate(protocol.role)))
            assertTrue(prompt.contains(translate(protocol.task)))
            protocol.workflow.forEach { assertTrue(prompt.contains(translate(it))) }
            assertTrue(prompt.contains(translate(protocol.output)))
            assertTrue(prompt.contains(translate(protocol.success)))
            if (protocol.boundary.isNotBlank()) assertTrue(prompt.contains(translate(protocol.boundary)))
            checked++
        }
        MentorTemplates.learningActions.forEachIndexed { group, actions -> actions.forEachIndexed { action, _ ->
            verify(MentorTemplates.learning(studentName, "student-a", group, action, translate), HostMentorActions.learning[group][action], false)
        } }
        MentorTemplates.projectActions.forEachIndexed { stage, actions -> actions.forEachIndexed { action, _ ->
            verify(MentorTemplates.project(studentName, "student-a", projectName, "project-a", stage, action, translate), HostMentorActions.project[stage][action], true)
        } }
        assertEquals(42, checked)
    }
    @Test fun allStudentTerminalTasksHaveScopedPrompts() {
        assertEquals(listOf(4, 4, 2, 4, 4), MentorTemplates.learningActions.map { it.size })
        assertEquals(List(6) { 4 }, MentorTemplates.projectActions.map { it.size })
        MentorTemplates.learningActions.forEachIndexed { g, actions -> actions.forEachIndexed { a, value ->
            val prompt = MentorTemplates.learning("学生甲", "student-a", g, a)
            assertTrue(prompt.contains(MentorTemplates.label(value)))
            assertTrue(prompt.contains("学生甲（student-a）"))
            assertTrue(prompt.contains(value.substringAfter('｜')))
            assertTrue(prompt.contains(HostMentorActions.learning[g][a].workflow.first()))
            assertTrue(prompt.contains(HostMentorActions.learning[g][a].output))
        } }
        MentorTemplates.projectActions.forEachIndexed { stage, actions -> actions.forEachIndexed { action, value ->
            val prompt = MentorTemplates.project("学生甲", "student-a", "项目甲", "project-a", stage, action)
            assertTrue(prompt.contains(value.substringAfter('｜')))
            assertTrue(prompt.contains(HostMentorActions.project[stage][action].workflow.first()))
            assertTrue(prompt.contains(HostMentorActions.project[stage][action].boundary))
            assertTrue(prompt.contains("学生甲（student-a）"))
            assertTrue(prompt.contains("项目甲（project-a）"))
        } }
    }
    @Test(expected = IllegalArgumentException::class) fun missingStudentCannotGeneratePrompt() {
        MentorTemplates.learning("", "student-a", 0, 0)
    }
    @Test(expected = IllegalArgumentException::class) fun missingProjectCannotGeneratePrompt() {
        MentorTemplates.project("学生甲", "student-a", "", "project-a", 0, 0)
    }
}
