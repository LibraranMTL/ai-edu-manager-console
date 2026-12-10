package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.TerminalUiLocale

import android.Manifest
import android.app.AlertDialog
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import androidx.core.content.FileProvider
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import androidx.activity.ComponentActivity
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.io.File
import java.net.URI
import org.json.JSONObject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private lateinit var rootGrant: SafRootGrant
    private lateinit var workspaceService: StudentWorkspaceService
    private lateinit var fileAssetService: FileAssetService
    private lateinit var projectService: ProjectWorkspaceService
    private lateinit var courseCatalogService: CourseCatalogService
    private lateinit var conversationImportService: ConversationImportService
    private lateinit var uiPreferences: UiPreferences
    private lateinit var licenseManager: LicenseManager
    private var activationBusy = false
    private var activationInput: EditText? = null
    private var activationStatusText: TextView? = null
    private lateinit var palette: UiPalette
    private lateinit var sectionContent: LinearLayout
    private lateinit var mainScroll: ScrollView
    private lateinit var sectionTitle: TextView
    private lateinit var sectionSubtitle: TextView
    private lateinit var headerStatusRow: LinearLayout
    private lateinit var currentStudentButton: Button
    private lateinit var portraitSectionButton: Button
    private val navigationButtons = linkedMapOf<AppSection, Button>()
    private var activeSection = AppSection.HOME
    private lateinit var uiState: StandaloneUiStateViewModel
    private val pageControllers by lazy {
        StandalonePageControllers(
            home = ::renderHome,
            archives = ::renderArchives,
            materials = ::renderMaterials,
            learning = ::renderLearning,
            reports = ::renderReports,
            projects = ::renderProjects,
            settings = ::renderSettings,
        )
    }
    private var auxiliaryIndexesValidated = false
    private var activeMaterialQueueFilter = MaterialQueueFilter.ALL
    private var activeMaterialWorkspaceTab = MaterialWorkspaceTab.ADD
    private val legacyCourseReconciliationAttempted = mutableSetOf<String>()
    private lateinit var rootStatus: TextView
    private lateinit var studentList: GridLayout
    private lateinit var projectList: GridLayout
    private var wideLayout = false
    private lateinit var agentStatus: TextView
    private var pendingAdoption: StudentInput? = null
    private var pendingImportStudentId: String? = null
    private var pendingImportProjectId = ""
    private var pendingDeliveryTarget: CollectionTarget? = null
    private var pendingCameraUri: Uri? = null
    private var pendingCameraFile: File? = null
    private var pendingProjectAdoption: ProjectInput? = null
    private var pendingProjectRootMode: Boolean? = null
    private var pendingBackupPassword: CharArray? = null
    private var pendingRestorePassword: CharArray? = null
    private var pendingRestorePackage: Uri? = null
    private var pendingConversationStudentId: String? = null
    private var pendingConversationProjectId: String? = null
    private var pendingConversationAgent: String = "其他Agent"
    private var pendingStudentMigration: PendingStudentMigration? = null
    private var pendingOfflineMigrationSource: Uri? = null
    private var pendingDeviceMigrationSource: Uri? = null
    private var pendingUpdateApk: File? = null
    private var offlineMigrationLiveState: StudentOfflineMigrationState? = null
    private var offlineMigrationCard: LinearLayout? = null
    private var offlineMigrationTitle: TextView? = null
    private var offlineMigrationDetails: TextView? = null
    private var offlineMigrationCurrent: TextView? = null
    private var offlineMigrationProgress: ProgressBar? = null
    private var offlineMigrationContinueButton: Button? = null
    private var offlineMigrationStartButton: Button? = null
    private var offlineMigrationReceiverRegistered = false
    private var offlineMigrationCompletedRefreshId: String? = null
    private val offlineMigrationHandler = Handler(Looper.getMainLooper())
    private val publicCourseSyncHandler = Handler(Looper.getMainLooper())
    @Volatile private var publicCourseSyncRunning = false
    private val publicCourseSyncPoll = object : Runnable {
        override fun run() {
            if (::courseCatalogService.isInitialized && licenseManager.status().active) refreshPublicCourses(showResult = false)
            publicCourseSyncHandler.postDelayed(this, PUBLIC_COURSE_SYNC_INTERVAL_MS)
        }
    }
    private val offlineMigrationPoll = object : Runnable {
        override fun run() {
            if (offlineMigrationReceiverRegistered) {
                StudentOfflineMigrationJournal(this@MainActivity).latestProgress()?.let(::applyOfflineMigrationState)
                offlineMigrationHandler.postDelayed(this, OFFLINE_MIGRATION_POLL_MS)
            }
        }
    }
    private val offlineMigrationReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val raw = intent?.getStringExtra(StudentOfflineMigrationService.EXTRA_STATE).orEmpty()
            runCatching { StudentOfflineMigrationState.fromJson(JSONObject(raw)) }.getOrNull()?.let(::applyOfflineMigrationState)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        com.qxmatrix.terminallearning.TerminalUiLocale.initialize(this)
        uiState = ViewModelProvider(this)[StandaloneUiStateViewModel::class.java]
        uiPreferences = UiPreferences(this)
        uiPreferences.applyOrientation(this)
        palette = uiPreferences.palette()
        licenseManager = LicenseManager(this)
        if (!licenseManager.status().active) {
            setContentView(buildActivationScreen())
            return
        }
        rootGrant = SafRootGrant(this)
        workspaceService = StudentWorkspaceService(this)
        fileAssetService = FileAssetService(this)
        projectService = ProjectWorkspaceService(this)
        courseCatalogService = CourseCatalogService(this)
        conversationImportService = ConversationImportService(this)
        val pendingRestore = runCatching { BusinessRestoreRecovery.pending(this) }
        if (pendingRestore.isFailure) {
            setContentView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复日志无法读取，已停止自动任务。请保留本机资料后检查。") }); return
        }
        if (pendingRestore.getOrDefault(false)) {
            setContentView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在核对上次恢复操作，请稍候；不会删除用户原件。") })
            lifecycleScope.launch {
                val result = withContext(Dispatchers.IO) { runCatching { BusinessRestoreRecovery.recover(this@MainActivity) } }
                if (isFinishing || isDestroyed) return@launch
                result.onSuccess { palette = uiPreferences.palette(); initializeBusinessShell(savedInstanceState) }
                    .onFailure { setContentView(TextView(this@MainActivity).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("恢复核对失败，已停止自动任务。{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }) }
            }
            return
        }
        initializeBusinessShell(savedInstanceState)
    }

    private fun initializeBusinessShell(savedInstanceState: Bundle?) {
        if (!checkStudentIndex()) return
        if (!auxiliaryIndexesValidated) {
            setContentView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在后台核对项目和资产索引…"); setPadding(dp(24), dp(24), dp(24), dp(24)) })
            lifecycleScope.launch {
                val auxiliary = withContext(Dispatchers.IO) {
                    runCatching { ProjectRepository(this@MainActivity).list(); AssetIndexRepository(this@MainActivity).list() }
                }
                if (isFinishing || isDestroyed) return@launch
                if (auxiliary.isSuccess) { auxiliaryIndexesValidated = true; initializeBusinessShell(savedInstanceState) }
                else setContentView(TextView(this@MainActivity).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("项目或资产索引读取失败，已停止自动任务，不会按空列表覆盖。请保留原文件并从备份恢复。\n{0}", auxiliary.exceptionOrNull()?.message.orEmpty()); setPadding(dp(24), dp(24), dp(24), dp(24)) })
            }
            return
        }
        runCatching { CloudReportSync(this).resumePendingWork() }
        runCatching { AutoDigestSettingsStore(this).ensureScheduled() }
        runCatching { ProjectDigestQueue(this).resumePending() }
        runCatching { ProjectMaterialMaintenanceWorker.schedule(this) }
        runCatching { StudioAutomation.schedule(this) }
        runCatching { HighGrowthMigrationWorker.schedule(this) }
        runCatching { PublicCourseSyncWorker.schedule(this) }
        runCatching { AutomationReconciliationWorker.schedule(this) }
        lifecycleScope.launch(Dispatchers.IO) {
            runCatching { BusinessDatabase.get(this@MainActivity).ledger().recoverInterruptedCalls(BusinessDatabase.processSession) }
        }

        val restoredSectionRaw = savedInstanceState?.getString(STATE_SECTION) ?: uiState.section.name
        val reopenStudentManager = restoredSectionRaw == AppSection.ARCHIVES.name
        activeSection = AppSection.restore(restoredSectionRaw)
        uiState.section = activeSection
        activeMaterialQueueFilter = MaterialQueueFilter.restore(savedInstanceState?.getString(STATE_MATERIAL_FILTER) ?: uiState.materialFilter)
        activeMaterialWorkspaceTab = MaterialWorkspaceTab.restore(savedInstanceState?.getString(STATE_MATERIAL_TAB) ?: uiState.materialTab)
        uiState.materialAdvanced = savedInstanceState?.getBoolean(STATE_MATERIAL_ADVANCED, uiState.materialAdvanced) ?: uiState.materialAdvanced
        AppSection.entries.forEach { section ->
            val key = "$STATE_SCROLL_Y:${section.name}"
            if (savedInstanceState?.containsKey(key) == true) uiState.setScrollY(section, savedInstanceState.getInt(key))
        }
        savedInstanceState?.getString(STATE_PENDING_IMPORT_STUDENT)?.takeIf(String::isNotBlank)?.let { pendingImportStudentId = it }
        pendingImportProjectId = savedInstanceState?.getString("collection.import.project").orEmpty()
        pendingDeliveryTarget = savedInstanceState?.getString("collection.rule.student")?.let {
            CollectionTarget(it, savedInstanceState.getString("collection.rule.project").orEmpty())
        }
        savedInstanceState?.getString(STATE_PENDING_CAMERA_URI)?.takeIf(String::isNotBlank)?.let { pendingCameraUri = Uri.parse(it) }
        savedInstanceState?.getString(STATE_PENDING_CAMERA_FILE)?.takeIf(String::isNotBlank)?.let { pendingCameraFile = File(it) }
        setContentView(buildAppShell())
        renderSection(activeSection)
        if (reopenStudentManager) sectionContent.post { renderSection(AppSection.ARCHIVES) }
        if (savedInstanceState == null) sectionContent.post { handleIncomingIntent(intent) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent); if (licenseManager.status().active && checkStudentIndex()) { setIntent(intent); handleIncomingIntent(intent) }
    }

    private fun checkStudentIndex(): Boolean {
        return try { StudentIndexRepository(this).list(); true } catch (error: StudentIndexUnavailableException) {
            val content = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL; setPadding(dp(24), dp(24), dp(24), dp(24)); setBackgroundColor(palette.page)
                addView(TextView(this@MainActivity).apply {
                    text = com.qxmatrix.terminallearning.TerminalUiLocale.f("档案只读保护\n\n{0}\n\n原始资料未删除，损坏索引未被覆盖。请保留应用数据和原有资料目录；不要卸载应用或新建空索引。", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message))
                    textSize = 18f; setTextColor(palette.text)
                }, matchWrap())
                addView(themedButton(TerminalUiLocale.t("重新读取档案")) { recreate() }, matchWrap())
                addView(themedButton(TerminalUiLocale.t("预览上次有效索引")) {
                    runCatching { StudentIndexRepository(this@MainActivity).recoveryPreview() }.onSuccess { records ->
                        if (records.isNullOrEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无可恢复快照"), TerminalUiLocale.t("保留原始资料和应用数据，等待受控备份恢复；不能用空索引覆盖。")) }
                        else AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复前复核"))
                            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("快照包含：{0}。最近一次新增或修改可能不在快照中；原资料文件不变。确认后先保全损坏索引，再恢复此快照。", records.joinToString("、") { it.name }))
                            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复这个索引")) { _, _ ->
                                runCatching { StudentIndexRepository(this@MainActivity).restoreCheckpoint() }
                                    .onSuccess { recreate() }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未恢复"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("恢复失败，原数据保留。")) }
                            }.show()
                    }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("快照不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("快照读取失败，未覆盖档案。")) }
                }, matchWrap())
            }
            setContentView(ScrollView(this).apply { addView(content) })
            false
        }
    }

    override fun onResume() {
        super.onResume()
        if (!::uiState.isInitialized || !::sectionContent.isInitialized) return
        val currentId = getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE)
            .getString(KEY_CURRENT_STUDENT_ID, "").orEmpty()
        if (currentId.isNotBlank() && currentId != uiState.studentId) {
            uiState.studentId = currentId
            renderSection(activeSection)
        }
    }

    override fun onStart() {
        super.onStart()
        if (!licenseManager.status().active || !::sectionContent.isInitialized || offlineMigrationReceiverRegistered) return
        ContextCompat.registerReceiver(
            this, offlineMigrationReceiver, IntentFilter(StudentOfflineMigrationService.ACTION_PROGRESS), ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        offlineMigrationReceiverRegistered = true
        offlineMigrationHandler.removeCallbacks(offlineMigrationPoll)
        offlineMigrationHandler.post(offlineMigrationPoll)
        publicCourseSyncHandler.removeCallbacks(publicCourseSyncPoll)
        publicCourseSyncHandler.post(publicCourseSyncPoll)
    }

    override fun onStop() {
        offlineMigrationHandler.removeCallbacks(offlineMigrationPoll)
        publicCourseSyncHandler.removeCallbacks(publicCourseSyncPoll)
        if (offlineMigrationReceiverRegistered) {
            unregisterReceiver(offlineMigrationReceiver)
            offlineMigrationReceiverRegistered = false
        }
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(STATE_SECTION, activeSection.name)
        outState.putString(STATE_MATERIAL_FILTER, activeMaterialQueueFilter.name)
        outState.putString(STATE_MATERIAL_TAB, activeMaterialWorkspaceTab.name)
        outState.putBoolean(STATE_MATERIAL_ADVANCED, uiState.materialAdvanced)
        outState.putInt(STATE_SCROLL_Y, if (::mainScroll.isInitialized) mainScroll.scrollY else uiState.scrollY)
        outState.putString(STATE_PENDING_IMPORT_STUDENT, pendingImportStudentId.orEmpty())
        outState.putString("collection.import.project", pendingImportProjectId)
        pendingDeliveryTarget?.let {
            outState.putString("collection.rule.student", it.studentId)
            outState.putString("collection.rule.project", it.projectId)
        }
        outState.putString(STATE_PENDING_CAMERA_URI, pendingCameraUri?.toString().orEmpty())
        outState.putString(STATE_PENDING_CAMERA_FILE, pendingCameraFile?.absolutePath.orEmpty())
        AppSection.entries.forEach { section -> outState.putInt("$STATE_SCROLL_Y:${section.name}", uiState.scrollY(section)) }
        uiState.section = activeSection
        uiState.materialFilter = activeMaterialQueueFilter.name
        uiState.materialTab = activeMaterialWorkspaceTab.name
        uiState.scrollY = outState.getInt(STATE_SCROLL_Y)
        uiState.setScrollY(activeSection, outState.getInt(STATE_SCROLL_Y))
        uiState.pendingOperation = when {
            pendingCameraUri != null -> "camera_import"
            pendingImportStudentId != null -> "file_import"
            pendingConversationStudentId != null -> "conversation_import"
            else -> ""
        }
        uiState.pendingUri = pendingCameraUri?.toString().orEmpty()
        uiState.saveTo(outState)
        super.onSaveInstanceState(outState)
    }

    private fun buildActivationScreen(): View {
        val current = licenseManager.status()
        val input = EditText(this).apply {
            hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("输入购买的激活码，或原有 AIE3 授权码")
            minLines = 4
            maxLines = 8
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            setTextColor(palette.text)
            setHintTextColor(palette.muted)
            setBackgroundColor(palette.card)
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        val statusText = TextView(this).apply {
            text = current.message
            textSize = 16f
            setTextColor(palette.muted)
            setPadding(0, dp(10), 0, dp(10))
        }
        activationInput = input
        activationStatusText = statusText
        val deviceCode = licenseManager.deviceId()
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(28), dp(28), dp(28), dp(28))
            setBackgroundColor(withAlpha(palette.page, 246))
            addView(ImageView(this@MainActivity).apply {
                setImageResource(R.drawable.robogala_logo)
                scaleType = ImageView.ScaleType.CENTER_INSIDE
                contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("群星矩阵")
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(96)))
            addView(TextView(this@MainActivity).apply {
                text = com.qxmatrix.terminallearning.TerminalUiLocale.t("Android 单机版产品激活")
                textSize = 28f
                gravity = Gravity.CENTER
                setTextColor(palette.heading)
            }, matchWrap())
            addView(TextView(this@MainActivity).apply {
                text = com.qxmatrix.terminallearning.TerminalUiLocale.f("本机设备码\n{0}", deviceCode)
                textSize = 18f
                gravity = Gravity.CENTER
                setTextColor(palette.text)
                setPadding(0, dp(20), 0, dp(12))
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("复制设备码")) {
                val clipboard = getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText(TerminalUiLocale.t("Android 单机版设备码"), deviceCode))
                statusText.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("设备码已复制，请发送给销售或客服生成本机激活码。")
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("浏览与导出本机已有资料（不调用模型）")) {
                val existing = runCatching { StudentIndexRepository(this@MainActivity).list() }
                existing.onFailure { statusText.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("档案读取失败，原件保留：{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)) }.onSuccess { records ->
                    if (records.isEmpty()) { statusText.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("本机暂无学生档案"); return@onSuccess }
                    AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择已有学生")).setItems(records.map { it.name }.toTypedArray()) { _, index ->
                        val student = records[index]
                        AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("只读浏览与复制原件")).setItems(arrayOf(TerminalUiLocale.t("原始资料"), TerminalUiLocale.t("知识与报告"), TerminalUiLocale.t("输出与导出文件"))) { _, choice ->
                            val path = listOf(student.paths.rawPath, student.paths.summaryPath, student.paths.outputPath)[choice]
                            startActivity(Intent(this@MainActivity, RawMaterialBrowserActivity::class.java).putExtra(RawMaterialBrowserActivity.EXTRA_STUDENT_ID, student.id)
                                .putExtra(RawMaterialBrowserActivity.EXTRA_START_PATH, path).putExtra(RawMaterialBrowserActivity.EXTRA_TITLE, TerminalUiLocale.f("{0} · 历史资料（只读）" , student.name)))
                        }.show()
                    }.show()
                }
            }, matchWrap())
            addView(input, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(16) })
            addView(themedButton(TerminalUiLocale.t("从剪贴板粘贴")) {
                val clipboard = getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                input.setText(clipboard.primaryClip?.getItemAt(0)?.coerceToText(this@MainActivity)?.toString().orEmpty())
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("扫码激活")) {
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(this@MainActivity, LicenseQrScannerActivity::class.java), REQUEST_LICENSE_QR_SCAN)
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("从相册识别二维码")) {
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }, REQUEST_LICENSE_QR_IMAGE)
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("激活并进入教育管家"), YouthButtonRole.PRIMARY) {
                runProductActivation(input.text.toString())
            }, matchWrap())
            addView(themedButton(TerminalUiLocale.t("恢复上次联网激活")) { runProductActivation("", recover = true) }, matchWrap())
            addView(statusText, matchWrap())
            addView(TextView(this@MainActivity).apply {
                text = com.qxmatrix.terminallearning.TerminalUiLocale.t("购买的激活码首次使用需联网，无需发送设备码；激活后本地功能可在有效期内离线使用。原 AIE3 授权码仍可离线激活。换机或恢复出厂设置请联系售后核验。")
                textSize = 14f
                setTextColor(palette.muted)
            }, matchWrap())
        }
        runProductActivation(null)
        return ScrollView(this).apply {
            setBackgroundColor(palette.page)
            addView(card, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
    }

    private fun runProductActivation(code: String?, recover: Boolean = false) {
        if (activationBusy) return
        activationBusy = true
        if (code != null) activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在核验激活，请稍候…")
        Thread {
            val result = runCatching {
                if (code?.trim()?.startsWith("AIE3.") == true) { licenseManager.activate(code); true }
                else {
                    val client = OnlineActivationClient(this)
                    when { recover -> { client.recover(); true }; code == null -> client.resume(); else -> { client.activate(code); true } }
                }
            }
            runOnUiThread {
                activationBusy = false
                if (!isFinishing && !isDestroyed) result.onSuccess { if (it) recreate() }
                    .onFailure { activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("激活未完成，可重试或恢复上次激活。") }
            }
        }.start()
    }

    private fun buildAppShell(): FrameLayout {
        wideLayout = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE && resources.configuration.smallestScreenWidthDp >= 600
        val frame = FrameLayout(this).apply { setBackgroundColor(palette.page) }
        frame.addView(ImageView(this).apply {
            setImageResource(uiPreferences.skin().backgroundResource()); scaleType = ImageView.ScaleType.CENTER_CROP; alpha = 0.12f
            contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}界面背景", TerminalUiLocale.t(uiPreferences.skin().label))
        }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val root = LinearLayout(this).apply { orientation = if (wideLayout) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL; setBackgroundColor(Color.TRANSPARENT) }
        currentStudentButton = themedButton(TerminalUiLocale.t("当前学生"), YouthButtonRole.COMPACT) { showCurrentStudentPicker() }
        if (wideLayout) {
            root.addView(buildNavigation(), LinearLayout.LayoutParams(dp(navigationWidthDp()), ViewGroup.LayoutParams.MATCH_PARENT))
        } else {
            val top = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(12), dp(8), dp(12), dp(8)); setBackgroundColor(withAlpha(palette.accentSoft, 244)) }
            portraitSectionButton = themedButton(activeSection.displayLabel(this), YouthButtonRole.COMPACT) { showSectionPicker() }
            top.addView(portraitSectionButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            top.addView(ImageView(this).apply {
                setImageResource(R.drawable.robogala_logo)
                imageTintList = ColorStateList.valueOf(Color.WHITE)
                scaleType = ImageView.ScaleType.CENTER_INSIDE
                contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("群星矩阵")
            }, LinearLayout.LayoutParams(dp(118), dp(58)))
            top.addView(themedButton("⌂", YouthButtonRole.COMPACT) { renderSection(AppSection.HOME) }.apply {
                contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("返回学情工作台"); minWidth = dp(48); minHeight = dp(48)
            }, LinearLayout.LayoutParams(dp(50), ViewGroup.LayoutParams.WRAP_CONTENT))
            top.addView(themedButton("⚙", YouthButtonRole.COMPACT) { renderSection(AppSection.SETTINGS) }.apply {
                contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("打开系统设置")
                minWidth = dp(48)
                minHeight = dp(48)
            }, LinearLayout.LayoutParams(dp(54), ViewGroup.LayoutParams.WRAP_CONTENT))
            root.addView(top, matchWrap())
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val horizontal = if (wideLayout) 18 else 14
            setPadding(dp(horizontal), dp(16), dp(horizontal), dp(28))
            setBackgroundColor(withAlpha(palette.page, 236))
        }
        sectionTitle = TextView(this).apply {
            textSize = 28f
            setTextColor(palette.heading)
            typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
        }
        sectionSubtitle = TextView(this).apply {
            textSize = 14f
            setTextColor(palette.muted)
            setPadding(0, dp(4), 0, 0)
        }
        val headerCopy = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(sectionTitle, matchWrap())
            addView(sectionSubtitle, matchWrap())
        }
        headerStatusRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
        }
        val headerTools = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
            if (!wideLayout) addView(currentStudentButton, matchWrap())
            addView(headerStatusRow, matchWrap().apply { if (!wideLayout) topMargin = dp(8) })
        }
        val pageHeader = LinearLayout(this).apply {
            orientation = if (wideLayout) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            addView(headerCopy, if (wideLayout) LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f) else matchWrap())
            addView(headerTools, if (wideLayout) LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(16) } else matchWrap().apply { topMargin = dp(8) })
        }
        sectionContent = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(pageHeader, matchWrap().apply { bottomMargin = dp(12) }); page.addView(sectionContent, matchWrap())
        mainScroll = ScrollView(this).apply { addView(page) }
        root.addView(mainScroll, if (wideLayout) LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f) else LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        if (!wideLayout) {
            val core = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setBackgroundColor(palette.card) }
            listOf(
                AppSection.MATERIALS to TerminalUiLocale.t("收集整理"),
                AppSection.REPORTS to TerminalUiLocale.t("教育档案"),
                AppSection.LEARNING to TerminalUiLocale.t("学习行动"),
                AppSection.PROJECTS to TerminalUiLocale.t("项目成果"),
            ).forEach { (section, label) ->
                val button = themedButton(label, YouthButtonRole.COMPACT) { renderSection(section) }
                configurePortraitNavigationButton(button, section.compactLabel(this@MainActivity))
                navigationButtons[section] = button
                core.addView(button, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            }
            root.addView(core, matchWrap())
        }
        frame.addView(root, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        return frame
    }

    private fun buildNavigation(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(16), dp(14), dp(18)); setBackgroundColor(withAlpha(palette.accentSoft, 244))
        addView(ImageView(this@MainActivity).apply {
            setImageResource(R.drawable.robogala_logo)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("群星矩阵")
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(88)))
        addView(currentStudentButton, matchWrap().apply { bottomMargin = dp(10) })
        val menu = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        primarySections().forEach { section ->
            val button = themedButton(section.displayLabel(this@MainActivity), YouthButtonRole.NAVIGATION) { renderSection(section) }
            navigationButtons[section] = button; menu.addView(button, matchWrap())
        }
        addView(ScrollView(this@MainActivity).apply { isFillViewport = true; addView(menu) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        val settings = themedButton(TerminalUiLocale.t("⚙  设置"), YouthButtonRole.NAVIGATION) { renderSection(AppSection.SETTINGS) }
        settings.contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("打开系统设置")
        navigationButtons[AppSection.SETTINGS] = settings
        addView(settings, matchWrap())
    }

    private fun showSectionPicker() {
        val sections = primarySections()
        AlertDialog.Builder(this).setTitle(R.string.section_picker_title).setItems(sections.map { it.label(this) }.toTypedArray()) { _, index -> renderSection(sections[index]) }
            .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("管理学生档案")) { _, _ -> renderSection(AppSection.ARCHIVES) }
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("设置")) { _, _ -> renderSection(AppSection.SETTINGS) }
            .show()
    }
    private fun primarySections() = PrimaryDestination.entries.map(PrimaryDestination::section)

    private fun navigationWidthDp(): Int = when {
        resources.configuration.screenWidthDp >= 1280 -> 220
        resources.configuration.screenWidthDp >= 960 -> 200
        else -> 184
    }

    private fun actionGridColumns(preferred: Int = 3): Int {
        if (!wideLayout) return 1
        val available = resources.configuration.screenWidthDp - navigationWidthDp() - 36
        return when {
            preferred >= 3 && available >= 900 -> 3
            available >= 620 -> 2
            else -> 1
        }
    }

    private fun selectedStudent(): StudentRecord? {
        val students = workspaceService.listStudents()
        if (students.isEmpty()) return null
        val preferences = getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE)
        val selectedId = uiState.studentId.ifBlank { preferences.getString(KEY_CURRENT_STUDENT_ID, "").orEmpty() }
        return students.firstOrNull { it.id == selectedId } ?: students.first().also {
            preferences.edit().putString(KEY_CURRENT_STUDENT_ID, it.id).apply()
            uiState.studentId = it.id
        }
    }

    private fun updateCurrentStudentButton() {
        if (!::currentStudentButton.isInitialized) return
        val student = selectedStudent()
        currentStudentButton.text = if (student == null) TerminalUiLocale.t("🚀  先建立学生档案") else TerminalUiLocale.f("🚀  {0}的学习舱\n单机本地 · 已激活", student.name)
        currentStudentButton.contentDescription = if (student == null) TerminalUiLocale.t("建立学生档案") else TerminalUiLocale.f("当前学生是{0}，点击切换", student.name)
    }

    private fun rememberCurrentStudent(student: StudentRecord) {
        getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE).edit().putString(KEY_CURRENT_STUDENT_ID, student.id).apply()
        uiState.studentId = student.id
        updateCurrentStudentButton()
    }

    private fun showCurrentStudentPicker() {
        val students = workspaceService.listStudents()
        if (students.isEmpty()) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("还没有学生档案"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("先建立或接管一份学生档案，之后导入、课程、成长模型和报告都会自动使用当前学生。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后"), null)
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("去建立档案")) { _, _ -> renderSection(AppSection.ARCHIVES) }
                .show()
            return
        }
        val selected = selectedStudent()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("切换当前学生"))
            .setSingleChoiceItems(students.map { "${it.name} · ${TerminalUiLocale.gradeCaption(it.grade.ifBlank { TerminalUiLocale.t("未填写年级") })}" }.toTypedArray(), students.indexOfFirst { it.id == selected?.id }) { dialog, which ->
                rememberCurrentStudent(students[which])
                dialog.dismiss()
                renderSection(activeSection)
            }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("管理学生档案")) { _, _ -> renderSection(AppSection.ARCHIVES) }
            .show()
    }

    private fun withCurrentStudent(emptyMessage: String = TerminalUiLocale.t("请先建立或接管学生档案。"), action: (StudentRecord) -> Unit) {
        val student = selectedStudent()
        if (student == null) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有学生档案"), emptyMessage) else action(student)
    }

    private fun renderSection(
        section: AppSection,
        materialFilter: MaterialQueueFilter? = null,
        materialTab: MaterialWorkspaceTab? = null,
    ) {
        if (!checkStudentIndex()) return
        if (::mainScroll.isInitialized && ::sectionContent.isInitialized && sectionContent.childCount > 0) {
            uiState.setScrollY(activeSection, mainScroll.scrollY)
        }
        if (section == AppSection.MATERIALS) {
            if (materialFilter != null) activeMaterialQueueFilter = materialFilter
            if (materialTab != null) activeMaterialWorkspaceTab = materialTab
            else if (materialFilter != null) activeMaterialWorkspaceTab = MaterialWorkspaceTab.PROGRESS
            uiState.materialFilter = activeMaterialQueueFilter.name
            uiState.materialTab = activeMaterialWorkspaceTab.name
        }
        activeSection = section; uiState.section = section; sectionTitle.text = section.label(this); sectionContent.removeAllViews(); clearOfflineMigrationViews()
        configureSectionHeader(defaultSectionSubtitle(section))
        if (::portraitSectionButton.isInitialized) portraitSectionButton.text = "${section.icon}  ${section.compactLabel(this)}"
        updateCurrentStudentButton()
        navigationButtons.forEach { (item, button) ->
            YouthUi.applyButton(button, palette, if (item == section) YouthButtonRole.NAVIGATION_ACTIVE else YouthButtonRole.NAVIGATION)
            if (!wideLayout && item in primarySections()) configurePortraitNavigationButton(button, item.compactLabel(this))
        }
        pageControllers.render(section)
        if (::mainScroll.isInitialized) mainScroll.post { mainScroll.scrollTo(0, uiState.scrollY(section)) }
    }

    private fun defaultSectionSubtitle(section: AppSection): String = com.qxmatrix.terminallearning.TerminalUiLocale.t(when (section) {
        AppSection.HOME -> TerminalUiLocale.t("查看收集、整理、报告和学习的完整进度")
        AppSection.ARCHIVES -> TerminalUiLocale.t("新建、接管、切换或迁移学生档案")
        AppSection.MATERIALS -> TerminalUiLocale.t("添加资料并查看自动整理进度")
        AppSection.LEARNING -> TerminalUiLocale.t("完成今日学习、反馈和复测")
        AppSection.REPORTS -> TerminalUiLocale.t("查看最新学情、历史变化和档案明细")
        AppSection.PROJECTS -> TerminalUiLocale.t("查看项目进展、规划、成果与成长模型")
        AppSection.SETTINGS -> TerminalUiLocale.t("调整自动处理、数据、应用与高级设置")
    })

    private fun configurePortraitNavigationButton(button: Button, label: String) {
        button.text = if (getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN")=="en") label else if (label.length > 2) label.chunked(2).joinToString("\n") else label
        button.contentDescription = label
        button.textSize = 11f
        button.maxLines = 2
        button.ellipsize = null
        button.gravity = Gravity.CENTER
        button.textAlignment = View.TEXT_ALIGNMENT_CENTER
        button.minHeight = dp(64)
        button.setPadding(dp(2), dp(5), dp(2), dp(5))
    }

    private fun configureSectionHeader(subtitle: String, badges: List<String> = emptyList()) {
        sectionSubtitle.text = subtitle
        headerStatusRow.removeAllViews()
        badges.filter { it.isNotBlank() }.forEach { value ->
            headerStatusRow.addView(TextView(this).apply {
                text = value
                textSize = 13f
                setTextColor(palette.text)
                setPadding(dp(12), dp(7), dp(12), dp(7))
                YouthUi.applyBadge(this, palette, false)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(8) })
        }
    }

    private fun renderHome() {
        val current = selectedStudent()
        val loading = statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学情工作台…") }
        sectionContent.addView(loading, matchWrap())
        lifecycleScope.launch {
            val (students, queue, projects) = withContext(Dispatchers.IO) {
                Triple(workspaceService.listStudents().size,
                    current?.let { materialQueueItems(listOf(it)) }.orEmpty(),
                    current?.let { student -> projectService.listProjects().count { student.id in it.studentIds } } ?: 0)
            }
            if (activeSection != AppSection.HOME || loading.parent != sectionContent || selectedStudent()?.id != current?.id) return@launch
            sectionContent.removeView(loading)
            renderHomeContent(current, students, queue, projects)
        }
    }

    private fun renderHomeContent(current: StudentRecord?, students: Int, queue: List<MaterialQueueItem>, projects: Int) {
        val pending = queue.count(::materialPending)
        val processing = queue.count(::materialProcessing)
        val recovering = queue.count(::materialAutomaticRecovery)
        val needsHelp = queue.count(::materialNeedsHelp)
        sectionNote(com.qxmatrix.terminallearning.TerminalUiLocale.t("收集资料后，系统自动整理并更新学情；学习结果会作为新证据回到整理流程。"))
        sectionContent.addView(TextView(this).apply {
            text = if (current == null) {
                TerminalUiLocale.t("还没有学生档案。建立或接管档案后，即可开始收集资料。")
            } else {
                TerminalUiLocale.f("{0} · {1}\n资料 {2} 份 · 等待整理 {3} · 正在整理 {4} · 自动恢复 {5} · 归属待确认 {6}\n本机共有 {7} 份学生档案 · {8} 个学习项目", current.name, TerminalUiLocale.gradeCaption(current.grade.ifBlank { TerminalUiLocale.t("未填写年级") }), queue.size, pending, processing, recovering, needsHelp, students, projects)
            }
            textSize = 16f; setTextColor(palette.text); setPadding(dp(18), dp(16), dp(18), dp(16)); YouthUi.applyStatusCard(this, palette)
        }, matchWrap())
        if (current != null) addWorkbenchSnapshot(current)
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习闭环"))
        val stages = listOf(
            PipelineStageUiState(
                PipelineStage.COLLECTION,
                if (queue.isEmpty()) PipelineUserStatus.EMPTY else PipelineUserStatus.READY,
                TerminalUiLocale.t("1　收集资料"),
                if (queue.isEmpty()) TerminalUiLocale.t("添加作业、试卷、笔记、录音或对话") else TerminalUiLocale.f("已收集 {0} 份，可继续添加", queue.size),
                if (queue.isEmpty()) TerminalUiLocale.t("从这里开始") else TerminalUiLocale.t("继续添加"),
            ),
            PipelineStageUiState(
                PipelineStage.DIGEST,
                when { needsHelp > 0 -> PipelineUserStatus.NEEDS_HELP; processing + recovering > 0 -> PipelineUserStatus.PROCESSING; pending > 0 -> PipelineUserStatus.WAITING; else -> PipelineUserStatus.READY },
                TerminalUiLocale.t("2　整理消化"),
                when { needsHelp > 0 -> TerminalUiLocale.f("{0} 份资料归属需要确认", needsHelp); processing > 0 -> TerminalUiLocale.f("{0} 份资料正在自动整理", processing); recovering > 0 -> TerminalUiLocale.f("{0} 份资料等待系统恢复", recovering); pending > 0 -> TerminalUiLocale.f("{0} 份资料等待自动整理", pending); else -> TerminalUiLocale.t("当前资料已完成整理") },
                when { needsHelp > 0 -> TerminalUiLocale.f("{0} 份待确认", needsHelp); processing > 0 -> TerminalUiLocale.f("{0} 份处理中", processing); recovering > 0 -> TerminalUiLocale.f("{0} 份自动恢复", recovering); pending > 0 -> TerminalUiLocale.f("{0} 份等待", pending); else -> TerminalUiLocale.t("已完成") },
            ),
            PipelineStageUiState(
                PipelineStage.REPORT,
                when { needsHelp > 0 -> PipelineUserStatus.NEEDS_HELP; pending + processing + recovering > 0 -> PipelineUserStatus.WAITING; else -> PipelineUserStatus.READY },
                TerminalUiLocale.t("3　学情报告"),
                when { needsHelp > 0 -> TerminalUiLocale.t("确认资料归属后再更新"); pending + processing + recovering > 0 -> TerminalUiLocale.t("资料整理完成后自动更新"); else -> TerminalUiLocale.t("查看最新报告、依据和历史版本") },
                when { needsHelp > 0 -> TerminalUiLocale.t("归属待确认"); pending + processing + recovering > 0 -> TerminalUiLocale.t("等待更新"); else -> TerminalUiLocale.t("查看报告") },
            ),
            PipelineStageUiState(
                PipelineStage.LEARNING,
                if (current == null) PipelineUserStatus.EMPTY else PipelineUserStatus.READY,
                TerminalUiLocale.t("4　学习行动"),
                if (current == null) TerminalUiLocale.t("建立学生档案后生成个人学习行动") else TerminalUiLocale.t("继续课程、学习卡片、反馈和复测"),
                if (current == null) TerminalUiLocale.t("尚未开始") else TerminalUiLocale.t("开始学习"),
            ),
        )
        addActionGrid(stages.mapIndexed { index, stage ->
            val action: () -> Unit = when (stage.stage) {
                PipelineStage.COLLECTION -> { { renderSection(AppSection.MATERIALS, materialTab = MaterialWorkspaceTab.ADD) } }
                PipelineStage.DIGEST -> { { renderSection(AppSection.MATERIALS, if (needsHelp > 0) MaterialQueueFilter.NEEDS_HELP else MaterialQueueFilter.ACTION_REQUIRED, MaterialWorkspaceTab.PROGRESS) } }
                PipelineStage.REPORT -> { { renderSection(AppSection.REPORTS) } }
                PipelineStage.LEARNING -> { { renderSection(AppSection.LEARNING) } }
            }
            YouthAction(listOf("＋", "✦", "☰", "▶")[index], stage.title, stage.summary, stage.badge, tone = index, action = action)
        }, preferredColumns = 4)
        sectionContent.addView(statusCard().apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.t("↺ 学习作答、反馈和复测会保存为新证据，并自动回到“整理消化”；满足条件后更新成长模型和下一批报告。")
        }, matchWrap())
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目与成长"))
        addActionGrid(listOf(
            YouthAction("◆", TerminalUiLocale.t("项目进展"), if (projects > 0) TerminalUiLocale.f("查看 {0} 个项目的阶段、待办和成果", projects) else TerminalUiLocale.t("建立学习项目并汇总资料与成果"), if (projects > 0) TerminalUiLocale.f("{0} 个项目", projects) else TerminalUiLocale.t("尚无项目")) { renderSection(AppSection.PROJECTS) },
            YouthAction("↗", com.qxmatrix.terminallearning.TerminalUiLocale.t("成长变化"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看成长模型与来源证据"), TerminalUiLocale.t("教育档案")) { renderSection(AppSection.REPORTS) },
        ), preferredColumns = 2, colorful = false)
        addExpertConsultationCard("android_home")
    }

    private fun addWorkbenchSnapshot(student: StudentRecord) {
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("今天最值得推进的一件事"))
        val next = statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取当前学生的已选行动…") }
        sectionContent.addView(next, matchWrap())
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("本周行动与重点项目"))
        val activity = statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取当前学生的行动和项目…") }
        sectionContent.addView(activity, matchWrap())
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("五维学情"))
        val dimensions = statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学生自述…") }
        sectionContent.addView(dimensions, matchWrap())
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("最近 7 天资料统计"))
        val chart = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), dp(10), dp(12), dp(12)); YouthUi.applySurface(this, palette, 18) }
        chart.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在统计当前学生的资料…") }, matchWrap())
        sectionContent.addView(chart, matchWrap())
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { runCatching {
                val actions = ScopedContentRepository(this@MainActivity).list(student.id, listOf("action"), 100)
                    .filter { it.state in setOf("planned", "doing") }.take(3).map { row ->
                        val item = JSONObject(row.payload).optJSONObject("itemSnapshot")
                        item?.optString("title").orEmpty().ifBlank { item?.optString("question").orEmpty() }.ifBlank { row.title }.take(180)
                    }
                val projects = ProjectRepository(this@MainActivity).list().filter { student.id in it.studentIds && it.status !in setOf("archived", "sealed") }.take(3)
                val state = StudentLearningState(this@MainActivity).read(student.id)
                val dimensionProjection = LearningFiveDimensionPolicy.project(GrowthModelService(this@MainActivity).readPublishedIndex(student.id))
                val stats = WorkbenchMaterialStatsPolicy.calculate(student.id, FileAssetService(this@MainActivity).materials(student.id),
                    java.time.LocalDate.now(), java.time.ZoneId.systemDefault())
                WorkbenchSnapshot(actions, projects, state, dimensionProjection, stats)
            } }
            if (activeSection != AppSection.HOME || selectedStudent()?.id != student.id || !chart.isAttachedToWindow) return@launch
            result.onSuccess { snapshot ->
                next.text = snapshot.actions.firstOrNull()?.let { TerminalUiLocale.f("{0}\n来自已选行动，可在学习行动中查看。", it) }
                    ?: TerminalUiLocale.t("尚无已选行动。可先查看学习卡片和建议，再选择一项开始。")
                activity.text = TerminalUiLocale.t("本周行动：") + (snapshot.actions.takeIf { it.isNotEmpty() }?.joinToString("；") ?: TerminalUiLocale.t("暂无已选行动")) + TerminalUiLocale.t("（来自待办，未限定截止日期）") +
                    TerminalUiLocale.t("\n重点项目：") + (snapshot.projects.takeIf { it.isNotEmpty() }?.joinToString("；") { "${it.name}（${it.status}）" } ?: TerminalUiLocale.t("暂无关联项目"))
                val self = snapshot.state
                val projections = snapshot.dimensions.associateBy { it.id }
                fun line(label: String, id: String, selfValue: String, profileValue: String = ""): String {
                    if (selfValue.isNotBlank()) return TerminalUiLocale.f("{0}：{1}［学生自述］", TerminalUiLocale.t(label), selfValue)
                    if (profileValue.isNotBlank()) return TerminalUiLocale.f("{0}：{1}［学生档案］", TerminalUiLocale.t(label), profileValue)
                    val observed = projections[id]
                    return if (observed != null && observed.source == "confirmed_evidence") TerminalUiLocale.f("{0}：{1}［已确认证据 {2} 条］", TerminalUiLocale.t(label), observed.summary, observed.evidenceIds.size)
                    else TerminalUiLocale.f("{0}：资料不足", TerminalUiLocale.t(label))
                }
                dimensions.text = listOf(
                    line(TerminalUiLocale.t("目标"), "goal", self?.optString("goal").orEmpty(), student.goal),
                    line(TerminalUiLocale.t("心态"), "mindset", self?.optString("state").orEmpty()),
                    line(TerminalUiLocale.t("问题"), "problem", self?.optString("problem").orEmpty()),
                    line(TerminalUiLocale.t("方法"), "method", self?.optString("method").orEmpty()),
                    line(TerminalUiLocale.t("效率"), "efficiency", self?.optString("efficiency").orEmpty()),
                ).joinToString("\n") +
                    TerminalUiLocale.t("\n自述、档案与系统证据分开显示；不作为诊断或自动掌握结论。") +
                    self?.optString("updatedAt").orEmpty().takeIf(String::isNotBlank)?.let { TerminalUiLocale.f("\n自述更新时间：{0}", it) }.orEmpty()
                renderWorkbenchChart(chart, snapshot.stats, student.name)
            }.onFailure {
                next.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前行动暂不可用，请稍后重试。")
                activity.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("行动或项目暂不可用。")
                dimensions.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("学情数据暂不可用，不代表没有学习记录。")
                chart.removeAllViews(); chart.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("资料统计暂不可用，原始资料未受影响。") }, matchWrap())
            }
        }
    }

    private data class WorkbenchSnapshot(val actions: List<String>, val projects: List<ProjectRecord>, val state: JSONObject?,
        val dimensions: List<LearningDimensionProjection>, val stats: WorkbenchMaterialStats)

    private fun renderWorkbenchChart(container: LinearLayout, stats: WorkbenchMaterialStats, studentName: String) {
        container.removeAllViews()
        val dates = stats.days.let { if (it.isEmpty()) "" else TerminalUiLocale.f("{0} 至 {1}", it.first().date, it.last().date) }
        container.addView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 最近 7 天资料上传\n{1} · 累计 {2} 项", studentName, dates, stats.total); textSize = 16f; setTextColor(palette.heading) }, matchWrap())
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.BOTTOM; setPadding(0, dp(12), 0, 0) }
        val maximum = (stats.days.maxOfOrNull { it.count } ?: 0).coerceAtLeast(1)
        stats.days.forEach { day ->
            val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL }
            column.addView(TextView(this).apply { text = day.count.toString(); setTextColor(palette.heading); gravity = Gravity.CENTER }, matchWrap())
            column.addView(View(this).apply { setBackgroundColor(palette.accent) }, LinearLayout.LayoutParams(dp(22), dp(if (day.count == 0) 2 else (day.count * 72 / maximum).coerceAtLeast(4))))
            column.addView(TextView(this).apply { text = day.date.toString().substring(5).replace('-', '/'); textSize = 11f; gravity = Gravity.CENTER; setTextColor(palette.muted) }, matchWrap())
            row.addView(column, LinearLayout.LayoutParams(0, dp(112), 1f))
        }
        container.addView(row, matchWrap())
        container.isClickable = true; container.contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("分享当前学生最近七天资料统计图")
        container.setOnClickListener { shareWorkbenchChart(container) }
    }

    private fun shareWorkbenchChart(view: View) {
        runCatching {
            require(view.width > 0 && view.height > 0) { TerminalUiLocale.t("图表尚未显示完成") }
            val bitmap = android.graphics.Bitmap.createBitmap(view.width, view.height, android.graphics.Bitmap.Config.ARGB_8888)
            android.graphics.Canvas(bitmap).apply { drawColor(Color.WHITE); view.draw(this) }
            val directory = File(cacheDir, "weekly-share").apply { mkdirs() }
            val image = File(directory, "weekly-${java.util.UUID.randomUUID()}.png")
            image.outputStream().use { check(bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)) }
            bitmap.recycle()
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", image)
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), TerminalUiLocale.t("分享资料统计图")))
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享未完成"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("无法生成统计图")) }
    }

    private fun renderArchives() {
        sectionNote(com.qxmatrix.terminallearning.TerminalUiLocale.t("新建或接管学生学情档案；每名学生继续使用独立的 Windows/LLM Wiki 目录与精确 ID。"))
        rootStatus = statusCard(); sectionContent.addView(rootStatus, matchWrap()); updateRootStatus()
        val offlineMigration = offlineMigrationLiveState ?: StudentOfflineMigrationJournal(this).latestProgress()
        offlineMigrationLiveState = offlineMigration
        offlineMigration?.let(::addOfflineMigrationCard)
        offlineMigrationStartButton = themedButton(if (StudentOfflineMigrationService.isRunning()) TerminalUiLocale.t("U盘迁移正在运行") else TerminalUiLocale.t("从 U 盘迁移并接管"), YouthButtonRole.PRIMARY) {
            startTreePicker(REQUEST_OFFLINE_MIGRATION_SOURCE)
        }.also { button ->
            button.isEnabled = !StudentOfflineMigrationService.isRunning()
            sectionContent.addView(button, matchWrap())
        }
        addActionGrid(listOf(
            YouthAction("⌂", com.qxmatrix.terminallearning.TerminalUiLocale.t("设置资料位置"), com.qxmatrix.terminallearning.TerminalUiLocale.t("选择新建档案和学习项目的本机根目录")) { startTreePicker(REQUEST_WORKSPACE_ROOT) },
            YouthAction("＋", com.qxmatrix.terminallearning.TerminalUiLocale.t("新建学生档案"), com.qxmatrix.terminallearning.TerminalUiLocale.t("为一名学生建立独立的学习资料与知识空间")) { showStudentInputDialog(TerminalUiLocale.t("新建学生档案库")) { input -> createStudent(input) } },
            YouthAction("⇢", com.qxmatrix.terminallearning.TerminalUiLocale.t("接管已有档案"), com.qxmatrix.terminallearning.TerminalUiLocale.t("连接已有 Windows/LLM Wiki 学情档案")) { showStudentInputDialog(TerminalUiLocale.t("接管已有学生档案库")) { input -> pendingAdoption = input; startTreePicker(REQUEST_ADOPTED_ROOT) } },
        ))
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("已有学情档案"))
        studentList = GridLayout(this).apply { columnCount = actionGridColumns(3); alignmentMode = GridLayout.ALIGN_BOUNDS }
        sectionContent.addView(studentList, matchWrap().apply { setMargins(dp(-6), 0, dp(-6), 0) }); refreshStudents()
    }

    private fun addOfflineMigrationCard(state: StudentOfflineMigrationState) {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            setBackgroundColor(palette.card)
        }
        offlineMigrationTitle = TextView(this).apply { textSize = 17f; setTextColor(palette.heading) }
        offlineMigrationProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { max = 1000 }
        offlineMigrationDetails = TextView(this).apply { textSize = 14f; setTextColor(palette.text); setPadding(0, dp(8), 0, 0) }
        offlineMigrationCurrent = TextView(this).apply { textSize = 13f; setTextColor(palette.muted); setPadding(0, dp(5), 0, 0) }
        offlineMigrationContinueButton = themedButton(TerminalUiLocale.t("继续上次 U 盘迁移")) {
            offlineMigrationLiveState?.let { startOfflineMigration(Uri.parse(it.sourceUri), Uri.parse(it.targetUri)) }
        }
        card.addView(offlineMigrationTitle, matchWrap())
        card.addView(offlineMigrationProgress, matchWrap().apply { topMargin = dp(10) })
        card.addView(offlineMigrationDetails, matchWrap())
        card.addView(offlineMigrationCurrent, matchWrap())
        card.addView(offlineMigrationContinueButton, matchWrap())
        offlineMigrationCard = card
        sectionContent.addView(card, matchWrap().apply { bottomMargin = dp(10) })
        updateOfflineMigrationCard(state)
    }

    private fun applyOfflineMigrationState(state: StudentOfflineMigrationState) {
        offlineMigrationLiveState = state
        if (activeSection != AppSection.ARCHIVES || !::sectionContent.isInitialized) return
        if (offlineMigrationCard == null) {
            renderSection(AppSection.ARCHIVES)
            return
        }
        updateOfflineMigrationCard(state)
    }

    private fun updateOfflineMigrationCard(state: StudentOfflineMigrationState) {
        val liveBytes = (state.completedBytes + state.currentFileBytes).coerceAtMost(state.totalBytes)
        val progress = when {
            state.totalBytes > 0L -> ((liveBytes * 1000L) / state.totalBytes).toInt()
            state.totalFiles > 0 -> ((state.completedFiles.toLong() * 1000L) / state.totalFiles).toInt()
            else -> 0
        }
        val percent = progress / 10.0
        offlineMigrationTitle?.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("U盘迁移 · {0}", offlineMigrationPhaseLabel(state.phase))
        offlineMigrationProgress?.isIndeterminate = state.totalFiles <= 0 && state.totalBytes <= 0L && state.phase !in setOf("completed", "failed")
        offlineMigrationProgress?.progress = progress
        val elapsed = if (state.startedAtEpochMs > 0L) formatElapsed(System.currentTimeMillis() - state.startedAtEpochMs) else "—"
        offlineMigrationDetails?.text = if (state.totalFiles > 0) {
            TerminalUiLocale.f("{0}\n文件 {1}/{2} · 容量 {3}/{4} · {5}% · 已用 {6}" , state.message, state.completedFiles, state.totalFiles, formatBytes(liveBytes), formatBytes(state.totalBytes), "%.1f".format(percent), elapsed)
        } else TerminalUiLocale.f("{0}\n正在建立迁移任务 · 已用 {1}" , state.message, elapsed)
        offlineMigrationCurrent?.text = when {
            state.current.isBlank() -> if (state.phase in setOf("completed", "failed")) "" else TerminalUiLocale.t("请保持 U 盘连接，迁移可在后台继续运行。")
            state.currentFileTotalBytes > 0L -> TerminalUiLocale.f("当前：{0}\n当前文件 {1}/{2}" , state.current, formatBytes(state.currentFileBytes), formatBytes(state.currentFileTotalBytes))
            else -> TerminalUiLocale.f("当前：{0}" , state.current)
        }
        val active = state.phase !in setOf("completed", "failed")
        val canResume = state.phase == "failed" || (active && !StudentOfflineMigrationService.isRunning())
        offlineMigrationContinueButton?.visibility = if (canResume) View.VISIBLE else View.GONE
        offlineMigrationStartButton?.apply {
            isEnabled = !StudentOfflineMigrationService.isRunning()
            text = if (StudentOfflineMigrationService.isRunning()) TerminalUiLocale.t("U盘迁移正在运行") else TerminalUiLocale.t("从 U 盘迁移并接管")
        }
        if (state.phase == "completed" && offlineMigrationCompletedRefreshId != state.migrationId) {
            offlineMigrationCompletedRefreshId = state.migrationId
            if (::studentList.isInitialized && studentList.parent != null) refreshStudents()
        }
    }

    private fun clearOfflineMigrationViews() {
        offlineMigrationCard = null; offlineMigrationTitle = null; offlineMigrationDetails = null
        offlineMigrationCurrent = null; offlineMigrationProgress = null; offlineMigrationContinueButton = null; offlineMigrationStartButton = null
    }

    private fun offlineMigrationPhaseLabel(phase: String): String = when (phase) {
        "preparing" -> TerminalUiLocale.t("正在准备")
        "checking-license" -> TerminalUiLocale.t("检查授权")
        "verifying" -> TerminalUiLocale.t("检查迁移包")
        "copying" -> TerminalUiLocale.t("复制并校验资料")
        "importing-student" -> TerminalUiLocale.t("接管学生档案")
        "importing-projects" -> TerminalUiLocale.t("接管学习项目")
        "importing-courses" -> TerminalUiLocale.t("导入课程")
        "completing" -> TerminalUiLocale.t("完成接管")
        "completed" -> TerminalUiLocale.t("迁移完成")
        "failed" -> TerminalUiLocale.t("迁移失败")
        else -> phase.ifBlank { TerminalUiLocale.t("未知状态") }
    }

    private fun formatElapsed(milliseconds: Long): String {
        val seconds = milliseconds.coerceAtLeast(0L) / 1000L
        val hours = seconds / 3600L; val minutes = (seconds % 3600L) / 60L; val remainingSeconds = seconds % 60L
        return if (hours > 0L) "%d:%02d:%02d".format(hours, minutes, remainingSeconds) else "%02d:%02d".format(minutes, remainingSeconds)
    }

    private fun renderMaterials() {
        val student = selectedStudent()
        val loading = statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取资料进度…") }
        sectionContent.addView(loading, matchWrap())
        lifecycleScope.launch {
            val queue = withContext(Dispatchers.IO) { student?.let { materialQueueItems(listOf(it)) }.orEmpty() }
            if (activeSection != AppSection.MATERIALS || loading.parent != sectionContent || selectedStudent()?.id != student?.id) return@launch
            sectionContent.removeView(loading)
            renderMaterialContent(queue)
        }
    }

    private fun renderMaterialContent(queue: List<MaterialQueueItem>) {
        val needsHelp = queue.count(::materialNeedsHelp)
        val ocrNeedsHelp = queue.count { MaterialProcessingPolicy.ocrNeedsHelp(it.material) }
        val recovering = queue.count(::materialAutomaticRecovery)
        val pending = queue.count(::materialPending)
        val processing = queue.count(::materialProcessing)
        val digestReady = queue.count { materialPending(it) && digestEligible(it) }
        val processingServiceMissing = runCatching { AgentConfigurationStore(this).load() == null }.getOrDefault(true)
        configureSectionHeader(TerminalUiLocale.t("添加资料并查看自动整理进度"), listOf(TerminalUiLocale.f("{0} 等待" , pending), TerminalUiLocale.f("{0} 系统处理中" , processing + recovering), TerminalUiLocale.f("{0} 归属待确认" , needsHelp)))
        addMaterialWorkspaceTabs()
        when (activeMaterialWorkspaceTab) {
            MaterialWorkspaceTab.ADD -> {
                sectionNote(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择一种方式添加资料。识别、理解、整理和档案更新会在已授权范围内自动继续。"))
                addActionGrid(listOf(
                    YouthAction("↑", com.qxmatrix.terminallearning.TerminalUiLocale.t("导入文件"), com.qxmatrix.terminallearning.TerminalUiLocale.t("从手机、平板或 U 盘添加文档、图片和学习资料"), tone = 1) { chooseFileImport() },
                    YouthAction("↻", com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递文件夹"), com.qxmatrix.terminallearning.TerminalUiLocale.t("按学生或关联项目配置监测目录")) { chooseCollectionTarget(TerminalUiLocale.t("自动投递目标"), ::showDeliveryRule) },
                    YouthAction("↓", com.qxmatrix.terminallearning.TerminalUiLocale.t("分享收件箱"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看待选择目标和待重试的文件")) { showShareInbox() },
                    YouthAction("📷", com.qxmatrix.terminallearning.TerminalUiLocale.t("拍照添加"), com.qxmatrix.terminallearning.TerminalUiLocale.t("拍摄作业、试卷、板书和课堂笔记"), tone = 2) { choosePhotoImport() },
                    YouthAction("▣", com.qxmatrix.terminallearning.TerminalUiLocale.t("连续采集"), com.qxmatrix.terminallearning.TerminalUiLocale.t("连续收集课程或学习过程中的屏幕内容"), tone = 3) { startGeneralScreenCapture() },
                    YouthAction("◉", com.qxmatrix.terminallearning.TerminalUiLocale.t("录音与音频"), com.qxmatrix.terminallearning.TerminalUiLocale.t("录制或导入独立学习音频"), tone = 4) { withCurrentStudent { startActivity(Intent(this, AudioIntakeActivity::class.java).putExtra("studentId", it.id)) } },
                    YouthAction("💬", com.qxmatrix.terminallearning.TerminalUiLocale.t("导入对话"), com.qxmatrix.terminallearning.TerminalUiLocale.t("保存智能体对话历史并进入自动整理"), tone = 5) { showConversationImportMenu() },
                ))
                sectionContent.addView(statusCard().apply {
                    text = if (AutoDigestSettingsStore(this@MainActivity).load().enabled) {
                        TerminalUiLocale.t("✓ 资料自动处理已开启。添加完成后可离开本页，进度会在“处理进度”中更新。")
                    } else {
                        TerminalUiLocale.t("资料已安全保存。自动处理当前已关闭，可在设置中开启，或在“高级”中手动处理。")
                    }
                }, matchWrap())
            }
            MaterialWorkspaceTab.PROGRESS -> {
                sectionContent.addView(statusCard().apply {
                    text = when {
                        needsHelp > 0 -> TerminalUiLocale.f("有 {0} 份资料归属需要确认；其他资料仍会继续处理。" , needsHelp)
                        processingServiceMissing && pending + recovering > 0 -> TerminalUiLocale.t("资料已保存，但尚未配置 AI 处理服务。请在系统设置中配置并测试服务，之后系统会继续处理。")
                        processing > 0 -> TerminalUiLocale.f("正在自动整理 {0} 份资料，可以继续使用其他功能。" , processing)
                        recovering > 0 -> TerminalUiLocale.f("{0} 份资料正在等待系统自动恢复，不需要人工处理。" , recovering)
                        pending > 0 -> TerminalUiLocale.f("{0} 份资料正在等待整理。" , pending)
                        queue.isEmpty() -> TerminalUiLocale.t("还没有资料。请先到“添加资料”开始收集。")
                        else -> TerminalUiLocale.t("当前资料已经完成整理。")
                    }
                }, matchWrap())
                renderMaterialQueue(queue)
                addActionGrid(listOf(YouthAction("☰", com.qxmatrix.terminallearning.TerminalUiLocale.t("任务历史"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看等待、运行、完成、失败和归属待确认的记录")) {
                    withCurrentStudent { startActivity(Intent(this, TaskCenterActivity::class.java).putExtra(TaskCenterActivity.EXTRA_STUDENT_ID, it.id)) }
                }), preferredColumns = 2, colorful = false)
            }
            MaterialWorkspaceTab.RESULTS -> {
                sectionNote(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看最近整理结果、档案更新和报告状态；原始资料始终保留。"))
                val completed = queue.count { MaterialStatus.normalize(it.material.optString("status")) == MaterialStatus.PROCESSED }
                sectionContent.addView(statusCard().apply {
                    text = when {
                        needsHelp > 0 -> TerminalUiLocale.f("已整理 {0} 份；另有 {1} 份归属需要确认，报告继续沿用上一有效版本。" , completed, needsHelp)
                        pending + processing + recovering > 0 -> TerminalUiLocale.f("已整理 {0} 份；其余资料完成后将自动更新档案和报告。" , completed)
                        queue.isEmpty() -> TerminalUiLocale.t("暂无整理结果。添加资料后会在这里显示。")
                        else -> TerminalUiLocale.f("已整理 {0} 份；可以查看档案、学情报告和学习时间线。" , completed)
                    }
                }, matchWrap())
                addActionGrid(listOf(
                    YouthAction("✓", com.qxmatrix.terminallearning.TerminalUiLocale.t("最近整理结果"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看资料摘要、处理时间和归档结果")) { chooseDigestHistoryStudent() },
                    YouthAction("▣", com.qxmatrix.terminallearning.TerminalUiLocale.t("档案明细"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看资料摘要、综合汇总和全部文件")) { withCurrentStudent { openStudentArchive(it) } },
                    YouthAction("☰", com.qxmatrix.terminallearning.TerminalUiLocale.t("学情报告"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看最新报告、依据和历史版本")) { renderSection(AppSection.REPORTS) },
                    YouthAction("◷", com.qxmatrix.terminallearning.TerminalUiLocale.t("学习时间线"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看资料、作答、反馈和项目事件")) { openLearningInsights(LearningInsightsActivity.TAB_TIMELINE) },
                    YouthAction("💬", com.qxmatrix.terminallearning.TerminalUiLocale.t("对话整理结果"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看已导入对话、摘要和候选知识")) { withCurrentStudent { openConversationKnowledge(it.id) } },
                ), preferredColumns = 2, colorful = false)
            }
        }
        sectionContent.addView(themedButton(if (uiState.materialAdvanced) TerminalUiLocale.t("收起高级功能") else TerminalUiLocale.t("高级"), YouthButtonRole.COMPACT) {
            uiState.materialAdvanced = !uiState.materialAdvanced
            renderSection(AppSection.MATERIALS, activeMaterialQueueFilter, activeMaterialWorkspaceTab)
        }, matchWrap())
        if (uiState.materialAdvanced) {
            sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("高级与诊断"))
            addActionGrid(buildList {
                add(YouthAction("📁", com.qxmatrix.terminallearning.TerminalUiLocale.t("文件资产中心"), com.qxmatrix.terminallearning.TerminalUiLocale.t("浏览原始资料、索引和内部处理状态"), TerminalUiLocale.f("{0} 份" , queue.size)) { chooseStudentForAssets() })
                add(YouthAction("⌂", com.qxmatrix.terminallearning.TerminalUiLocale.t("浏览原始资料"), com.qxmatrix.terminallearning.TerminalUiLocale.t("按目录查看照片、文档和课程截图")) { chooseStudentForRawBrowser() })
                add(YouthAction("▤", com.qxmatrix.terminallearning.TerminalUiLocale.t("查看识别结果"), com.qxmatrix.terminallearning.TerminalUiLocale.t("浏览已完成的文字与视觉识别结果")) { chooseOcrResult() })
                add(YouthAction("◎", com.qxmatrix.terminallearning.TerminalUiLocale.t("手动重新识别"), com.qxmatrix.terminallearning.TerminalUiLocale.t("仅在自动处理无法继续时使用"), if (ocrNeedsHelp > 0) TerminalUiLocale.f("{0} 份需帮助" , ocrNeedsHelp) else TerminalUiLocale.t("手动工具")) { chooseMaterialsForOcr() })
                add(YouthAction("✦", com.qxmatrix.terminallearning.TerminalUiLocale.t("手动重新整理"), com.qxmatrix.terminallearning.TerminalUiLocale.t("仅在自动处理关闭或需要重新处理时使用"), if (digestReady > 0) TerminalUiLocale.f("{0} 份可处理" , digestReady) else TerminalUiLocale.t("手动工具")) { chooseMaterialsForDigest() })
                add(YouthAction("✓", com.qxmatrix.terminallearning.TerminalUiLocale.t("处理回执与记录"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看每次整理的技术记录和结果")) { chooseDigestHistoryStudent() })
                add(YouthAction("⚙", com.qxmatrix.terminallearning.TerminalUiLocale.t("模型任务诊断"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看当前学生的本机模型任务记录")) { withCurrentStudent { showModelCallDiagnostics(it) } })
            }, preferredColumns = 2, colorful = false)
        }
    }

    private fun addMaterialWorkspaceTabs() {
        val tabs = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        MaterialWorkspaceTab.entries.forEach { tab ->
            tabs.addView(themedButton(TerminalUiLocale.t(tab.label), if (tab == activeMaterialWorkspaceTab) YouthButtonRole.PRIMARY else YouthButtonRole.COMPACT) {
                activeMaterialWorkspaceTab = tab
                uiState.materialTab = tab.name
                renderSection(AppSection.MATERIALS, if (tab == MaterialWorkspaceTab.PROGRESS) activeMaterialQueueFilter else null, tab)
            }.apply { minHeight = dp(48) }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        sectionContent.addView(tabs, matchWrap())
    }

    private fun reconcileLegacyCourseCapturesIfNeeded() {
        val preferences = getSharedPreferences("material_workflow_repairs", MODE_PRIVATE)
        val students = workspaceService.listStudents().filter { student ->
            student.id !in legacyCourseReconciliationAttempted && !preferences.getBoolean("course-captures-v1:${student.id}", false)
        }
        if (students.isEmpty()) return
        legacyCourseReconciliationAttempted += students.map { it.id }
        Thread {
            var registered = 0
            val failures = mutableListOf<String>()
            students.forEach { student ->
                runCatching { fileAssetService.reconcileLegacyCourseCaptures(student.id) }
                    .onSuccess { result ->
                        registered += result.optInt("registered")
                        if (result.optInt("failed") == 0) preferences.edit().putBoolean("course-captures-v1:${student.id}", true).apply()
                        else failures += TerminalUiLocale.f("{0}：{1} 份登记失败" , student.name, result.optInt("failed"))
                    }
                    .onFailure { failures += TerminalUiLocale.f("{0}：{1}" , student.name, com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("检查失败")) }
            }
            runOnUiThread {
                if (registered > 0 && activeSection == AppSection.MATERIALS) renderSection(AppSection.MATERIALS, activeMaterialQueueFilter)
                if (registered > 0 || failures.isNotEmpty()) showMessage(
                    com.qxmatrix.terminallearning.TerminalUiLocale.t("历史课程资料检查完成"),
                    TerminalUiLocale.f("已将 {1} 份旧版课程截图补充登记到原始资料队列。{0}" , if (failures.isEmpty()) "" else "\n${failures.joinToString("\n")}", registered),
                )
            }
        }.start()
    }

    private fun materialQueueItems(students: List<StudentRecord> = workspaceService.listStudents()): List<MaterialQueueItem> =
        students.flatMap { student ->
            runCatching { fileAssetService.materials(student.id) }.getOrDefault(emptyList())
                .filter { MaterialStatus.normalize(it.optString("status")) != MaterialStatus.REMOVED }
                .map { MaterialQueueItem(student, it) }
        }.sortedByDescending { it.material.optString("uploadedAt") }

    private fun materialPending(item: MaterialQueueItem): Boolean =
        MaterialStatus.normalize(item.material.optString("status")) == MaterialStatus.PENDING_DIGEST

    private fun materialProcessing(item: MaterialQueueItem): Boolean {
        val status = MaterialStatus.normalize(item.material.optString("status"))
        return status in setOf(MaterialStatus.SUBMITTED, MaterialStatus.DIGESTING) ||
            item.material.optString("ocrStatus") == "running" || item.material.optString("visionStatus") == "running"
    }

    private fun materialAutomaticRecovery(item: MaterialQueueItem): Boolean =
        MaterialProcessingPolicy.awaitingAutomaticRecovery(item.material)

    private fun materialNeedsHelp(item: MaterialQueueItem): Boolean =
        MaterialProcessingPolicy.ocrNeedsHelp(item.material) || MaterialProcessingPolicy.digestNeedsHelp(item.material)

    private fun materialActionRequired(item: MaterialQueueItem): Boolean =
        materialProcessing(item) || materialAutomaticRecovery(item)

    private fun filteredMaterialQueue(items: List<MaterialQueueItem>): List<MaterialQueueItem> {
        return when (activeMaterialQueueFilter) {
            MaterialQueueFilter.ALL -> items
            MaterialQueueFilter.ACTION_REQUIRED -> items.filter(::materialActionRequired)
            MaterialQueueFilter.NEEDS_HELP -> items.filter(::materialNeedsHelp)
        }
    }

    private fun materialWorkflowLabel(item: MaterialQueueItem): String {
        val material = item.material
        val status = MaterialStatus.normalize(material.optString("status"))
        val workflow = when {
            MaterialProcessingPolicy.attributionConflict(material) -> TerminalUiLocale.t("归属需要确认")
            MaterialProcessingPolicy.awaitingAutomaticRecovery(material) -> TerminalUiLocale.t("等待系统恢复")
            materialProcessing(item) -> TerminalUiLocale.t("正在整理")
            status == MaterialStatus.PENDING_DIGEST -> TerminalUiLocale.t("等待整理")
            status == MaterialStatus.PROCESSED -> TerminalUiLocale.t("已归档")
            else -> status.wireValue
        }
        return "$workflow · ${material.optString("fileName")}"
    }

    private fun renderMaterialQueue(queue: List<MaterialQueueItem>) {
        val items = filteredMaterialQueue(queue)
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.f("处理进度 · {0}（{1}）", activeMaterialQueueFilter.label, items.size))
        if (activeMaterialQueueFilter != MaterialQueueFilter.ALL) {
            addAction(TerminalUiLocale.t("查看全部资料")) { renderSection(AppSection.MATERIALS, MaterialQueueFilter.ALL) }
        }
        if (items.isEmpty()) {
            sectionContent.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前筛选条件下没有资料。") }, matchWrap())
            return
        }
        if (uiState.materialAdvanced) addAction(TerminalUiLocale.f("手动批量处理当前列表（{0}）" , items.size)) { showBatchMaterialPicker(items) }
        val groups = items.groupBy { item ->
            val session = item.material.optString("captureSessionId").ifBlank { item.material.optString("id") }
            "${item.student.id}::$session"
        }.values.toList()
        val cards = groups.take(MAX_VISIBLE_MATERIAL_GROUPS).map { group ->
            val first = group.first()
            val course = first.material.optString("courseId")
            val source = if (course.isNotBlank()) TerminalUiLocale.f("课程采集 · {0}" , first.material.optString("courseProvider").ifBlank { course }) else first.material.optString("sourceName").ifBlank { TerminalUiLocale.t("本机资料") }
            val help = group.count(::materialNeedsHelp)
            val active = group.count(::materialProcessing)
            val pending = group.count(::materialPending)
            YouthAction(
                if (help > 0) "!" else if (active > 0) "▶" else "▤",
                TerminalUiLocale.f("{0} · {2} · {1} 份" , first.student.name, group.size, source),
                TerminalUiLocale.f("等待 {2} · 整理中 {3} · 需帮助 {4}\n{0}{1}" , group.take(3).joinToString("\n") { materialWorkflowLabel(it) }, if (group.size > 3) "\n……" else "", pending, active, help),
                when { help > 0 -> TerminalUiLocale.f("{0} 份需帮助" , help); active > 0 -> TerminalUiLocale.f("{0} 份整理中" , active); else -> TerminalUiLocale.t("查看资料") },
            ) { showMaterialActions(group) }
        }
        addActionGrid(cards, preferredColumns = 2, colorful = false)
        if (groups.size > MAX_VISIBLE_MATERIAL_GROUPS) {
            sectionContent.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("列表较多，当前显示前 {0} 组；批量处理仍包含全部 {1} 份资料。", MAX_VISIBLE_MATERIAL_GROUPS, items.size) }, matchWrap())
        }
    }

    private fun renderLearning() {
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("精选课程"), listOf(TerminalUiLocale.t("查看课程") to ::chooseStudentForCourses))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习卡片"), listOf(TerminalUiLocale.t("查看卡片与作答反馈") to { openLearningStudio("today") }))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习状态"), listOf(TerminalUiLocale.t("填写学习状态") to ::showLearningSelfReport))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习导师"), listOf(TerminalUiLocale.t("选择学习模式") to ::showLearningMentor))
        addAction(TerminalUiLocale.t("同步云端课程与卡片")) { refreshPublicCourses(showResult = true) }
    }

    private fun openLearningStudio(initialMode: String) {
        withCurrentStudent { student ->
            startActivity(Intent(this, LearningStudioActivity::class.java)
                .putExtra(LearningStudioActivity.EXTRA_STUDENT_ID, student.id)
                .putExtra(LearningStudioActivity.EXTRA_INITIAL_MODE, initialMode)
                .putExtra("module", "cards"))
        }
    }

    private fun openLearningInsights(initialTab: String) {
        withCurrentStudent { student ->
            startActivity(Intent(this, LearningInsightsActivity::class.java)
                .putExtra(LearningInsightsActivity.EXTRA_STUDENT_ID, student.id)
                .putExtra(LearningInsightsActivity.EXTRA_INITIAL_TAB, initialTab))
        }
    }

    private fun openPlanningModule(module: String) {
        withCurrentStudent { student -> startActivity(Intent(this, LearningStudioActivity::class.java)
            .putExtra(LearningStudioActivity.EXTRA_STUDENT_ID, student.id).putExtra("module", module)) }
    }

    private fun showLearningSelfReport() {
        withCurrentStudent { student ->
            val previous = runCatching { StudentLearningState(this).read(student.id) }.getOrNull()
            val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), 0, dp(20), 0) }
            val goal = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前目标（选填）"); setText(previous?.optString("goal").orEmpty()); body.addView(this, matchWrap()) }
            val state = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("今天的学习状态（选填）"); setText(previous?.optString("state").orEmpty()); body.addView(this, matchWrap()) }
            val problem = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("遇到的问题（选填）"); setText(previous?.optString("problem").orEmpty()); body.addView(this, matchWrap()) }
            val method = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("尝试的学习方法（选填）"); setText(previous?.optString("method").orEmpty()); body.addView(this, matchWrap()) }
            val efficiency = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("对学习效率的感受（选填）"); setText(previous?.optString("efficiency").orEmpty()); body.addView(this, matchWrap()) }
            val scroll = ScrollView(this).apply { addView(body) }
            val dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("填写学习状态")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅作为学生自述保存在本机，不自动上传或作为能力结论。"))
                .setView(scroll).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存"), null).create()
            dialog.setOnShowListener {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                    runCatching {
                        require(selectedStudent()?.id == student.id) { "当前学生已变化，请重新打开后填写。" }
                        StudentLearningState(this).save(student.id, goal.text.toString(), state.text.toString(), problem.text.toString(), method.text.toString(), efficiency.text.toString())
                    }.onSuccess { dialog.dismiss(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已保存"), TerminalUiLocale.t("学习状态已作为自述保存。")) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请稍后重试")) }
                }
            }
            dialog.show()
        }
    }

    private fun showLearningMentor() {
        withCurrentStudent { student ->
            MentorDialogs.learning(this, student)
        }
    }

    private fun addFold(title: String, entries: List<Pair<String, () -> Unit>>) {
        val button = themedButton("▸ $title", YouthButtonRole.SECONDARY) {}
        button.contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}，已折叠", title)
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), 0, 0, dp(8))
            visibility = View.GONE
        }
        button.setOnClickListener {
            val open = body.visibility != View.VISIBLE
            if (open && body.childCount == 0) entries.forEach { (name, action) ->
                body.addView(themedButton(TerminalUiLocale.t(name), YouthButtonRole.COMPACT, action), matchWrap())
            }
            body.visibility = if (open) View.VISIBLE else View.GONE
            button.text = "${if (open) "▾" else "▸"} $title"
            button.contentDescription = TerminalUiLocale.f(if (open) "{0}，已展开" else "{0}，已折叠", title)
        }
        sectionContent.addView(button, matchWrap())
        sectionContent.addView(body, matchWrap())
    }

    private fun renderReports() {
        val reports = listOf("profile", "daily", "changes", "stage").map { id -> GrowthModelService.REPORTS.first { it.id == id } }
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情报告"), reports.map { report ->
            report.title to
                { withCurrentStudent { openPublishedReport(it, report) } }
        } + listOf(
            TerminalUiLocale.t("报告历史") to { openLearningInsights(LearningInsightsActivity.TAB_REPORTS) },
            TerminalUiLocale.t("更多") to { withCurrentStudent { showReportMore(it) } },
        ))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学前成长"),listOf(TerminalUiLocale.t("成长总览 / 成长指标 / 档案记录 / 阶段报告") to { withCurrentStudent { startActivity(Intent(this,AcademicsGrowthActivity::class.java).putExtra("studentId",it.id).putExtra("module","preschool")) } }))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("生涯导航"),listOf(TerminalUiLocale.t("导航概览 / 学业导航 / 未来就业 / 项目规划 / 诊断报告") to { withCurrentStudent { startActivity(Intent(this,AcademicsGrowthActivity::class.java).putExtra("studentId",it.id).putExtra("module","career")) } }))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情档案"), listOf(
            TerminalUiLocale.t("档案明细") to { withCurrentStudent { openStudentArchive(it) } },
            TerminalUiLocale.t("编辑基础档案") to { withCurrentStudent { showBasicStudentProfileEditor(it) } },
            TerminalUiLocale.t("原始资料") to ::chooseStudentForRawBrowser,
        ))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("知识点跟踪"), listOf(TerminalUiLocale.t("查看知识点跟踪") to {
            openLearningInsights(LearningInsightsActivity.TAB_MASTERY)
        }))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("能力模型"), listOf(
            TerminalUiLocale.t("能力画像") to { withCurrentStudent { openLatestGrowthProfile(it) } },
            TerminalUiLocale.t("项目贡献") to { withCurrentStudent { openArchiveCategory(it, TerminalUiLocale.t("项目贡献")) } },
            TerminalUiLocale.t("修复成长模型索引") to {
                withCurrentStudent { student ->
                    lifecycleScope.launch {
                        val result = withContext(Dispatchers.IO) { runCatching { GrowthModelService(applicationContext).rebuildIndex(student.id) } }
                        result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("索引已重建"), TerminalUiLocale.t("成长模型结构化索引已更新。")) }
                            .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("重建失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }
                    }
                }
            },
            TerminalUiLocale.t("观察证据自动核对") to { withCurrentStudent { showObservationReview(it) } },
            TerminalUiLocale.t("归属待确认") to { withCurrentStudent { showGrowthAttention(it) } },
        ))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("升学择业"), listOf(
            TerminalUiLocale.t("推荐选题") to { openPlanningModule("topics") },
            TerminalUiLocale.t("推荐比赛") to { openPlanningModule("competitions") },
            TerminalUiLocale.t("升学路径") to { openPlanningModule("pathways") },
            TerminalUiLocale.t("专业探索") to { openPlanningModule("majors") },
            TerminalUiLocale.t("职业岗位") to { openPlanningModule("careers") },
        ))
        addExpertConsultationCard("android_report", "learning_report")
    }

    private fun openPublishedReport(student: StudentRecord, definition: LearningReportDefinition) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_REPORT)
            .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
            .putExtra(MarkdownBrowserActivity.EXTRA_REPORT_ID, definition.id)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, TerminalUiLocale.t(definition.title)))
    }

    private fun showReportMore(student: StudentRecord) {
        val actions = arrayOf(TerminalUiLocale.t("周期报告设置"), TerminalUiLocale.t("手动重新生成四份报告"), TerminalUiLocale.t("云端报告与下载许可"))
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("更多报告操作")).setItems(actions.map { com.qxmatrix.terminallearning.TerminalUiLocale.t(it) }.toTypedArray()) { _, which -> when (which) {
            0 -> showReportScheduleDialog(student)
            1 -> confirmReportGeneration(student)
            2 -> showCloudReportActions(student)
        } }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun renderProjects() {
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("管理项目"), listOf(
            TerminalUiLocale.t("新建学习项目") to { showProjectInputDialog(adoptKnowledge = false) },
            TerminalUiLocale.t("接管已有项目") to { showProjectInputDialog(adoptKnowledge = true) },
            TerminalUiLocale.t("设置资料根目录") to { startTreePicker(REQUEST_WORKSPACE_ROOT) },
        ))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目资料与知识"), listOf(
            TerminalUiLocale.t("项目资料") to { chooseProjectTab("materials", browseRaw = true) },
            TerminalUiLocale.t("项目知识") to { chooseProjectTab("knowledge", openKnowledge = true) },
            TerminalUiLocale.t("项目综合报告") to { chooseProjectTab("outcomes", openKnowledge = true) },
        ))
        addFold(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目导师"), listOf(TerminalUiLocale.t("选择项目与导师模板") to { chooseProjectTab("outcomes", openMentor = true) }))
        addExpertConsultationCard("android_project")
    }

    private fun currentStudentProjects(): List<ProjectRecord> {
        val studentId = selectedStudent()?.id ?: return emptyList()
        return projectService.listProjects().filter { studentId in it.studentIds }
    }

    private fun chooseProjectTab(tab: String, openMentor: Boolean = false, browseRaw: Boolean = false, openKnowledge: Boolean = false) {
        val studentId = selectedStudent()?.id ?: return
        lifecycleScope.launch {
            val projects = withContext(Dispatchers.IO) { projectService.listProjects().filter { studentId in it.studentIds } }
            if (selectedStudent()?.id != studentId) return@launch
            if (projects.isEmpty()) {
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚无关联项目"), TerminalUiLocale.t("请先新建、接管或关联当前学生的项目。"))
                return@launch
            }
            AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择当前学生的项目"))
                .setItems(projects.map { it.name }.toTypedArray()) { _, index ->
                    val project = projects[index]
                    rememberCurrentProject(project.id)
                    when {
                        browseRaw -> showProjectRawFolder(studentId, project.id)
                        openKnowledge -> startActivity(Intent(this@MainActivity, MarkdownBrowserActivity::class.java)
                            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_PROJECT)
                            .putExtra(MarkdownBrowserActivity.EXTRA_PROJECT_ID, project.id)
                            .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, studentId)
                            .putExtra(MarkdownBrowserActivity.EXTRA_PROJECT_REPORT_ONLY, tab == "outcomes")
                            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, if (tab == "outcomes") TerminalUiLocale.t("项目综合报告") else TerminalUiLocale.t("项目知识")))
                        else -> startActivity(Intent(this@MainActivity, ProjectMaterialsActivity::class.java)
                            .putExtra(ProjectMaterialsActivity.EXTRA_PROJECT_ID, project.id).putExtra(ProjectMaterialsActivity.EXTRA_INITIAL_TAB, tab)
                            .putExtra(ProjectMaterialsActivity.EXTRA_OPEN_MENTOR, openMentor))
                    }
                }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
        }
    }

    private fun showProjectRawFolder(studentId: String, projectId: String, folder: String? = null) {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { runCatching {
                val project = ProjectRepository(applicationContext).requireExact(projectId)
                require(studentId in project.studentIds) { "项目归属已变化" }
                val managed = project.materialStorageMode == "workspace-v1"
                val root = if (managed) project.paths.workspacePath else project.paths.rawPath
                val path = folder ?: root
                require(path == root || path.startsWith("${root.trimEnd('/')}/")) { "目录超出项目资料范围" }
                val rootUri = if (!managed && project.knowledgeMode == "adopted") project.knowledgeRootUri else project.projectRootUri
                val entries = SafWorkspaceStore(applicationContext, Uri.parse(rootUri)).listDirectory(path)
                    .mapNotNull { file -> file.name?.let { Triple(it, file.isDirectory, file.uri to file.type) } }
                    .filterNot { it.first.startsWith(".") }
                    .sortedWith(compareByDescending<Triple<String, Boolean, Pair<Uri, String?>>> { it.second }.thenBy { it.first })
                path to entries
            } }
            if (selectedStudent()?.id != studentId) return@launch
            result.onSuccess { (path, entries) ->
                val dialog = AlertDialog.Builder(this@MainActivity).setTitle(path.substringAfterLast('/').ifBlank { TerminalUiLocale.t("项目资料") })
                    .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                    .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料中心")) { _, _ ->
                        startActivity(Intent(this@MainActivity, ProjectMaterialsActivity::class.java)
                            .putExtra(ProjectMaterialsActivity.EXTRA_PROJECT_ID, projectId))
                    }
                if (entries.isEmpty()) dialog.setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("此文件夹暂时没有资料。"))
                else dialog.setItems(entries.map { if (it.second) "▸ ${it.first}" else it.first }.toTypedArray()) { _, index ->
                    val (name, directory, file) = entries[index]
                    if (directory) showProjectRawFolder(studentId, projectId, "$path/$name")
                    else runCatching { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(file.first, file.second ?: "application/octet-stream")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开原件"), TerminalUiLocale.t("设备上没有可读取此类型的应用。")) }
                }
                dialog.show()
            }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目资料无法读取"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }
        }
    }

    private fun showProjectOverview() {
        val projects = currentStudentProjects()
        if (projects.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚无关联项目"), TerminalUiLocale.t("可在“管理项目”中建立或接管项目。")); return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择项目")).setItems(projects.map { project ->
            TerminalUiLocale.f("{0}\n{1} · {2}" , project.name, project.status, project.studentNames.joinToString().ifBlank { TerminalUiLocale.t("暂未绑定学生") })
        }.toTypedArray()) { _, index ->
            rememberCurrentProject(projects[index].id)
            openProjectMaterials(projects[index])
        }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun renderSettings() {
        addFold(TerminalUiLocale.t("中文 / English"),listOf(TerminalUiLocale.t("中文 / English") to {com.qxmatrix.terminallearning.TerminalUiLocale.choose(this)}))
        sectionNote(com.qxmatrix.terminallearning.TerminalUiLocale.t("日常学习无需进入设置。模型、密钥和诊断信息只在对应详情中显示，密钥继续使用 Android Keystore 加密。"))
        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("AI 与自动处理"))
        agentStatus = statusCard(); sectionContent.addView(agentStatus, matchWrap()); updateAgentStatus()
        addActionGrid(listOf(
            YouthAction("◷", TerminalUiLocale.t("资料自动处理"), AutoDigestSettingsStore(this).load().let { TerminalUiLocale.f("消化：{0}；编排：{1}" , if (it.enabled) TerminalUiLocale.t("已开启") else TerminalUiLocale.t("已关闭"), TerminalUiLocale.t(AutomationMode.from(it.automationMode).label)) }) { showAutoDigestSettings() },
            YouthAction("✦", com.qxmatrix.terminallearning.TerminalUiLocale.t("AI 处理服务"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看服务状态，必要时配置、测试或停用")) { showAiProcessingServiceMenu() },
            YouthAction("▶", com.qxmatrix.terminallearning.TerminalUiLocale.t("智能参考建议"), com.qxmatrix.terminallearning.TerminalUiLocale.t("设置自动更新、联网许可和学习提醒")) { openLearningStudio("suggestions") },
        ), preferredColumns = 3, colorful = false)

        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("数据与存储"))
        addActionGrid(listOf(
            YouthAction("⌂", com.qxmatrix.terminallearning.TerminalUiLocale.t("资料位置与目录授权"), com.qxmatrix.terminallearning.TerminalUiLocale.t("设置学生档案和学习项目的本机根目录")) { startTreePicker(REQUEST_WORKSPACE_ROOT) },
            YouthAction("▤", com.qxmatrix.terminallearning.TerminalUiLocale.t("存储空间"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看原始资料、报告、缓存和迁移暂存占用")) { showStorageManagement() },
        ), preferredColumns = 2, colorful = false)
        val deviceMigration = StandaloneDeviceMigrationJournal(this).latest()
        if (deviceMigration != null) sectionContent.addView(statusCard().apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.f("最近整机迁移：{0} · {1}\n", if (deviceMigration.operation == StandaloneDeviceMigrationService.OPERATION_EXPORT) com.qxmatrix.terminallearning.TerminalUiLocale.t("导出") else com.qxmatrix.terminallearning.TerminalUiLocale.t("接管"), deviceMigration.phase) +
                TerminalUiLocale.f("{0}/{1} 个文件 · {2}/{3}\n{4}" , deviceMigration.completedFiles, deviceMigration.totalFiles, formatBytes(deviceMigration.completedBytes), formatBytes(deviceMigration.totalBytes), TerminalUiLocale.systemMessage(deviceMigration.message))
        }, matchWrap())
        val migrationActions = mutableListOf(
            YouthAction("↑", com.qxmatrix.terminallearning.TerminalUiLocale.t("导出整机资料"), com.qxmatrix.terminallearning.TerminalUiLocale.t("换新设备时导出完整迁移目录")) { confirmDeviceMigrationExport() },
            YouthAction("↓", com.qxmatrix.terminallearning.TerminalUiLocale.t("在新设备接管"), com.qxmatrix.terminallearning.TerminalUiLocale.t("从迁移目录恢复档案、项目和课程")) { startTreePicker(REQUEST_DEVICE_MIGRATION_SOURCE) },
            YouthAction("▣", com.qxmatrix.terminallearning.TerminalUiLocale.t("加密备份"), com.qxmatrix.terminallearning.TerminalUiLocale.t("生成可用于本机恢复的备份包")) { promptBackupPassword() },
            YouthAction("↻", com.qxmatrix.terminallearning.TerminalUiLocale.t("备份恢复"), com.qxmatrix.terminallearning.TerminalUiLocale.t("选择备份包恢复资料")) { startRestorePackagePicker() },
        )
        if (deviceMigration != null && deviceMigration.phase in setOf("copying", "failed")) migrationActions += YouthAction("▶", com.qxmatrix.terminallearning.TerminalUiLocale.t("继续上次迁移"), com.qxmatrix.terminallearning.TerminalUiLocale.t("从上次中断位置继续")) { resumeDeviceMigration(deviceMigration) }
        if (deviceMigration != null) migrationActions += YouthAction("☰", com.qxmatrix.terminallearning.TerminalUiLocale.t("查看迁移报告"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看文件数、容量、状态和失败原因")) {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("最近整机迁移"), TerminalUiLocale.f("迁移 ID：{0}\n操作：{1}\n状态：{2}\n文件：{3}/{4}\n容量：{5}/{6}\n{7}" , deviceMigration.migrationId, deviceMigration.operation, deviceMigration.phase, deviceMigration.completedFiles, deviceMigration.totalFiles, formatBytes(deviceMigration.completedBytes), formatBytes(deviceMigration.totalBytes), deviceMigration.message))
        }
        addActionGrid(migrationActions, preferredColumns = 2, colorful = false)

        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("应用设置"))
        val license = licenseManager.status()
        sectionContent.addView(statusCard().apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.f("产品授权：{0}\n设备码：{1}\n学生席位：{2}\n到期：{3}", if (license.active) TerminalUiLocale.t("已激活") else TerminalUiLocale.t("未激活"), licenseManager.deviceId(), license.maxActiveStudents, license.expiresAt.ifBlank { TerminalUiLocale.t("永久") })
        }, matchWrap())
        addActionGrid(listOf(
            YouthAction("◉", com.qxmatrix.terminallearning.TerminalUiLocale.t("界面皮肤"), TerminalUiLocale.f("当前：{0}" , TerminalUiLocale.t(uiPreferences.skin().label))) { showSkinDialog() },
            YouthAction("▭", com.qxmatrix.terminallearning.TerminalUiLocale.t("页面布局"), TerminalUiLocale.f("当前：{0}" , TerminalUiLocale.t(uiPreferences.layoutMode().label))) { showLayoutDialog() },
            YouthAction("↻", com.qxmatrix.terminallearning.TerminalUiLocale.t("检查版本更新"), com.qxmatrix.terminallearning.TerminalUiLocale.t("检查并下载可覆盖安装的新版本")) { checkForAppUpdate() },
            YouthAction("◆", com.qxmatrix.terminallearning.TerminalUiLocale.t("产品授权"), com.qxmatrix.terminallearning.TerminalUiLocale.t("更换激活码；已有资料不会删除")) { confirmLicenseReplacement() },
        ), preferredColumns = 2, colorful = false)

        sectionHeading(com.qxmatrix.terminallearning.TerminalUiLocale.t("高级与诊断"))
        addActionGrid(listOf(
            YouthAction("✓", com.qxmatrix.terminallearning.TerminalUiLocale.t("连接测试"), com.qxmatrix.terminallearning.TerminalUiLocale.t("测试文本和视觉处理服务是否可用")) { testAgentConfiguration() },
            YouthAction("☰", com.qxmatrix.terminallearning.TerminalUiLocale.t("任务回执"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看当前学生的后台任务、异常和处理记录")) { withCurrentStudent { startActivity(Intent(this, TaskCenterActivity::class.java).putExtra(TaskCenterActivity.EXTRA_STUDENT_ID, it.id)) } },
            YouthAction("⚙", com.qxmatrix.terminallearning.TerminalUiLocale.t("模型任务诊断"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看当前学生的本机模型任务记录")) { withCurrentStudent { showModelCallDiagnostics(it) } },
            YouthAction("↻", com.qxmatrix.terminallearning.TerminalUiLocale.t("同步云端课程"), com.qxmatrix.terminallearning.TerminalUiLocale.t("立即复核签名清单、撤回状态和课程封面")) { refreshPublicCourses(showResult = true) },
            YouthAction("↓", com.qxmatrix.terminallearning.TerminalUiLocale.t("导入离线课程包"), com.qxmatrix.terminallearning.TerminalUiLocale.t("断网灾备：导入发布者签名的课程文件")) { startPlatformCourseImport() },
        ), preferredColumns = 2, colorful = false)
    }

    private fun showAiProcessingServiceMenu() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("AI 处理服务"))
            .setItems(arrayOf(TerminalUiLocale.t("配置处理服务"), TerminalUiLocale.t("测试连接与联网来源"), TerminalUiLocale.t("联网搜索高级设置"), TerminalUiLocale.t("停用处理服务"))) { _, which -> when (which) {
                0 -> showAgentConfigurationDialog()
                1 -> testAgentConfiguration()
                2 -> showResearchServiceMenu()
                3 -> confirmClearAgentConfiguration()
            } }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun confirmLicenseReplacement() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("更换激活码"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("进入激活页更换授权。新授权校验和保存成功前，保留当前授权及已有资料。确认继续吗？"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("继续")) { _, _ -> setContentView(buildActivationScreen()) }
            .show()
    }

    private fun showStorageManagement() {
        val progress = showProgress(TerminalUiLocale.t("正在统计存储空间"), TerminalUiLocale.t("只读取容量，不会删除学生资料。"))
        Thread {
            val result = runCatching { StorageManagementService(this).snapshot() }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { snapshot ->
                    val detail = snapshot.categories.joinToString("\n") { category ->
                        TerminalUiLocale.f("{0}：{1} · {2} 个文件{3}" , category.label, formatBytes(category.bytes), category.files, if (category.truncated) TerminalUiLocale.t("（仅统计前50000项）") else "")
                    } + TerminalUiLocale.f("\n\n合计：{0}\n统计时间：{1}" , formatBytes(snapshot.totalBytes), snapshot.measuredAt)
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机存储空间")).setMessage(detail)
                        .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                        .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("清理可再生成缓存")) { _, _ -> confirmClearRebuildableCache() }
                        .show()
                }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("存储统计未完成"), TerminalUiLocale.f("{0}\n\n学生原件没有被修改。" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("读取失败"))) }
            }
        }.start()
    }

    private fun confirmClearRebuildableCache() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("清理可再生成缓存？"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("只清理更新安装包、过期 OCR/预览和已完成迁移暂存。学生原件、未归档录音、有效报告和成长快照不会删除。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认清理")) { _, _ ->
                Thread {
                    val result = runCatching { StorageManagementService(this).clearRebuildableCache() }
                    runOnUiThread {
                        result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("缓存已清理"), TerminalUiLocale.f("已释放 {0}；学生资料没有修改。" , formatBytes(it))) }
                            .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("清理未完成"), TerminalUiLocale.f("{0}\n\n学生资料没有修改。" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误"))) }
                    }
                }.start()
            }.show()
    }

    private fun sectionNote(value: String) { sectionContent.addView(TextView(this).apply { text = value; textSize = 15f; setTextColor(palette.muted); setPadding(dp(4), dp(10), dp(4), dp(14)) }, matchWrap()) }
    private fun sectionHeading(value: String) { sectionContent.addView(TextView(this).apply { text = value; textSize = 20f; setTextColor(palette.heading); typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL); setPadding(dp(4), dp(22), dp(4), dp(8)) }, matchWrap()) }
    private fun statusCard() = TextView(this).apply {
        textSize = 14f; setTextColor(palette.text); setPadding(dp(18), dp(16), dp(18), dp(16))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        YouthUi.applyStatusCard(this, palette)
    }
    private fun addActionGrid(actions: List<YouthAction>, preferredColumns: Int = 3, colorful: Boolean = true): GridLayout {
        val columns = actionGridColumns(preferredColumns)
        val grid = GridLayout(this).apply {
            columnCount = columns
            alignmentMode = GridLayout.ALIGN_BOUNDS
            useDefaultMargins = false
        }
        actions.forEachIndexed { index, action ->
            val highContrast = colorful
            val card = FrameLayout(this).apply {
                isClickable = true
                isFocusable = true
                clipChildren = false
                contentDescription = buildString {
                    append(action.title)
                    if (action.detail.isNotBlank()) append("，${action.detail}")
                    if (action.badge.isNotBlank()) append("，${action.badge}")
                }
                setOnClickListener { action.action() }
                if (colorful) YouthUi.applyLearningCard(this, if (action.tone >= 0) action.tone else index) else YouthUi.applySurface(this, palette, 24)
            }
            if (colorful) card.addView(View(this).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                YouthUi.applyDecorativeOrb(this)
            }, FrameLayout.LayoutParams(dp(88), dp(88), Gravity.END or Gravity.BOTTOM).apply {
                rightMargin = dp(-18)
                bottomMargin = dp(-28)
            })
            val body = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(18), dp(15), dp(18), dp(15))
            }
            val top = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            top.addView(TextView(this).apply {
                text = action.icon
                textSize = 24f
                setTextColor(if (highContrast) Color.WHITE else palette.heading)
                gravity = Gravity.CENTER
                YouthUi.applyIconTile(this, palette, highContrast)
            }, LinearLayout.LayoutParams(dp(52), dp(52)))
            top.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
            if (action.badge.isNotBlank()) top.addView(TextView(this).apply {
                text = action.badge
                textSize = 12f
                setTextColor(if (highContrast) Color.WHITE else palette.heading)
                setPadding(dp(10), dp(5), dp(10), dp(5))
                YouthUi.applyBadge(this, palette, highContrast)
            })
            body.addView(top, matchWrap())
            body.addView(TextView(this).apply {
                text = action.title
                textSize = 19f
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                setTextColor(if (highContrast) Color.WHITE else palette.text)
                setPadding(0, dp(8), 0, 0)
                maxLines = 2
            }, matchWrap())
            body.addView(TextView(this).apply {
                text = action.detail
                textSize = 14f
                setTextColor(if (highContrast) withAlpha(Color.WHITE, 224) else palette.muted)
                setPadding(0, dp(4), 0, 0)
                maxLines = 3
            }, matchWrap())
            card.addView(body, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            val span = if (columns >= 3) action.spanColumns.coerceIn(1, columns) else 1
            grid.addView(card, GridLayout.LayoutParams().apply {
                width = 0
                // English titles and descriptions need room below the 52dp icon row.
                height = dp(if (getSharedPreferences("edu-ui-language", 0).getString("locale", "zh-CN") == "en") {
                    if (wideLayout) 196 else 210
                } else if (wideLayout) 154 else 118)
                columnSpec = GridLayout.spec(GridLayout.UNDEFINED, span, span.toFloat())
                setMargins(dp(6), dp(6), dp(6), dp(6))
            })
        }
        sectionContent.addView(grid, matchWrap().apply { setMargins(dp(-6), 0, dp(-6), dp(4)) })
        return grid
    }

    private fun addAction(label: String, action: () -> Unit) {
        sectionContent.addView(themedButton(label, YouthButtonRole.SECONDARY, action), matchWrap())
    }
    private fun themedButton(label: String, role: YouthButtonRole = YouthButtonRole.SECONDARY, action: () -> Unit) = Button(this).apply {
        text = label
        YouthUi.applyButton(this, palette, role)
        setOnClickListener { action() }
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun withAlpha(color: Int, alpha: Int) = Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color))

    @Deprecated("Kept for API 23 compatibility without adding a second navigation framework")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_CAMERA_IMPORT_PERMISSION) return
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            startCameraImport()
        } else {
            pendingImportStudentId = null
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未允许使用相机"), TerminalUiLocale.t("仍可继续使用文件导入等其他功能；下次点击拍照时可重新授权。"))
        }
    }

    @Deprecated("Kept for API 23 compatibility without adding a second navigation framework")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_INSTALL_UPDATE_PERMISSION) {
            if (Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls()) pendingUpdateApk?.let(::openApkInstaller)
            else showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未允许安装"), TerminalUiLocale.t("请允许本应用安装未知应用，然后再次点击“检查版本更新”。"))
            return
        }
        if (requestCode == REQUEST_LICENSE_QR_SCAN) {
            if (resultCode == RESULT_OK) handleRecognizedLicense(data?.getStringExtra(LicenseQrScannerActivity.EXTRA_LICENSE_TOKEN), TerminalUiLocale.t("摄像头扫码"))
            return
        }
        if (requestCode == REQUEST_LICENSE_QR_IMAGE) {
            if (resultCode == RESULT_OK) data?.data?.let(::recognizeLicenseQrImage)
            return
        }
        if (resultCode != RESULT_OK) {
            if (requestCode == REQUEST_AUTO_DELIVERY_TREE) pendingDeliveryTarget = null
            if (requestCode == REQUEST_IMPORT_FILES) {
                pendingImportProjectId = ""
                pendingImportStudentId = null
            }
            if (requestCode == REQUEST_WORKSPACE_ROOT) pendingProjectRootMode = null
            return
        }
        when (requestCode) {
            REQUEST_AUTO_DELIVERY_TREE -> {
                val target = pendingDeliveryTarget ?: return
                pendingDeliveryTarget = null
                val tree = data?.data ?: return
                lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) { runCatching {
                        contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        CollectionIntake(applicationContext).configure(target, tree.toString(), false)
                    } }
                    result.onSuccess { showDeliveryRule(target) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }
                }
            }
            REQUEST_WORKSPACE_ROOT -> {
                val result = rootGrant.acceptPickerResult(data ?: return)
                if (::rootStatus.isInitialized) rootStatus.text = result.fold(
                    onSuccess = { TerminalUiLocale.f("单机资料根目录已授权：{0}" , it) }, onFailure = { TerminalUiLocale.f("目录授权失败：{0}" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
                )
                result.onSuccess { pendingProjectRootMode?.let { mode -> pendingProjectRootMode = null; showProjectInputDialog(mode) } }
                    .onFailure { pendingProjectRootMode = null }
            }
            REQUEST_ADOPTED_ROOT -> {
                val input = pendingAdoption ?: return
                pendingAdoption = null
                rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                    onSuccess = { showAdoptionConfirmation(input, it) },
                    onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
                )
            }
            REQUEST_IMPORT_FILES -> importSelectedFiles(data ?: return)
            REQUEST_CAPTURE_PHOTO -> importCapturedPhoto()
            REQUEST_CONVERSATION_FILE -> importConversationFile(data?.data ?: return)
            REQUEST_ADOPTED_PROJECT_KNOWLEDGE -> {
                val input = pendingProjectAdoption ?: return
                pendingProjectAdoption = null
                rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                    onSuccess = { confirmProjectKnowledgeAdoption(input, it) },
                    onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
                )
            }
            REQUEST_PLATFORM_COURSE_PACKAGE -> importPlatformCoursePackage(data?.data ?: return)
            REQUEST_BACKUP_DESTINATION -> exportBackup(data?.data ?: return)
            REQUEST_RESTORE_PACKAGE -> promptRestorePassword(data?.data ?: return)
            REQUEST_RESTORE_ROOT -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { restoreBackup(it) },
                onFailure = { clearRestoreSecrets(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_STUDENT_MIGRATION_ROOT -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { importPendingStudentMigration(it) },
                onFailure = { pendingStudentMigration = null; showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_OFFLINE_MIGRATION_SOURCE -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { inspectOfflineMigrationSource(it) },
                onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_OFFLINE_MIGRATION_TARGET -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { target -> pendingOfflineMigrationSource?.let { source -> pendingOfflineMigrationSource = null; startOfflineMigration(source, target) } },
                onFailure = { pendingOfflineMigrationSource = null; showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("目标目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_DEVICE_MIGRATION_EXPORT_TARGET -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { startDeviceMigrationExport(it) },
                onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_DEVICE_MIGRATION_SOURCE -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { inspectDeviceMigrationSource(it) },
                onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_DEVICE_MIGRATION_TARGET -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { target -> pendingDeviceMigrationSource?.let { source -> pendingDeviceMigrationSource = null; startDeviceMigrationImport(source, target) } },
                onFailure = { pendingDeviceMigrationSource = null; showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("新资料目录授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
            REQUEST_PROJECT_PACKAGE_SOURCE -> rootGrant.acceptAdditionalTreeResult(data ?: return).fold(
                onSuccess = { inspectProjectPackage(it) },
                onFailure = { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目包授权失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) },
            )
        }
    }

    private fun startProjectPackageImport() {
        if (rootGrant.currentRootUri() == null) {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未选择单机资料根目录"), TerminalUiLocale.t("请先设置本机资料根目录，再导入项目包。导入不会复用旧设备的目录授权。"))
            return
        }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入显式项目包"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择项目包目录。系统会先校验清单和全部文件，再把项目身份、资料ID和版本映射到本机SAF根目录。\n\n同名项目、异字节冲突或损坏包会停止，不覆盖现有文件；这不会建立跨设备实时同步。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择项目包")) { _, _ -> startTreePicker(REQUEST_PROJECT_PACKAGE_SOURCE) }
            .show()
    }

    private fun inspectProjectPackage(source: Uri) {
        val service = StandaloneProjectPackageService(this)
        runCatching { service.inspectPackage(source) }.onSuccess { descriptor ->
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认导入项目包"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("项目：{0}\n项目ID：{1}\n文件：{2} 个\n容量：{3}\n导出时间：{4}\n\n参与学生优先按相同ID映射，其次只接受唯一同名学生；无法确定的学生不会自动绑定。", descriptor.optString("projectName"), descriptor.optString("projectId"), descriptor.optInt("fileCount"), formatBytes(descriptor.optLong("totalBytes")), descriptor.optString("createdAt")))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("校验并导入")) { _, _ ->
                    val target = rootGrant.currentRootUri() ?: return@setPositiveButton
                    val progress = showProgress(TerminalUiLocale.t("正在导入项目包"), TerminalUiLocale.t("逐项校验原文字节并重映射本机目录；中断后可选择同一包继续。"))
                    Thread {
                        val result = runCatching { service.importProject(source, target) }
                        runOnUiThread {
                            progress.dismiss()
                            result.onSuccess {
                                refreshProjects()
                                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目导入完成"), TerminalUiLocale.f("{0} 已导入；{1} 个文件、{2}。\n已映射学生 {3} 名{4}。\n项目资料身份和版本保持，旧设备URI未复用。" , it.project.name, it.files, formatBytes(it.bytes), it.mappedStudents, if (it.unresolvedStudents.isEmpty()) "" else TerminalUiLocale.f("；未自动绑定：{0}" , it.unresolvedStudents.joinToString())))
                            }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目导入未完成"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
                        }
                    }.start()
                }.show()
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目包不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun confirmDeviceMigrationExport() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("导出整机迁移目录"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("适用于更换平板或复制完整单机资料。请选择 U 盘上的空目录；系统会导出全部学生档案、学习项目、课程状态和本机业务索引，并支持中断后继续。\n\n不会导出激活码、设备码、Agent API Key、Android Keystore、目录授权和录屏授权。新平板必须先单独激活。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择 U 盘空目录")) { _, _ -> startTreePicker(REQUEST_DEVICE_MIGRATION_EXPORT_TARGET) }
            .show()
    }

    private fun startDeviceMigrationExport(target: Uri) {
        requestMigrationNotificationPermission()
        ContextCompat.startForegroundService(this, Intent(this, StandaloneDeviceMigrationService::class.java).apply {
            action = StandaloneDeviceMigrationService.ACTION_EXPORT
            putExtra(StandaloneDeviceMigrationService.EXTRA_TARGET_URI, target.toString())
        })
        showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("整机导出已开始"), TerminalUiLocale.t("请保持 U 盘连接。迁移在前台服务中运行，可通过持续通知查看进度；中断后可在系统设置中继续。"))
    }

    private fun inspectDeviceMigrationSource(source: Uri) {
        val result = runCatching {
            require(workspaceService.listStudents().isEmpty() && projectService.listProjects().isEmpty()) { "本机已经有学生档案或学习项目，不能合并整机资料。请在新安装且业务资料为空的单机版中接管。" }
            val store = SafWorkspaceStore(this, source)
            val descriptor = JSONObject(store.readBytes(StandaloneDeviceMigrationContract.DESCRIPTOR_PATH).toString(Charsets.UTF_8))
            require(descriptor.getString("schema") == StandaloneDeviceMigrationContract.PACKAGE_SCHEMA && descriptor.getString("profile") == StandaloneDeviceMigrationContract.PROFILE) { "所选目录不是 Android 单机版整机迁移目录" }
            require(!descriptor.optBoolean("encrypted", true)) { "该目录不是可续传整机迁移格式" }
            descriptor
        }
        result.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("整机迁移预检失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }.onSuccess { descriptor ->
            pendingDeviceMigrationSource = source
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认接管整机资料"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("学生：{0} 名\n学习项目：{1} 个\n文件：{2} 个\n容量：{3}\n来源版本：{4}\n\n下一步请选择本平板上的空目录。所有业务 ID 将保留，旧设备 URI 会重映射；Agent API Key 需要重新填写。", descriptor.optInt("studentCount"), descriptor.optInt("projectCount"), descriptor.optInt("fileCount"), formatBytes(descriptor.optLong("totalBytes")), descriptor.optString("appVersion")))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消")) { _, _ -> pendingDeviceMigrationSource = null }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择本机空目录")) { _, _ -> startTreePicker(REQUEST_DEVICE_MIGRATION_TARGET) }
                .show()
        }
    }

    private fun startDeviceMigrationImport(source: Uri, target: Uri) {
        requestMigrationNotificationPermission()
        ContextCompat.startForegroundService(this, Intent(this, StandaloneDeviceMigrationService::class.java).apply {
            action = StandaloneDeviceMigrationService.ACTION_IMPORT
            putExtra(StandaloneDeviceMigrationService.EXTRA_SOURCE_URI, source.toString())
            putExtra(StandaloneDeviceMigrationService.EXTRA_TARGET_URI, target.toString())
        })
        showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("新平板接管已开始"), TerminalUiLocale.t("请保持 U 盘连接。完成前不要在本机新建学生或项目；可通过持续通知查看进度，中断后可继续。"))
    }

    private fun resumeDeviceMigration(state: StandaloneDeviceMigrationState) {
        if (state.operation == StandaloneDeviceMigrationService.OPERATION_EXPORT) startDeviceMigrationExport(Uri.parse(state.targetUri))
        else startDeviceMigrationImport(Uri.parse(state.sourceUri), Uri.parse(state.targetUri))
    }

    private fun requestMigrationNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            PermissionRationale.request(this, Manifest.permission.POST_NOTIFICATIONS, REQUEST_DEVICE_MIGRATION_NOTIFICATION,
                R.string.permission_notification_title, R.string.permission_notification_reason)
        }
    }

    private fun inspectOfflineMigrationSource(source: Uri) {
        val result = runCatching {
            val root = requireNotNull(DocumentFile.fromTreeUri(this, source))
            val descriptorFile = requireNotNull(root.findFile("migration.json")) { "所选目录不是 Android 学生迁移目录" }
            val descriptor = contentResolver.openInputStream(descriptorFile.uri)?.use { JSONObject(it.readBytes().toString(Charsets.UTF_8)) }
                ?: error("无法读取迁移说明")
            require(descriptor.getString("schema") == StudentOfflineMigrationService.PACKAGE_SCHEMA) { "迁移目录版本不受支持" }
            descriptor
        }
        result.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移目录预检失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }.onSuccess { descriptor ->
            pendingOfflineMigrationSource = source
            val student = descriptor.optJSONObject("student")
            val courses = descriptor.optJSONObject("courses")
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("迁移并接管 {0}", student?.optString("name").orEmpty()))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("学生 ID：{0}\n文件：{1} 个\n容量：{2}\n学习项目：{3} 个\n课程：{4} 门（平台 {5}、机构 {6}）\n\n请选择一个空目录作为该学生的单机档案目录。迁移会在前台通知中显示进度，中断后可继续。", student?.optString("id").orEmpty(), descriptor.optInt("fileCount"), formatBytes(descriptor.optLong("totalBytes")), descriptor.optJSONArray("projects")?.length() ?: 0, courses?.optInt("courseCount") ?: 0, courses?.optInt("platformCount") ?: 0, courses?.optInt("tenantCount") ?: 0))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消")) { _, _ -> pendingOfflineMigrationSource = null }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择空目标目录")) { _, _ -> startTreePicker(REQUEST_OFFLINE_MIGRATION_TARGET) }
                .show()
        }
    }

    private fun startOfflineMigration(source: Uri, target: Uri) {
        requestMigrationNotificationPermission()
        val startedAt = System.currentTimeMillis()
        offlineMigrationLiveState = StudentOfflineMigrationState(
            migrationId = "pending-$startedAt", sourceUri = source.toString(), targetUri = target.toString(), phase = "preparing",
            totalFiles = 0, completedFiles = 0, totalBytes = 0L, completedBytes = 0L, current = "",
            message = TerminalUiLocale.t("正在启动迁移服务"), completedKeys = emptySet(), updatedAt = Timestamp.now(), startedAtEpochMs = startedAt,
        )
        if (activeSection == AppSection.ARCHIVES) renderSection(AppSection.ARCHIVES)
        val intent = Intent(this, StudentOfflineMigrationService::class.java).apply {
            action = StudentOfflineMigrationService.ACTION_START
            putExtra(StudentOfflineMigrationService.EXTRA_SOURCE_URI, source.toString())
            putExtra(StudentOfflineMigrationService.EXTRA_TARGET_URI, target.toString())
        }
        ContextCompat.startForegroundService(this, intent)
        showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移已开始"), TerminalUiLocale.t("教育档案页面已经显示实时进度。可以继续使用其他页面；请保持 U 盘连接。通知权限被拒绝时，应用内进度仍会继续显示。"))
    }

    private fun formatBytes(bytes: Long): String = when {
        bytes >= 1024L * 1024 * 1024 -> "%.2f GB".format(bytes / (1024.0 * 1024 * 1024))
        bytes >= 1024L * 1024 -> "%.1f MB".format(bytes / (1024.0 * 1024))
        bytes >= 1024L -> "%.1f KB".format(bytes / 1024.0)
        else -> "$bytes B"
    }

    private fun recognizeLicenseQrImage(uri: Uri) {
        activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在本机识别二维码图片…")
        val image = runCatching { InputImage.fromFilePath(this, uri) }.getOrElse {
            activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("无法读取所选图片：{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: com.qxmatrix.terminallearning.TerminalUiLocale.t("未知错误"))
            return
        }
        val scanner = BarcodeScanning.getClient(
            BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()
        )
        scanner.process(image)
            .addOnSuccessListener { barcodes ->
                val token = barcodes.asSequence().mapNotNull { LicenseQrPayload.normalize(it.rawValue) }.firstOrNull()
                if (token == null) activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.t("图片中没有识别到有效的 AIE3 License 二维码。")
                else handleRecognizedLicense(token, TerminalUiLocale.t("相册二维码"))
            }
            .addOnFailureListener { activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("二维码识别失败：{0}", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: com.qxmatrix.terminallearning.TerminalUiLocale.t("未知错误")) }
            .addOnCompleteListener { scanner.close() }
    }

    private fun handleRecognizedLicense(rawToken: String?, source: String) {
        val token = LicenseQrPayload.normalize(rawToken)
        if (token == null) {
            activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} 未包含有效的激活码或 License v3。", source)
            return
        }
        activationInput?.setText(token)
        activationStatusText?.text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} 已识别，等待确认激活。", source)
        AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认激活 Android 单机版"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("已从{0}识别激活码。兑换码将联网绑定本机；AIE3 授权码在本机验签。二维码图片不会上传或保存。", source))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认激活")) { _, _ ->
                runProductActivation(token)
            }
            .show()
    }

    private fun checkForAppUpdate() {
        val progress = showProgress(TerminalUiLocale.t("正在检查更新"), TerminalUiLocale.t("正在读取 Android 单机版官方更新清单。"))
        @Suppress("DEPRECATION")
        val packageInfo = packageManager.getPackageInfo(packageName, 0)
        Thread {
            runCatching { AppUpdateService(this).check(packageInfo.versionCode) }
                .onSuccess { update -> runOnUiThread {
                    progress.dismiss()
                    if (update == null) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已是最新版本"), TerminalUiLocale.f("当前 Android 单机版为 v{0}。", packageInfo.versionName.orEmpty()))
                    else AlertDialog.Builder(this)
                        .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("发现新版 {0}", update.versionName))
                        .setMessage(update.notes.ifBlank { TerminalUiLocale.t("可以下载并安装最新版 Android 单机版。") })
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后"), null)
                        .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("下载并安装")) { _, _ -> downloadAppUpdate(update) }
                        .show()
                } }
                .onFailure { error -> runOnUiThread { progress.dismiss(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("检查更新失败"), TerminalUiLocale.t(com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message) ?: "未知错误")) } }
        }.start()
    }

    private fun downloadAppUpdate(update: StandaloneUpdateInfo) {
        val progress = showProgress(TerminalUiLocale.f("正在下载 {0}", update.versionName), TerminalUiLocale.f("下载进度 {0}%", 0))
        Thread {
            runCatching { AppUpdateService(this).download(update) { percent -> runOnUiThread { progress.setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("下载进度 {0}%", percent)) } } }
                .onSuccess { apk -> runOnUiThread { progress.dismiss(); requestApkInstall(apk) } }
                .onFailure { error -> runOnUiThread { progress.dismiss(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("下载更新失败"), TerminalUiLocale.t(com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message) ?: "未知错误")) } }
        }.start()
    }

    private fun requestApkInstall(apk: File) {
        pendingUpdateApk = apk
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")), REQUEST_INSTALL_UPDATE_PERMISSION)
            return
        }
        openApkInstaller(apk)
    }

    private fun openApkInstaller(apk: File) {
        pendingUpdateApk = null
        runCatching {
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
            startActivity(Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开系统安装器"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun handleIncomingIntent(incoming: Intent) {
        incoming.getStringExtra(EXTRA_OPEN_SECTION)?.let { raw ->
            incoming.removeExtra(EXTRA_OPEN_SECTION)
            renderSection(AppSection.restore(raw))
            return
        }
        val draftId = incoming.getStringExtra("studioDraftId")
        if (!draftId.isNullOrBlank()) {
            val studentId = incoming.getStringExtra("studioStudentId").orEmpty()
            incoming.removeExtra("studioDraftId"); incoming.removeExtra("studioStudentId")
            Thread {
                val result = runCatching {
                    require(getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE).getString(KEY_CURRENT_STUDENT_ID, "") == studentId) { "当前学生已变化" }
                    val row = ScopedContentRepository(this).exact(studentId, draftId)
                    require(row.kind == "draft" && JSONObject(row.payload).getString("studentId") == studentId)
                    val item = JSONObject(row.payload).getJSONObject("candidate")
                    ProjectInput(item.getString("title"), "学习项目", "${item.getString("method")}\n${item.getString("steps")}", item.getString("question"), listOf(studentId))
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    result.onSuccess { input ->
                        if (getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE).getString(KEY_CURRENT_STUDENT_ID, "") != studentId) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已变化"), TerminalUiLocale.t("请返回原学生的项目灵感重试。")); return@onSuccess }
                        if (rootGrant.currentRootUri() == null) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择资料根目录"), TerminalUiLocale.t("项目灵感已保留；授权目录后可再次打开。")); return@onSuccess }
                        renderSection(AppSection.PROJECTS); showProjectInputDialog(false, input)
                    }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目灵感无法打开"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }
                }
            }.start()
            return
        }
        if (incoming.getBooleanExtra(EXTRA_OPEN_CONVERSATION_IMPORT, false)) {
            incoming.removeExtra(EXTRA_OPEN_CONVERSATION_IMPORT)
            renderSection(AppSection.MATERIALS)
            showConversationImportMenu()
            return
        }
        if (incoming.action == StudentPortableMigrationService.ACTION) {
            val pending = PendingStudentMigration(
                baseUrl = incoming.getStringExtra("baseUrl").orEmpty(),
                bearerToken = incoming.getStringExtra("bearerToken").orEmpty(),
                studentId = incoming.getStringExtra("studentId").orEmpty(),
                sessionId = incoming.getStringExtra("sessionId").orEmpty(),
                downloadUrl = incoming.getStringExtra("downloadUrl").orEmpty(),
                sha256 = incoming.getStringExtra("sha256").orEmpty(),
                bytes = incoming.getLongExtra("bytes", 0L),
            )
            if (pending.baseUrl.isBlank() || pending.bearerToken.isBlank() || pending.studentId.isBlank() || pending.downloadUrl.isBlank()) {
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法开始升级"), TerminalUiLocale.t("学生端传入的迁移会话不完整，请返回学生端重新发起。"))
                return
            }
            pendingStudentMigration = pending
            AlertDialog.Builder(this)
                .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管学生档案"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("即将从 Windows 主机下载固定快照。请选择一个空目录保存该学生的完整单机档案；原学生 ID 将继续保留。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消")) { _, _ -> pendingStudentMigration = null }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择空目录")) { _, _ -> startTreePicker(REQUEST_STUDENT_MIGRATION_ROOT) }
                .show()
            return
        }
        handleIncomingConversationShare(incoming)
    }

    private fun importPendingStudentMigration(targetRoot: Uri) {
        val pending = pendingStudentMigration ?: return
        pendingStudentMigration = null
        val progress = showProgress(TerminalUiLocale.t("正在迁移"), TerminalUiLocale.t("正在下载、校验并写入学生档案。资料较多时请保持本应用在前台。"))
        Thread {
            runCatching { StudentPortableMigrationService(this).import(pending, targetRoot) }
                .onSuccess { result -> runOnUiThread {
                    progress.dismiss(); rememberCurrentStudent(result.student); renderSection(AppSection.ARCHIVES)
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("升级完成"), TerminalUiLocale.f("已接管 {0}（ID：{1}）。\n迁移文件 {2} 个，关联学习项目 {3} 个。" , result.student.name, result.student.id, result.files, result.projects))
                } }
                .onFailure { error -> runOnUiThread { progress.dismiss(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("升级失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message) ?: TerminalUiLocale.t("未知错误")) } }
        }.start()
    }

    private fun createStudent(input: StudentInput) {
        val rootUri = rootGrant.currentRootUri()
        if (rootUri == null) {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未选择根目录"), TerminalUiLocale.t("请先选择新建档案的资料根目录。"))
            return
        }
        runCatching {
            workspaceService.createStandard(input.name, input.grade, input.school, input.goal, rootUri)
        }.onSuccess {
            rememberCurrentStudent(it)
            refreshStudents()
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("新建完成"), TerminalUiLocale.f("已为 {0} 建立学生知识库、原始资料库和学情分析汇总。" , it.name))
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("新建失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun showAdoptionConfirmation(input: StudentInput, rootUri: Uri) {
        runCatching { workspaceService.scanAdopted(input.name, rootUri) }
            .onSuccess { scan ->
                val present = listOf(
                    "AGENT.md" to scan.agentMd,
                    "原始资料库" to scan.rawDir,
                    "学情分析汇总" to scan.summaryDir,
                    "输出结果" to scan.outputDir,
                    "index.md" to scan.indexMd,
                    "log.md" to scan.logMd,
                ).joinToString("\n") { (label, exists) -> TerminalUiLocale.f("{0} {1}" , if (exists) "✓" else TerminalUiLocale.t("将补齐"), label) }
                AlertDialog.Builder(this)
                    .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认接管已有目录"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("系统只会补齐缺失目录和文件，不覆盖已有 AGENT.md、index.md、log.md。\n\n{0}", present))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认接管")) { _, _ -> adoptStudent(input, rootUri) }
                    .show()
            }
            .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("扫描失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun adoptStudent(input: StudentInput, rootUri: Uri) {
        runCatching {
            workspaceService.adoptExisting(input.name, input.grade, input.school, input.goal, rootUri)
        }.onSuccess { (student, _) ->
            rememberCurrentStudent(student)
            refreshStudents()
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管完成"), TerminalUiLocale.f("已有目录已绑定到学生 {0}；原有文件未被覆盖。" , student.name))
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun showStudentInputDialog(title: String, onSubmit: (StudentInput) -> Unit) {
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 12, 40, 0)
        }
        fun field(hintText: String) = EditText(this).apply {
            hint = hintText
            fields.addView(this, matchWrap())
        }
        val name = field(TerminalUiLocale.t("学生姓名（必填）"))
        val grade = field(TerminalUiLocale.t("年级"))
        val school = field(TerminalUiLocale.t("学校"))
        val goal = field(TerminalUiLocale.t("学习目标"))
        val dialog = AlertDialog.Builder(this)
            .setTitle(title)
            .setView(fields)
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("继续"), null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (name.text.toString().isBlank()) {
                    name.error = TerminalUiLocale.t("请填写学生姓名")
                    return@setOnClickListener
                }
                dialog.dismiss()
                onSubmit(StudentInput(name.text.toString(), grade.text.toString(), school.text.toString(), goal.text.toString()))
            }
        }
        dialog.show()
    }

    private fun showBasicStudentProfileEditor(student: StudentRecord) {
        val current = runCatching { StudentIndexRepository(this).requireExact(student.id) }.getOrElse {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法编辑"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未找到当前学生档案"))
            return
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), 0)
        }
        fields.addView(TextView(this).apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.t("补充或更正姓名、年级、学校和学习目标。保存不会变更学生 ID、原始资料目录、已关联项目或已有报告。年级仅用于匹配课程与公共学习卡，不会从资料自动推断。")
            setTextColor(palette.muted)
            setPadding(0, 0, 0, dp(10))
        }, matchWrap())
        fun field(label: String, value: String, required: Boolean = false) = EditText(this).apply {
            hint = label
            setText(value)
            setTextColor(palette.text)
            if (required) contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}（必填）", label)
            fields.addView(this, matchWrap())
        }
        val name = field(TerminalUiLocale.t("学生姓名"), current.name, required = true)
        val grade = field(TerminalUiLocale.t("年级（用于筛选课程和学习卡）"), current.grade)
        val school = field(TerminalUiLocale.t("学校"), current.school)
        val goal = field(TerminalUiLocale.t("学习目标"), current.goal)
        val dialog = AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 基础档案", current.name))
            .setView(ScrollView(this).apply { addView(fields) })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存"), null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (name.text.toString().isBlank()) {
                    name.error = TerminalUiLocale.t("请填写学生姓名")
                    return@setOnClickListener
                }
                runCatching {
                    StudentIndexRepository(this).updateBasicProfile(
                        studentId = current.id,
                        name = name.text.toString(),
                        grade = grade.text.toString(),
                        school = school.text.toString(),
                        goal = goal.text.toString(),
                    )
                }.onSuccess { updated ->
                    dialog.dismiss()
                    renderSection(activeSection)
                    showMessage(
                        com.qxmatrix.terminallearning.TerminalUiLocale.t("基础档案已保存"),
                        if (updated.grade.isBlank()) {
                            TerminalUiLocale.t("年级尚未填写；有年级要求的公共课程和学习卡不会显示。")
                        } else {
                            TerminalUiLocale.t("年级已更新。可在“学习行动 → 学习卡片”刷新公共学习卡。")
                        },
                    )
                }.onFailure { failure ->
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未保存"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(failure.message) ?: TerminalUiLocale.t("档案写入失败；原有档案保持不变。"))
                }
            }
        }
        dialog.show()
    }

    private fun refreshStudents() {
        if (!::studentList.isInitialized || studentList.parent != sectionContent) return
        val target = studentList
        val request = ++studentListRequest
        if (target.childCount == 0) target.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学生档案…") })
        lifecycleScope.launch {
            val students = withContext(Dispatchers.IO) { workspaceService.listStudents() }
            if (request != studentListRequest || target.parent != sectionContent || activeSection != AppSection.ARCHIVES) return@launch
            renderStudentCards(students)
        }
    }

    private var studentListRequest = 0

    private fun renderStudentCards(students: List<StudentRecord>) {
        studentList.removeAllViews()
        if (students.isEmpty()) {
            studentList.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未建立学生档案。点击上方“新建学生档案”或“接管已有档案”开始。") }, GridLayout.LayoutParams().apply {
                width = 0; columnSpec = GridLayout.spec(0, studentList.columnCount, 1f); setMargins(dp(6), dp(6), dp(6), dp(6))
            })
            updateCurrentStudentButton()
            return
        }
        val selectedId = selectedStudent()?.id
        students.forEach { student ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(18), dp(16), dp(18), dp(14))
                isClickable = true
                isFocusable = true
                setOnClickListener { openStudentArchive(student) }
                contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}，点击打开教育档案", student.name)
                YouthUi.applySurface(this, palette, 24)
            }
            card.addView(TextView(this).apply {
                text = TerminalUiLocale.f("{0}{1} · {2}" , if (student.id == selectedId) "● " else "", student.name, student.grade.ifBlank { TerminalUiLocale.t("未填写年级") })
                textSize = 19f; setTextColor(palette.heading)
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            }, matchWrap())
            card.addView(TextView(this).apply {
                text = if (student.knowledgeBaseMode == "adopted") TerminalUiLocale.t("已接管原有档案") else TerminalUiLocale.t("本机建立档案")
                textSize = 14f; setTextColor(palette.muted); setPadding(0, dp(7), 0, dp(10))
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
            val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            actions.addView(themedButton(TerminalUiLocale.t("打开档案"), YouthButtonRole.COMPACT) { openStudentArchive(student) }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            actions.addView(themedButton(TerminalUiLocale.t("更多管理"), YouthButtonRole.COMPACT) { showStudentManagement(student) }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(6) })
            card.addView(actions, matchWrap())
            studentList.addView(card, GridLayout.LayoutParams().apply {
                width = 0; height = dp(if (wideLayout) 228 else 210); columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f); setMargins(dp(6), dp(6), dp(6), dp(6))
            })
        }
        updateCurrentStudentButton()
    }

    private fun showStudentManagement(student: StudentRecord) {
        val actions = mutableListOf(TerminalUiLocale.t("浏览教育档案"), TerminalUiLocale.t("编辑基础档案"), TerminalUiLocale.t("从本机列表移除"))
        actions += TerminalUiLocale.t("补充规划档案（可选）")
        if (student.knowledgeBaseMode == "standard" && student.paths.rootPath.isNotBlank()) actions += TerminalUiLocale.t("永久删除本机资料")
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 档案管理", student.name)).setItems(actions.toTypedArray()) { _, which ->
            when (actions[which]) {
                "浏览教育档案" -> openStudentArchive(student)
                "编辑基础档案" -> showBasicStudentProfileEditor(student)
                "从本机列表移除" -> confirmRemoveStudent(student, deleteFiles = false)
                "补充规划档案（可选）" -> showPlanningProfileEditor(student)
                else -> confirmRemoveStudent(student, deleteFiles = true)
            }
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun showPlanningProfileEditor(student: StudentRecord) {
        val profile = StudentIndexRepository(this).requireExact(student.id).planningProfile
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(8), dp(18), dp(8)) }
        fun field(label: String, value: String) = EditText(this).apply {
            hint = label; setText(value); setTextColor(palette.text); body.addView(this, matchWrap())
        }
        body.addView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("全部可选。生日动态计算年龄；未填写时使用人工年龄段，不按年级推断。列表用逗号分隔。"); setTextColor(palette.muted) }, matchWrap())
        val birth = field(TerminalUiLocale.t("出生日期 yyyy-MM-dd"), profile.birthDate)
        val ageBand = field(TerminalUiLocale.t("人工年龄段（无生日时使用）"), profile.manualAgeBand)
        val region = field(TerminalUiLocale.t("当前地区"), profile.currentRegion)
        val regions = field(TerminalUiLocale.t("意向地区或国家"), profile.targetRegions.joinToString("，"))
        val routes = linkedMapOf<String, CheckBox>()
        listOf("domestic" to "国内升学", "hongkong_macau" to "港澳升学", "international" to "国际升学").forEach { (id, label) ->
            routes[id] = CheckBox(this).apply { text = TerminalUiLocale.t(label); isChecked = id in profile.planningRoutes; setTextColor(palette.text); body.addView(this, matchWrap()) }
        }
        val stage = field(TerminalUiLocale.t("目标阶段"), profile.targetStage)
        val interests = field(TerminalUiLocale.t("兴趣"), profile.interests.joinToString("，"))
        val strengths = field(TerminalUiLocale.t("优势学科"), profile.subjectStrengths.joinToString("，"))
        val careers = field(TerminalUiLocale.t("职业方向"), profile.careerDirections.joinToString("，"))
        val preferences = field(TerminalUiLocale.t("规划偏好"), profile.planningPreferences.joinToString("，"))
        fun list(field: EditText) = field.text.toString().split(Regex("[,，;；\\n]")).map(String::trim).filter(String::isNotBlank).distinct()
        val dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 规划档案", student.name))
            .setView(ScrollView(this).apply { addView(body) }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存"), null).create()
        dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            runCatching {
                StudentIndexRepository(this).updateProfile(student.id, StudentPlanningProfile(birth.text.toString().trim(),
                    ageBand.text.toString().trim(), region.text.toString().trim(), list(regions), routes.filterValues { it.isChecked }.keys.toList(), stage.text.toString().trim(),
                    list(preferences), list(interests), list(strengths), list(careers)))
            }.onSuccess { dialog.dismiss(); renderSection(activeSection); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("规划档案已保存"), TerminalUiLocale.t("已保存 Schema V2，并保留修改前的档案快照。")) }
                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未保存"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("档案写入失败；原有档案保留。")) }
        } }
        dialog.show()
    }

    private fun showModelCallDiagnostics(student: StudentRecord) {
        val progress = showProgress(TerminalUiLocale.t("正在读取任务诊断"), TerminalUiLocale.t("仅查询当前学生的模型回执，不上传资料。"))
        Thread {
            val result = runCatching { BusinessDatabase.get(this).ledger().calls(student.id) }
            runOnUiThread {
                progress.dismiss()
                if (selectedStudent()?.id != student.id) return@runOnUiThread
                result.onSuccess { calls ->
                    val text = calls.joinToString("\n\n") { call ->
                        TerminalUiLocale.f("{0} · {1} · {2} ms\n输入 {3} / 输出 {4} Token\n{5}{6}" , call.model, call.state, call.elapsedMs, call.inputTokens?.toString() ?: TerminalUiLocale.t("未知"), call.outputTokens?.toString() ?: TerminalUiLocale.t("未知"), call.requestId.ifBlank { TerminalUiLocale.t("无服务端请求 ID") }, if (call.errorCode.isBlank()) "" else "\n${call.errorCode}")
                    }.ifBlank { TerminalUiLocale.t("该学生尚无模型调用回执。项目级调用和连接测试不混入学生回执。") }
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 模型任务诊断（最近50条）", student.name), text)
                }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("任务诊断不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("数据库读取失败")) }
            }
        }.start()
    }

    private fun confirmRemoveStudent(student: StudentRecord, deleteFiles: Boolean) {
        val progress = showProgress(TerminalUiLocale.t("正在检查资料处理状态"), TerminalUiLocale.t("仅检查当前学生及关联项目，不删除任何文件。"))
        Thread {
            val result = runCatching {
                val projects = ProjectRepository(this).list().filter { student.id in it.studentIds }.map { it.id }
                TaskRepository(this).hasActiveForStudent(student.id, projects) || projects.any {
                    ProjectDigestQueue(this).latest(it)?.optString("status") in setOf("queued", "running")
                }
            }
            runOnUiThread {
                progress.dismiss()
                if (selectedStudent()?.id != student.id || isFinishing || isDestroyed) return@runOnUiThread
                result.onSuccess { confirmRemoveStudentAfterCheck(student, deleteFiles, it) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂不能移除"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("任务状态读取失败；保留学生和原始资料。")) }
            }
        }.start()
    }

    private fun confirmRemoveStudentAfterCheck(student: StudentRecord, deleteFiles: Boolean, activeTask: Boolean) {
        val capturePrefs = getSharedPreferences(CourseCaptureService.PREFS, MODE_PRIVATE)
        val activeCapture = capturePrefs.getString(CourseCaptureService.KEY_STUDENT_ID, "").orEmpty() == student.id &&
            capturePrefs.getString(CourseCaptureService.KEY_STATUS, "idle").orEmpty() in setOf("capturing", "paused")
        if (activeTask || activeCapture || StudentOfflineMigrationService.isRunning()) {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前不能移除"), TerminalUiLocale.t("该学生仍有资料处理、屏幕采集或迁移任务。请先结束任务再操作。"))
            return
        }
        val stats = if (deleteFiles) runCatching { SafWorkspaceStore(this, Uri.parse(student.storageRootUri)).treeStats(student.paths.rootPath) }.getOrNull() else null
        val message = if (deleteFiles) TerminalUiLocale.f("将永久删除 {0} 的本机资料目录：{1} 个文件、{2} 个目录。此操作不可恢复。" , student.name, stats?.files ?: TerminalUiLocale.t("未知"), stats?.directories ?: TerminalUiLocale.t("未知")) else TerminalUiLocale.t("只从本机学生列表移除并解除学习项目关联，不删除原始目录和文件；以后仍可重新接管。")
        AlertDialog.Builder(this).setTitle(if (deleteFiles) TerminalUiLocale.t("永久删除学生资料？") else TerminalUiLocale.t("移除学生档案？")).setMessage(message)
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(if (deleteFiles) TerminalUiLocale.t("继续确认") else TerminalUiLocale.t("确认移除")) { _, _ ->
                if (deleteFiles) AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("再次确认永久删除"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("确认永久删除 {0} 的本机资料？", student.name))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("永久删除")) { _, _ -> removeStudent(student, true) }.show()
                else removeStudent(student, false)
            }.show()
    }

    private fun removeStudent(student: StudentRecord, deleteFiles: Boolean) {
        runCatching {
            ProjectRepository(this).detachStudent(student.id)
            StudentIndexRepository(this).remove(student.id)
            if (deleteFiles) SafWorkspaceStore(this, Uri.parse(student.storageRootUri)).deleteDirectoryTree(student.paths.rootPath)
        }.onSuccess {
            refreshStudents()
            showMessage(if (deleteFiles) TerminalUiLocale.t("学生资料已永久删除") else TerminalUiLocale.t("学生档案已移除"), if (deleteFiles) TerminalUiLocale.f("{0} 的本机资料目录和登记已删除。" , student.name) else TerminalUiLocale.t("原目录未删除，可通过“接管已有学情档案”重新接管。"))
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("操作失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun openStudentArchive(student: StudentRecord) {
        val categories = arrayOf(TerminalUiLocale.t("资料摘要"), TerminalUiLocale.t("综合汇总"), TerminalUiLocale.t("问答精华"), TerminalUiLocale.t("概念库"), TerminalUiLocale.t("实体库"), TerminalUiLocale.t("成长模型"), TerminalUiLocale.t("学情报告"), TerminalUiLocale.t("原始资料"), TerminalUiLocale.t("全部文件"))
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 教育档案", student.name)).setItems(categories.map { com.qxmatrix.terminallearning.TerminalUiLocale.t(it) }.toTypedArray()) { _, which ->
            if (categories[which] in setOf("原始资料", "全部文件")) {
                val allFiles = categories[which] == "全部文件"
                startActivity(Intent(this, RawMaterialBrowserActivity::class.java)
                    .putExtra(RawMaterialBrowserActivity.EXTRA_STUDENT_ID, student.id)
                    .putExtra(RawMaterialBrowserActivity.EXTRA_START_PATH, if (allFiles) student.paths.rootPath else student.paths.rawPath)
                    .putExtra(RawMaterialBrowserActivity.EXTRA_TITLE, "${student.name} · ${categories[which]}")
                    .putExtra(RawMaterialBrowserActivity.EXTRA_ALLOW_DELETE, !allFiles))
            } else startActivity(Intent(this, MarkdownBrowserActivity::class.java)
                .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_ARCHIVE)
                .putExtra(MarkdownBrowserActivity.EXTRA_ARCHIVE_CATEGORY, categories[which])
                .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
                .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, "${student.name} · ${categories[which]}"))
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun updateRootStatus() {
        if (::rootStatus.isInitialized) rootStatus.text = rootGrant.currentRootUri()?.let { TerminalUiLocale.f("单机资料根目录已授权：{0}" , it) }
            ?: TerminalUiLocale.t("尚未选择单机资料根目录。应用只访问你明确授权的目录。")
    }

    private fun startTreePicker(requestCode: Int) {
        @Suppress("DEPRECATION")
        startActivityForResult(rootGrant.createPickerIntent(), requestCode)
    }

    private fun chooseImportStudent() {
        withCurrentStudent(TerminalUiLocale.t("请先新建或接管学生档案库。")) { student ->
            pendingImportStudentId = student.id
            showLocalImportSource()
        }
    }

    private fun chooseFileImport() {
        chooseCollectionTarget(TerminalUiLocale.t("导入文件 · 投递目标")) { target ->
            pendingImportStudentId = target.studentId
            pendingImportProjectId = target.projectId
            startLocalFileImport()
        }
    }

    private fun choosePhotoImport() {
        withCurrentStudent(TerminalUiLocale.t("请先新建或接管学生档案库。")) { student ->
            pendingImportStudentId = student.id
            startCameraImport()
        }
    }

    private fun startLocalFileImport() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, REQUEST_IMPORT_FILES)
    }

    private fun showLocalImportSource() {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机导入方式"))
            .setItems(arrayOf(TerminalUiLocale.t("选择本机文件"), TerminalUiLocale.t("拍照导入"))) { _, which ->
                if (which == 0) startLocalFileImport() else startCameraImport()
            }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消")) { _, _ -> pendingImportStudentId = null }.show()
    }

    private fun startCameraImport() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        ) {
            PermissionRationale.request(
                this,
                Manifest.permission.CAMERA,
                REQUEST_CAMERA_IMPORT_PERMISSION,
                R.string.permission_camera_title,
                R.string.permission_camera_reason,
                onDeclined = { pendingImportStudentId = null },
            )
            return
        }
        val folder = File(cacheDir, "camera-import").apply { mkdirs() }
        val target = File(folder, "photo-${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", target)
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            clipData = ClipData.newRawUri(TerminalUiLocale.t("拍照导入"), uri)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        pendingCameraFile = target; pendingCameraUri = uri
        @Suppress("DEPRECATION")
        runCatching { startActivityForResult(intent, REQUEST_CAPTURE_PHOTO) }
            .onFailure {
                pendingImportStudentId = null; pendingCameraFile = null; pendingCameraUri = null
                target.delete()
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法拍照"), TerminalUiLocale.t("无法打开本机相机，请确认系统相机可用后重试。"))
            }
    }

    private fun importCapturedPhoto() {
        val studentId = pendingImportStudentId; val uri = pendingCameraUri; val file = pendingCameraFile
        if (studentId == null || uri == null || file == null || !file.exists() || file.length() == 0L) {
            clearPendingCameraImport(deleteFile = true); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("拍照导入失败"), TerminalUiLocale.t("没有取得有效照片，请重试。")); return
        }
        showPhotoImportTarget(studentId, uri, file)
    }

    private fun showPhotoImportTarget(studentId: String, uri: Uri, file: File) {
        val student = runCatching { StudentIndexRepository(this).requireExact(studentId) }
            .getOrElse { clearPendingCameraImport(deleteFile = true); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法确定资料归属"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("学生档案已变化")); return }
        val targets = buildList {
            add(PhotoImportTarget("student", student.id, student.id, TerminalUiLocale.f("{0} · 原始资料库" , student.name)))
            projectService.listProjects().filter { project ->
                project.status == "active" && student.id in project.studentIds
            }.forEach { project -> add(PhotoImportTarget("project", project.id, student.id, TerminalUiLocale.f("{0} · 项目库" , project.name))) }
        }
        // Keep every target to one line.  On smaller Huawei screens the platform
        // AlertDialog gives a multi-line single-choice row all remaining height,
        // which can leave following project rows effectively untappable.
        val labels = targets.map { target ->
            if (target.type == "student") TerminalUiLocale.f("学生资料库 · {0}" , student.name)
            else TerminalUiLocale.f("项目库 · {0}" , target.label.removeSuffix(TerminalUiLocale.t(" · 项目库")))
        }.toTypedArray()
        var selected = 0
        val dialog = AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择拍照投递位置"))
            .setSingleChoiceItems(labels, selected) { _, which -> selected = which }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消投递")) { _, _ -> clearPendingCameraImport(deleteFile = true) }
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认投递")) { _, _ -> commitCapturedPhoto(targets[selected], uri, file) }
            .create()
        dialog.setOnCancelListener { clearPendingCameraImport(deleteFile = true) }
        dialog.show()
    }

    private fun commitCapturedPhoto(target: PhotoImportTarget, uri: Uri, file: File) {
        if (selectedStudent()?.id != target.studentId) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已变化"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("照片属于拍照时选择的学生。请切回该学生后重新投递，或取消并删除临时照片。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消并删除照片")) { _, _ -> clearPendingCameraImport(deleteFile = true) }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("重新选择")) { _, _ -> showPhotoImportTarget(target.studentId, uri, file) }
                .show()
            return
        }
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    when (target.type) {
                        "student" -> fileAssetService.importToStudent(target.studentId, uri, "Android 拍照导入")
                        "project" -> {
                            val project = ProjectRepository(this@MainActivity).requireExact(target.id)
                            require(project.status == "active" && target.studentId in project.studentIds) { "项目已关闭或不再属于当前学生" }
                            LocalProjectMaterialService(this@MainActivity).importUri(project.id, uri, file.name, "image/jpeg")
                        }
                        else -> error("不支持的投递位置")
                    }
                }
            }
            result.onSuccess {
                clearPendingCameraImport(deleteFile = true); refreshStudents()
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("拍照投递完成"), if (target.type == "student")
                    TerminalUiLocale.f("照片已保存到 {0}，并进入自动整理流程。" , target.label)
                else TerminalUiLocale.f("照片已保存到 {0}，并进入项目待整理列表。" , target.label))
            }.onFailure { error ->
                AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("拍照投递失败"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}\n\n照片仍临时保留，可重新选择投递位置。", com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message) ?: com.qxmatrix.terminallearning.TerminalUiLocale.t("未知错误")))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消并删除照片")) { _, _ -> clearPendingCameraImport(deleteFile = true) }
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("重新选择")) { _, _ -> showPhotoImportTarget(target.studentId, uri, file) }
                    .show()
            }
        }
    }

    private fun clearPendingCameraImport(deleteFile: Boolean) {
        val file = pendingCameraFile
        pendingImportStudentId = null; pendingCameraUri = null; pendingCameraFile = null
        if (deleteFile) runCatching { file?.delete() }
    }

    private fun importSelectedFiles(data: Intent) {
        val studentId = pendingImportStudentId ?: return
        val target = CollectionTarget(studentId, pendingImportProjectId)
        pendingImportStudentId = null
        pendingImportProjectId = ""
        val uris = buildList {
            data.clipData?.let { clip -> for (index in 0 until clip.itemCount) add(clip.getItemAt(index).uri) }
            if (isEmpty()) data.data?.let(::add)
        }.distinct()
        if (uris.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料导入结果"), TerminalUiLocale.t("没有取得可读取的文件，原资料未改变。")); return }
        lifecycleScope.launch {
            val (imported, failures) = withContext(Dispatchers.IO) {
                var count = 0
                val errors = mutableListOf<String>()
                uris.forEach { uri ->
                    runCatching { CollectionIntake(this@MainActivity).deliverUri(target, uri, "Android 手动导入") }
                        .onSuccess { count += 1 }
                        .onFailure { errors += (com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: uri.toString()) }
                }
                count to errors.toList()
            }
            refreshStudents()
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料导入结果"), TerminalUiLocale.f("成功导入 {2} 份；失败 {0} 份。{1}" , failures.size, if (failures.isEmpty()) "" else "\n${failures.take(3).joinToString("\n")}", imported))
        }
    }

    private fun chooseCollectionTarget(title: String, onSelected: (CollectionTarget) -> Unit) {
        lifecycleScope.launch {
            val (students, projects) = withContext(Dispatchers.IO) {
                workspaceService.listStudents() to projectService.listProjects()
            }
            if (students.isEmpty()) {
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚无学生档案"), TerminalUiLocale.t("请先建立或接管学生档案。"))
                return@launch
            }
            AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 选择学生", title))
                .setItems(students.map { it.name }.toTypedArray()) { _, selected ->
                    val student = students[selected]
                    val linked = projects.filter { student.id in it.studentIds && it.status == "active" }
                    val labels = listOf(TerminalUiLocale.t("学生原始资料库")) + linked.map { TerminalUiLocale.f("项目 · {0}" , it.name) }
                    AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 选择投递位置", student.name))
                        .setItems(labels.toTypedArray()) { _, position ->
                            onSelected(CollectionTarget(student.id, linked.getOrNull(position - 1)?.id.orEmpty()))
                        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
                }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
        }
    }

    private fun showDeliveryRule(target: CollectionTarget) {
        lifecycleScope.launch {
            val intake = CollectionIntake(applicationContext)
            val rule = withContext(Dispatchers.IO) { intake.rule(target) }
            val actions = arrayOf(TerminalUiLocale.t("选择并授权文件夹"), if (rule.enabled) TerminalUiLocale.t("关闭自动投递") else TerminalUiLocale.t("启用自动投递"), TerminalUiLocale.t("立即检查"))
            val configured = if (rule.tree.isBlank()) TerminalUiLocale.t("未选择文件夹") else Uri.parse(rule.tree).lastPathSegment.orEmpty()
            AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递文件夹"))
                .setItems(actions.map { com.qxmatrix.terminallearning.TerminalUiLocale.t(it) }.toTypedArray()) { _, action ->
                    when (action) {
                        0 -> {
                            pendingDeliveryTarget = target
                            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),
                                REQUEST_AUTO_DELIVERY_TREE)
                        }
                        1 -> lifecycleScope.launch {
                            val result = withContext(Dispatchers.IO) { runCatching {
                                intake.configure(target, rule.tree, !rule.enabled)
                                if (!rule.enabled) CollectionIntake.schedule(applicationContext)
                            } }
                            result.onSuccess { showDeliveryRule(target) }
                                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("设置失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message).orEmpty()) }
                        }
                        2 -> lifecycleScope.launch {
                            val status = withContext(Dispatchers.IO) { intake.scanAndRecord(target) }
                            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递"), status)
                        }
                    }
                }.setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("状态")) { _, _ ->
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递状态"), TerminalUiLocale.f("{2}\n{0}\n{1}" , if (rule.enabled) TerminalUiLocale.t("已开启") else TerminalUiLocale.t("已关闭"), rule.status, configured))
                }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
        }
    }

    private fun showShareInbox() {
        lifecycleScope.launch {
            val intake = CollectionIntake(applicationContext)
            val items = withContext(Dispatchers.IO) { intake.pending() }
            if (items.isEmpty()) {
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享收件箱"), TerminalUiLocale.t("暂无待处理文件。可从其他应用选择“分享给教育管家”。"))
                return@launch
            }
            AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享收件箱"))
                .setItems(items.map { TerminalUiLocale.f("{0} · {1}" , it.name, if (it.target == null) TerminalUiLocale.t("待选目标") else TerminalUiLocale.t("等待重试")) }.toTypedArray()) { _, index ->
                    val item = items[index]
                    AlertDialog.Builder(this@MainActivity).setTitle(item.name)
                        .setPositiveButton(if (item.target == null) TerminalUiLocale.t("选择投递目标") else TerminalUiLocale.t("重试")) { _, _ ->
                            if (item.target != null) deliverShares(listOf(item), item.target)
                            else chooseCollectionTarget(TerminalUiLocale.t("分享资料")) { deliverShares(listOf(item), it) }
                        }.setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("移除本机副本")) { _, _ ->
                            lifecycleScope.launch { withContext(Dispatchers.IO) { intake.remove(item.hash) }; showShareInbox() }
                        }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
                }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
        }
    }

    private fun deliverShares(items: List<CollectionIntake.Item>, target: CollectionTarget) {
        lifecycleScope.launch {
            val intake = CollectionIntake(applicationContext)
            val errors = withContext(Dispatchers.IO) {
                val assignment = runCatching { intake.assignShared(items.map { it.hash }, target) }
                if (assignment.isFailure) return@withContext List(items.size) {
                    assignment.exceptionOrNull()?.message ?: TerminalUiLocale.t("保存投递目标失败")
                }
                items.mapNotNull { item -> runCatching { intake.deliverShared(item.hash, target) }
                    .exceptionOrNull()?.let { TerminalUiLocale.f("{0}：{1}" , item.name, com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("投递失败")) } }
            }
            val summary = TerminalUiLocale.f("已投递 {0} 份。" , items.size - errors.size)
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享资料"), if (errors.isEmpty()) summary else TerminalUiLocale.f("{1} 失败项保留在分享收件箱。\n{0}" , errors.take(3).joinToString("\n"), summary))
        }
    }

    private fun chooseStudentForAssets() {
        withCurrentStudent(TerminalUiLocale.t("请先新建或接管学生档案库。")) { showStudentAssets(it) }
    }

    private fun chooseStudentForRawBrowser() {
        withCurrentStudent(TerminalUiLocale.t("请先新建或接管学生档案库。")) { student ->
            startActivity(Intent(this, RawMaterialBrowserActivity::class.java)
                .putExtra(RawMaterialBrowserActivity.EXTRA_STUDENT_ID, student.id)
                .putExtra(RawMaterialBrowserActivity.EXTRA_ALLOW_DELETE, true))
        }
    }

    private fun showStudentAssets(student: StudentRecord) {
        val materials = fileAssetService.materials(student.id).filter { it.optString("status") != "removed" }
        val indexed = fileAssetService.assets(student.id)
        if (materials.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 文件资产中心", student.name), TerminalUiLocale.t("当前没有已收集资料。可从本机导入或连续屏幕采集。")) ; return }
        val labels = materials.map { item ->
            val asset = indexed.firstOrNull { it.optString("sha1") == item.optString("sha1") }
            TerminalUiLocale.f("{0}\n{1} · {2} 字节{3}" , item.optString("fileName"), item.optString("status"), item.optLong("size"), if (asset == null) TerminalUiLocale.t(" · 待补建资产索引") else TerminalUiLocale.t(" · 已索引"))
        }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 文件资产中心（{1}）", student.name, materials.size)).setItems(labels.toTypedArray()) { _, which ->
            val item = materials[which]
            val builder = AlertDialog.Builder(this).setTitle(item.optString("fileName"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("状态：{0}\n路径：{1}\nSHA-1：{2}\n来源：{3}", item.optString("status"), item.optString("absolutePath"), item.optString("sha1"), item.optString("sourceName")))
                .setNegativeButton(TerminalUiLocale.dialogClose(), null)
            if (item.optString("ocrStatus") == "completed" && item.optString("ocrMarkdownPath").isNotBlank()) {
                builder.setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看 OCR 结果")) { _, _ -> openOcrResult(student.id, item.optString("id")) }
            }
            if (MaterialProcessingPolicy.digestNeedsHelp(item) || MaterialProcessingPolicy.ocrNeedsHelp(item)) {
                builder.setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("重新加入待处理")) { _, _ -> retryFailedMaterials(listOf(MaterialQueueItem(student, item))) }
            }
            builder.show()
        }.setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("完成"), null).show()
    }

    private fun startGeneralScreenCapture() {
        withCurrentStudent(TerminalUiLocale.t("连续屏幕采集必须绑定一个明确学生。")) { student ->
            val projects = projectService.listProjects().filter { student.id in it.studentIds }
            val choices = listOf(TerminalUiLocale.t("不关联学习项目")) + projects.map { it.name }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("关联学习项目（可选）")).setItems(choices.toTypedArray()) { _, projectIndex ->
                val project = projects.getOrNull(projectIndex - 1)
                startActivity(Intent(this, ScreenCaptureActivity::class.java)
                    .putExtra(ScreenCaptureActivity.EXTRA_STUDENT_ID, student.id)
                    .putExtra(ScreenCaptureActivity.EXTRA_PROJECT_ID, project?.id.orEmpty())
                    .putExtra(ScreenCaptureActivity.EXTRA_PROJECT_NAME, project?.name.orEmpty()))
            }.show()
        }
    }

    private fun showProjectInputDialog(adoptKnowledge: Boolean, prefill: ProjectInput? = null) {
        val root = rootGrant.currentRootUri()
        if (root == null) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未选择单机资料根目录"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习项目控制目录需要建立在你明确授权的单机资料根目录内。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("立即选择根目录")) { _, _ ->
                    pendingProjectRootMode = adoptKnowledge; startTreePicker(REQUEST_WORKSPACE_ROOT)
                }.show()
            return
        }
        val fields = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 12, 40, 0) }
        fun field(hintText: String) = EditText(this).apply { hint = hintText; fields.addView(this, matchWrap()) }
        val name = field(TerminalUiLocale.t("项目名称（必填）")); val type = field(TerminalUiLocale.t("项目类型（默认：学习项目）"))
        val description = field(TerminalUiLocale.t("项目说明")); val objective = field(TerminalUiLocale.t("项目目标"))
        prefill?.let { name.setText(it.name); type.setText(it.type); description.setText(it.description); objective.setText(it.objective) }
        val dialog = AlertDialog.Builder(this).setTitle(if (adoptKnowledge) TerminalUiLocale.t("接管已有项目知识库") else TerminalUiLocale.t("新建学习项目"))
            .setView(fields).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择参与学生"), null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                if (name.text.toString().isBlank()) { name.error = TerminalUiLocale.t("请填写项目名称"); return@setOnClickListener }
                dialog.dismiss()
                chooseProjectStudents(ProjectInput(name.text.toString(), type.text.toString(), description.text.toString(), objective.text.toString(), emptyList()), adoptKnowledge)
            }
        }
        dialog.show()
    }

    private fun chooseProjectStudents(input: ProjectInput, adoptKnowledge: Boolean) {
        val students = workspaceService.listStudents()
        val currentStudentId = selectedStudent()?.id
        val checked = BooleanArray(students.size) { index -> students[index].id == currentStudentId }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("绑定参与学生（可多选）"))
            .setMultiChoiceItems(students.map { it.name }.toTypedArray(), checked) { _, which, value -> checked[which] = value }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("继续")) { _, _ ->
                val completed = input.copy(studentIds = students.indices.filter { checked[it] }.map { students[it].id })
                if (adoptKnowledge) {
                    pendingProjectAdoption = completed
                    startTreePicker(REQUEST_ADOPTED_PROJECT_KNOWLEDGE)
                } else createManagedProject(completed)
            }.show()
    }

    private fun createManagedProject(input: ProjectInput) {
        val root = requireNotNull(rootGrant.currentRootUri())
        runCatching { projectService.createManaged(input.name, input.type, input.description, input.objective, input.studentIds, root) }
            .onSuccess { refreshProjects(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目已创建"), TerminalUiLocale.f("已建立 {0} 的工作空间、研究暂存层和 LLM Wiki 项目知识空间。" , it.name)) }
            .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目创建失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun confirmProjectKnowledgeAdoption(input: ProjectInput, knowledgeUri: Uri) {
        runCatching { projectService.scanAdoptedKnowledge(knowledgeUri) }.onSuccess { scan ->
            if (!scan.ok) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("不能接管"), TerminalUiLocale.f("缺少统一项目知识 Schema：{0}" , scan.missing.joinToString())); return@onSuccess }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认接管项目知识库"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("已识别项目原始资料库、概念库、实体库、摘要库、问答精华库和综合汇总库。\n\n接管只建立路径映射和控制记录，不修改原知识库文件。{0}", if (scan.warnings.isEmpty()) "" else TerminalUiLocale.f("\n\n提醒：{0}" , scan.warnings.joinToString("；"))))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认接管")) { _, _ -> adoptProject(input, knowledgeUri) }.show()
        }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("扫描失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun adoptProject(input: ProjectInput, knowledgeUri: Uri) {
        val controlRoot = requireNotNull(rootGrant.currentRootUri())
        runCatching { projectService.adoptKnowledge(input.name, input.type, input.description, input.objective, input.studentIds, controlRoot, knowledgeUri) }
            .onSuccess { (project, _) -> refreshProjects(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管完成"), TerminalUiLocale.f("{0} 已绑定该项目知识库，原有文件未被修改。" , project.name)) }
            .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
    }

    private fun refreshProjects() {
        if (!::projectList.isInitialized) return
        projectList.removeAllViews()
        val projects = currentStudentProjects()
        if (projects.isEmpty()) {
            projectList.addView(statusCard().apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未建立学习项目。点击上方“新建学习项目”开始。") }, GridLayout.LayoutParams().apply {
                width = 0; columnSpec = GridLayout.spec(0, projectList.columnCount, 1f); setMargins(dp(6), dp(6), dp(6), dp(6))
            })
            return
        }
        projects.forEach { project ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(16), dp(18), dp(16)); isClickable = true; isFocusable = true
                setOnClickListener { rememberCurrentProject(project.id); openProjectMaterials(project) }; contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}，点击打开项目资料中心", project.name); YouthUi.applySurface(this, palette, 24)
            }
            card.addView(TextView(this).apply {
                text = project.name; textSize = 19f; setTextColor(palette.heading); typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            }, matchWrap())
            card.addView(TextView(this).apply {
                text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}\n参与学生：{1}\n状态：{2}", if (project.knowledgeMode == "adopted") com.qxmatrix.terminallearning.TerminalUiLocale.t("已接管原有知识库") else com.qxmatrix.terminallearning.TerminalUiLocale.t("本机项目知识库"), project.studentNames.joinToString().ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("暂未绑定") }, project.status)
                textSize = 14f; setTextColor(palette.muted); setPadding(0, dp(7), 0, dp(10))
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
            card.addView(themedButton(TerminalUiLocale.t("项目资料与知识"), YouthButtonRole.COMPACT) { rememberCurrentProject(project.id); openProjectMaterials(project) }, matchWrap())
            card.addView(themedButton(TerminalUiLocale.t("仅浏览知识库"), YouthButtonRole.COMPACT) { rememberCurrentProject(project.id); openProjectKnowledge(project) }, matchWrap())
            projectList.addView(card, GridLayout.LayoutParams().apply {
                width = 0; height = dp(if (wideLayout) 250 else 228); columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f); setMargins(dp(6), dp(6), dp(6), dp(6))
            })
        }
    }

    private fun rememberCurrentProject(projectId: String) {
        uiState.projectId = projectId
        getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE).edit().putString(KEY_CURRENT_PROJECT_ID, projectId).apply()
    }

    private fun openProjectKnowledge(project: ProjectRecord) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_PROJECT)
            .putExtra(MarkdownBrowserActivity.EXTRA_PROJECT_ID, project.id)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, TerminalUiLocale.f("{0} · 项目知识" , project.name)))
    }

    private fun openProjectMaterials(project: ProjectRecord) {
        startActivity(Intent(this, ProjectMaterialsActivity::class.java)
            .putExtra(ProjectMaterialsActivity.EXTRA_PROJECT_ID, project.id))
    }

    private fun showResearchServiceMenu() {
        val separate = runCatching { ResearchServiceSelection.separate(this) }.getOrDefault(false)
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("联网搜索高级设置 · {0}", if (ResearchServiceSelection.independent(this)) com.qxmatrix.terminallearning.TerminalUiLocale.t("Tavily 来源 + AI 处理") else if (separate) com.qxmatrix.terminallearning.TerminalUiLocale.t("独立百炼") else com.qxmatrix.terminallearning.TerminalUiLocale.t("AI 处理服务")))
            .setItems(arrayOf(TerminalUiLocale.t("使用 AI 处理服务"), TerminalUiLocale.t("使用独立百炼服务"), TerminalUiLocale.t("配置独立百炼服务"), TerminalUiLocale.t("测试当前联网来源"), TerminalUiLocale.t("清除独立百炼服务"), TerminalUiLocale.t("配置并使用 Tavily 搜索来源"), TerminalUiLocale.t("清除 Tavily 搜索来源"))) { _, which ->
                when (which) {
                    0 -> { ResearchServiceSelection.select(this, false); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已选择"), TerminalUiLocale.t("联网规划将使用 AI 处理服务；旧独立配置仍保留。")) }
                    1 -> { ResearchServiceSelection.select(this, true); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已选择"), TerminalUiLocale.t("联网规划将使用独立搜索服务。")) }
                    2 -> showResearchConfiguration()
                    3 -> testResearchConfiguration()
                    4 -> AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("清除独立搜索服务"))
                        .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("将清除本机搜索服务配置及密钥，学生联网授权和已有结果不变。"))
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("停用")) { _, _ ->
                            runCatching { AgentConfigurationStore(this, "local_research").clear() }
                                .onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已停用"), TerminalUiLocale.t("联网搜索服务配置已清除。")) }
                                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("停用失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
                        }.show()
                    5 -> showIndependentSearchConfiguration()
                    6 -> AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("清除 Tavily 搜索来源"))
                        .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("清除本机搜索密钥；既有规划和学生联网授权保留。"))
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("清除")) { _, _ ->
                            runCatching { AgentConfigurationStore(this, "local_websearch").clear()
                                ResearchServiceSelection.setIndependentVerified(this, false)
                                ResearchServiceSelection.select(this, false) }
                                .onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已清除"), TerminalUiLocale.t("已切换回 AI 处理服务。")) }
                                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("清除失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
                        }.show()
                }
            }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("返回"), null).show()
    }

    private fun showIndependentSearchConfiguration() {
        val store = AgentConfigurationStore(this, "local_websearch")
        val existing = runCatching { store.load() }.getOrNull()
        val key = EditText(this).apply {
            hint = if (existing == null) "Tavily API Key" else TerminalUiLocale.t("新 API Key（留空保留原密钥）")
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("Tavily 独立搜索来源"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("使用公开、非个人化查询发送至 Tavily；搜索摘要和网址交给当前 AI 处理服务。可能产生搜索费用。学生联网授权仍然有效，来源需进一步核验。"))
            .setView(key).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存并使用")) { _, _ ->
                runCatching {
                    store.saveOrUpdate(IndependentSearchPolicy.ENDPOINT, "tavily-search", key.text.toString())
                    ResearchServiceSelection.selectIndependent(this)
                }.onSuccess { key.text?.clear(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置完成"), TerminalUiLocale.t("密钥已加密保存，请测试当前联网来源。")) }
                    .onFailure { key.text?.clear(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }.show()
    }

    private fun showResearchConfiguration() {
        val store = AgentConfigurationStore(this, "local_research")
        val existing = runCatching { store.load() }.getOrNull()
        val fields = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 12, 40, 0) }
        fun field(hintText: String) = EditText(this).apply { hint = hintText; fields.addView(this, matchWrap()) }
        val endpoint = field(TerminalUiLocale.t("百炼 HTTPS 接口地址")).apply { setText(existing?.endpoint ?: "https://dashscope.aliyuncs.com/compatible-mode/v1") }
        val model = field(TerminalUiLocale.t("支持联网搜索的模型名称")).apply { setText(existing?.model.orEmpty()) }
        val key = field(if (existing == null) TerminalUiLocale.t("百炼 API Key") else TerminalUiLocale.t("新 API Key（留空保持原密钥）")).apply { inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置联网搜索服务")).setView(fields).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("安全保存")) { _, _ ->
                runCatching {
                    require(ModelEndpointPolicy.isBailian(endpoint.text.toString())) { "当前仅支持可核验来源的百炼接口" }
                    store.saveOrUpdate(endpoint.text.toString(), model.text.toString(), key.text.toString())
                }.onSuccess { key.text?.clear(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置完成"), TerminalUiLocale.t("搜索凭据已使用 Android Keystore 加密保存。请测试联网来源。")) }
                    .onFailure { key.text?.clear(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }.show()
    }

    private fun testResearchConfiguration() {
        if (ResearchServiceSelection.independent(this)) {
            val config = runCatching { AgentConfigurationStore(this, "local_websearch").load() }.getOrNull()
            if (config == null) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未配置"), TerminalUiLocale.t("请先配置 Tavily 搜索密钥。")); return }
            val progress = showProgress(TerminalUiLocale.t("正在测试联网来源"), TerminalUiLocale.t("使用公开问题，不读取学生资料；可能产生搜索费用。"))
            Thread {
                val result = runCatching {
                    ResearchServiceSelection.setIndependentVerified(this, false)
                    val sources = TavilySearch(config.apiKey).search("United Nations official website", ModelCancellation())
                    ResearchServiceSelection.setIndependentVerified(this, true)
                    sources
                }
                runOnUiThread { progress.dismiss()
                    result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("联网来源测试通过"), TerminalUiLocale.f("已取得 {0} 条结构化来源。" , it.size)) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("联网来源测试未通过"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未取得可核验来源")) }
                }
            }.start()
            return
        }
        val config = runCatching { ResearchServiceSelection.load(this) }.getOrNull()
        if (config == null) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未配置"), TerminalUiLocale.t("请先配置联网搜索服务。")) ; return }
        val progress = showProgress(TerminalUiLocale.t("正在测试联网来源"), TerminalUiLocale.t("使用公开问题测试，不读取学生资料；测试可能产生模型费用。"))
        Thread {
            val probeKey = "research-probe:${ScopedContentPolicy.hash("${config.endpoint}:${config.model}".toByteArray())}"
            var structure = ""
            val result = runCatching {
                BusinessDatabase.get(this).tasks().metadata(BusinessMetadataEntity(probeKey, "unverified"))
                val response = OpenAiCompatibleAgentAdapter(config, this, publicResponseStructure = { structure = it }).webResearch("查询联合国官网网址，给出实际检索来源。")
                require(response.sources.isNotEmpty()) { "服务未返回结构化搜索来源" }
                BusinessDatabase.get(this).tasks().metadata(BusinessMetadataEntity(probeKey, "verified_sources"))
                response
            }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("联网来源测试通过"), TerminalUiLocale.f("已取得 {0} 条来源；实际规划仍需核验适用条件。" , it.sources.size)) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("联网来源测试未通过"), (com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未取得可核验来源")) + if (structure.isBlank()) "" else TerminalUiLocale.f("\n\n响应结构（不含正文或密钥）：\n{0}" , structure)) }
            }
        }.start()
    }

    private fun showAgentConfigurationDialog() {
        val existing = runCatching { AgentConfigurationStore(this).load() }.getOrNull()
        val publicProfile = AgentConfigurationStore(this).publicProfile()
        val fields = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 12, 40, 0) }
        fun field(hintText: String) = EditText(this).apply { hint = hintText; fields.addView(this, matchWrap()) }
        val endpoint = field(TerminalUiLocale.t("接口基地址或完整 chat/completions 地址")).apply { setText(existing?.endpoint ?: publicProfile?.endpoint.orEmpty()) }
        val model = field(TerminalUiLocale.t("文本模型名称")).apply { setText(existing?.model ?: publicProfile?.model.orEmpty()) }
        val visionModel = field(TerminalUiLocale.t("视觉模型名称（可选；必须支持图片输入）")).apply { setText(existing?.visionModel ?: publicProfile?.visionModel.orEmpty()) }
        val key = field(if (existing == null) TerminalUiLocale.t("API Key（换机后必须重新填写）") else TerminalUiLocale.t("新 API Key（留空保持原密钥）")).apply { inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置 AI 处理服务")).setView(fields).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("安全保存")) { _, _ ->
                runCatching { AgentConfigurationStore(this).saveOrUpdate(endpoint.text.toString(), model.text.toString(), key.text.toString(), visionModel.text.toString()) }
                    .onSuccess { key.text?.clear(); updateAgentStatus(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置完成"), TerminalUiLocale.t("凭据已使用 Android Keystore 加密保存。")) }
                    .onFailure { key.text?.clear(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("配置失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }.show()
    }

    private fun updateAgentStatus() {
        if (::agentStatus.isInitialized) agentStatus.text = runCatching {
            TerminalUiLocale.f("AI 处理服务：{0}", AgentConfigurationStore(this).displaySummary())
        }.getOrElse { TerminalUiLocale.t("AI 处理服务配置需要重新保存") }
    }

    private fun testAgentConfiguration() {
        val config = runCatching { AgentConfigurationStore(this).load() }.getOrNull()
        if (config == null) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未配置"), TerminalUiLocale.t("请先配置本地任务 Agent。")) ; return }
        val scope = selectedStudent()?.id.orEmpty()
        val progress = showProgress(TerminalUiLocale.t("正在测试 Agent"), TerminalUiLocale.t("分别检查文本、视觉、结构化输出和公开联网来源；不会读取或上传学生资料。每项可能产生模型费用。"))
        Thread {
            val adapter = OpenAiCompatibleAgentAdapter(config, this, scope, "capability-probe:${java.util.UUID.randomUUID()}")
            val textResult = runCatching { adapter.testConnection() }
            val visionResult = if (config.visionModel.isBlank()) null else runCatching { adapter.testVisionConnection() }
            val structured = runCatching {
                val schema = JSONObject().put("type", "object").put("properties", JSONObject().put("ok", JSONObject().put("type", "boolean")))
                    .put("required", org.json.JSONArray().put("ok")).put("additionalProperties", false)
                val response = adapter.executeStructured("只做无个人资料的能力测试。", "返回ok=true。", schema, "capability-v1")
                require(JSONObject(response.text).getBoolean("ok")); Unit
            }
            val probeKey = "research-probe:${ScopedContentPolicy.hash("${config.endpoint}:${config.model}".toByteArray())}"
            val research = runCatching {
                BusinessDatabase.get(this).tasks().metadata(BusinessMetadataEntity(probeKey, "unverified"))
                require(adapter.webResearch("查询联合国官网网址，给出实际检索来源。").sources.isNotEmpty())
                BusinessDatabase.get(this).tasks().metadata(BusinessMetadataEntity(probeKey, "verified_sources")); Unit
            }
            val diagnostic = JSONObject().put("testedAt", Timestamp.now()).put("endpoint", URI(config.endpoint).host).put("model", config.model)
                .put("text", textResult.isSuccess).put("vision", visionResult?.isSuccess ?: JSONObject.NULL)
                .put("structured", structured.isSuccess).put("research", research.isSuccess)
            BusinessDatabase.get(this).tasks().metadata(BusinessMetadataEntity("model-capability:${ScopedContentPolicy.hash("${config.endpoint}:${config.model}:${config.visionModel}".toByteArray())}", diagnostic.toString()))
            runOnUiThread {
                progress.dismiss()
                val textLine = if (textResult.isSuccess) TerminalUiLocale.f("文本模型 {0}：通过" , config.model) else TerminalUiLocale.f("文本模型 {0}：失败\n{1}" , config.model, com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(textResult.exceptionOrNull()?.message) ?: TerminalUiLocale.t("未知错误"))
                val visionLine = when {
                    config.visionModel.isBlank() -> TerminalUiLocale.t("视觉模型：未配置")
                    visionResult?.isSuccess == true -> TerminalUiLocale.f("视觉模型 {0}：通过", config.visionModel)
                    else -> TerminalUiLocale.f("视觉模型 {0}：失败\n{1}" , config.visionModel, com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(visionResult?.exceptionOrNull()?.message) ?: TerminalUiLocale.t("未知错误"))
                }
                val allPassed = textResult.isSuccess && (visionResult == null || visionResult.isSuccess)
                showMessage(if (allPassed && structured.isSuccess) TerminalUiLocale.t("Agent 基础测试完成") else TerminalUiLocale.t("Agent 测试发现问题"), TerminalUiLocale.f("服务 {0}\n\n{4}\n\n{5}\n结构化输出：{1}\n联网来源：{2}\n测试时间：{3}" , URI(config.endpoint).host, if (structured.isSuccess) TerminalUiLocale.t("通过") else TerminalUiLocale.t("失败"), if (research.isSuccess) TerminalUiLocale.t("通过") else TerminalUiLocale.t("未通过，联网规划暂不可用"), diagnostic.getString("testedAt"), textLine, visionLine))
            }
        }.start()
    }

    private fun confirmClearAgentConfiguration() {
        if (AgentConfigurationStore(this).load() == null) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("无需停用"), TerminalUiLocale.t("当前没有已保存的 Agent 配置。")) ; return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("停用本地任务 Agent？")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("将删除本机加密保存的 API Key、接口和模型配置；学生档案与任务记录不会删除。"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认停用")) { _, _ ->
                runCatching { AgentConfigurationStore(this).clear() }.onSuccess { updateAgentStatus(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已停用"), TerminalUiLocale.t("Agent 配置和本机加密密钥已删除。")) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("停用失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }.show()
    }

    private fun showAutoDigestSettings() {
        val store = AutoDigestSettingsStore(this); val current = store.load()
        val fields = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(24), dp(8), dp(24), 0) }
        val enabled = CheckBox(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("开启每日自动消化"); isChecked = current.enabled; fields.addView(this, matchWrap()) }
        val time = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("执行时间（HH:mm）"); setText("%02d:%02d".format(current.hour, current.minute)); fields.addView(this, matchWrap()) }
        val wifi = CheckBox(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("仅在 Wi-Fi 下运行"); isChecked = current.wifiOnly; fields.addView(this, matchWrap()) }
        val charging = CheckBox(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("仅在充电时运行"); isChecked = current.chargingOnly; fields.addView(this, matchWrap()) }
        val maximum = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("每名学生单次最多处理份数"); inputType = InputType.TYPE_CLASS_NUMBER; setText(current.maximumPerStudent.toString()); fields.addView(this, matchWrap()) }
        val modes = AutomationMode.entries
        val mode = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, modes.map { TerminalUiLocale.t(it.label) })
            setSelection(modes.indexOf(AutomationMode.from(current.automationMode))); fields.addView(this, matchWrap())
        }
        fields.addView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("关闭：只登记资料；保守自动：消化并生成候选，不自动发布报告；完整自动：通过质量门后自动生成并发布。未知结果不会盲目重试。\n\n{0}", store.displaySummary()); setTextColor(palette.muted); setPadding(0, dp(8), 0, 0) }, matchWrap())
        val dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动消化资料")).setView(fields).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存"), null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val parts = time.text.toString().trim().split(':')
                val hour = parts.getOrNull(0)?.toIntOrNull(); val minute = parts.getOrNull(1)?.toIntOrNull()
                val count = maximum.text.toString().toIntOrNull()
                if (hour !in 0..23 || minute !in 0..59) { time.error = TerminalUiLocale.t("请输入 00:00 到 23:59"); return@setOnClickListener }
                if (count !in 1..100) { maximum.error = TerminalUiLocale.t("请输入 1 到 100"); return@setOnClickListener }
                store.save(AutoDigestSettings(enabled.isChecked, requireNotNull(hour), requireNotNull(minute), wifi.isChecked, charging.isChecked, requireNotNull(count), modes[mode.selectedItemPosition].wireValue))
                dialog.dismiss(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动消化设置已保存"), store.displaySummary())
                if (activeSection == AppSection.SETTINGS) renderSection(AppSection.SETTINGS)
            }
        }
        dialog.show()
    }

    private fun showSkinDialog() {
        val values = UiSkin.entries
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("界面皮肤")).setSingleChoiceItems(values.map { TerminalUiLocale.t(it.label) }.toTypedArray(), values.indexOf(uiPreferences.skin())) { dialog, which ->
            uiPreferences.setSkin(values[which]); dialog.dismiss(); recreate()
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun showLayoutDialog() {
        val values = UiLayoutMode.entries
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("页面布局")).setSingleChoiceItems(values.map { TerminalUiLocale.t(it.label) }.toTypedArray(), values.indexOf(uiPreferences.layoutMode())) { dialog, which ->
            uiPreferences.setLayoutMode(values[which]); dialog.dismiss(); uiPreferences.applyOrientation(this); recreate()
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun showConversationImportMenu() {
        showConversationActionPanel(
            TerminalUiLocale.t("导入智能体对话历史"),
            TerminalUiLocale.t("只保存你主动粘贴、选择、分享或输入公开 HTTPS 链接的当前对话；不会读取 PalmClaw、豆包的私有聊天数据库。"),
            listOf(TerminalUiLocale.t("粘贴对话文字"), TerminalUiLocale.t("导入 .md / .txt / .json 文件"), TerminalUiLocale.t("导入公开 HTTPS 对话链接")),
        ) { which ->
            when (which) {
                0 -> chooseConversationSourceAgent(::showConversationPaste)
                1 -> chooseConversationSourceAgent(::chooseConversationFileTarget)
                2 -> chooseConversationSourceAgent(::showConversationPublicLink)
            }
        }
    }

    private fun showConversationPublicLink(sourceAgent: String) {
        val input = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("https://公开分享链接"); setSingleLine(true); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI }
        val dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入公开对话链接")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅支持公开 HTTPS 页面或文本链接，最多读取 5 MB；不会登录账号或绕过访问权限。"))
            .setView(input).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("读取并预览"), null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val url = input.text.toString().trim()
                if (url.isBlank()) { input.error = TerminalUiLocale.t("请输入 HTTPS 链接"); return@setOnClickListener }
                dialog.dismiss(); importConversationPublicLink(sourceAgent, url)
            }
        }
        dialog.show()
    }

    private fun importConversationPublicLink(sourceAgent: String, url: String) {
        val progress = showProgress(TerminalUiLocale.t("正在读取公开对话"), TerminalUiLocale.t("只读取你明确输入的公开 HTTPS 链接。"))
        Thread {
            val result = runCatching { ConversationPublicLinkService.fetch(url) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { content -> chooseConversationTarget(sourceAgent, content, url) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("链接导入失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("无法读取公开对话链接")) }
            }
        }.start()
    }

    private fun chooseConversationSourceAgent(onSelected: (String) -> Unit) {
        val agents = arrayOf("PalmClaw", "豆包", "MobileClaw", "其他Agent")
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话来源")).setItems(agents.map { TerminalUiLocale.t(it) }.toTypedArray()) { _, which -> onSelected(agents[which]) }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun showConversationPaste(sourceAgent: String) {
        val input = EditText(this).apply {
            hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴当前或明确选中的对话内容"); minLines = 9; maxLines = 18; gravity = Gravity.TOP
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val dialog = AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("粘贴 {0} 对话", sourceAgent)).setView(input).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择保存位置"), null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val content = input.text.toString()
                if (content.isBlank()) { input.error = TerminalUiLocale.t("对话历史不能为空"); return@setOnClickListener }
                dialog.dismiss(); chooseConversationTarget(sourceAgent, content, "manual-paste")
            }
        }
        dialog.show()
    }

    private fun chooseConversationTarget(sourceAgent: String, content: String, sourcePath: String) {
        val students = workspaceService.listStudents()
        if (students.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有学生档案"), TerminalUiLocale.t("请先新建或接管学生档案，再保存对话历史。")); return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话归属学生")).setItems(students.map { it.name }.toTypedArray()) { _, studentIndex ->
            val student = students[studentIndex]
            val linked = projectService.listProjects().filter { student.id in it.studentIds && it.status == "active" }
            val targets = listOf(TerminalUiLocale.f("{0} · 学生对话历史" , student.name)) + linked.map { TerminalUiLocale.f("{0} · 项目原始资料库" , it.name) }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存到哪里")).setItems(targets.toTypedArray()) { _, targetIndex ->
                saveConversation(student.id, linked.getOrNull(targetIndex - 1)?.id.orEmpty(), sourceAgent, content, sourcePath)
            }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun saveConversation(studentId: String, projectId: String, sourceAgent: String, content: String, sourcePath: String) {
        val progress = showProgress(TerminalUiLocale.t("正在保存对话"), TerminalUiLocale.t("正在生成不可变原文、内容哈希和归属记录。"))
        Thread {
            val result = runCatching { conversationImportService.save(studentId, projectId, sourceAgent, content, sourcePath) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { saved -> showConversationSavedActions(saved, TerminalUiLocale.t("对话历史已保存")) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }
        }.start()
    }

    private fun chooseConversationFileTarget(sourceAgent: String) {
        val students = workspaceService.listStudents()
        if (students.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有学生档案"), TerminalUiLocale.t("请先新建或接管学生档案，再导入对话历史。")); return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话归属学生")).setItems(students.map { it.name }.toTypedArray()) { _, studentIndex ->
            val student = students[studentIndex]
            val linked = projectService.listProjects().filter { student.id in it.studentIds && it.status == "active" }
            val targets = listOf(TerminalUiLocale.f("{0} · 学生对话历史" , student.name)) + linked.map { TerminalUiLocale.f("{0} · 项目原始资料库" , it.name) }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存到哪里")).setItems(targets.toTypedArray()) { _, targetIndex ->
                pendingConversationStudentId = student.id; pendingConversationProjectId = linked.getOrNull(targetIndex - 1)?.id.orEmpty(); pendingConversationAgent = sourceAgent
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"; putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("text/plain", "text/markdown", "application/json")); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }, REQUEST_CONVERSATION_FILE)
            }.show()
        }.show()
    }

    private fun importConversationFile(uri: Uri) {
        val studentId = pendingConversationStudentId ?: return
        val projectId = pendingConversationProjectId.orEmpty(); val agent = pendingConversationAgent
        pendingConversationStudentId = null; pendingConversationProjectId = null; pendingConversationAgent = "其他Agent"
        val progress = showProgress(TerminalUiLocale.t("正在读取对话文件"), TerminalUiLocale.t("最多读取 5 MB 的 .md、.txt 或 .json 对话文本。"))
        Thread {
            val result = runCatching {
                val bytes = contentResolver.openInputStream(uri)?.use { stream ->
                    val data = stream.readBytes(); require(data.size <= 5 * 1024 * 1024) { "对话文件不能超过 5 MB" }; data
                } ?: error("无法读取所选文件")
                conversationImportService.save(studentId, projectId, agent, bytes.toString(Charsets.UTF_8), uri.toString())
            }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { saved -> showConversationSavedActions(saved, TerminalUiLocale.t("对话文件已导入")) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }
        }.start()
    }

    @Suppress("DEPRECATION")
    private fun handleIncomingConversationShare(sharedIntent: Intent) {
        val action = sharedIntent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val uris = buildList<Uri> {
            val clip = sharedIntent.clipData
            if (clip != null) repeat(clip.itemCount) { clip.getItemAt(it).uri?.let(::add) }
            if (action == Intent.ACTION_SEND_MULTIPLE) {
                addAll(sharedIntent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty())
            } else sharedIntent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let(::add)
        }.distinct()
        sharedIntent.action = Intent.ACTION_MAIN
        if (uris.isEmpty()) {
            val sharedText = sharedIntent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim().orEmpty()
            if (sharedText.isNotBlank()) chooseConversationSourceAgent { chooseConversationTarget(it, sharedText, "android-share") }
            return
        }
        val progress = showProgress(TerminalUiLocale.t("正在接收分享"), TerminalUiLocale.t("正在保存本机收件副本。"))
        lifecycleScope.launch {
            val intake = CollectionIntake(applicationContext)
            val results = withContext(Dispatchers.IO) { uris.map { runCatching { intake.stage(it) } } }
            progress.dismiss()
            val items = results.mapNotNull { it.getOrNull() }.distinctBy { it.hash }
            val failures = results.count { it.isFailure }
            if (items.isEmpty()) {
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("接收失败"), results.firstOrNull()?.exceptionOrNull()?.message ?: TerminalUiLocale.t("没有可读取的文件"))
                return@launch
            }
            val unassigned = items.filter { it.target == null }
            val notice = buildString {
                if (failures > 0) append(TerminalUiLocale.f(" · {0} 份未能接收" , failures))
                if (items.size > unassigned.size) append(TerminalUiLocale.t(" · 已确认的进件可在收件箱重试"))
            }
            if (unassigned.isEmpty()) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享收件箱"), TerminalUiLocale.f("这些文件已确认过投递目标，请到收件箱重试。{0}" , notice))
            else chooseCollectionTarget(TerminalUiLocale.f("投递 {0} 份分享资料{1}" , unassigned.size, notice)) { deliverShares(unassigned, it) }
        }
    }

    private fun showSavedConversations() {
        withCurrentStudent(TerminalUiLocale.t("当前没有可查看的学生范围。")) { student ->
            val records = conversationImportService.list(student.id)
            if (records.isEmpty()) {
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有对话历史"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} 当前没有主动保存的 Agent 对话。你可以立即粘贴文字、导入文件，或从 PalmClaw / 豆包使用 Android“分享”发送到教育管家。", student.name))
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("立即导入")) { _, _ -> showConversationImportMenu() }
                    .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("切换当前学生")) { _, _ -> showCurrentStudentPicker() }
                    .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                    .show()
                return@withCurrentStudent
            }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 已保存对话（{1}）", student.name, records.size))
                .setItems(records.map { TerminalUiLocale.f("{0} · {1}\n{2} · {3} 条消息" , it.optString("sourceAgent"), conversationDigestStatusLabel(it.optString("digestStatus")), it.optString("projectName").ifBlank { TerminalUiLocale.f("{0} · 学生档案" , student.name) }, it.optInt("messageCount")) }.toTypedArray()) { _, index ->
                    showConversationActions(student, records[index])
                }.show()
        }
    }

    private fun showConversationActions(student: StudentRecord, item: org.json.JSONObject) {
        val status = item.optString("digestStatus", "pending")
        val actions = mutableListOf(TerminalUiLocale.t("浏览对话原文"))
        actions += when (status) {
            "completed" -> TerminalUiLocale.t("查看消化结果")
            "running" -> TerminalUiLocale.t("查看消化状态")
            "failed" -> TerminalUiLocale.t("重新进入消化流程")
            else -> TerminalUiLocale.t("进入消化流程")
        }
        actions += if (status in setOf("running", "completed")) TerminalUiLocale.t("删除说明") else TerminalUiLocale.t("移入回收站")
        val scopeName = item.optString("projectName").ifBlank { TerminalUiLocale.f("{0} · 学生档案" , student.name) }
        val details = buildString {
            append(TerminalUiLocale.f("来源：{0}\n归属：{2}\n状态：{1}\n" , item.optString("sourceAgent"), conversationDigestStatusLabel(status), scopeName))
            append(TerminalUiLocale.f("导入：{0}\n消息定位：{1} 条\nSHA-256：{2}" , item.optString("importedAt"), item.optInt("messageCount"), item.optString("contentHash")))
            if (status == "failed" && item.optString("digestError").isNotBlank()) append(TerminalUiLocale.f("\n失败原因：{0}" , TerminalUiLocale.systemMessage(item.optString("digestError"))))
        }
        showConversationActionPanel(TerminalUiLocale.t("对话历史"), details, actions) { which ->
            when (which) {
                0 -> openConversationDocument(item.getString("recordId"), digest = false)
                1 -> when (status) {
                    "completed" -> openConversationDocument(item.getString("recordId"), digest = true)
                    "running" -> showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("消化处理中"), TerminalUiLocale.t("当前任务尚未结束，暂时不能重复启动或删除。"))
                    else -> confirmConversationDigest(item)
                }
                2 -> if (status in setOf("running", "completed")) {
                    val message = if (status == "running") TerminalUiLocale.t("对话正在消化，需等待任务结束后再处理。") else TerminalUiLocale.t("该原文已作为候选知识证据使用。为保证学情结论可追溯，当前版本不允许直接删除已消化原文。")
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("不能直接删除"), message)
                } else confirmConversationDelete(item)
            }
        }
    }

    private fun showConversationSavedActions(saved: JSONObject, title: String) {
        val record = saved.optJSONObject("record")
        val recordId = record?.optString("recordId").orEmpty()
        if (recordId.isBlank()) {
            showMessage(title, TerminalUiLocale.systemMessage(saved.optString("message")))
            return
        }
        showConversationActionPanel(
            title,
            TerminalUiLocale.systemMessage(saved.optString("message")),
            listOf(TerminalUiLocale.t("浏览已保存原文"), TerminalUiLocale.t("进入消化流程"), TerminalUiLocale.t("打开对话知识管理")),
        ) { which ->
            when (which) {
                0 -> openConversationDocument(recordId, digest = false)
                1 -> confirmConversationDigest(conversationImportService.requireExact(recordId))
                2 -> openConversationKnowledge(record?.optString("studentId").orEmpty(), recordId)
            }
        }
    }

    private fun showConversationActionPanel(title: String, details: String, actions: List<String>, onSelected: (Int) -> Unit) {
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), dp(8))
        }
        body.addView(TextView(this).apply {
            text = details
            textSize = 14f
            setTextColor(palette.text)
            setPadding(0, 0, 0, dp(8))
        }, matchWrap())
        val dialog = AlertDialog.Builder(this).setTitle(title).setView(body).setNegativeButton(TerminalUiLocale.dialogClose(), null).create()
        actions.forEachIndexed { index, label ->
            body.addView(themedButton(label) {
                dialog.dismiss()
                onSelected(index)
            }, matchWrap())
        }
        dialog.show()
    }

    private fun openConversationKnowledge(studentId: String = "", recordId: String = "") {
        startActivity(Intent(this, ConversationKnowledgeActivity::class.java)
            .putExtra(ConversationKnowledgeActivity.EXTRA_STUDENT_ID, studentId)
            .putExtra(ConversationKnowledgeActivity.EXTRA_RECORD_ID, recordId))
    }

    private fun conversationDigestStatusLabel(status: String): String = when (status) {
        "running" -> TerminalUiLocale.t("处理中")
        "completed" -> TerminalUiLocale.t("已消化")
        "failed" -> TerminalUiLocale.t("处理失败")
        else -> TerminalUiLocale.t("未消化")
    }

    private fun openConversationDocument(recordId: String, digest: Boolean) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, if (digest) MarkdownBrowserActivity.MODE_CONVERSATION_DIGEST else MarkdownBrowserActivity.MODE_CONVERSATION)
            .putExtra(MarkdownBrowserActivity.EXTRA_CONVERSATION_ID, recordId)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, if (digest) "对话消化结果" else "对话历史原文"))
    }

    private fun confirmConversationDigest(item: org.json.JSONObject) {
        val scope = item.optString("projectName").ifBlank { item.optString("studentName") }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("进入消化流程"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("将按 {0} 的 AGENT.md 处理这份对话。学生档案只生成有原文证据的候选声明；学习项目只写入项目知识库，不直接覆盖学生主档案。", scope))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("开始消化")) { _, _ -> runConversationDigest(item.getString("recordId")) }
            .show()
    }

    private fun runConversationDigest(recordId: String) {
        val progress = showProgress(TerminalUiLocale.t("正在消化对话"), TerminalUiLocale.t("正在读取归属范围的 AGENT.md，并生成可审核的候选知识。"))
        Thread {
            val result = runCatching { ConversationDigestService(this).digest(recordId) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess {
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话消化完成"))
                        .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("结果已写入对应的学生档案或学习项目，原始对话继续作为不可变证据保留。"))
                        .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                        .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看消化结果")) { _, _ -> openConversationDocument(recordId, digest = true) }
                        .show()
                }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话消化失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }
        }.start()
    }

    private fun confirmConversationDelete(item: org.json.JSONObject) {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("移入回收站"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话原文不会立即删除，可在“智能体对话知识管理—回收站”恢复。是否继续？"))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("移入回收站")) { _, _ ->
                runCatching { conversationImportService.trash(item.getString("recordId")) }
                    .onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已移入回收站"), TerminalUiLocale.t("可在智能体对话知识管理中恢复；永久删除前会再次检查证据依赖。")) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("移动失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }.show()
    }

    private fun chooseMaterialsForDigest() {
        val items = selectedStudent()?.let { materialQueueItems(listOf(it)) }.orEmpty().filter { materialPending(it) && digestEligible(it) }
        if (items.isEmpty()) {
            val student = selectedStudent()
            val recovering = student?.let { materialQueueItems(listOf(it)).count(::materialAutomaticRecovery) } ?: 0
            if (recovering > 0) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在自动恢复"), TerminalUiLocale.f("{0} 份资料的技术处理尚未完成；系统会保留原件和处理记录并自动继续。" , recovering))
            else showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可消化资料"), TerminalUiLocale.t("当前没有已准备好的待消化资料；图片或 PDF 需要先完成 OCR。"))
            return
        }
        showBatchMaterialPicker(items, MaterialBatchAction.DIGEST)
    }

    private fun digestEligible(item: MaterialQueueItem): Boolean =
        MaterialProcessingPolicy.digestReady(item.material)

    private fun chooseDigestHistoryStudent() {
        withCurrentStudent { showDigestHistory(it) }
    }

    private fun showDigestHistory(student: StudentRecord) {
        val records = fileAssetService.materials(student.id)
            .filter { MaterialStatus.normalize(it.optString("status")) == MaterialStatus.PROCESSED || it.optString("digestedAt").isNotBlank() || it.optString("digestAttemptedAt").isNotBlank() }
            .sortedByDescending { it.optString("digestedAt").ifBlank { it.optString("digestAttemptedAt").ifBlank { it.optString("statusUpdatedAt") } } }
        if (records.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无消化记录"), TerminalUiLocale.f("{0} 还没有已完成的资料消化记录。" , student.name)); return }
        val labels = records.map {
            val failed = it.optString("digestError").isNotBlank()
            val result = if (failed) TerminalUiLocale.f("失败：{0}" , TerminalUiLocale.systemMessage(it.optString("digestError"))) else it.optString("digestResult").ifBlank { TerminalUiLocale.t("已写入知识候选") }
            "${it.optString("fileName")}\n${it.optString("digestedAt").ifBlank { it.optString("digestAttemptedAt").ifBlank { it.optString("statusUpdatedAt") } }} · ${result.take(120)}"
        }.toTypedArray()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 资料消化记录（{1}）", student.name, records.size))
            .setItems(labels) { _, which ->
                val record = records[which]; val path = record.optString("digestArtifactPath")
                if (path.isBlank()) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("历史记录"), TerminalUiLocale.f("资料：{0}\n时间：{1}\n批次：{2}\n结果：{3}" , record.optString("fileName"), record.optString("digestedAt").ifBlank { record.optString("digestAttemptedAt") }, record.optString("digestBatchId"), record.optString("digestError").ifBlank { record.optString("digestResult").ifBlank { TerminalUiLocale.t("已完成；旧记录未保存独立产物路径") } }))
                else startActivity(Intent(this, MarkdownBrowserActivity::class.java)
                    .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_MATERIAL_DIGEST)
                    .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
                    .putExtra(MarkdownBrowserActivity.EXTRA_MATERIAL_ID, record.getString("id"))
                    .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, TerminalUiLocale.f("{0} · 消化结果" , record.optString("fileName"))))
            }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun chooseMaterialsForOcr() {
        val items = selectedStudent()?.let { materialQueueItems(listOf(it)) }.orEmpty().filter(::supportsOcr)
        if (items.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可解析资料"), TerminalUiLocale.t("请先导入图片或 PDF。")); return }
        showBatchMaterialPicker(items)
    }

    private fun showBatchMaterialPicker(items: List<MaterialQueueItem>, preset: MaterialBatchAction? = null) {
        val selectable = items.take(MAX_BATCH_SELECTION)
        val checked = BooleanArray(selectable.size) { true }
        val labels = selectable.map { "${it.student.name} · ${materialWorkflowLabel(it)}" }.toTypedArray()
        val title = if (items.size > selectable.size) TerminalUiLocale.f("选择资料（本批最多 {0} 份）" , MAX_BATCH_SELECTION) else TerminalUiLocale.t("选择资料（可多选）")
        val dialog = AlertDialog.Builder(this).setTitle(title)
            .setMultiChoiceItems(labels, checked) { _, which, value -> checked[which] = value }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("全不选")) { _, _ -> }
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一步"), null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                checked.indices.forEach { index -> checked[index] = false; dialog.listView.setItemChecked(index, false) }
            }
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val selected = selectable.indices.filter { checked[it] }.map { selectable[it] }
                if (selected.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未选择资料"), TerminalUiLocale.t("请至少选择一份资料。")); return@setOnClickListener }
                dialog.dismiss()
                if (preset == null) showMaterialActions(selected) else runMaterialBatch(selected, preset)
            }
        }
        dialog.show()
    }

    private fun showMaterialActions(items: List<MaterialQueueItem>) {
        val actions = listOf(
            MaterialBatchAction.LOCAL_OCR,
            MaterialBatchAction.OCR_AND_VISION,
            MaterialBatchAction.DIGEST,
            MaterialBatchAction.RETRY,
        )
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("处理已选 {0} 份资料", items.size))
            .setItems(actions.map { TerminalUiLocale.t(it.label) }.toTypedArray()) { _, which -> runMaterialBatch(items, actions[which]) }
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun runMaterialBatch(items: List<MaterialQueueItem>, action: MaterialBatchAction) {
        when (action) {
            MaterialBatchAction.LOCAL_OCR -> runBatchOcr(items, false)
            MaterialBatchAction.OCR_AND_VISION -> runBatchOcr(items, true)
            MaterialBatchAction.DIGEST -> runBatchDigest(items)
            MaterialBatchAction.RETRY -> retryFailedMaterials(items)
        }
    }

    private fun supportsOcr(item: MaterialQueueItem): Boolean =
        item.material.optString("fileName").substringAfterLast('.', "").lowercase() in OCR_EXTENSIONS

    private fun runBatchOcr(items: List<MaterialQueueItem>, includeVision: Boolean) {
        val eligible = items.filter(::supportsOcr)
        if (eligible.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可解析资料"), TerminalUiLocale.t("所选资料中没有图片或 PDF。")); return }
        val progress = showProgress(if (includeVision) TerminalUiLocale.t("批量 OCR + 视觉理解") else TerminalUiLocale.t("批量本地 OCR"), TerminalUiLocale.f("正在准备 {0} 份资料……" , eligible.size))
        Thread {
            var completed = 0
            val failures = mutableListOf<String>()
            eligible.forEachIndexed { index, item ->
                runOnUiThread { progress.setMessage("${index + 1}/${eligible.size} · ${item.student.name} · ${item.material.optString("fileName")}") }
                runCatching { OcrVisionService(this).extract(item.student.id, item.material.getString("id"), includeVision) }
                    .onSuccess { result ->
                        if (result.optBoolean("ok")) completed += 1
                        else failures += TerminalUiLocale.f("{0}：{1}" , item.material.optString("fileName"), result.optString("message").ifBlank { TerminalUiLocale.t("OCR 需要补充处理") })
                    }
                    .onFailure { failures += TerminalUiLocale.f("{0}：{1}" , item.material.optString("fileName"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("解析失败")) }
            }
            runOnUiThread {
                progress.dismiss(); refreshStudents()
                if (activeSection == AppSection.MATERIALS) renderSection(AppSection.MATERIALS, activeMaterialQueueFilter)
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("批量解析完成"), TerminalUiLocale.f("成功 {2} 份，失败 {0} 份。{1}" , failures.size, if (failures.isEmpty()) "" else "\n\n${failures.take(5).joinToString("\n")}", completed))
            }
        }.start()
    }

    private fun runBatchDigest(items: List<MaterialQueueItem>) {
        val eligible = items.filter {
            materialPending(it) && digestEligible(it)
        }
        if (eligible.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可消化资料"), TerminalUiLocale.t("请先对图片或 PDF 完成本地 OCR；文本、Markdown、CSV 和 JSON 可直接消化。")); return }
        val groups = eligible.groupBy { it.student.id }
        val progress = showProgress(TerminalUiLocale.t("批量消化资料"), TerminalUiLocale.f("正在准备 {0} 份资料……" , eligible.size))
        Thread {
            var completed = 0
            val failures = mutableListOf<String>()
            groups.values.forEachIndexed { index, group ->
                val student = group.first().student
                runOnUiThread { progress.setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}/{1} · {2} · {3} 份资料", index + 1, groups.size, student.name, group.size)) }
                runCatching { StudentDigestOrchestrator(this).digestSelected(student.id, group.map { it.material.getString("id") }.toSet()) }
                    .onSuccess { result ->
                        completed += result.optInt("processed")
                        val failed = result.optJSONArray("failures")
                        if (failed != null) for (failureIndex in 0 until failed.length()) {
                            val failure = failed.optJSONObject(failureIndex) ?: continue
                            failures += TerminalUiLocale.f("{0} · 第 {1} 批：{2}" , student.name, failure.optInt("batch"), failure.optString("message").ifBlank { TerminalUiLocale.t("消化失败") })
                        }
                    }
                    .onFailure { failures += TerminalUiLocale.f("{0}：{1}" , student.name, com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("消化失败")) }
            }
            runOnUiThread {
                progress.dismiss(); refreshStudents()
                if (activeSection == AppSection.MATERIALS) renderSection(AppSection.MATERIALS, activeMaterialQueueFilter)
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("批量消化完成"), TerminalUiLocale.f("已处理 {2} 份，失败 {0} 个小批次；每批最多3份且拥有独立回执，知识声明仍保持候选状态。{1}" , failures.size, if (failures.isEmpty()) "" else "\n\n${failures.take(5).joinToString("\n")}", completed))
            }
        }.start()
    }

    private fun retryFailedMaterials(items: List<MaterialQueueItem>) {
        val progress = showProgress(TerminalUiLocale.t("重新加入处理队列"), TerminalUiLocale.t("正在核对已有 OCR 结果……"))
        Thread {
            var reset = 0
            val failures = mutableListOf<String>()
            val resolver = MaterialDigestSourceResolver(this, fileAssetService)
            items.forEach { item ->
                runCatching {
                    val material = item.material
                    val legacyLocalValidation = material.optString("digestError").let { message ->
                        message.contains("候选摘录不在固定输入片段中") ||
                            message.contains("成长观察缺少真实原文摘录") ||
                            message.contains("知识声明没有真实原文摘录")
                    }
                    require(material.optString("digestRecoveryState") != "needs_user" || legacyLocalValidation) { "消化结果仍待核对，请先到任务中心完成单次授权" }
                    if (MaterialStatus.normalize(material.optString("status")) == MaterialStatus.FAILED) {
                        fileAssetService.transitionMaterial(item.student.id, material.getString("id"), MaterialStatus.PENDING_DIGEST)
                    }
                    val recoveredInput = if (supportsOcr(item)) resolver.resolve(item.student.id, material) else ""
                    val patch = JSONObject()
                    if (recoveredInput.isNotBlank()) {
                        patch.put("ocrStatus", "completed").put("ocrError", "").put("digestReady", true)
                    } else if (material.optString("ocrStatus") in setOf("failed", "needs_user")) {
                        patch.put("ocrStatus", "pending").put("ocrError", "").put("digestReady", false)
                    }
                    if (recoveredInput.isBlank() && !MaterialProcessingPolicy.digestReady(material) && material.optString("visionStatus") in setOf("failed", "unavailable", "needs_user")) {
                        patch.put("visionStatus", "pending").put("visionError", "")
                    }
                    if (legacyLocalValidation) patch.put("digestRecoveryState", "validation_failed")
                    else if (material.optString("digestRecoveryState") == "failed") patch.put("digestRecoveryState", "pending").put("digestError", "")
                    if (patch.length() > 0) fileAssetService.patchMaterial(item.student.id, material.getString("id"), patch)
                    reset += 1
                }.onFailure { failures += TerminalUiLocale.f("{0}：{1}" , item.material.optString("fileName"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("重试准备失败")) }
            }
            runOnUiThread {
                progress.dismiss()
                if (activeSection == AppSection.MATERIALS) renderSection(AppSection.MATERIALS, activeMaterialQueueFilter)
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已重新加入处理队列"), TerminalUiLocale.f("已重置 {2} 份，失败 {0} 份。已有可用 OCR 结果会直接复用，不会重复识别。现在可再次执行资料消化。{1}" , failures.size, if (failures.isEmpty()) "" else "\n\n${failures.take(5).joinToString("\n")}", reset))
            }
        }.start()
    }

    private fun runOcr(student: StudentRecord, material: org.json.JSONObject, includeVision: Boolean) {
        val progress = showProgress(TerminalUiLocale.t("正在解析资料"), TerminalUiLocale.f("正在处理 {0}。" , material.optString("fileName")))
        Thread {
            val result = runCatching { OcrVisionService(this).extract(student.id, material.getString("id"), includeVision) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess {
                    refreshStudents()
                    val parsed = it.getJSONObject("result")
                    if (!it.optBoolean("ok")) {
                        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("OCR 需要补充处理"))
                            .setMessage(it.optString("message").ifBlank { TerminalUiLocale.t("未识别到可消化内容，请重新拍摄清晰图片，或补充视觉解析后重试。") })
                            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后处理"), null)
                            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看识别结果")) { _, _ -> openOcrResult(student.id, material.getString("id")) }
                            .show()
                        return@onSuccess
                    }
                    val visionUnavailable = parsed.optString("visionStatus") == "unavailable"
                    val title = if (visionUnavailable) TerminalUiLocale.t("本地 OCR 已完成") else TerminalUiLocale.t("解析完成")
                    val message = if (visionUnavailable) {
                        TerminalUiLocale.f("已识别 {0} 页并保留结果；当前文本模型不接受图片。请在 Agent 配置中另填支持图片输入的视觉模型后重试视觉理解。" , parsed.optInt("pageCount"))
                    } else TerminalUiLocale.f("已识别 {0} 页，结果保持候选状态。" , parsed.optInt("pageCount"))
                    AlertDialog.Builder(this).setTitle(title).setMessage(message)
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后查看"), null)
                        .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看识别结果")) { _, _ -> openOcrResult(student.id, material.getString("id")) }
                        .show()
                }
                    .onFailure { refreshStudents(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("解析失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
            }
        }.start()
    }

    private fun chooseOcrResult() {
        withCurrentStudent { student ->
            val results = fileAssetService.materials(student.id).filter { it.optString("ocrStatus") == "completed" && it.optString("ocrMarkdownPath").isNotBlank() }
            if (results.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有识别结果"), TerminalUiLocale.f("{0} 当前没有已经完成的图片文字识别结果。" , student.name)); return@withCurrentStudent }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · OCR 结果", student.name)).setItems(results.map { it.optString("fileName") }.toTypedArray()) { _, which ->
                openOcrResult(student.id, results[which].optString("id"))
            }.show()
        }
    }

    private fun openOcrResult(studentId: String, materialId: String) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_OCR)
            .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, studentId)
            .putExtra(MarkdownBrowserActivity.EXTRA_MATERIAL_ID, materialId)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, com.qxmatrix.terminallearning.TerminalUiLocale.t("OCR 识别结果")))
    }

    private fun chooseGrowthStudent() {
        withCurrentStudent { showGrowthActions(it) }
    }

    private fun showGrowthActions(student: StudentRecord) {
        lifecycleScope.launch {
            val attentionCount = withContext(Dispatchers.IO) { runCatching { GrowthModelService(this@MainActivity).attentionCandidates(student.id).size }.getOrDefault(0) }
            val actions = arrayOf(TerminalUiLocale.t("查看成长模型文档"), TerminalUiLocale.t("查看成长模型摘要"), TerminalUiLocale.f("需要处理（{0}）" , attentionCount), TerminalUiLocale.t("修复成长模型索引"))
            AlertDialog.Builder(this@MainActivity).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 成长模型", student.name)).setItems(actions.map { com.qxmatrix.terminallearning.TerminalUiLocale.t(it) }.toTypedArray()) { _, which -> when (which) {
                0 -> openArchiveCategory(student, "成长模型")
                1 -> showGrowthSummary(student)
                2 -> showGrowthAttention(student)
                3 -> lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) { runCatching { GrowthModelService(this@MainActivity).rebuildIndex(student.id) } }
                    result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("索引已重建"), TerminalUiLocale.t("成长模型结构化索引已更新。")) }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("重建失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
                }
            } }.show()
        }
    }

    private fun showGrowthSummary(student: StudentRecord) {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { runCatching { GrowthModelService(this@MainActivity).rebuildIndex(student.id).getJSONObject("summary") } }
            result.onSuccess { summary -> showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 成长模型", student.name), TerminalUiLocale.f("成长证据：{0}\n已确认：{1}\n待审核：{2}\n继续观察：{3}\n能力维度：{4}\n关联项目：{5}" , summary.optInt("evidenceCount"), summary.optInt("confirmedCount"), summary.optInt("pendingCount"), summary.optInt("watchingCount"), summary.optInt("abilityCount"), summary.optInt("projectCount"))) }
                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
        }
    }

    private fun chooseReportStudent() {
        withCurrentStudent { showReports(it) }
    }

    private fun showReports(student: StudentRecord) {
        lifecycleScope.launch {
            val reports = withContext(Dispatchers.IO) {
                val service = GrowthModelService(this@MainActivity)
                GrowthModelService.REPORTS.mapNotNull { definition ->
                    runCatching { service.readPublishedReport(student.id, definition.id) }.getOrNull()
                        ?.takeIf(EducationPublicationPolicy::hasMeaningfulBody)?.let { definition to it }
                }
            }
            showReportsDialog(student, reports)
        }
    }

    private fun showReportsDialog(student: StudentRecord, reports: List<Pair<LearningReportDefinition, String>>) {
        if (reports.isEmpty()) {
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无学情报告"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前只有空白模板。确认成长证据后，可以直接生成并发布四份正式报告。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端报告")) { _, _ -> showCloudReportActions(student) }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("生成并发布")) { _, _ -> generateAndPublishReports(student) }
                .show()
            return
        }
        val labels = reports.map { (definition, source) ->
            val formal = runCatching { EducationPublicationPolicy.validatePublishedReport(student.id, definition.title, source) }.isSuccess
            TerminalUiLocale.f("{0} · {1}" , TerminalUiLocale.t(definition.title), if (formal) TerminalUiLocale.t("正式报告") else TerminalUiLocale.t("已有内容，仅供查看"))
        }.toTypedArray()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 选择报告（{1} 份）", student.name, reports.size)).setItems(labels) { _, index ->
            val definition = reports[index].first
            startActivity(Intent(this, MarkdownBrowserActivity::class.java)
                .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_REPORT)
                .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
                .putExtra(MarkdownBrowserActivity.EXTRA_REPORT_ID, definition.id)
                .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, TerminalUiLocale.t(definition.title)))
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端报告")) { _, _ -> showCloudReportActions(student) }.show()
    }

    private fun openArchiveCategory(student: StudentRecord, category: String) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_ARCHIVE)
            .putExtra(MarkdownBrowserActivity.EXTRA_ARCHIVE_CATEGORY, category)
            .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, "${student.name} · $category"))
    }

    private fun openLatestGrowthProfile(student: StudentRecord) {
        startActivity(Intent(this, MarkdownBrowserActivity::class.java)
            .putExtra(MarkdownBrowserActivity.EXTRA_MODE, MarkdownBrowserActivity.MODE_GROWTH_PROFILE)
            .putExtra(MarkdownBrowserActivity.EXTRA_STUDENT_ID, student.id)
            .putExtra(MarkdownBrowserActivity.EXTRA_TITLE, TerminalUiLocale.f("{0} · 能力画像" , student.name)))
    }

    private fun showCloudReportActions(student: StudentRecord) {
        val sync = CloudReportSync(this)
        val status = sync.status(student.id)
        val legacyService = !sync.usesOfficialService()
        val actions = if (legacyService) arrayOf(TerminalUiLocale.t("测试阿里云连接"), TerminalUiLocale.t("打开阿里云云端文档"), TerminalUiLocale.t("切换到阿里云正式服务"))
            else if (!status.configured) arrayOf(TerminalUiLocale.t("测试阿里云连接"), TerminalUiLocale.t("打开阿里云云端文档"), TerminalUiLocale.t("开通当前学生自动上传"))
            else if (status.enabled) arrayOf(TerminalUiLocale.t("同步范围、回执与成果收件箱"), TerminalUiLocale.t("查看同步状态"), TerminalUiLocale.t("测试阿里云连接"), TerminalUiLocale.t("打开阿里云云端文档"), TerminalUiLocale.t("关闭自动上传"), TerminalUiLocale.t("Windows主机下载许可"), TerminalUiLocale.t("重新开通来源许可"))
            else arrayOf(TerminalUiLocale.t("同步范围、回执与成果收件箱"), TerminalUiLocale.t("查看同步状态"), TerminalUiLocale.t("测试阿里云连接"), TerminalUiLocale.t("打开阿里云云端文档"), TerminalUiLocale.t("重新开启自动上传"), TerminalUiLocale.t("重新开通来源许可"))
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 云端文档", student.name))
            .setItems(actions.map { com.qxmatrix.terminallearning.TerminalUiLocale.t(it) }.toTypedArray()) { _, which ->
                when (actions[which]) {
                    "测试阿里云连接" -> Thread {
                        val result = runCatching { sync.checkOfficialConnection() }
                        runOnUiThread { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端连接"), result.getOrElse { com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("网络不可用") }) }
                    }.start()
                    "打开阿里云云端文档" -> startActivity(Intent(Intent.ACTION_VIEW,
                        android.net.Uri.parse(sync.officialServiceAddress().trimEnd('/') + "/")))
                    "切换到阿里云正式服务" -> confirmOfficialCloudSwitch(sync)
                    "开通当前学生自动上传", "重新开通来源许可" -> showCloudEnrollmentDialog(student)
                    "同步范围、回执与成果收件箱" -> startActivity(Intent(this, CloudSyncActivity::class.java).putExtra(CloudSyncActivity.EXTRA_STUDENT_ID, student.id))
                    "关闭自动上传" -> { sync.setUpload(student.id, false); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已关闭自动上传"), TerminalUiLocale.t("本机待上传任务已停止；云端上传开关将在联网后同步关闭，不删除已有报告。")) }
                    "重新开启自动上传" -> { sync.setUpload(student.id, true); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已重新开启"), TerminalUiLocale.t("当前有效的正式报告将在联网后补传，后续更新继续自动上传。")) }
                    "Windows主机下载许可" -> showCloudPairingApprovalDialog(student)
                    else -> showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端同步状态"), TerminalUiLocale.f("服务：{0}\n自动上传：{1}\n云端开关待同步：{2}\n最近同步：{3}\n{4}" , sync.serviceAddress(), if (status.enabled) TerminalUiLocale.t("开启") else TerminalUiLocale.t("关闭"), status.pendingServerState.ifBlank { TerminalUiLocale.t("无") }, if (status.lastSyncAt > 0) java.text.DateFormat.getDateTimeInstance().format(java.util.Date(status.lastSyncAt)) else TerminalUiLocale.t("尚未完成"), TerminalUiLocale.systemMessage(status.lastError).ifBlank { TerminalUiLocale.t("无失败记录") }))
                }
            }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun confirmOfficialCloudSwitch(sync: CloudReportSync) {
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("切换到阿里云正式服务"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("将停止并清除本机保存的旧试点云端许可，然后固定使用：\n{0}\n\n本机报告不会删除；旧服务上的数据和许可也不会被远程删除。有效的 Android 单机版产品授权可免开通码建立云端身份，上传前仍需选择范围并确认授权。", sync.officialServiceAddress()))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认切换")) { _, _ ->
                val count = sync.switchToOfficialService()
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已切换到阿里云正式服务"), TerminalUiLocale.f("已停止 {0} 名学生的旧云端任务。本机报告保持不变；可使用当前产品授权免码重新建立云端身份。" , count))
            }.show()
    }

    private fun showCloudEnrollmentDialog(student: StudentRecord, onSuccess: (() -> Unit)? = null) {
        val sync = CloudReportSync(this)
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("开通 {0} 的云端身份", student.name))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("使用当前 Android 单机版产品授权免开通码建立云端学生身份。此步骤不会上传资料；完成后仍需明确选择字段、资料类别和用途。\n\n服务：{0}", sync.officialServiceAddress()))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("使用旧开通码")) { _, _ -> showLegacyCloudEnrollmentDialog(student, onSuccess) }
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("免码开通")) { _, _ -> runCloudEnrollment(student, onSuccess) }.show()
    }

    private fun showLegacyCloudEnrollmentDialog(student: StudentRecord, onSuccess: (() -> Unit)?) {
        val code = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生的一次性开通码"); setPadding(dp(20), dp(10), dp(20), dp(10)) }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("兼容旧开通码")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("旧开通码仅用于历史部署兼容；开通后仍需确认上传范围。"))
            .setView(code).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("开通")) { _, _ ->
                val value = code.text.toString().trim()
                Thread {
                    val result = runCatching { CloudReportSync(this).enrollOfficial(student.id, value) }
                    runOnUiThread { result.onSuccess { completeCloudEnrollment(student, onSuccess) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("开通失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请检查阿里云服务和开通码")) } }
                }.start()
            }.show()
    }

    private fun runCloudEnrollment(student: StudentRecord, onSuccess: (() -> Unit)?) {
        Thread {
            val result = runCatching { CloudReportSync(this).autoEnrollOfficial(student.id) }
            runOnUiThread { result.onSuccess { completeCloudEnrollment(student, onSuccess) }
                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("免码开通失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请检查产品授权和阿里云服务")) } }
        }.start()
    }

    private fun completeCloudEnrollment(student: StudentRecord, onSuccess: (() -> Unit)?) {
        if (onSuccess != null) onSuccess.invoke() else {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端身份已建立"), TerminalUiLocale.t("尚未上传资料。请在下一页选择上传范围和用途。"))
            startActivity(Intent(this, CloudSyncActivity::class.java).putExtra(CloudSyncActivity.EXTRA_STUDENT_ID, student.id))
        }
    }

    private fun addExpertConsultationCard(sourcePage: String, reportType: String = "", reportRevision: String = "") {
        val compactLandscape = resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val card = LinearLayout(this).apply {
            orientation = if (compactLandscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            gravity = if (compactLandscape) Gravity.CENTER_VERTICAL else Gravity.NO_GRAVITY
            setPadding(dp(22), if (compactLandscape) dp(10) else dp(18), dp(22), if (compactLandscape) dp(10) else dp(18))
            contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.t("真人专家解读咨询入口")
            YouthUi.applyExpertCard(this, palette)
        }
        val copy = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        copy.addView(TextView(this).apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.t("▣　真人专家")
            textSize = if (compactLandscape) 13f else 15f
            setTextColor(Color.rgb(128, 76, 0))
        }, matchWrap())
        copy.addView(TextView(this).apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.t("请求真人专家解读咨询")
            textSize = if (compactLandscape) 18f else 23f
            setTextColor(Color.rgb(25, 50, 74))
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
            setPadding(0, if (compactLandscape) dp(3) else dp(7), 0, if (compactLandscape) dp(2) else dp(5))
        }, matchWrap())
        copy.addView(TextView(this).apply {
            text = com.qxmatrix.terminallearning.TerminalUiLocale.t("用户授权后，平台将派遣专家一对一解读咨询。请先核对上传范围；点击本身不会上传或改变授权。")
            textSize = if (compactLandscape) 13f else 15f
            setTextColor(Color.rgb(55, 65, 81))
            if (compactLandscape) maxLines = 2
        }, matchWrap())
        val action = themedButton(TerminalUiLocale.t("授权上传学情资料　→"), YouthButtonRole.PRIMARY) {
            openExpertAuthorization(sourcePage, reportType, reportRevision)
        }.apply {
            if (compactLandscape) {
                textSize = 15f
                minHeight = dp(52)
                setPadding(dp(14), dp(8), dp(14), dp(8))
            }
        }
        if (compactLandscape) {
            card.addView(copy, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            card.addView(action, LinearLayout.LayoutParams(dp(300), ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(18) })
        } else {
            card.addView(copy, matchWrap())
            card.addView(action, matchWrap().apply { topMargin = dp(10) })
        }
        sectionContent.addView(card, matchWrap().apply { topMargin = dp(10); bottomMargin = dp(6) })
    }

    private fun openExpertAuthorization(sourcePage: String, reportType: String = "", reportRevision: String = "") {
        withCurrentStudent { student ->
            val sync = CloudReportSync(this)
            if (!sync.usesOfficialService()) {
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("先切换到阿里云正式服务"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("专家解读资料必须按当前学生和授权范围发送。请先在云端文档设置中切换正式服务；本次点击不会上传资料或创建咨询单。"))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开云端设置")) { _, _ -> showCloudReportActions(student) }
                    .show()
                return@withCurrentStudent
            }
            val status = sync.status(student.id)
            if (!status.configured) {
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("开通 {0} 的云端授权", student.name))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一步使用当前产品授权免码建立云端学生身份。只有随后明确选择资料范围并确认授权才会启用上传；本次点击不会上传资料或创建咨询单。"))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("免码开通")) { _, _ ->
                        showCloudEnrollmentDialog(student) { launchExpertAuthorization(student, sourcePage, reportType, reportRevision) }
                    }.show()
                return@withCurrentStudent
            }
            launchExpertAuthorization(student, sourcePage, reportType, reportRevision)
        }
    }

    private fun launchExpertAuthorization(student: StudentRecord, sourcePage: String, reportType: String, reportRevision: String) {
        if (sourcePage == "android_report" && reportRevision.isBlank()) {
            Thread {
                val revision = runCatching { GrowthModelService(this).activeReportPublicationId(student.id) }
                    .fold({ it ?: TerminalUiLocale.t("暂无可校验的正式版本") }, { TerminalUiLocale.t("版本读取或校验失败") })
                runOnUiThread {
                    if (!isFinishing && !isDestroyed &&
                        getSharedPreferences(UI_CONTEXT_PREFS, MODE_PRIVATE).getString(KEY_CURRENT_STUDENT_ID, "") == student.id) {
                        startExpertAuthorization(student, sourcePage, reportType, revision)
                    }
                }
            }.start()
            return
        }
        startExpertAuthorization(student, sourcePage, reportType, reportRevision)
    }

    private fun startExpertAuthorization(student: StudentRecord, sourcePage: String, reportType: String, reportRevision: String) {
        startActivity(Intent(this, CloudSyncActivity::class.java)
            .putExtra(CloudSyncActivity.EXTRA_STUDENT_ID, student.id)
            .putExtra(CloudSyncActivity.EXTRA_EXPERT_INTENT, true)
            .putExtra(CloudSyncActivity.EXTRA_SOURCE_PAGE, sourcePage)
            .putExtra(CloudSyncActivity.EXTRA_REPORT_TYPE, reportType)
            .putExtra(CloudSyncActivity.EXTRA_REPORT_REVISION, reportRevision)
            .putStringArrayListExtra(CloudSyncActivity.EXTRA_SUGGESTED_CATEGORIES,
                if (sourcePage == "android_project") arrayListOf("topic_suggestion", "competition_recommendation") else arrayListOf("learning_report")))
    }

    private fun showCloudPairingApprovalDialog(student: StudentRecord) {
        val code = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("接收 Windows 出示的 8 位配对码") }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("为 Windows 开通 {0} 的下载许可", student.name))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认后，这台 Windows 可持续下载该学生后续的云端报告和许可文档；无需每次下载重新开通。"))
            .setView(code).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认开通")) { _, _ ->
                val value = code.text.toString().trim()
                Thread {
                    val result = runCatching { CloudReportSync(this).approvePairing(student.id, value) }
                    runOnUiThread { result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("下载许可已开通"), TerminalUiLocale.t("接收 Windows 刷新许可列表后即可查看该学生云端文档。")) }
                        .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("开通失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请检查配对码")) } }
                }.start()
            }.show()
    }

    private fun chooseStudentForReportPublication() {
        withCurrentStudent { student -> confirmReportGeneration(student) }
    }

    private fun showReportScheduleDialog(student: StudentRecord) {
        val store = ReportScheduleStore(this); store.ensureDefaults(student.id)
        val schedules = store.list(student.id)
        val digest = AutoDigestSettingsStore(this)
        val digestReady = digest.load().let { it.enabled && AutomationMode.from(it.automationMode) == AutomationMode.FULL }
        val modeLabel = { value: String -> when (value) { "auto" -> TerminalUiLocale.t("自动生成"); "off" -> TerminalUiLocale.t("关闭"); else -> TerminalUiLocale.t("仅提醒") } }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 周期报告", student.name))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("周期设置决定报告频率；自动生成与“自动消化资料”共用全局开关、自动化模式、网络和充电条件。当前资料自动化设置：{0}\n\n只有开启自动消化并选择“完整自动”时，周期报告的自动生成才会执行；未知结果不会立即重试。", digest.displaySummary()))
            .setItems(schedules.map { schedule ->
                val paused = schedule.mode == "auto" && !digestReady
                TerminalUiLocale.f("{0} · {1}{2}{3}" , ReportScheduleStore.label(schedule.cadence), modeLabel(schedule.mode), if (paused) TerminalUiLocale.t("（受自动消化设置暂停）") else "", if (schedule.lastMessage.isBlank()) "" else "\n${schedule.lastMessage}")
            }.toTypedArray()) { _, which ->
                val schedule = schedules[which]
                val modes = buildList {
                    add("reminder" to TerminalUiLocale.t("仅提醒（默认）")); add("auto" to TerminalUiLocale.t("满足网络和电量条件时自动生成")); add("off" to TerminalUiLocale.t("关闭"))
                    if (store.autoOutcomeUnknown(student.id, schedule.cadence)) add("ack" to TerminalUiLocale.t("已核对上次未知结果，恢复后续自动生成"))
                }
                AlertDialog.Builder(this).setTitle(ReportScheduleStore.label(schedule.cadence))
                    .setSingleChoiceItems(modes.map { it.second }.toTypedArray(), modes.indexOfFirst { it.first == schedule.mode }) { dialog, index ->
                        val selectedMode = modes[index].first; dialog.dismiss()
                        if (selectedMode == "ack") {
                            val note = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("填写已核对的报告历史、任务回执或模型账单依据"); minLines = 3 }
                            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("核对未知结果")).setView(note).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认已核对")) { _, _ ->
                                runCatching { store.acknowledgeUnknown(student.id, schedule.cadence, note.text.toString()) }
                                    .onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已恢复后续调度"), TerminalUiLocale.t("本次没有立即调用模型；到下一个周期且满足条件后才会运行。")) }
                                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未恢复"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("请补充核对依据")) }
                            }.show()
                        } else {
                            store.set(student.id, schedule.cadence, selectedMode)
                            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("周期设置已更新"), "${ReportScheduleStore.label(schedule.cadence)}：${modes[index].second}")
                        }
                    }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
            }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun chooseReportForPublication(student: StudentRecord) {
        val service = GrowthModelService(this)
        val reports = GrowthModelService.REPORTS.map { definition ->
            definition to runCatching { service.readPublishedReport(student.id, definition.id) }
        }
        val definitions = reports.filter { (definition, source) ->
            source.mapCatching { EducationPublicationPolicy.validatePublishedReport(student.id, definition.title, it) }.isSuccess
        }.map { it.first }
        if (definitions.isEmpty()) {
            val existing = reports.filter { (_, source) -> source.getOrNull()?.let(EducationPublicationPolicy::hasMeaningfulBody) == true }
            if (existing.isNotEmpty()) {
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("找到已有报告，未自动覆盖"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("已找到 {0} 份包含正文的学情报告，但其发布状态或学生归属未通过输出校验。为保护原报告，本入口不会重新生成或覆盖。请先查看已有报告，确认状态后再处理。", existing.size))
                    .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看已有报告")) { _, _ -> showReports(student) }
                    .show()
                return
            }
            AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无可输出的正式报告"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生还没有包含有效内容的正式报告。可以现在依据已确认的成长证据，一键生成并发布四份报告。"))
                .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("生成并发布")) { _, _ -> generateAndPublishReports(student, openPublicationAfter = true) }
                .show()
            return
        }
        // AlertDialog's message and item list share the same content panel on some Android builds.
        // Keeping the count in the title ensures the selectable report rows are actually rendered.
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 选择报告（{1} 份）", student.name, definitions.size))
            .setItems(definitions.map { TerminalUiLocale.t(it.title) }.toTypedArray()) { _, index ->
                val definition = definitions[index]
                val result = runCatching {
                    val source = GrowthModelService(this).readPublishedReport(student.id, definition.id)
                    EducationPublicationPolicy.validatePublishedReport(student.id, definition.title, source)
                }
                result.onSuccess {
                    startActivity(Intent(this, EducationPublicationActivity::class.java)
                        .putExtra(EducationPublicationActivity.EXTRA_STUDENT_ID, student.id)
                        .putExtra(EducationPublicationActivity.EXTRA_REPORT_ID, definition.id))
                }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("该报告暂不能输出"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("报告尚未正式发布")) }
            }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun confirmReportGeneration(student: StudentRecord) {
        val service = GrowthModelService(this)
        val existing = GrowthModelService.REPORTS.count { definition ->
            runCatching { service.readPublishedReport(student.id, definition.id) }
                .getOrNull()?.let(EducationPublicationPolicy::hasMeaningfulBody) == true
        }
        if (existing == 0) {
            generateAndPublishReports(student)
            return
        }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("更新已有学情报告？"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("当前学生已有 {0} 份包含正文的报告。继续会依据最新的已确认成长证据更新四份正式报告；只有在你明确确认后才会写入。", existing))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认更新并发布")) { _, _ -> generateAndPublishReports(student) }
            .show()
    }

    private fun showObservationReview(student: StudentRecord) {
        val service = GrowthModelService(this)
        val candidates = runCatching { service.candidates(student.id).filter { it.optString("status") == "watching" } }
            .getOrElse { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("观察证据不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原数据保持不变")); return }
        if (candidates.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无观察证据"), TerminalUiLocale.t("当前没有可供核对的观察记录。")); return }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("核对 {0} 的观察证据", student.name))
            .setItems(candidates.map { it.optString("title").ifBlank { TerminalUiLocale.t("未命名观察") } }.toTypedArray()) { _, index ->
                val item = candidates[index]
                AlertDialog.Builder(this).setTitle(item.optString("title").ifBlank { TerminalUiLocale.t("观察证据") })
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("请核对观察与原始资料摘录是否一致；确认表示采用该条记录，不代表已证明长期能力或掌握程度。\n\n{0}\n\n来源：{1}", item.optString("content"), item.optString("sourceUri")))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("继续观察"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认采用")) { _, _ ->
                        if (selectedStudent()?.id != student.id) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已切换"), TerminalUiLocale.t("请回到当前学生重新核对。")); return@setPositiveButton }
                        Thread {
                            val result = runCatching { service.confirmObservation(student.id, item.getString("id")) }
                            runOnUiThread { result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已确认"), TerminalUiLocale.t("已核对来源并登记，系统将按当前自动化设置更新报告。")) }
                                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未确认"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原资料和证据保持不变")) } }
                        }.start()
                    }.show()
            }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun showGrowthAttention(student: StudentRecord) {
        val service = GrowthModelService(this)
        val candidates = runCatching { service.attentionCandidates(student.id) }
            .getOrElse { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("异常清单不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原数据保持不变")); return }
        if (candidates.isEmpty()) {
            showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有归属冲突"), TerminalUiLocale.t("成长证据已自动采用或进入继续观察。"))
            return
        }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("归属待确认的成长证据")).setItems(candidates.map { item ->
            TerminalUiLocale.f("{0} · 学生或项目归属冲突" , item.optString("title"))
        }.toTypedArray()) { _, index ->
            val item = candidates[index]
            AlertDialog.Builder(this).setTitle(item.optString("title"))
                .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("归属问题：学生或项目归属冲突\n当前来源：{0}\n\n{1}", item.optString("sourceUri").ifBlank { com.qxmatrix.terminallearning.TerminalUiLocale.t("未关联资料") }, item.optString("content")))
                .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("排除候选")) { _, _ -> runCatching { service.excludeCandidate(student.id, item.getString("id")) }
                    .onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("已排除"), TerminalUiLocale.t("候选仍保留在历史记录中，不会进入有效成长模型。")) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("未排除"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("原记录保持不变")) } }
                .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("关联当前学生资料")) { _, _ -> chooseGrowthCandidateSource(student, item) }
                .show()
        }.setNegativeButton(TerminalUiLocale.dialogClose(), null).show()
    }

    private fun chooseGrowthCandidateSource(student: StudentRecord, item: org.json.JSONObject) {
        val materials = FileAssetService(this).materials(student.id)
        if (materials.isEmpty()) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可选原始资料"), TerminalUiLocale.t("请先在“资料收集与处理”导入、拍照或采集原始资料。")); return }
        val labels = materials.map(::growthSourceLabel).toTypedArray()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择支撑这条证据的原始资料")).setItems(labels) { _, index ->
            val material = materials[index]
            runCatching {
                GrowthModelService(this).attachCandidateSource(student.id, item.getString("id"), material.getString("id"), material.optString("fileName"))
            }.onSuccess { updated ->
                val decision = updated.optString("status")
                showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("来源已补充"), when (decision) {
                    "confirmed" -> TerminalUiLocale.t("风险规则复核后已自动进入成长模型。")
                    "watching" -> TerminalUiLocale.t("风险规则复核后已进入继续观察。")
                    else -> TerminalUiLocale.t("归属仍不明确，候选暂不进入成长模型。")
                })
            }
                .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("补充来源失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) }
        }.setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show()
    }

    private fun growthSourceLabel(material: org.json.JSONObject): String {
        val source = material.optString("sourceName").ifBlank { material.optString("sourceType") }
        return TerminalUiLocale.f("{0} · {1}" , material.optString("fileName"), source.ifBlank { TerminalUiLocale.t("原始资料") })
    }

    private fun generateAndPublishReports(student: StudentRecord, openPublicationAfter: Boolean = false) {
        val progress = showProgress(TerminalUiLocale.t("正在生成并发布报告"), TerminalUiLocale.t("正在读取已确认成长证据；Agent 异常时会自动使用保守内容。"))
        Thread {
            // The automatic digest pipeline serializes writes for a student.  Starting a
            // second report job while a model-backed digest owns that lane only leaves the
            // user looking at an indefinite spinner and can duplicate billable work.  Do a
            // read-only queue check first; Full automation will enqueue reports after the
            // active material batch completes.
            val active = TaskRepository(this).list().firstOrNull { task ->
                task.optString("kind").startsWith("automation_") &&
                    task.optString("status") in setOf("running", "waiting_result", "reviewing") &&
                    task.optJSONObject("input")?.optString("studentId") == student.id
            }
            if (active != null) {
                val action = runCatching { AutomationAction.from(active.getJSONObject("input").getString("actionType")).label }
                    .getOrDefault("资料自动处理")
                runOnUiThread {
                    progress.dismiss()
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料正在自动整理"), TerminalUiLocale.f("当前正在执行“{0}”。为避免重复处理或重复模型调用，本次报告不会另起并发任务。\n\n该批资料完成后，完整自动模式会继续更新学情报告；也可以稍后在“报告历史”查看新版本。" , action))
                }
                return@Thread
            }
            // Existing folders do not contain this device's private material index. Rebuild that
            // index in place before deciding whether report evidence is available.
            val adoptedRecovery = runCatching {
                if (student.knowledgeBaseMode == "adopted") FileAssetService(this).reconcileAdoptedRawMaterials(student.id) else null
            }.getOrNull()
            val result = runCatching { GrowthModelService(this).generateAndPublishReports(student.id) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { generated ->
                    val warnings = generated.optJSONArray("warnings")
                    val detail = buildString {
                        append(TerminalUiLocale.systemMessage(generated.optString("message", "四份正式报告已生成并发布。")))
                        if (warnings != null && warnings.length() > 0) append(TerminalUiLocale.f("\n\n自动保守处理 {0} 项模型漏项或无依据内容。" , warnings.length()))
                    }
                    AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("报告已生成并发布")).setMessage(detail)
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("完成"), null)
                        .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看报告")) { _, _ -> showReports(student) }
                        .setPositiveButton(if (openPublicationAfter) TerminalUiLocale.t("继续导出打印") else TerminalUiLocale.t("导出打印")) { _, _ -> chooseReportForPublication(student) }
                        .show()
                }.onFailure { error ->
                    val detail = com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(error.message) ?: TerminalUiLocale.t("未知错误")
                    if (detail.contains("没有已确认的成长证据")) {
                        val recovered = adoptedRecovery?.optInt("registered") ?: 0
                        val recoveryMessage = when {
                            recovered > 0 -> TerminalUiLocale.f("已从接管目录原位登记 {0} 份尚未索引的原件，并已加入自动整理队列；原件没有移动或覆盖。整理完成后，低风险且来源可核验的观察会自动进入成长模型。\n\n" , recovered)
                            adoptedRecovery != null -> TerminalUiLocale.t("已核对接管目录中的原件索引，未发现可安全新增的资料记录。\n\n")
                            else -> ""
                        }
                        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("接管资料尚未形成报告依据"))
                            .setMessage(recoveryMessage + TerminalUiLocale.t("正式学情报告只读取当前学生已确认、来源可核验的成长证据。接管目录中的文件数量不会自动作为学习结论；更换手机后，旧设备应用内的资料索引和证据审核台账也不会随普通文件夹接管。\n\n请在“收集整理”查看自动整理进度；未核验的旧档案不会被自动改写或发布。"))
                            .setNegativeButton(TerminalUiLocale.dialogClose(), null)
                            .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("去资料整理")) { _, _ -> renderSection(AppSection.MATERIALS) }
                            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("核对观察证据")) { _, _ -> showObservationReview(student) }
                            .show()
                    } else showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("报告生成失败"), detail)
                }
            }
        }.start()
    }

    private fun startPlatformCourseImport() {
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE); type = "application/octet-stream"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/octet-stream", "application/x-zip-compressed"))
        }, REQUEST_PLATFORM_COURSE_PACKAGE)
    }

    private fun importPlatformCoursePackage(uri: Uri) {
        val progress = showProgress(TerminalUiLocale.t("正在校验课程包"), TerminalUiLocale.t("只会接受 Windows 平台发布合同中的 course-package v3 和 platform_standard 课程。"))
        Thread {
            val result = runCatching { courseCatalogService.importPlatformPackage(uri) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程目录已更新"), TerminalUiLocale.f("版本 {0}，共 {1} 门平台课程。最后可用目录已安全保留。" , it.getString("catalogVersion"), it.getInt("courseCount"))) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程包未采用"), TerminalUiLocale.f("{0}\n\n原有最后可用课程目录未被替换。" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("校验失败"))) }
            }
        }.start()
    }

    private fun chooseStudentForCourses() {
        withCurrentStudent(TerminalUiLocale.t("请先建立学生档案。课程学习与采集必须绑定一个明确学生。")) { student ->
            val courses = runCatching { courseCatalogService.effectiveCourses(student.id) }.getOrElse { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程目录不可用"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")); return@withCurrentStudent }
            if (courses.isEmpty()) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可学习课程"), TerminalUiLocale.t("请先联网同步云端课程；持续离线时可导入平台签名的 .edu-coursepkg，或从 Windows 主机导入 U 盘迁移目录。"))
            else showPlatformCourses(student, courses)
        }
    }

    private fun showPlatformCourses(student: StudentRecord, courses: List<PlatformCourse>) {
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), dp(8), dp(12), dp(16)) }
        courses.forEach { course ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(12), dp(12), dp(12), dp(12)); setBackgroundColor(palette.card)
                isClickable = true; isFocusable = true; setOnClickListener { showCourseActions(student, course) }
            }
            val coverBox = FrameLayout(this).apply { setBackgroundColor(palette.accentSoft) }
            val cover = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; contentDescription = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} 课程图片", course.name) }
            val bitmap = runCatching { courseCatalogService.coverBytes(course).let { BitmapFactory.decodeByteArray(it, 0, it.size) } }.getOrNull()
            if (bitmap != null) cover.setImageBitmap(bitmap)
            coverBox.addView(cover, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            if (bitmap == null) coverBox.addView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("封面未载入\n请重新导入课程包"); gravity = Gravity.CENTER; setTextColor(palette.muted); textSize = 13f }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            card.addView(coverBox, LinearLayout.LayoutParams(dp(88), dp(76)))
            val details = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), 0, 0, 0) }
            details.addView(TextView(this).apply { text = course.name; textSize = 19f; setTextColor(palette.heading) }, matchWrap())
            details.addView(TextView(this).apply { text = course.summary; textSize = 14f; setTextColor(palette.text); maxLines = 4; setPadding(0, dp(5), 0, dp(5)) }, matchWrap())
            details.addView(TextView(this).apply { text = com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · {1} · 点击查看学习选项", if (course.type == "tenant_custom") com.qxmatrix.terminallearning.TerminalUiLocale.t("机构课程") else com.qxmatrix.terminallearning.TerminalUiLocale.t("平台课程"), course.provider); textSize = 13f; setTextColor(palette.muted) }, matchWrap())
            card.addView(details, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            list.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 0, 0, dp(12)) })
        }
        val scroll = ScrollView(this).apply { addView(list) }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0} · 课程（{1}）", student.name, courses.size)).setView(scroll).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).show()
    }

    private fun showCourseActions(student: StudentRecord, course: PlatformCourse) {
        AlertDialog.Builder(this).setTitle(course.name).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.f("{0}\n\n提供方：{1}\n课程学习页不会获得文件、位置、摄像头或麦克风权限。", course.summary, course.provider))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅学习")) { _, _ -> openCourse(student, course, false) }
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习并启动采集")) { _, _ -> openCourse(student, course, true) }
            .show()
    }

    private fun openCourse(student: StudentRecord, course: PlatformCourse, autoStartCapture: Boolean) {
        startActivity(Intent(this, CourseLearningActivity::class.java)
            .putExtra(CourseLearningActivity.EXTRA_STUDENT_ID, student.id)
            .putExtra(CourseLearningActivity.EXTRA_COURSE_JSON, course.toJson().toString())
            .putExtra(CourseLearningActivity.EXTRA_AUTO_START_CAPTURE, autoStartCapture))
    }

    private fun refreshPublicCourses(showResult: Boolean) {
        if (publicCourseSyncRunning) {
            if (showResult) showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程正在同步"), TerminalUiLocale.t("当前同步完成后会自动保留最后可用目录。"))
            return
        }
        publicCourseSyncRunning = true
        val progress = if (showResult) showProgress(TerminalUiLocale.t("正在同步云端课程"), TerminalUiLocale.t("正在复核发布者签名、撤回清单和资源哈希；失败不会覆盖最后可用目录。")) else null
        Thread {
            val result = runCatching { PublicCourseSyncService(this).sync() }
            runOnUiThread {
                publicCourseSyncRunning = false
                progress?.dismiss()
                if (showResult) result.onSuccess {
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("云端课程已同步"), TerminalUiLocale.f("修订 {0} · {1} 门课程。撤回状态和离线租约已复核。" , it.getString("manifestRevision"), it.getInt("courseCount")))
                }.onFailure {
                    showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("本次同步未采用"), TerminalUiLocale.f("{0}\n\n原有最后可用课程目录未被替换。" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("网络或校验失败")))
                }
            }
        }.start()
    }

    private fun passwordFields(): Pair<LinearLayout, Pair<EditText, EditText>> {
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 12, 40, 0) }
        val first = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("至少 8 个字符"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        val second = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("再次输入密码"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        layout.addView(first, matchWrap()); layout.addView(second, matchWrap()); return layout to (first to second)
    }

    private fun promptBackupPassword() {
        val (layout, fields) = passwordFields()
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("设置迁移备份密码")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("密码不会写入备份、日志或设置。Agent API Key、Android Keystore 密钥和录屏授权不会进入备份。"))
            .setView(layout).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择保存位置")) { _, _ ->
                val first = fields.first.text.toString(); val second = fields.second.text.toString()
                if (first.length < 8 || first != second) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("密码不符合要求"), TerminalUiLocale.t("请使用至少 8 个字符，并确保两次输入一致。")) ; return@setPositiveButton }
                pendingBackupPassword?.fill('\u0000'); pendingBackupPassword = first.toCharArray()
                AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择独立保存位置"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("迁移包不能保存在正在备份的资料根目录内。请保存到下载目录、U 盘或其他独立位置。"))
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消")) { _, _ -> pendingBackupPassword?.fill('\u0000'); pendingBackupPassword = null }
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择位置")) { _, _ ->
                        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "application/zip"; putExtra(Intent.EXTRA_TITLE, "AI教育管家迁移包-${System.currentTimeMillis()}.edu-migration.zip") }, REQUEST_BACKUP_DESTINATION)
                    }.show()
            }.show()
    }

    private fun exportBackup(uri: Uri) {
        val password = pendingBackupPassword ?: return; pendingBackupPassword = null
        val progress = showProgress(TerminalUiLocale.t("备份正在进行"), TerminalUiLocale.t("正在加密并逐文件校验，请保持应用前台，完成前不要修改资料目录。"))
        Thread {
            val result = runCatching { BackupRestoreService(this).exportPackage(uri, password) }
            runOnUiThread { progress.dismiss(); result.onSuccess { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("备份完成"), TerminalUiLocale.f("迁移 ID：{0}\n文件：{1} 个\n原始容量：{2} 字节" , it.getString("migrationId"), it.getInt("fileCount"), it.getLong("totalBytes"))) }.onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("备份失败"), com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误")) } }
        }.start()
    }

    private fun startRestorePackagePicker() {
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "application/zip"; putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/octet-stream")) }, REQUEST_RESTORE_PACKAGE)
    }

    private fun promptRestorePassword(packageUri: Uri) {
        val field = EditText(this).apply { hint = com.qxmatrix.terminallearning.TerminalUiLocale.t("备份密码"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("输入迁移备份密码")).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一步必须选择一个空目录。全部载荷、密码和哈希在写入目标目录前完成验证。"))
            .setView(field).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择空目录")) { _, _ ->
                val value = field.text.toString(); if (value.length < 8) { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("密码不符合要求"), TerminalUiLocale.t("备份密码至少为 8 个字符。")) ; return@setPositiveButton }
                clearRestoreSecrets(); pendingRestorePackage = packageUri; pendingRestorePassword = value.toCharArray(); startTreePicker(REQUEST_RESTORE_ROOT)
            }.show()
    }

    private fun restoreBackup(targetRoot: Uri) {
        val packageUri = pendingRestorePackage ?: return; val password = pendingRestorePassword ?: return
        pendingRestorePackage = null; pendingRestorePassword = null
        val progress = showProgress(TerminalUiLocale.t("正在验证并恢复"), TerminalUiLocale.t("只接受空目标目录；旧设备 URI 将重映射，Agent 密钥需要恢复后重新配置。"))
        Thread {
            val result = runCatching { BackupRestoreService(this).restorePackage(packageUri, targetRoot, password) }
            runOnUiThread {
                progress.dismiss()
                result.onSuccess { rootGrant.setDefaultRoot(targetRoot); updateRootStatus(); refreshStudents(); refreshProjects(); updateAgentStatus(); showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复完成"), TerminalUiLocale.f("迁移 ID：{0}\n已恢复 {1} 个文件。请重新配置 Agent API Key。" , it.getString("migrationId"), it.getInt("fileCount"))) }
                    .onFailure { showMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复失败"), TerminalUiLocale.f("{0}\n目标目录未作为默认资料根目录启用。" , com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message) ?: TerminalUiLocale.t("未知错误"))) }
            }
        }.start()
    }

    private fun clearRestoreSecrets() { pendingRestorePassword?.fill('\u0000'); pendingRestorePassword = null; pendingRestorePackage = null }

    private fun showMessage(title: String, message: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("知道了"), null).show()
    }

    private fun showProgress(title: String, message: String): AlertDialog =
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setCancelable(false).create().also { it.show() }

    private fun matchWrap() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

    private data class StudentInput(val name: String, val grade: String, val school: String, val goal: String)
    private data class ProjectInput(val name: String, val type: String, val description: String, val objective: String, val studentIds: List<String>)
    private data class PhotoImportTarget(val type: String, val id: String, val studentId: String, val label: String)
    private data class MaterialQueueItem(val student: StudentRecord, val material: JSONObject)
    private data class YouthAction(
        val icon: String,
        val title: String,
        val detail: String,
        val badge: String = "",
        val tone: Int = -1,
        val spanColumns: Int = 1,
        val action: () -> Unit,
    )
    companion object {
        const val STATE_SECTION = "active_section"
        const val STATE_MATERIAL_FILTER = "material_filter"
        const val STATE_MATERIAL_TAB = "material_tab"
        const val STATE_MATERIAL_ADVANCED = "material_advanced"
        const val STATE_SCROLL_Y = "section_scroll_y"
        const val STATE_PENDING_IMPORT_STUDENT = "pending_import_student"
        const val STATE_PENDING_CAMERA_URI = "pending_camera_uri"
        const val STATE_PENDING_CAMERA_FILE = "pending_camera_file"
        const val EXTRA_OPEN_CONVERSATION_IMPORT = "open_conversation_import"
        const val EXTRA_OPEN_SECTION = "open_section"
        const val REQUEST_WORKSPACE_ROOT = 2101
        const val REQUEST_ADOPTED_ROOT = 2102
        const val REQUEST_IMPORT_FILES = 2103
        const val REQUEST_AUTO_DELIVERY_TREE = 2410
        const val REQUEST_CAMERA_IMPORT_PERMISSION = 2122
        const val REQUEST_CAPTURE_PHOTO = 2109
        const val REQUEST_ADOPTED_PROJECT_KNOWLEDGE = 2104
        const val REQUEST_PLATFORM_COURSE_PACKAGE = 2105
        const val REQUEST_BACKUP_DESTINATION = 2106
        const val REQUEST_RESTORE_PACKAGE = 2107
        const val REQUEST_RESTORE_ROOT = 2108
        const val REQUEST_CONVERSATION_FILE = 2110
        const val REQUEST_STUDENT_MIGRATION_ROOT = 2111
        const val REQUEST_INSTALL_UPDATE_PERMISSION = 2112
        const val REQUEST_LICENSE_QR_SCAN = 2113
        const val REQUEST_LICENSE_QR_IMAGE = 2114
        const val REQUEST_OFFLINE_MIGRATION_SOURCE = 2115
        const val REQUEST_OFFLINE_MIGRATION_TARGET = 2116
        const val REQUEST_DEVICE_MIGRATION_EXPORT_TARGET = 2117
        const val REQUEST_DEVICE_MIGRATION_SOURCE = 2118
        const val REQUEST_DEVICE_MIGRATION_TARGET = 2119
        const val REQUEST_DEVICE_MIGRATION_NOTIFICATION = 2120
        const val REQUEST_PROJECT_PACKAGE_SOURCE = 2121
        const val OFFLINE_MIGRATION_POLL_MS = 1_000L
        const val PUBLIC_COURSE_SYNC_INTERVAL_MS = 60_000L
        const val UI_CONTEXT_PREFS = "standalone_ui_context"
        const val KEY_CURRENT_STUDENT_ID = "current_student_id"
        const val KEY_CURRENT_PROJECT_ID = "current_project_id"
        const val MAX_VISIBLE_MATERIAL_GROUPS = 100
        const val MAX_BATCH_SELECTION = 200
        val OCR_EXTENSIONS = setOf("jpg", "jpeg", "png", "webp", "bmp", "pdf")
        val DIGEST_TEXT_EXTENSIONS = setOf("txt", "md", "csv", "json")
    }

    private enum class MaterialQueueFilter(val label: String) {
        ALL("全部"), ACTION_REQUIRED("处理中"), NEEDS_HELP("归属待确认");
        companion object { fun restore(raw: String?): MaterialQueueFilter = entries.firstOrNull { it.name == raw } ?: ALL }
    }

    private enum class MaterialWorkspaceTab(val label: String) {
        ADD("添加资料"), PROGRESS("处理进度"), RESULTS("整理结果");
        companion object { fun restore(raw: String?): MaterialWorkspaceTab = entries.firstOrNull { it.name == raw } ?: ADD }
    }

    private enum class MaterialBatchAction(val label: String) {
        LOCAL_OCR("批量本地 OCR"),
        OCR_AND_VISION("批量 OCR + 视觉理解"),
        DIGEST("批量消化"),
        RETRY("将失败项重新加入待处理"),
    }

}
