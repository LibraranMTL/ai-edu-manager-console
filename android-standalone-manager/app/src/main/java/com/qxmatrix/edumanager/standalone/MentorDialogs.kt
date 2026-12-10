package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.TerminalUiLocale
import android.app.Activity
import android.app.AlertDialog
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.webkit.WebView
import android.widget.Toast

object MentorDialogs {
    private fun valid(activity: Activity, student: StudentRecord, project: ProjectRecord? = null): Boolean {
        if (activity.isFinishing || activity.isDestroyed) return false
        val current = activity.getSharedPreferences(MainActivity.UI_CONTEXT_PREFS, Context.MODE_PRIVATE)
            .getString(MainActivity.KEY_CURRENT_STUDENT_ID, "")
        if (current != student.id) return false
        return runCatching {
            StudentIndexRepository(activity).requireExact(student.id)
            if (project != null) {
                val fresh = ProjectRepository(activity).requireExact(project.id)
                require(student.id in fresh.studentIds && fresh.status !in setOf("archived", "sealed"))
            }
        }.isSuccess
    }

    private fun check(activity: Activity, student: StudentRecord, project: ProjectRecord? = null): Boolean {
        if (valid(activity, student, project)) return true
        Toast.makeText(activity, TerminalUiLocale.t("学生或项目范围已变化，请重新选择"), Toast.LENGTH_LONG).show()
        return false
    }

    fun learning(activity: Activity, student: StudentRecord) {
        TerminalUiLocale.initialize(activity)
        if (!check(activity, student)) return
        AlertDialog.Builder(activity).setTitle(TerminalUiLocale.t("学习导师 · 学习模式"))
            .setItems(MentorTemplates.learningGroups.map { TerminalUiLocale.t(it) }.toTypedArray()) { _, group ->
                if (check(activity, student)) AlertDialog.Builder(activity)
                    .setTitle(TerminalUiLocale.f("学习导师 · {0}" , TerminalUiLocale.t(MentorTemplates.learningGroups[group])))
                    .setItems(MentorTemplates.learningActions[group].map { TerminalUiLocale.t(it) }.toTypedArray()) { _, action ->
                        if (check(activity, student)) preview(activity, student, null,
                            TerminalUiLocale.f("学习导师 · {0}" , MentorTemplates.label(TerminalUiLocale.t(MentorTemplates.learningActions[group][action]))),
                            MentorTemplates.learning(student.name, student.id, group, action, TerminalUiLocale::t))
                    }.setNegativeButton(TerminalUiLocale.t("返回"), null).show()
            }.setNegativeButton(TerminalUiLocale.t("取消"), null).show()
    }

    fun project(activity: Activity, student: StudentRecord, project: ProjectRecord) {
        TerminalUiLocale.initialize(activity)
        if (!check(activity, student, project)) return
        AlertDialog.Builder(activity).setTitle(TerminalUiLocale.f("{0} · 项目导师" , project.name))
            .setItems(MentorTemplates.projectStages.map { TerminalUiLocale.t(it) }.toTypedArray()) { _, stage ->
                if (check(activity, student, project)) AlertDialog.Builder(activity)
                    .setTitle(TerminalUiLocale.t(MentorTemplates.projectStages[stage]))
                    .setItems(MentorTemplates.projectActions[stage].map { TerminalUiLocale.t(it) }.toTypedArray()) { _, action ->
                        if (check(activity, student, project)) preview(activity, student, project,
                            TerminalUiLocale.f("项目导师 · {0}" , MentorTemplates.label(TerminalUiLocale.t(MentorTemplates.projectActions[stage][action]))),
                            MentorTemplates.project(student.name, student.id, project.name, project.id, stage, action, TerminalUiLocale::t))
                    }.setNegativeButton(TerminalUiLocale.t("返回"), null).show()
            }.setNegativeButton(TerminalUiLocale.t("取消"), null).show()
    }

    private fun preview(activity: Activity, student: StudentRecord, project: ProjectRecord?, title: String, markdown: String) {
        val web = WebView(activity).apply {
            settings.javaScriptEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            loadDataWithBaseURL(null, MarkdownRenderer.html(TerminalUiLocale.f("复制正文后可粘贴到 Agent；复制不会自动读取、发送或写入资料。\n\n{0}" , markdown)), "text/html", "UTF-8", null)
        }
        val dialog = AlertDialog.Builder(activity).setTitle(title).setView(web)
            .setPositiveButton(TerminalUiLocale.t("复制正文"), null).setNegativeButton(TerminalUiLocale.dialogClose(), null).create()
        val lifecycle = object : Application.ActivityLifecycleCallbacks {
            override fun onActivityPaused(target: Activity) { if (target === activity) dialog.dismiss() }
            override fun onActivityCreated(target: Activity, state: Bundle?) {}
            override fun onActivityStarted(target: Activity) {}
            override fun onActivityResumed(target: Activity) {}
            override fun onActivityStopped(target: Activity) {}
            override fun onActivitySaveInstanceState(target: Activity, state: Bundle) {}
            override fun onActivityDestroyed(target: Activity) {}
        }
        activity.application.registerActivityLifecycleCallbacks(lifecycle)
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(android.graphics.Color.WHITE)
            dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(android.graphics.Color.WHITE)
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (check(activity, student, project)) {
                    (activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
                        .setPrimaryClip(ClipData.newPlainText(title, markdown))
                    Toast.makeText(activity, TerminalUiLocale.t("已复制正文"), Toast.LENGTH_SHORT).show()
                }
            }
        }
        dialog.setOnDismissListener { activity.application.unregisterActivityLifecycleCallbacks(lifecycle); web.destroy() }
        dialog.show()
    }
}
