package com.qxmatrix.edumanager.standalone

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class ReportSchedule(val cadence: String, val mode: String, val lastRunAt: String, val lastMessage: String)

class ReportScheduleStore(private val context: Context) {
    private val prefs = context.getSharedPreferences("report_schedule_v1", Context.MODE_PRIVATE)

    fun ensureDefaults(studentId: String) {
        StudentIndexRepository(context).requireExact(studentId)
        CADENCES.forEach { cadence -> if (!prefs.contains(key(studentId, cadence))) set(studentId, cadence, "reminder") }
    }

    fun list(studentId: String): List<ReportSchedule> {
        StudentIndexRepository(context).requireExact(studentId)
        return CADENCES.map { cadence -> ReportSchedule(cadence, prefs.getString(key(studentId, cadence), "reminder").orEmpty(),
            prefs.getString("last:$studentId:$cadence", "").orEmpty(), prefs.getString("message:$studentId:$cadence", "").orEmpty()) }
    }

    fun set(studentId: String, cadence: String, mode: String) {
        StudentIndexRepository(context).requireExact(studentId)
        require(cadence in CADENCES && mode in setOf("off", "reminder", "auto"))
        prefs.edit().putString(key(studentId, cadence), mode).apply()
        scheduleWork(studentId, cadence, mode)
    }

    /** Reuses the global digest safety switches and constraints; report cadence remains per student. */
    fun refreshAutoSchedules() {
        val digest = AutoDigestSettingsStore(context).load()
        val ready = digest.enabled && AutomationMode.from(digest.automationMode) == AutomationMode.FULL
        StudentIndexRepository(context).list().forEach { student ->
            CADENCES.filter { prefs.getString(key(student.id, it), "reminder") == "auto" }.forEach { cadence ->
                if (ready) scheduleWork(student.id, cadence, "auto")
                else WorkManager.getInstance(context).cancelUniqueWork(workName(student.id, cadence))
            }
        }
    }

    private fun scheduleWork(studentId: String, cadence: String, mode: String) {
        val manager = WorkManager.getInstance(context)
        if (mode == "off") { manager.cancelUniqueWork(workName(studentId, cadence)); return }
        if (mode == "auto") {
            val digest = AutoDigestSettingsStore(context).load()
            if (!digest.enabled || AutomationMode.from(digest.automationMode) != AutomationMode.FULL) {
                manager.cancelUniqueWork(workName(studentId, cadence)); return
            }
        }
        val constraints = if (mode == "auto") AutoDigestSettingsStore.workConstraints(AutoDigestSettingsStore(context).load()) else Constraints.NONE
        val request = PeriodicWorkRequestBuilder<ReportScheduleWorker>(days(cadence), TimeUnit.DAYS)
            .setInputData(workDataOf("studentId" to studentId, "cadence" to cadence, "mode" to mode, "reportLocale" to reportLocale(studentId)))
            .setConstraints(constraints).build()
        manager.enqueueUniquePeriodicWork(workName(studentId, cadence), ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    fun record(studentId: String, cadence: String, message: String) {
        prefs.edit().putString("last:$studentId:$cadence", Timestamp.now()).putString("message:$studentId:$cadence", message.take(300)).apply()
    }

    fun mode(studentId: String, cadence: String) = prefs.getString(key(studentId, cadence), "off").orEmpty()
    private fun reportLocale(studentId:String)=ReportLanguagePolicy.locale(StudentIndexRepository(context).requireExact(studentId))
    private fun outcomeKey(kind:String,studentId:String,cadence:String,locale:String)=if(locale=="en")"$kind:$studentId:$cadence:en" else "$kind:$studentId:$cadence"
    fun autoOutcomeUnknown(studentId: String, cadence: String, locale:String=reportLocale(studentId)) = prefs.getBoolean(outcomeKey("unknown",studentId,cadence,locale), false)
    fun markAutoAttempt(studentId: String, cadence: String, locale:String=reportLocale(studentId)) {
        prefs.edit().putBoolean(outcomeKey("unknown",studentId,cadence,locale), true)
            .putString(outcomeKey("attempt",studentId,cadence,locale), Timestamp.now()).commit()
    }
    fun markAutoDelivered(studentId: String, cadence: String, locale:String=reportLocale(studentId)) {
        prefs.edit().putBoolean(outcomeKey("unknown",studentId,cadence,locale), false).remove(outcomeKey("attempt",studentId,cadence,locale)).commit()
    }
    fun acknowledgeUnknown(studentId: String, cadence: String, note: String, locale:String=reportLocale(studentId)) {
        require(note.trim().length >= 4) { "请填写至少4字的核对依据" }
        prefs.edit().putBoolean(outcomeKey("unknown",studentId,cadence,locale), false).remove(outcomeKey("attempt",studentId,cadence,locale))
            .putString("message:$studentId:$cadence", "已人工核对：${note.trim().take(200)}").commit()
    }
    private fun key(studentId: String, cadence: String) = "mode:$studentId:$cadence"

    companion object {
        val CADENCES = listOf("weekly", "monthly", "semester")
        fun label(value: String) = when (value) { "weekly" -> "周报"; "monthly" -> "月报"; else -> "学期报告" }
        private fun days(value: String) = when (value) { "weekly" -> 7L; "monthly" -> 30L; else -> 120L }
        private fun workName(studentId: String, cadence: String) = "report-schedule-$studentId-$cadence"
    }
}

class ReportScheduleWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    override fun doWork(): Result {
        val studentId = inputData.getString("studentId") ?: return Result.failure()
        val cadence = inputData.getString("cadence") ?: return Result.failure()
        val expectedMode = inputData.getString("mode") ?: return Result.failure()
        val capturedLocale=inputData.getString("reportLocale")?:"zh-CN"
        val store = ReportScheduleStore(applicationContext)
        if (store.mode(studentId, cadence) != expectedMode) return Result.success()
        return runCatching {
            val currentStudent=StudentIndexRepository(applicationContext).requireExact(studentId)
            if(ReportLanguagePolicy.locale(currentStudent)!=capturedLocale)return Result.success()
            if (expectedMode == "auto") {
                val digestSettings = AutoDigestSettingsStore(applicationContext).load()
                if (!digestSettings.enabled || AutomationMode.from(digestSettings.automationMode) != AutomationMode.FULL) {
                    store.record(studentId, cadence, "自动生成已暂停：请先在“自动消化资料”中开启自动消化并选择完整自动模式")
                    return Result.success()
                }
                if (store.autoOutcomeUnknown(studentId, cadence,capturedLocale)) {
                    store.record(studentId, cadence, "上次自动生成结果未知；请先在任务中心和报告历史核对，未重复调用模型")
                    return Result.success()
                }
                store.markAutoAttempt(studentId, cadence,capturedLocale)
                val result = GrowthModelService(applicationContext).generateAndPublishReports(studentId)
                store.markAutoDelivered(studentId, cadence,capturedLocale)
                store.record(studentId, cadence, result.optString("message", "自动报告已生成"))
            } else {
                notifyReminder(studentId, cadence)
                store.record(studentId, cadence, "已提醒生成${ReportScheduleStore.label(cadence)}；未自动调用模型")
            }
        }.fold(onSuccess = { Result.success() }, onFailure = {
            // Unknown model outcomes are not repeated by this worker. The next periodic window remains independent.
            store.record(studentId, cadence, "未完成：${it.message ?: "请在任务中心核对"}")
            Result.success()
        })
    }

    private fun notifyReminder(studentId: String, cadence: String) {
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL, "学情报告提醒", NotificationManager.IMPORTANCE_DEFAULT))
        val name = StudentIndexRepository(applicationContext).requireExact(studentId).name
        manager.notify((studentId + cadence).hashCode(), NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("${name} · ${ReportScheduleStore.label(cadence)}")
            .setContentText("已有新周期，可在教育管家确认后生成报告。未自动调用模型。")
            .setAutoCancel(true).build())
    }

    companion object { private const val CHANNEL = "education-report-reminders" }
}
