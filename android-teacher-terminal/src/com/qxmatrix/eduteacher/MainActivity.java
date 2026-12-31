package com.qxmatrix.eduteacher;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.SslErrorHandler;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.net.http.SslError;

import org.json.JSONArray;
import org.json.JSONObject;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.DecodeHintType;
import com.google.zxing.LuminanceSource;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;
import com.qxmatrix.markdown.MarkdownReadOnlyDialog;
import com.qxmatrix.projectmaterials.ProjectMaterialsDialog;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Hashtable;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.security.MessageDigest;

public class MainActivity extends Activity implements View.OnClickListener, AdapterView.OnItemSelectedListener {
    static final int HOST_DISCOVERY_PORT = 18778;
    static final String HOST_DISCOVERY_REQUEST_V1 = "AI_EDU_MANAGER_DISCOVER_V1";
    static final String HOST_DISCOVERY_REQUEST_V2 = "AI_EDU_MANAGER_DISCOVER";
    static final int PAIR_PROTOCOL_VERSION = 2;
    static final int REQUEST_PICK_MATERIAL = 8101;
    static final int REQUEST_PICK_IMAGE = 8102;
    static final int REQUEST_TAKE_PHOTO = 8103;
    static final int REQUEST_SCAN_PAIR = 8104;
    static final int REQUEST_CAPTURE_PAIR_QR = 8105;
    static final int REQUEST_SCREEN_CAPTURE = 8106;
    static final int REQUEST_NOTIFICATION_PERMISSION = 8107;
    static final int REQUEST_EXPORT_CONNECTION_BACKUP = 8108;
    static final int REQUEST_IMPORT_CONNECTION_BACKUP = 8109;
    static final int REQUEST_CAPTURE_STUDENT_QR = 8110;
    static final int REQUEST_AUTO_DELIVERY_FOLDER = 8111;
    static final int REQUEST_IMPORT_CONVERSATION_FILE = 8112;
    static final String VERSION_NAME = "0.1.10";
    static final int VERSION_CODE = 11;
    static final String CONNECTION_BACKUP_KIND = "ai-edu-manager-teacher-connection-backup";
    static final int CONNECTION_BACKUP_VERSION = 1;
    static final String UPDATE_MANIFEST_URL = "https://www.greatbg.com/download/edu-manager-version.json";
    static final String TAILSCALE_APK_URL = "https://www.greatbg.com/download/tailscalev1.88.1_nbwe_7273.com.apk";
    static final String USER_AGREEMENT_URL = "https://www.greatbg.com/download/agreement.html";
    static final String PRIVACY_POLICY_URL = "https://www.greatbg.com/download/privacy.html";
    static final String APK_PROVIDER_AUTHORITY = "com.qxmatrix.eduteacher.apkprovider";
    private static final String[] MATERIAL_MIME_TYPES = new String[] {
        "image/*",
        "application/pdf",
        "text/plain",
        "text/markdown",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-powerpoint",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    };

    private static final String PREFS = "edu_teacher_prefs";
    private static final String PREF_SERVER_URL = "server_url";
    private static final String PREF_API_TOKEN = "api_token";
    private static final String PREF_STUDENT_SESSION_TOKEN = "student_session_token";
    private static final String PREF_TERMINAL_MODE = "terminal_mode";
    private static final String PREF_REMOTE_URL = "remote_url";
    private static final String PREF_ENDPOINT_CANDIDATES = "endpoint_candidates";
    private static final String PREF_LAST_SUCCESSFUL_URL = "last_successful_url";
    private static final String PREF_CONNECTION_MODE = "connection_mode";
    private static final String PREF_LAYOUT_MODE = "layout_mode";
    private static final String PREF_SKIN = "skin";
    private static final String PREF_DEVICE_ID = "device_id";
    private static final String PREF_LAST_CONNECTED_AT = "last_connected_at";
    private static final String PREF_HOST_DEVICE_ID = "host_device_id";
    private static final String PREF_HOST_DATA_GENERATION = "host_data_generation";
    private static final String PREF_HOST_MACHINE_CODE = "host_machine_code";
    private static final String PREF_HOST_DISPLAY_NAME = "host_display_name";
    private static final String PREF_PENDING_CONVERSATION_TEXT = "pending_conversation_text";
    private static final String PREF_PENDING_CONVERSATION_DRAFT_ID = "pending_conversation_draft_id";
    private static final String PREF_CAPTURE_AUTO_DELIVERY_DEFAULT = "capture_auto_delivery_default";
    private static final int MAX_CONVERSATION_CHARS = 60000;
    private static final String CACHE_ARCHIVE_FILES_PREFIX = "archive_files_";
    private static final String CACHE_MARKDOWN_PREFIX = "markdown_";
    private static final String CACHE_MARKDOWN_TITLE_PREFIX = "markdown_title_";
    private static final String CACHE_TIME_PREFIX = "cache_time_";

    EditText serverInput;
    EditText tokenInput;
    EditText remoteInput;
    Spinner connectionModeSpinner;
    TextView statusText;
    TextView connectionSummaryText;
    TextView connectionHintText;
    TextView machineCodeText;
    TextView uploadResultText;
    TextView uploadQueueText;
    TextView digestStatusText;
    TextView studentProgressText;
    LinearLayout dailyReminderPanel;
    TextView dailyReminderText;
    TextView archiveTitle;
    TextView markdownView;
    WebView markdownWebView;
    ScrollView rootScroll;
    FrameLayout screenRoot;
    ImageView skinBackground;
    LinearLayout contentRoot;
    EditText archiveSearchInput;
    Spinner studentSpinner;
    EditText studentSearchInput;
    EditText studentLoginInput;
    Spinner archiveSourceSpinner;
    Spinner archiveCategorySpinner;
    Spinner archiveSpinner;
    Spinner layoutModeSpinner;
    Spinner skinSpinner;
    Button saveButton;
    Button testButton;
    Button pasteButton;
    Button refreshHostAddressButton;
    Button scanPairButton;
    Button nearbyHostButton;
    Button waitHostButton;
    Button filterHostButton;
    Button exportConnectionBackupButton;
    Button importConnectionBackupButton;
    Button checkUpdateButton;
    Button copyDiagnosticsButton;
    Button downloadTailscaleButton;
    Button tailscaleButton;
    Button settingsToggleButton;
    Button quickUploadButton;
    Button quickReportButton;
    Button quickArchiveButton;
    Button quickProjectKnowledgeButton;
    Button quickContactButton;
    Button connectionSettingsButton;
    Button uploadButton;
    Button sharedUploadButton;
    Button retryFailedUploadButton;
    Button reloadStudentsButton;
    Button conversationImportButton;
    Button studentSearchButton;
    Button studentSearchClearButton;
    Button personalTerminalButton;
    Button sharedTerminalButton;
    Button studentLoginButton;
    Button studentScanButton;
    Button studentLogoutButton;
    Button captureStartButton;
    Button capturePauseButton;
    Button captureUploadButton;
    Button captureManageButton;
    Button autoDeliveryFolderButton;
    Button autoDeliveryTargetButton;
    Button autoDeliveryToggleButton;
    Button autoDeliveryCheckButton;
    Button dailyReminderUploadButton;
    Button dailyReminderLaterButton;
    Button refreshArchiveButton;
    Button copyButton;
    Button searchArchiveButton;
    Button markdownModeButton;
    Button topButton;
    Button fontSmallButton;
    Button fontLargeButton;
    Button openObsidianButton;
    Button reportProfileButton;
    Button reportDailyButton;
    Button reportChangesButton;
    Button reportStageButton;
    String selectedReportId = "profile";
    int authorizationPollsRemaining = 0;
    Button refreshReportsButton;
    Button refreshGrowthButton;
    Button openWeComButton;
    Button openQQButton;
    Button openAgentButton;
    Button openMarvisButton;
    Button copyConsultPromptButton;
    Button copyDigestPromptButton;
    TextView agreementLink;
    TextView privacyLink;
    TextView settingsStatusText;
    TextView contactText;
    LinearLayout connectionConfigCard;
    LinearLayout settingsCard;
    LinearLayout studentCard;
    LinearLayout uploadCard;
    LinearLayout conversationImportCard;
    LinearLayout captureCard;
    LinearLayout courseCard;
    LinearLayout courseListContainer;
    TextView courseStatusText;
    FrameLayout courseOverlay;
    WebView courseWebView;
    Button courseBackButton;
    Button courseCaptureButton;
    LinearLayout studentLoginPanel;
    TextView studentSessionText;
    LinearLayout contactCard;
    LinearLayout reportCard;
    LinearLayout growthCard;
    LinearLayout archiveCard;
    TextView growthSummaryText;
    LinearLayout autoDeliveryPanel;
    TextView autoDeliveryStatusText;
    boolean connectionSettingsVisible = false;
    boolean settingsVisible = false;

    final List<Student> allStudents = new ArrayList<Student>();
    final List<Student> students = new ArrayList<Student>();
    final List<LearningProject> projects = new ArrayList<LearningProject>();
    final List<LearningProject> archiveSourceProjects = new ArrayList<LearningProject>();
    final List<ArchiveFile> allArchiveFiles = new ArrayList<ArchiveFile>();
    final List<ArchiveFile> archiveFiles = new ArrayList<ArchiveFile>();
    final List<Uri> pendingSharedUris = new ArrayList<Uri>();
    final List<Uri> failedUploadUris = new ArrayList<Uri>();
    final List<Course> courses = new ArrayList<Course>();
    final Set<String> activeCourseAllowedHosts = new HashSet<String>();
    Uri pendingCameraUri = null;
    Uri pendingPairQrUri = null;
    ArrayAdapter<String> studentAdapter;
    ArrayAdapter<String> connectionModeAdapter;
    ArrayAdapter<String> archiveSourceAdapter;
    ArrayAdapter<String> archiveCategoryAdapter;
    ArrayAdapter<String> archiveAdapter;
    ArrayAdapter<String> layoutModeAdapter;
    ArrayAdapter<String> skinAdapter;
    Student selectedStudent;
    Course activeCourse;
    long activeCourseStartedAt = 0L;
    String terminalMode = "personal";
    String studentSessionToken = "";
    String currentMarkdown = "";
    String selectedKnowledgeProjectId = "";
    String selectedKnowledgeProjectName = "";
    boolean showingProjectKnowledge = false;
    long archiveViewGeneration = 0L;
    boolean suppressArchiveSpinnerSelection = false;
    boolean updatingArchiveSources = false;
    boolean markdownRendered = true;
    int selectedArchiveCategory = 1;
    int markdownFontSize = 16;
    int layoutMode = 0;
    int skinIndex = 1;
    boolean suppressPreferenceCallbacks = false;
    TextView captureStatusText;
    String pendingCaptureMode = "smart";
    int pendingCaptureDurationMinutes = 30;
    boolean pendingCaptureAutoDelivery = false;
    String pendingCaptureProjectId = "";
    String pendingCaptureProjectName = "";
    boolean uploadInProgress = false;
    boolean conversationSubmitInProgress = false;
    String pendingConversationText = "";
    String pendingConversationDraftId = "";
    String conversationLastResult = "";
    TextView conversationImportStatusText;
    String captureUploadVisualState = "idle";
    UploadTarget lastFailedUploadTarget = null;
    ProjectMaterialUploadQueue materialUploadQueue = null;
    long uploadUiScopeGeneration = 0L;
    String activeUploadTargetType = "";
    String activeUploadTargetId = "";
    String activeUploadStudentId = "";
    final List<Uri> captureUploadUrisInFlight = new ArrayList<Uri>();
    final List<NearbyHost> lastNearbyHosts = new ArrayList<NearbyHost>();
    volatile boolean waitingForHostInvite = false;
    DatagramSocket tabletDiscoverySocket = null;
    WifiManager.MulticastLock tabletDiscoveryMulticastLock = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        com.qxmatrix.terminallearning.TerminalUiLocale.initialize(this);
        loadVisualPrefsOnly();
        applyRequestedOrientation();
        setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("AI教育管家教师端"));
        buildUi();
        loadPrefs();
        initializeMaterialUploadQueue();
        handleIncomingShare(getIntent());
        restoreNextConversationDraft();
        checkForUpdate(true);
        maybeStartCaptureFromIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingShare(intent);
        maybeStartCaptureFromIntent(intent);
    }

    @Override
    protected void onStop() {
        stopWaitingForHostInvite();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        stopWaitingForHostInvite();
        if (courseWebView != null) {
            courseWebView.stopLoading();
            courseWebView.loadUrl("about:blank");
            courseWebView.destroy();
            courseWebView = null;
        }
        super.onDestroy();
    }

    private void buildUi() {
        FrameLayout screen = new FrameLayout(this);
        screenRoot = screen;
        screen.setBackgroundColor(pageBackgroundColor());

        skinBackground = new ImageView(this);
        skinBackground.setScaleType(ImageView.ScaleType.CENTER_CROP);
        skinBackground.setAlpha(isPhoneLayout() ? 0.10f : 0.13f);
        skinBackground.setImageResource(skinBackgroundResource());
        screen.addView(skinBackground, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        View veil = new View(this);
        veil.setBackgroundColor(Color.argb(isPhoneLayout() ? 228 : 218, 248, 252, 251));
        screen.addView(veil, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        ScrollView scroll = new ScrollView(this);
        rootScroll = scroll;
        LinearLayout root = new LinearLayout(this);
        contentRoot = root;
        root.setOrientation(LinearLayout.VERTICAL);
        int sidePadding = isPhoneLayout() ? dp(12) : dp(18);
        root.setPadding(sidePadding, dp(16), sidePadding, dp(22));
        root.setBackgroundColor(Color.TRANSPARENT);
        scroll.addView(root);
        screen.addView(scroll, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        LinearLayout brandRow = new LinearLayout(this);
        brandRow.setOrientation(LinearLayout.HORIZONTAL);
        brandRow.setGravity(Gravity.CENTER_VERTICAL);
        brandRow.setPadding(0, 0, 0, dp(8));
        root.addView(brandRow);

        ImageView brandLogo = new ImageView(this);
        brandLogo.setImageResource(R.drawable.brand_logo_teacher);
        brandLogo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(70), dp(70));
        logoParams.setMargins(0, 0, dp(12), 0);
        brandRow.addView(brandLogo, logoParams);

        LinearLayout brandCopy = new LinearLayout(this);
        brandCopy.setOrientation(LinearLayout.VERTICAL);
        brandRow.addView(brandCopy, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));

        TextView title = new TextView(this);
        title.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("AI教育管家教师端"));
        title.setTextSize(isPhoneLayout() ? 22 : 28);
        title.setSingleLine(false);
        title.setMaxLines(3);
        title.setTextScaleX(0.94f);
        title.setTextColor(Color.rgb(15, 32, 31));
        title.setGravity(Gravity.START);
        title.setTypeface(null, 1);
        brandCopy.addView(title);

        TextView subtitle = new TextView(this);
        subtitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("快速收集资料到学生或项目资料库，并随时查看全部学生教育档案。版本 v") + VERSION_NAME);
        subtitle.setTextSize(14);
        subtitle.setTextColor(Color.rgb(87, 107, 103));
        subtitle.setPadding(0, dp(4), 0, dp(2));
        brandCopy.addView(subtitle);

        TextView copyright = new TextView(this);
        copyright.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("嘉玛蓝（北京）科技有限公司版权所有"));
        copyright.setTextSize(12);
        copyright.setTextColor(Color.rgb(104, 121, 117));
        copyright.setPadding(0, 0, 0, dp(3));
        brandCopy.addView(copyright);

        LinearLayout legalRow = new LinearLayout(this);
        legalRow.setOrientation(LinearLayout.HORIZONTAL);
        legalRow.setGravity(Gravity.CENTER_VERTICAL);
        legalRow.setPadding(0, 0, 0, dp(14));
        agreementLink = new TextView(this);
        agreementLink.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("用户协议"));
        agreementLink.setTextSize(13);
        agreementLink.setTextColor(accentColor());
        agreementLink.setPadding(0, 0, dp(16), 0);
        agreementLink.setOnClickListener(this);
        legalRow.addView(agreementLink);

        privacyLink = new TextView(this);
        privacyLink.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("隐私政策"));
        privacyLink.setTextSize(13);
        privacyLink.setTextColor(accentColor());
        privacyLink.setPadding(0, 0, 0, 0);
        privacyLink.setOnClickListener(this);
        legalRow.addView(privacyLink);
        brandCopy.addView(legalRow);

        connectionConfigCard = card();
        connectionConfigCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机服务地址")));
        serverInput = input(com.qxmatrix.terminallearning.TerminalUiLocale.t("例如：http://192.168.1.10:18777"));
        connectionConfigCard.addView(serverInput);
        connectionConfigCard.addView(label("API Token"));
        tokenInput = input(com.qxmatrix.terminallearning.TerminalUiLocale.t("从 Windows 控制台复制教师端连接信息后粘贴"));
        connectionConfigCard.addView(tokenInput);
        connectionConfigCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接模式")));
        connectionModeSpinner = new Spinner(this);
        connectionModeAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        connectionModeAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        connectionModeAdapter.add("仅局域网");
        connectionModeAdapter.add("局域网 + Tailscale");
        connectionModeAdapter.add("手动输入远程主机地址");
        connectionModeSpinner.setAdapter(connectionModeAdapter);
        connectionModeSpinner.setSelection(1);
        connectionConfigCard.addView(connectionModeSpinner);
        connectionConfigCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("远程主机地址")));
        remoteInput = input(com.qxmatrix.terminallearning.TerminalUiLocale.t("例如：http://100.x.x.x:18777，手动模式时使用"));
        connectionConfigCard.addView(remoteInput);

        LinearLayout connectRow = row();
        saveButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存连接"), false);
        testButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接主机"), true);
        pasteButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴连接信息"), false);
        refreshHostAddressButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新主机地址"), false);
        connectRow.addView(saveButton);
        connectRow.addView(testButton);
        connectRow.addView(pasteButton);
        connectRow.addView(refreshHostAddressButton);
        connectionConfigCard.addView(connectRow);

        LinearLayout pairRow = row();
        nearbyHostButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("查找局域网主机"), true);
        scanPairButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("扫码绑定主机"), true);
        waitHostButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("等待主机连接"), false);
        filterHostButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("按主机码筛选"), false);
        pairRow.addView(nearbyHostButton);
        pairRow.addView(waitHostButton);
        pairRow.addView(filterHostButton);
        pairRow.addView(scanPairButton);
        connectionConfigCard.addView(pairRow);
        nearbyHostButton.setOnClickListener(this);
        waitHostButton.setOnClickListener(this);
        filterHostButton.setOnClickListener(this);
        machineCodeText = label(connectedIdentityText());
        machineCodeText.setTextSize(12);
        connectionConfigCard.addView(machineCodeText);

        LinearLayout backupRow = row();
        exportConnectionBackupButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("导出连接备份"), false);
        importConnectionBackupButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入并连接"), false);
        backupRow.addView(exportConnectionBackupButton);
        backupRow.addView(importConnectionBackupButton);
        connectionConfigCard.addView(backupRow);
        TextView backupHint = label(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接备份包含设备授权凭据，仅用于本教师端重装恢复，请妥善保管。导入成功后会自动测试连接。"));
        backupHint.setTextSize(12);
        connectionConfigCard.addView(backupHint);

        statusText = new TextView(this);
        statusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未连接主机服务。"));
        statusText.setTextColor(Color.rgb(87, 107, 103));
        statusText.setPadding(0, dp(10), 0, 0);
        connectionConfigCard.addView(statusText);

        connectionSummaryText = new TextView(this);
        connectionSummaryText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接状态：未连接。\n建议：确认 Windows 主机已选择“主机-终端模式”并启动主机服务。"));
        connectionSummaryText.setTextSize(13);
        connectionSummaryText.setTextColor(Color.rgb(87, 107, 103));
        connectionSummaryText.setPadding(dp(10), dp(10), dp(10), dp(10));
        connectionSummaryText.setBackgroundColor(Color.rgb(238, 247, 244));
        connectionConfigCard.addView(connectionSummaryText);

        connectionHintText = new TextView(this);
        connectionHintText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接排查：先确认 Windows 首页选择“主机-终端模式”并启动主机服务；平板与电脑连接同一 Wi-Fi；如果仍失败，请重新扫码绑定。"));
        connectionHintText.setTextSize(12);
        connectionHintText.setTextColor(Color.rgb(104, 121, 117));
        connectionHintText.setPadding(dp(10), dp(8), dp(10), 0);
        connectionConfigCard.addView(connectionHintText);
        saveButton.setOnClickListener(this);
        testButton.setOnClickListener(this);
        pasteButton.setOnClickListener(this);
        refreshHostAddressButton.setOnClickListener(this);
        scanPairButton.setOnClickListener(this);
        exportConnectionBackupButton.setOnClickListener(this);
        importConnectionBackupButton.setOnClickListener(this);

        settingsCard = card();
        settingsCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("教师端系统设置")));
        settingsCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("页面布局")));
        layoutModeSpinner = new Spinner(this);
        layoutModeAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        layoutModeAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        layoutModeAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("自适应"));
        layoutModeAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("平板横屏"));
        layoutModeAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("手机竖屏"));
        layoutModeSpinner.setAdapter(layoutModeAdapter);
        layoutModeSpinner.setSelection(layoutMode);
        layoutModeSpinner.setOnItemSelectedListener(this);
        settingsCard.addView(layoutModeSpinner);

        settingsCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("界面皮肤")));
        skinSpinner = new Spinner(this);
        skinAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        skinAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        skinAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("蓝色系"));
        skinAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("粉色系"));
        skinAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("绿色系"));
        skinAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("紫色系"));
        skinAdapter.add(com.qxmatrix.terminallearning.TerminalUiLocale.t("橙色系"));
        skinSpinner.setAdapter(skinAdapter);
        skinSpinner.setSelection(skinIndex);
        skinSpinner.setOnItemSelectedListener(this);
        settingsCard.addView(skinSpinner);

        LinearLayout maintenanceRow = row();
        checkUpdateButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("检查更新"), false);
        copyDiagnosticsButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("复制诊断信息"), false);
        downloadTailscaleButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("下载 Tailscale"), false);
        tailscaleButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开 Tailscale"), false);
        maintenanceRow.addView(checkUpdateButton);
        maintenanceRow.addView(copyDiagnosticsButton);
        maintenanceRow.addView(downloadTailscaleButton);
        maintenanceRow.addView(tailscaleButton);
        settingsCard.addView(maintenanceRow);
        checkUpdateButton.setOnClickListener(this);
        copyDiagnosticsButton.setOnClickListener(this);
        downloadTailscaleButton.setOnClickListener(this);
        tailscaleButton.setOnClickListener(this);

        settingsStatusText = new TextView(this);
        settingsStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("系统设置已收起。需要更改布局、皮肤或检查更新时点击上方“系统设置”。"));
        settingsStatusText.setTextSize(12);
        settingsStatusText.setTextColor(Color.rgb(87, 107, 103));
        settingsStatusText.setPadding(dp(10), dp(8), dp(10), 0);
        settingsCard.addView(settingsStatusText);
        studentCard = card();
        studentCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("所有学生")));
        studentCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("可按姓名、学生 ID 或年级检索；选择学生后即可上传资料或查看档案。")));
        LinearLayout studentSearchRow = row();
        studentSearchInput = input(com.qxmatrix.terminallearning.TerminalUiLocale.t("输入姓名、学生 ID 或年级"));
        studentSearchButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("检索"), true);
        studentSearchClearButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("显示全部"), false);
        studentSearchRow.addView(studentSearchInput, isPhoneLayout()
            ? new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            : new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        studentSearchRow.addView(studentSearchButton);
        studentSearchRow.addView(studentSearchClearButton);
        studentCard.addView(studentSearchRow);
        studentSearchButton.setOnClickListener(this);
        studentSearchClearButton.setOnClickListener(this);
        studentSessionText = new TextView(this);
        studentSessionText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接主机后读取全部学生。已缓存档案可继续查看。\n"));
        studentSessionText.setTextSize(14);
        studentSessionText.setTextColor(Color.rgb(50, 76, 70));
        studentCard.addView(studentSessionText);
        studentCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生")));
        studentSpinner = new Spinner(this);
        studentAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        studentAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        studentSpinner.setAdapter(studentAdapter);
        studentSpinner.setOnItemSelectedListener(this);
        studentCard.addView(studentSpinner);
        studentSpinner.setVisibility(View.VISIBLE);

        uploadCard = card();
        uploadCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传资料到主机")));
        LinearLayout actionRow = row();
        uploadButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传资料到主机"), true);
        sharedUploadButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传分享资料"), false);
        retryFailedUploadButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("重试失败资料"), false);
        reloadStudentsButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新学生"), false);
        actionRow.addView(uploadButton);
        actionRow.addView(sharedUploadButton);
        actionRow.addView(retryFailedUploadButton);
        actionRow.addView(reloadStudentsButton);
        uploadCard.addView(actionRow);
        uploadButton.setEnabled(false);
        sharedUploadButton.setEnabled(false);
        retryFailedUploadButton.setEnabled(false);
        sharedUploadButton.setVisibility(View.GONE);
        retryFailedUploadButton.setVisibility(View.GONE);
        uploadButton.setOnClickListener(this);
        sharedUploadButton.setOnClickListener(this);
        retryFailedUploadButton.setOnClickListener(this);
        reloadStudentsButton.setOnClickListener(this);

        uploadResultText = new TextView(this);
        uploadResultText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("最近上传结果：暂无。"));
        uploadResultText.setTextSize(13);
        uploadResultText.setTextColor(Color.rgb(87, 107, 103));
        uploadResultText.setPadding(0, dp(8), 0, 0);
        uploadCard.addView(uploadResultText);

        uploadQueueText = new TextView(this);
        uploadQueueText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传队列：暂无。"));
        uploadQueueText.setTextSize(12);
        uploadQueueText.setTextColor(Color.rgb(104, 121, 117));
        uploadQueueText.setPadding(0, dp(4), 0, 0);
        uploadCard.addView(uploadQueueText);

        digestStatusText = new TextView(this);
        digestStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料状态：请选择学生。"));
        digestStatusText.setTextSize(12);
        digestStatusText.setTextColor(Color.rgb(104, 121, 117));
        digestStatusText.setPadding(0, dp(4), 0, 0);
        uploadCard.addView(digestStatusText);

        conversationImportCard = card();
        conversationImportCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入智能体对话")));
        conversationImportCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("从智能体应用分享当前对话，或复制后在这里粘贴。选择学生后默认存入教育档案，关联项目为可选项。")));
        conversationImportButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴智能体对话"), true);
        conversationImportButton.setOnClickListener(this);
        conversationImportCard.addView(conversationImportButton);
        conversationImportStatusText = new TextView(this);
        conversationImportStatusText.setTextSize(13);
        conversationImportStatusText.setTextColor(Color.rgb(87, 107, 103));
        conversationImportStatusText.setPadding(0, dp(8), 0, 0);
        conversationImportCard.addView(conversationImportStatusText);
        updateConversationImportUi();

        studentProgressText = new TextView(this);
        studentProgressText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，将显示已提交资料、知识化处理、近期新增和提交频率。"));
        studentProgressText.setTextSize(14);
        studentProgressText.setTextColor(Color.rgb(50, 76, 70));
        studentProgressText.setPadding(dp(10), dp(10), dp(10), dp(10));
        studentProgressText.setBackgroundColor(Color.rgb(238, 247, 244));
        studentProgressText.setVisibility(View.GONE);

        dailyReminderPanel = new LinearLayout(this);
        dailyReminderPanel.setOrientation(LinearLayout.VERTICAL);
        dailyReminderPanel.setPadding(dp(10), dp(10), dp(10), dp(8));
        dailyReminderPanel.setBackgroundColor(Color.rgb(255, 247, 222));
        dailyReminderText = new TextView(this);
        dailyReminderText.setTextSize(14);
        dailyReminderText.setTextColor(Color.rgb(105, 77, 25));
        dailyReminderPanel.addView(dailyReminderText);
        LinearLayout reminderRow = row();
        dailyReminderUploadButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("现在上传"), true);
        dailyReminderLaterButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后再说"), false);
        reminderRow.addView(dailyReminderUploadButton);
        reminderRow.addView(dailyReminderLaterButton);
        dailyReminderPanel.addView(reminderRow);
        dailyReminderPanel.setVisibility(View.GONE);
        dailyReminderUploadButton.setOnClickListener(this);
        dailyReminderLaterButton.setOnClickListener(this);

        autoDeliveryPanel = new LinearLayout(this);
        autoDeliveryPanel.setOrientation(LinearLayout.VERTICAL);
        autoDeliveryPanel.setPadding(0, dp(8), 0, dp(4));
        autoDeliveryPanel.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递文件夹（个人终端）")));
        autoDeliveryPanel.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("授权一个本地文件夹后，新文件会在联网时自动上传到当前学生或绑定项目；不会删除本地文件。系统通常约每 15 分钟检查一次。")));
        LinearLayout autoDeliveryRow = row();
        autoDeliveryFolderButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择文件夹"), false);
        autoDeliveryTargetButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择投递位置"), false);
        autoDeliveryToggleButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("启用自动投递"), true);
        autoDeliveryCheckButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("立即检查"), false);
        autoDeliveryRow.addView(autoDeliveryFolderButton);
        autoDeliveryRow.addView(autoDeliveryTargetButton);
        autoDeliveryRow.addView(autoDeliveryToggleButton);
        autoDeliveryRow.addView(autoDeliveryCheckButton);
        autoDeliveryPanel.addView(autoDeliveryRow);
        autoDeliveryStatusText = new TextView(this);
        autoDeliveryStatusText.setTextSize(12);
        autoDeliveryStatusText.setTextColor(Color.rgb(87, 107, 103));
        autoDeliveryStatusText.setPadding(0, dp(5), 0, dp(6));
        autoDeliveryPanel.addView(autoDeliveryStatusText);
        autoDeliveryFolderButton.setOnClickListener(this);
        autoDeliveryTargetButton.setOnClickListener(this);
        autoDeliveryToggleButton.setOnClickListener(this);
        autoDeliveryCheckButton.setOnClickListener(this);

        captureCard = card();
        captureCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("屏幕资料采集")));
        captureCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("授权后可按智能混合、内容变化或固定间隔模式连续采集；可选择在结束后自动投递本次截图，离线时后台重试。")));
        LinearLayout captureRow = row();
        captureStartButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("开始屏幕采集"), true);
        capturePauseButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("暂停/继续"), false);
        captureUploadButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传采集资料"), false);
        captureRow.addView(captureStartButton);
        captureRow.addView(capturePauseButton);
        captureRow.addView(captureUploadButton);
        captureCard.addView(captureRow);
        captureManageButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看与清理采集资料"), false);
        LinearLayout captureManageRow = row();
        captureManageRow.addView(captureManageButton);
        captureCard.addView(captureManageRow);
        captureStartButton.setOnClickListener(this);
        capturePauseButton.setOnClickListener(this);
        captureUploadButton.setOnClickListener(this);
        captureManageButton.setOnClickListener(this);
        captureStatusText = new TextView(this);
        captureStatusText.setTextSize(12);
        captureStatusText.setTextColor(Color.rgb(87, 107, 103));
        captureStatusText.setPadding(0, dp(6), 0, 0);
        captureCard.addView(captureStatusText);
        refreshCaptureUi();

        courseCard = card();
        courseCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("精选课程")));
        courseCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅显示机构已启用并分配给当前学生的课程。课程在受限浏览器中打开；屏幕资料采集始终待开始，必须由学生确认系统授权后才会启动。")));
        courseStatusText = new TextView(this);
        courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("教师端不提供课程模块。"));
        courseStatusText.setTextSize(13);
        courseStatusText.setTextColor(Color.rgb(87, 107, 103));
        courseStatusText.setPadding(0, dp(8), 0, dp(8));
        courseCard.addView(courseStatusText);
        courseListContainer = stack();
        courseCard.addView(courseListContainer);

        contactCard = card();
        contactCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("联系教育管家")));
        contactText = new TextView(this);
        contactText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，可查看该学生绑定的企业微信或 QQ 联系入口。"));
        contactText.setTextSize(15);
        contactText.setTextColor(Color.rgb(87, 107, 103));
        contactText.setPadding(0, dp(4), 0, dp(8));
        contactCard.addView(contactText);

        LinearLayout contactRow = row();
        openWeComButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开企业微信"), true);
        openQQButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开 QQ"), true);
        contactRow.addView(openWeComButton);
        contactRow.addView(openQQButton);
        contactCard.addView(contactRow);

        LinearLayout agentDialogCard = card();
        agentDialogCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机 Agent")));
        openAgentButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择 Agent"), false);
        openMarvisButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开 Mavis"), false);
        LinearLayout agentDialogRow = row();
        agentDialogRow.addView(openAgentButton);
        agentDialogRow.addView(openMarvisButton);
        agentDialogCard.addView(agentDialogRow);

        LinearLayout promptDialogCard = card();
        promptDialogCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话提示")));
        copyConsultPromptButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("复制咨询提示"), false);
        copyDigestPromptButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("复制消化提示"), false);
        LinearLayout promptDialogRow = row();
        promptDialogRow.addView(copyConsultPromptButton);
        promptDialogRow.addView(copyDigestPromptButton);
        promptDialogCard.addView(promptDialogRow);
        openWeComButton.setOnClickListener(this);
        openQQButton.setOnClickListener(this);
        openAgentButton.setOnClickListener(this);
        openMarvisButton.setOnClickListener(this);
        copyConsultPromptButton.setOnClickListener(this);
        copyDigestPromptButton.setOnClickListener(this);
        openWeComButton.setEnabled(false);
        openQQButton.setEnabled(false);
        openAgentButton.setEnabled(true);
        openMarvisButton.setEnabled(true);
        copyConsultPromptButton.setEnabled(false);
        copyDigestPromptButton.setEnabled(false);

        reportCard = card();
        reportCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情报告")));
        reportCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("四份核心报告会从 Windows 主机读取，并支持离线缓存。")));
        LinearLayout reportRow = row();
        refreshReportsButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新报告"), false);
        reportProfileButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("整体画像"), true);
        reportDailyButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("每日行动建议"), false);
        reportChangesButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("历史变化"), false);
        reportStageButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("阶段总结"), false);
        reportRow.addView(refreshReportsButton);
        reportRow.addView(reportProfileButton);
        reportRow.addView(reportDailyButton);
        reportRow.addView(reportChangesButton);
        reportRow.addView(reportStageButton);
        reportCard.addView(reportRow);
        refreshReportsButton.setOnClickListener(this);
        reportProfileButton.setOnClickListener(this);
        reportDailyButton.setOnClickListener(this);
        reportChangesButton.setOnClickListener(this);
        reportStageButton.setOnClickListener(this);
        updateReportButtonSelection();

        growthCard = card();
        growthCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("我的成长模型")));
        growthCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("只读显示当前学生的能力画像、项目贡献和已确认或观察中的近期成长证据。")));
        refreshGrowthButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看成长模型"), false);
        refreshGrowthButton.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)));
        refreshGrowthButton.setOnClickListener(this);
        growthCard.addView(refreshGrowthButton);
        growthSummaryText = new TextView(this);
        growthSummaryText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，可从 Windows 主机读取该学生的成长模型。"));
        growthSummaryText.setTextSize(14);
        growthSummaryText.setTextColor(Color.rgb(50, 76, 70));
        growthSummaryText.setPadding(dp(10), dp(10), dp(10), dp(10));
        growthSummaryText.setBackgroundColor(Color.rgb(238, 247, 244));
        growthCard.addView(growthSummaryText);

        archiveCard = card();
        archiveCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情档案与关联项目知识")));
        archiveCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("只显示当前学生自己的档案，以及本人关联项目中的公开 Markdown 知识。")));
        archiveCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看内容")));
        archiveSourceSpinner = new Spinner(this);
        archiveSourceAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        archiveSourceAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        archiveSourceSpinner.setAdapter(archiveSourceAdapter);
        archiveCard.addView(archiveSourceSpinner);
        archiveCard.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("档案分类")));
        archiveCategorySpinner = new Spinner(this);
        archiveCategoryAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        archiveCategoryAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        archiveCategoryAdapter.add("资料摘要");
        archiveCategoryAdapter.add("综合汇总");
        archiveCategoryAdapter.add("问答精华");
        archiveCategoryAdapter.add("其他");
        archiveCategoryAdapter.add("所有文档");
        archiveCategorySpinner.setAdapter(archiveCategoryAdapter);
        archiveCategorySpinner.setSelection(selectedArchiveCategory);
        archiveCategorySpinner.setOnItemSelectedListener(this);
        archiveCard.addView(archiveCategorySpinner);

        LinearLayout archiveSearchRow = row();
        archiveSearchInput = input(com.qxmatrix.terminallearning.TerminalUiLocale.t("搜索 Markdown 文件名"));
        searchArchiveButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("搜索"), false);
        archiveSearchRow.addView(archiveSearchInput, isPhoneLayout()
            ? new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            : new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        archiveSearchRow.addView(searchArchiveButton);
        archiveCard.addView(archiveSearchRow);
        searchArchiveButton.setOnClickListener(this);

        archiveSpinner = new Spinner(this);
        archiveAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new ArrayList<String>());
        archiveAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        archiveSpinner.setAdapter(archiveAdapter);
        archiveSpinner.setOnItemSelectedListener(this);
        archiveCard.addView(archiveSpinner);

        LinearLayout archiveRow = row();
        refreshArchiveButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新档案"), false);
        copyButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("复制正文"), false);
        markdownModeButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看原文"), false);
        fontSmallButton = button("A-", false);
        fontLargeButton = button("A+", false);
        openObsidianButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开 Obsidian"), false);
        topButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("回到顶部"), false);
        archiveRow.addView(refreshArchiveButton);
        archiveRow.addView(copyButton);
        archiveRow.addView(markdownModeButton);
        archiveRow.addView(fontSmallButton);
        archiveRow.addView(fontLargeButton);
        archiveRow.addView(openObsidianButton);
        archiveCard.addView(archiveRow);
        refreshArchiveButton.setOnClickListener(this);
        copyButton.setOnClickListener(this);
        markdownModeButton.setOnClickListener(this);
        fontSmallButton.setOnClickListener(this);
        fontLargeButton.setOnClickListener(this);
        openObsidianButton.setOnClickListener(this);
        topButton.setOnClickListener(this);

        archiveTitle = new TextView(this);
        archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择学生和档案。"));
        archiveTitle.setTextSize(18);
        archiveTitle.setTypeface(null, 1);
        archiveTitle.setTextColor(Color.rgb(15, 118, 110));
        archiveTitle.setPadding(0, dp(12), 0, dp(6));
        archiveCard.addView(archiveTitle);

        markdownWebView = new WebView(this);
        WebSettings markdownSettings = markdownWebView.getSettings();
        markdownSettings.setJavaScriptEnabled(false);
        markdownSettings.setBuiltInZoomControls(false);
        markdownSettings.setDisplayZoomControls(false);
        markdownSettings.setDefaultTextEncodingName("UTF-8");
        markdownWebView.setBackgroundColor(Color.WHITE);
        markdownWebView.setVerticalScrollBarEnabled(true);
        markdownWebView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        markdownWebView.setOnTouchListener(new NestedScrollTouchGuard(rootScroll));
        archiveCard.addView(markdownWebView, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            isPhoneLayout() ? dp(420) : dp(520)
        ));

        markdownView = new TextView(this);
        markdownView.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接主机服务后，可在这里查看 Windows 主机中的 Markdown 学情档案。"));
        markdownView.setTextSize(markdownFontSize);
        markdownView.setLineSpacing(0, 1.25f);
        markdownView.setTextColor(Color.rgb(33, 49, 47));
        markdownView.setPadding(dp(12), dp(12), dp(12), dp(12));
        markdownView.setBackgroundColor(Color.WHITE);
        markdownView.setVisibility(View.GONE);
        archiveCard.addView(markdownView);
        updateMarkdownDisplay("连接主机服务后，可在这里查看 Windows 主机中的 Markdown 学情档案。");
        archiveSourceSpinner.setOnItemSelectedListener(this);
        refreshArchiveSources();

        LinearLayout basicContent = stack();
        basicContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接设置"), com.qxmatrix.terminallearning.TerminalUiLocale.t("连接局域网或 Tailscale 主机，管理配对与连接备份。"), connectionConfigCard));
        basicContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("系统设置"), com.qxmatrix.terminallearning.TerminalUiLocale.t("设置终端模式、页面布局、皮肤、更新与诊断。"), settingsCard));
        basicContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("所有学生"), com.qxmatrix.terminallearning.TerminalUiLocale.t("检索并选择主机中的学生。"), studentCard));
        root.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("基础设置"), com.qxmatrix.terminallearning.TerminalUiLocale.t("连接、系统和学生选择入口集中在这里。"), basicContent));

        LinearLayout materialContent = stack();
        materialContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传资料到主机"), com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生原始资料库、健康档案或关联项目原始资料库。"), uploadCard));
        materialContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入智能体对话"), com.qxmatrix.terminallearning.TerminalUiLocale.t("分享或粘贴当前对话，选择学生后一次确认发送。"), conversationImportCard));
        materialContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("屏幕资料采集"), com.qxmatrix.terminallearning.TerminalUiLocale.t("采集、预览、清理并上传到所选学生或关联项目。"), captureCard));
        materialContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递文件夹"), com.qxmatrix.terminallearning.TerminalUiLocale.t("选择固定学生及资料库后持续收集上传。"), autoDeliveryPanel));
        root.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料搜集上传"), com.qxmatrix.terminallearning.TerminalUiLocale.t("本地文件、屏幕采集和自动投递统一收纳。"), materialContent));

        LinearLayout archiveEntryCard = card();
        quickArchiveButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开学情档案"), true);
        LinearLayout archiveEntryRow = row();
        archiveEntryRow.addView(quickArchiveButton);
        archiveEntryCard.addView(archiveEntryRow);
        quickArchiveButton.setOnClickListener(this);

        LinearLayout projectKnowledgeEntryCard = card();
        quickProjectKnowledgeButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("查看项目知识"), true);
        LinearLayout projectKnowledgeEntryRow = row();
        projectKnowledgeEntryRow.addView(quickProjectKnowledgeButton);
        projectKnowledgeEntryCard.addView(projectKnowledgeEntryRow);
        quickProjectKnowledgeButton.setOnClickListener(this);
        Button projectReportButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目综合报告"), false);
        projectReportButton.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View view) { chooseProjectComprehensiveReport(true); }
        });
        projectKnowledgeEntryCard.addView(projectReportButton);

        archiveCard.setVisibility(View.GONE);
        LinearLayout educationContent = stack();
        educationContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情报告"), com.qxmatrix.terminallearning.TerminalUiLocale.t("查看整体画像、行动建议、历史变化和阶段总结。"), reportCard));
        educationContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("能力模型"), com.qxmatrix.terminallearning.TerminalUiLocale.t("只读查看能力画像、项目贡献和近期成长证据。"), growthCard));
        educationContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情档案"), com.qxmatrix.terminallearning.TerminalUiLocale.t("打开所选学生的教育档案。"), archiveEntryCard));
        educationContent.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目知识库"), com.qxmatrix.terminallearning.TerminalUiLocale.t("打开所选学生已经关联的项目知识。"), projectKnowledgeEntryCard));
        Button planningButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长规划"), true);
        educationContent.addView(planningButton);
        planningButton.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View view) { openTerminalLearning(); }
        });
        Button learningOverviewButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("全部学生练习进展"), true);
        learningOverviewButton.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View view) { showTeacherLearningOverview(0); }
        });
        educationContent.addView(learningOverviewButton);
        LinearLayout collaborationEntry = card();
        collaborationEntry.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习状态与成长回顾")));
        collaborationEntry.addView(label(com.qxmatrix.terminallearning.TerminalUiLocale.t("与学生谈话后，可使用与学生端完全一致的表单代为记录。")));
        Button learningStatusButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("填写学习状态"), true);
        Button weeklyGrowthButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("每周知识增长图"), false);
        LinearLayout collaborationRow = row(); collaborationRow.addView(learningStatusButton); collaborationRow.addView(weeklyGrowthButton);
        collaborationEntry.addView(collaborationRow);
        learningStatusButton.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View view) { showLearningStatusDialog(true); } });
        weeklyGrowthButton.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View view) { openWeeklyKnowledgeGrowth(true); } });
        educationContent.addView(collaborationEntry);
        educationContent.addView(archiveCard);
        root.addView(collapsiblePanel(com.qxmatrix.terminallearning.TerminalUiLocale.t("教育档案"), com.qxmatrix.terminallearning.TerminalUiLocale.t("随时查看所选学生的报告、成长模型、档案和关联项目知识。"), educationContent));

        FrameLayout.LayoutParams topParams = new FrameLayout.LayoutParams(dp(132), dp(48), Gravity.BOTTOM | Gravity.RIGHT);
        topParams.setMargins(0, 0, dp(20), dp(20));
        topButton.setLayoutParams(topParams);
        screen.addView(topButton);

        Button languageButton=button(com.qxmatrix.terminallearning.TerminalUiLocale.t("中文 / English"),false);
        languageButton.setOnClickListener(v -> com.qxmatrix.terminallearning.TerminalUiLocale.choose(this));
        root.addView(languageButton);
        setContentView(screen);
    }

    private void buildCourseOverlay(FrameLayout screen) {
        courseOverlay = new FrameLayout(this);
        courseOverlay.setBackgroundColor(Color.WHITE);
        courseOverlay.setVisibility(View.GONE);

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackgroundColor(Color.WHITE);

        LinearLayout toolbar = row();
        toolbar.setPadding(dp(12), dp(10), dp(12), dp(10));
        courseBackButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("返回课程目录"), false);
        courseCaptureButton = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("待开始：采集课程资料"), true);
        toolbar.addView(courseBackButton);
        toolbar.addView(courseCaptureButton);
        layout.addView(toolbar);

        courseWebView = new WebView(this);
        configureCourseWebView();
        layout.addView(courseWebView, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));
        courseOverlay.addView(layout, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
        courseBackButton.setOnClickListener(this);
        courseCaptureButton.setOnClickListener(this);
        screen.addView(courseOverlay, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
    }

    private void configureCourseWebView() {
        WebSettings settings = courseWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= 21) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(courseWebView, false);
        }
        if (Build.VERSION.SDK_INT >= 26) {
            settings.setSafeBrowsingEnabled(true);
        }
        courseWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return blockDisallowedCourseUrl(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return blockDisallowedCourseUrl(request == null || request.getUrl() == null ? "" : request.getUrl().toString());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (activeCourse != null && isAllowedCourseUrl(url)) activeCourse.currentUrl = url;
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (handler != null) handler.cancel();
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程页面证书校验失败，已停止访问。"));
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程页面加载失败，请检查网络后重试。"));
                }
            }
        });
        courseWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request != null) request.deny();
            }

            @Override
            public boolean onShowFileChooser(WebView webView, android.webkit.ValueCallback<Uri[]> callback, FileChooserParams fileChooserParams) {
                if (callback != null) callback.onReceiveValue(null);
                return true;
            }
        });
        courseWebView.setDownloadListener(new android.webkit.DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程浏览器不允许直接下载文件。"));
            }
        });
    }

    boolean blockDisallowedCourseUrl(String url) {
        boolean blocked = !isAllowedCourseUrl(url);
        if (blocked) toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已阻止课程白名单之外的链接。"));
        return blocked;
    }

    boolean isAllowedCourseUrl(String url) {
        try {
            Uri uri = Uri.parse(url == null ? "" : url.trim());
            String host = uri.getHost();
            return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                && host != null
                && uri.getUserInfo() == null
                && activeCourseAllowedHosts.contains(host.toLowerCase(Locale.US));
        } catch (Exception ignored) {
            return false;
        }
    }

    void openCourseBrowser(Course course) {
        if (course == null || !course.isSafe()) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程链接或白名单无效，已停止打开。"));
            return;
        }
        activeCourse = course;
        activeCourse.currentUrl = course.url;
        activeCourseStartedAt = System.currentTimeMillis();
        activeCourseAllowedHosts.clear();
        activeCourseAllowedHosts.addAll(course.allowedHosts);
        courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在打开 ") + course.name + com.qxmatrix.terminallearning.TerminalUiLocale.t("。资料采集尚未开始。"));
        courseOverlay.setVisibility(View.VISIBLE);
        refreshCaptureUi();
        courseWebView.loadUrl(course.url);
    }

    void closeCourseBrowser() {
        if (courseWebView != null) {
            courseWebView.stopLoading();
            courseWebView.loadUrl("about:blank");
            courseWebView.clearHistory();
            courseWebView.clearFormData();
            CookieManager.getInstance().removeSessionCookies(null);
        }
        if (courseOverlay != null) courseOverlay.setVisibility(View.GONE);
        activeCourse = null;
        activeCourseStartedAt = 0L;
        activeCourseAllowedHosts.clear();
    }

    @Override
    public void onBackPressed() {
        if (courseOverlay != null && courseOverlay.getVisibility() == View.VISIBLE) {
            closeCourseBrowser();
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onClick(View view) {
        if (view == saveButton) {
            savePrefs();
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已保存连接信息。"));
        } else if (view == testButton) {
            savePrefs();
            connectAndLoadStudents();
        } else if (view == pasteButton) {
            pasteConnectionInfo();
        } else if (view == refreshHostAddressButton) {
            refreshHostAddress();
        } else if (view == scanPairButton) {
            startPairScan();
        } else if (view == nearbyHostButton) {
            discoverNearbyHosts();
        } else if (view == waitHostButton) {
            toggleWaitForHostInvite();
        } else if (view == filterHostButton) {
            filterNearbyHostsByCode();
        } else if (view == exportConnectionBackupButton) {
            startExportConnectionBackup();
        } else if (view == importConnectionBackupButton) {
            startImportConnectionBackup();
        } else if (view == checkUpdateButton) {
            checkForUpdate();
        } else if (view == copyDiagnosticsButton) {
            copyDiagnostics();
        } else if (view == downloadTailscaleButton) {
            openTailscaleDownload();
        } else if (view == tailscaleButton) {
            openTailscaleApp();
        } else if (view == quickUploadButton) {
            pickMaterial();
        } else if (view == quickReportButton) {
            loadLearningReport("profile");
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学情报告。"));
        } else if (view == quickArchiveButton) {
            openStudentArchiveDialog();
        } else if (view == quickProjectKnowledgeButton) {
            openProjectMaterialsCenter();
        } else if (view == quickContactButton) {
            updateContactCard();
            scrollToView(contactCard);
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请在“联系教育管家”区域打开企业微信或 QQ，并复制咨询提示。"));
        } else if (view == connectionSettingsButton) {
            toggleConnectionSettings();
        } else if (view == settingsToggleButton) {
            toggleSettings();
        } else if (view == personalTerminalButton) {
            changeTerminalMode("personal");
        } else if (view == sharedTerminalButton) {
            changeTerminalMode("shared");
        } else if (view == studentLoginButton) {
            loginStudent(studentLoginInput == null ? "" : studentLoginInput.getText().toString());
        } else if (view == studentScanButton) {
            startStudentLoginScan();
        } else if (view == studentLogoutButton) {
            logoutStudent();
        } else if (view == agreementLink) {
            openUserAgreement();
        } else if (view == privacyLink) {
            openPrivacyPolicy();
        } else if (view == uploadButton) {
            pickMaterial();
        } else if (view == sharedUploadButton) {
            uploadPendingSharedMaterials();
        } else if (view == retryFailedUploadButton) {
            retryFailedUploads();
        } else if (view == conversationImportButton) {
            openConversationImport();
        } else if (view == reloadStudentsButton) {
            loadStudents();
        } else if (view == studentSearchButton) {
            applyStudentFilter(studentSearchInput == null ? "" : studentSearchInput.getText().toString());
        } else if (view == studentSearchClearButton) {
            if (studentSearchInput != null) studentSearchInput.setText("");
            applyStudentFilter("");
        } else if (view == captureStartButton) {
            handleCapturePrimary();
        } else if (view == capturePauseButton) {
            toggleCapturePause();
        } else if (view == captureUploadButton) {
            uploadCapturedScreenshots();
        } else if (view == captureManageButton) {
            showCaptureManager();
        } else if (view == courseBackButton) {
            closeCourseBrowser();
        } else if (view == courseCaptureButton) {
            handleCapturePrimary();
        } else if (view == autoDeliveryFolderButton) {
            chooseAutoDeliveryFolder();
        } else if (view == autoDeliveryTargetButton) {
            chooseAutoDeliveryTarget();
        } else if (view == autoDeliveryToggleButton) {
            toggleAutoDelivery();
        } else if (view == autoDeliveryCheckButton) {
            runAutoDeliveryNow();
        } else if (view == dailyReminderUploadButton) {
            pickMaterial();
        } else if (view == dailyReminderLaterButton) {
            dismissDailyReminder();
        } else if (view == refreshArchiveButton) {
            loadArchiveFiles();
        } else if (view == refreshReportsButton) {
            loadLearningReports();
        } else if (view == refreshGrowthButton) {
            loadGrowthSummary();
        } else if (view == reportProfileButton) {
            loadLearningReport("profile");
        } else if (view == reportDailyButton) {
            loadLearningReport("daily");
        } else if (view == reportChangesButton) {
            loadLearningReport("changes");
        } else if (view == reportStageButton) {
            loadLearningReport("stage");
        } else if (view == copyButton) {
            copyMarkdown();
        } else if (view == markdownModeButton) {
            markdownRendered = !markdownRendered;
            markdownModeButton.setText(markdownRendered ? com.qxmatrix.terminallearning.TerminalUiLocale.t("查看原文") : com.qxmatrix.terminallearning.TerminalUiLocale.t("阅读模式"));
            updateMarkdownDisplay(currentMarkdown.length() == 0 ? "选择一个 Markdown 文件后，可在这里查看阅读版或原文。" : currentMarkdown);
        } else if (view == searchArchiveButton) {
            applyArchiveCategoryFilter();
        } else if (view == topButton) {
            if (rootScroll != null) rootScroll.smoothScrollTo(0, 0);
        } else if (view == fontSmallButton) {
            markdownFontSize = Math.max(13, markdownFontSize - 1);
            markdownView.setTextSize(markdownFontSize);
            updateMarkdownDisplay(currentMarkdown);
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("字号：") + markdownFontSize);
        } else if (view == fontLargeButton) {
            markdownFontSize = Math.min(24, markdownFontSize + 1);
            markdownView.setTextSize(markdownFontSize);
            updateMarkdownDisplay(currentMarkdown);
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("字号：") + markdownFontSize);
        } else if (view == openWeComButton) {
            openWeCom();
        } else if (view == openQQButton) {
            openQQ();
        } else if (view == openAgentButton) {
            chooseAgentApp();
        } else if (view == openMarvisButton) {
            openMarvis();
        } else if (view == openObsidianButton) {
            openObsidian();
        } else if (view == copyConsultPromptButton) {
            copyConsultPrompt();
        } else if (view == copyDigestPromptButton) {
            copyDigestPrompt();
        }
    }

    void toggleConnectionSettings() {
        connectionSettingsVisible = !connectionSettingsVisible;
        if (connectionConfigCard != null) {
            connectionConfigCard.setVisibility(connectionSettingsVisible ? View.VISIBLE : View.GONE);
        }
        if (connectionSettingsButton != null) {
            connectionSettingsButton.setText(connectionSettingsVisible ? com.qxmatrix.terminallearning.TerminalUiLocale.t("收起连接设置") : com.qxmatrix.terminallearning.TerminalUiLocale.t("连接设置"));
        }
        if (connectionSettingsVisible) {
            scrollToView(connectionConfigCard);
        }
    }

    void toggleSettings() {
        settingsVisible = !settingsVisible;
        if (settingsCard != null) {
            settingsCard.setVisibility(settingsVisible ? View.VISIBLE : View.GONE);
        }
        if (settingsToggleButton != null) {
            settingsToggleButton.setText(settingsVisible ? com.qxmatrix.terminallearning.TerminalUiLocale.t("收起系统设置") : com.qxmatrix.terminallearning.TerminalUiLocale.t("系统设置"));
        }
        if (settingsVisible) {
            scrollToView(settingsCard);
        }
    }

    void scrollToView(final View target) {
        if (rootScroll == null || target == null) return;
        rootScroll.post(new Runnable() {
            @Override public void run() {
                int[] targetLocation = new int[2];
                int[] scrollLocation = new int[2];
                target.getLocationInWindow(targetLocation);
                rootScroll.getLocationInWindow(scrollLocation);
                int targetY = rootScroll.getScrollY() + targetLocation[1] - scrollLocation[1] - dp(10);
                rootScroll.smoothScrollTo(0, Math.max(0, targetY));
            }
        });
    }

    @Override
    public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
        if (parent == layoutModeSpinner) {
            if (!suppressPreferenceCallbacks && layoutMode != position) {
                layoutMode = position;
                saveVisualPrefs();
                recreate();
            }
        } else if (parent == skinSpinner) {
            if (!suppressPreferenceCallbacks && skinIndex != position) {
                skinIndex = position;
                saveVisualPrefs();
                recreate();
            }
        } else if (parent == studentSpinner) {
            selectedStudent = position >= 0 && position < students.size() ? students.get(position) : null;
            applySelectedStudentState();
        } else if (parent == archiveSourceSpinner && !updatingArchiveSources) {
            if (position <= 0 || position - 1 >= archiveSourceProjects.size()) {
                showingProjectKnowledge = false;
                selectedKnowledgeProjectId = "";
                selectedKnowledgeProjectName = "";
                loadArchiveFiles();
            } else {
                LearningProject project = archiveSourceProjects.get(position - 1);
                loadProjectKnowledgeFiles(project);
            }
        } else if (parent == archiveCategorySpinner && suppressArchiveSpinnerSelection) {
            return;
        } else if (parent == archiveCategorySpinner) {
            selectedArchiveCategory = position;
            applyArchiveCategoryFilter();
        } else if (parent == archiveSpinner && suppressArchiveSpinnerSelection) {
            return;
        } else if (parent == archiveSpinner && position >= 0 && position < archiveFiles.size()) {
            loadArchiveFile(archiveFiles.get(position));
        }
    }

    @Override
    public void onNothingSelected(AdapterView<?> parent) {
        if (parent == studentSpinner) {
            selectedStudent = null;
            updateConversationImportUi();
            closeCourseBrowser();
            loadCourses();
            refreshCaptureUi();
        }
    }

    void connectAndLoadStudents() {
        List<String> candidates = connectionCandidates();
        if (candidates.size() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先填写主机服务地址。"));
            return;
        }
        status(candidates.size() > 1 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("正在自动尝试局域网和 Tailscale 主机地址...") : com.qxmatrix.terminallearning.TerminalUiLocale.t("正在连接主机服务..."));
        new Thread(new ConnectTask(this, candidates)).start();
    }

    void loadStudents() {
        String base = normalizedBaseUrl();
        String token = apiToken();
        if (base.length() == 0 || token.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请填写主机服务地址和 API Token。"));
            return;
        }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学生列表..."));
        new Thread(new TeacherBootstrapTask(this, base, token)).start();
    }

    void beginAuthorizationPolling() {
        loadStudents();
    }

    String dataToken() {
        return apiToken();
    }

    void loginStudent(String loginIdOrQr) {
        String value = loginIdOrQr == null ? "" : loginIdOrQr.trim();
        if (value.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u8bf7\u8f93\u5165\u5b66\u751f ID \u6216\u626b\u7801\u3002"));
            return;
        }
        if (normalizedBaseUrl().length() == 0 || apiToken().length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u8bf7\u5148\u8fde\u63a5 Windows \u4e3b\u673a\u3002"));
            return;
        }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u6b63\u5728\u8fdb\u5165\u5b66\u751f\u7a7a\u95f4..."));
        new Thread(new StudentLoginTask(this, normalizedBaseUrl(), apiToken(), value)).start();
    }

    void logoutStudent() {
        String captureState = captureStatus();
        if ("capturing".equals(captureState) || "paused".equals(captureState)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u8bf7\u5148\u7ed3\u675f\u5f53\u524d\u5c4f\u5e55\u91c7\u96c6\uff0c\u518d\u9000\u51fa\u5b66\u751f\u3002"));
            return;
        }
        if (dataToken().length() == 0) {
            clearStudentSession("\u5df2\u7ecf\u9000\u51fa\u5b66\u751f\u7a7a\u95f4\u3002");
            return;
        }
        new Thread(new StudentLogoutTask(this, normalizedBaseUrl(), dataToken())).start();
    }

    void changeTerminalMode(String mode) {
        terminalMode = "personal".equals(mode) ? "personal" : "shared";
        if ("shared".equals(terminalMode)) {
            getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE).edit()
                .putBoolean(AutoDeliveryJobService.KEY_ENABLED, false)
                .putString(AutoDeliveryJobService.KEY_LAST_RESULT, "已切换为共享终端，自动投递已关闭。")
                .apply();
            AutoDeliveryJobService.schedule(this);
        }
        updateStudentSessionUi();
        if (normalizedBaseUrl().length() == 0 || apiToken().length() == 0) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_TERMINAL_MODE, terminalMode).apply();
            return;
        }
        new Thread(new SetTerminalModeTask(this, normalizedBaseUrl(), apiToken(), terminalMode)).start();
    }

    void applyStudentSession(JSONObject payload, String error) {
        if (error != null) {
            clearStudentSession(error);
            status(error);
            return;
        }
        terminalMode = payload.optString("terminalMode", terminalMode);
        String token = payload.optString("token", studentSessionToken);
        if (token.length() > 0) studentSessionToken = token;
        JSONObject studentJson = payload.optJSONObject("student");
        List<Student> result = new ArrayList<Student>();
        if (studentJson != null) result.add(new Student(studentJson));
        List<LearningProject> projectResult = new ArrayList<LearningProject>();
        JSONArray projectArray = payload.optJSONArray("projects");
        if (projectArray != null) {
            for (int i = 0; i < projectArray.length(); i++) {
                JSONObject item = projectArray.optJSONObject(i);
                if (item != null) projectResult.add(new LearningProject(item));
            }
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_TERMINAL_MODE, terminalMode)
            .putString(PREF_STUDENT_SESSION_TOKEN, studentSessionToken)
            .apply();
        applyStudents(result, projectResult, null, false);
        updateStudentSessionUi();
        if (studentLoginInput != null) studentLoginInput.setText("");
    }

    void clearStudentSession(String message) {
        studentSessionToken = "";
        selectedStudent = null;
        students.clear();
        projects.clear();
        allArchiveFiles.clear();
        archiveFiles.clear();
        pendingSharedUris.clear();
        failedUploadUris.clear();
        captureUploadUrisInFlight.clear();
        closeCourseBrowser();
        courses.clear();
        renderCourses();
        if (courseStatusText != null) courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("教师端不提供课程模块。"));
        if (studentAdapter != null) { studentAdapter.clear(); studentAdapter.notifyDataSetChanged(); }
        if (archiveAdapter != null) { archiveAdapter.clear(); archiveAdapter.notifyDataSetChanged(); }
        currentMarkdown = "";
        updateMarkdownDisplay("\u8bf7\u5148\u626b\u7801\u6216\u8f93\u5165\u5b66\u751f ID\u3002");
        if (growthSummaryText != null) growthSummaryText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，可从 Windows 主机读取该学生的成长模型。"));
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(PREF_STUDENT_SESSION_TOKEN).apply();
        updateStudentSessionUi();
        updateSharedUploadButton();
        refreshCaptureUi();
        updateStudentProgressCard();
        if (message != null && message.length() > 0 && studentSessionText != null) studentSessionText.setText(message);
    }

    void updateStudentSessionUi() {
        boolean active = selectedStudent != null && dataToken().length() > 0;
        if (studentSessionText != null) {
            if (active) studentSessionText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生：") + selectedStudent.name + (selectedStudent.grade.length() > 0 ? " · " + com.qxmatrix.terminallearning.TerminalUiLocale.gradeCaption(selectedStudent.grade) : "") + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n可上传到学生资料库或其关联项目。"));
            else studentSessionText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接主机后读取全部学生；已缓存档案继续保留。") );
        }
        if (uploadButton != null) uploadButton.setEnabled(active);
        if (quickUploadButton != null) quickUploadButton.setEnabled(active);
        if (quickReportButton != null) quickReportButton.setEnabled(active);
        if (quickArchiveButton != null) quickArchiveButton.setEnabled(active);
        if (refreshGrowthButton != null) refreshGrowthButton.setEnabled(active);
        updateAutoDeliveryUi();
        updateStudentProgressCard();
    }

    void chooseAutoDeliveryFolder() {
        if (!"personal".equals(terminalMode)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("共享终端不启用自动投递，请先在系统设置切换为个人终端。"));
            return;
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(intent, REQUEST_AUTO_DELIVERY_FOLDER);
    }

    void chooseAutoDeliveryTarget() {
        if (!"personal".equals(terminalMode) || selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先使用个人终端进入已绑定学生。"));
            return;
        }
        final ArrayList<UploadTarget> targets = new ArrayList<UploadTarget>();
        targets.add(new UploadTarget("student", selectedStudent.id, selectedStudent.name + "原始资料库", selectedStudent.id));
        for (LearningProject project : projectsForSelectedStudent()) {
            targets.add(new UploadTarget("project", project.id, project.name + "项目原始资料库", selectedStudent.id));
        }
        SharedPreferences prefs = getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE);
        String selectedType = prefs.getString(AutoDeliveryJobService.KEY_TARGET_TYPE, "student");
        String selectedId = prefs.getString(AutoDeliveryJobService.KEY_TARGET_ID, selectedStudent.id);
        int checked = 0;
        final String[] labels = new String[targets.size()];
        for (int i = 0; i < targets.size(); i++) {
            labels[i] = targets.get(i).name;
            if (targets.get(i).type.equals(selectedType) && targets.get(i).id.equals(selectedId)) checked = i;
        }
        final int initial = checked;
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择自动投递位置"))
            .setSingleChoiceItems(labels, initial, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("保存"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int position = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    if (position < 0 || position >= targets.size()) position = initial;
                    UploadTarget target = targets.get(position);
                    getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE).edit()
                        .putString(AutoDeliveryJobService.KEY_STUDENT_ID, selectedStudent.id)
                        .putString(AutoDeliveryJobService.KEY_STUDENT_NAME, selectedStudent.name)
                        .putString(AutoDeliveryJobService.KEY_TARGET_TYPE, target.type)
                        .putString(AutoDeliveryJobService.KEY_TARGET_ID, target.id)
                        .putString(AutoDeliveryJobService.KEY_TARGET_NAME, target.name)
                        .apply();
                    updateAutoDeliveryUi();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void toggleAutoDelivery() {
        if (!"personal".equals(terminalMode) || selectedStudent == null || dataToken().length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递只适用于已连接学生的个人终端。"));
            return;
        }
        SharedPreferences prefs = getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(AutoDeliveryJobService.KEY_ENABLED, false);
        if (!enabled && prefs.getString(AutoDeliveryJobService.KEY_TREE_URI, "").length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择并授权自动投递文件夹。"));
            return;
        }
        SharedPreferences.Editor editor = prefs.edit().putBoolean(AutoDeliveryJobService.KEY_ENABLED, !enabled);
        if (!enabled) {
            String configuredStudent = prefs.getString(AutoDeliveryJobService.KEY_STUDENT_ID, "");
            if (!selectedStudent.id.equals(configuredStudent)) {
                editor.putString(AutoDeliveryJobService.KEY_STUDENT_ID, selectedStudent.id)
                    .putString(AutoDeliveryJobService.KEY_STUDENT_NAME, selectedStudent.name)
                    .putString(AutoDeliveryJobService.KEY_TARGET_TYPE, "student")
                    .putString(AutoDeliveryJobService.KEY_TARGET_ID, selectedStudent.id)
                    .putString(AutoDeliveryJobService.KEY_TARGET_NAME, selectedStudent.name + "原始资料库");
            }
            editor.putString(AutoDeliveryJobService.KEY_LAST_RESULT, "自动投递已启用，正在检查文件夹。不会删除本地文件。");
        } else {
            editor.putString(AutoDeliveryJobService.KEY_LAST_RESULT, "自动投递已关闭。");
        }
        editor.apply();
        AutoDeliveryJobService.schedule(this);
        if (!enabled) AutoDeliveryJobService.runNow(this, true);
        updateAutoDeliveryUi();
    }

    void runAutoDeliveryNow() {
        SharedPreferences prefs = getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE);
        if (!"personal".equals(terminalMode) || !prefs.getBoolean(AutoDeliveryJobService.KEY_ENABLED, false)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先在个人终端中启用自动投递。"));
            return;
        }
        prefs.edit().putString(AutoDeliveryJobService.KEY_LAST_RESULT, "正在检查文件夹…").apply();
        updateAutoDeliveryUi();
        AutoDeliveryJobService.runNow(this, true);
        autoDeliveryStatusText.postDelayed(new Runnable() {
            @Override public void run() { updateAutoDeliveryUi(); }
        }, 1800L);
        autoDeliveryStatusText.postDelayed(new Runnable() {
            @Override public void run() { updateAutoDeliveryUi(); }
        }, 6000L);
    }

    void updateAutoDeliveryUi() {
        if (autoDeliveryStatusText == null) return;
        SharedPreferences prefs = getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE);
        boolean personal = "personal".equals(terminalMode);
        boolean enabled = prefs.getBoolean(AutoDeliveryJobService.KEY_ENABLED, false);
        String folder = prefs.getString(AutoDeliveryJobService.KEY_TREE_NAME, "尚未选择文件夹");
        String target = prefs.getString(AutoDeliveryJobService.KEY_TARGET_NAME, selectedStudent == null ? "尚未选择投递位置" : selectedStudent.name + "原始资料库");
        String result = prefs.getString(AutoDeliveryJobService.KEY_LAST_RESULT, "尚未执行检查。");
        long checkedAt = prefs.getLong(AutoDeliveryJobService.KEY_LAST_CHECKED_AT, 0L);
        String checked = checkedAt > 0L ? android.text.format.DateFormat.format("yyyy-MM-dd HH:mm", new java.util.Date(checkedAt)).toString() : "尚未检查";
        if (!personal) {
            autoDeliveryStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("共享终端不启用自动投递，避免下一位学生沿用上一人的投递位置。普通文件仍可手动选择并上传。"));
        } else {
            autoDeliveryStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("文件夹：") + folder + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n投递到：") + target + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n状态：") + (enabled ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已启用") : com.qxmatrix.terminallearning.TerminalUiLocale.t("已关闭")) + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 最近检查：") + checked + "\n" + result);
        }
        autoDeliveryFolderButton.setEnabled(personal);
        autoDeliveryTargetButton.setEnabled(personal && selectedStudent != null);
        autoDeliveryToggleButton.setEnabled(personal && selectedStudent != null);
        autoDeliveryCheckButton.setEnabled(personal && enabled);
        autoDeliveryToggleButton.setText(enabled ? com.qxmatrix.terminallearning.TerminalUiLocale.t("关闭自动投递") : com.qxmatrix.terminallearning.TerminalUiLocale.t("启用自动投递"));
    }

    void scheduleAuthorizationPolling() {
        if (authorizationPollsRemaining <= 0 || nearbyHostButton == null) return;
        authorizationPollsRemaining -= 1;
        nearbyHostButton.postDelayed(new Runnable() {
            @Override public void run() {
                if (authorizationPollsRemaining >= 0) loadStudents();
            }
        }, 5000);
    }

    void loadArchiveFiles() {
        final long viewGeneration = ++archiveViewGeneration;
        showingProjectKnowledge = false;
        selectedKnowledgeProjectId = "";
        selectedKnowledgeProjectName = "";
        if (selectedStudent == null) {
            allArchiveFiles.clear();
            archiveFiles.clear();
            renderArchiveFileList();
            archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择学生。"));
            currentMarkdown = "";
            updateMarkdownDisplay("选择学生后可查看该学生的学情档案。");
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) return;
        allArchiveFiles.clear();
        archiveFiles.clear();
        renderArchiveFileList();
        new Thread(new LoadArchiveFilesTask(this, base, token, selectedStudent.id, viewGeneration)).start();
    }

    void refreshArchiveSources() {
        if (archiveSourceAdapter == null) return;
        updatingArchiveSources = true;
        archiveSourceProjects.clear();
        archiveSourceAdapter.clear();
        archiveSourceAdapter.add("我的学情档案");
        if (selectedStudent != null) {
            for (LearningProject project : projects) {
                if (!project.studentIds.contains(selectedStudent.id)) continue;
                archiveSourceProjects.add(project);
                archiveSourceAdapter.add("项目知识：" + project.name + ("sealed".equals(project.status) ? "（已封存）" : ""));
            }
        }
        archiveSourceAdapter.notifyDataSetChanged();
        int selected = 0;
        if (showingProjectKnowledge && selectedKnowledgeProjectId.length() > 0) {
            for (int i = 0; i < archiveSourceProjects.size(); i++) {
                if (selectedKnowledgeProjectId.equals(archiveSourceProjects.get(i).id)) selected = i + 1;
            }
        }
        archiveSourceSpinner.setSelection(selected, false);
        updatingArchiveSources = false;
    }

    void openProjectMaterialsCenter() {
        refreshArchiveSources();
        if (archiveSourceProjects.isEmpty()) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生还没有关联项目资料。"));
            return;
        }
        final List<LearningProject> available = new ArrayList<LearningProject>(archiveSourceProjects);
        if (available.size() == 1) {
            openProjectMaterialsProject(available.get(0));
            return;
        }
        String[] labels = new String[available.size()];
        for (int i = 0; i < available.size(); i++) {
            LearningProject item = available.get(i);
            labels[i] = item.name;
        }
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择项目"))
            .setItems(labels, new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    if (which >= 0 && which < available.size()) openProjectMaterialsProject(available.get(which));
                }
            }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show();
    }

    void openProjectMaterialsProject(final LearningProject project) {
        if (project == null) return;
        openProjectKnowledgeDialog(project);
    }

    void openStudentArchiveDialog() {
        if (selectedStudent == null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。")); return; }
        final String studentId = selectedStudent.id;
        final String studentName = selectedStudent.name;
        final String base = normalizedBaseUrl();
        final String token = dataToken();
        if (base.length() == 0 || token.length() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先连接主机并选择学生。")); return; }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取学情档案目录..."));
        new Thread(new Runnable() { @Override public void run() {
            List<ArchiveFile> files = new ArrayList<ArchiveFile>(); String error = null;
            try {
                JSONObject json = getJson(base + "/api/students/" + safeEncode(studentId) + "/archive/files", token);
                files = readableMarkdownFiles(json.optJSONArray("files"));
            } catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final List<ArchiveFile> result = files; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (selectedStudent == null || !studentId.equals(selectedStudent.id)) return;
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情档案读取失败：") + failure); return; }
                showReadOnlyFilePicker(studentName + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 学情档案"), result, new ReadOnlyFileSelection() {
                    @Override public void open(ArchiveFile file) {
                        loadReadOnlyFileDialog(studentName + " · " + file.name,
                            base + "/api/students/" + safeEncode(studentId) + "/archive/file?path=" + safeEncode(file.path), token);
                    }
                });
            }});
        }}).start();
    }

    void openProjectKnowledgeDialog(final LearningProject project) {
        if (selectedStudent == null || project == null || !project.studentIds.contains(selectedStudent.id)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生没有关联该项目。")); return;
        }
        final String expectedStudentId = selectedStudent.id;
        final String base = normalizedBaseUrl();
        final String token = dataToken();
        if (base.length() == 0 || token.length() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先连接主机并选择学生。")); return; }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取“") + project.name + com.qxmatrix.terminallearning.TerminalUiLocale.t("”项目知识..."));
        new Thread(new Runnable() { @Override public void run() {
            List<ArchiveFile> files = new ArrayList<ArchiveFile>(); String error = null;
            try {
                JSONObject json = getJson(base + "/api/projects/" + safeEncode(project.id) + "/archive/files", token);
                files = readableMarkdownFiles(json.optJSONArray("files"));
            } catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final List<ArchiveFile> result = files; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (selectedStudent == null || !expectedStudentId.equals(selectedStudent.id)) return;
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目知识读取失败：") + failure); return; }
                showReadOnlyFilePicker(project.name + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 项目知识"), result, new ReadOnlyFileSelection() {
                    @Override public void open(ArchiveFile file) {
                        loadReadOnlyFileDialog(project.name + " · " + file.name,
                            base + "/api/projects/" + safeEncode(project.id) + "/archive/file?path=" + safeEncode(file.path), token);
                    }
                });
            }});
        }}).start();
    }

    interface ReadOnlyFileSelection { void open(ArchiveFile file); }

    List<ArchiveFile> readableMarkdownFiles(JSONArray array) {
        List<ArchiveFile> result = new ArrayList<ArchiveFile>();
        if (array == null) return result;
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i); if (item == null) continue;
            ArchiveFile file = new ArchiveFile(item);
            String lower = file.path == null ? "" : file.path.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".md") && !lower.endsWith("/agent.md") && !lower.endsWith("/log.md")
                && !lower.equals("agent.md") && !lower.equals("log.md")) result.add(file);
        }
        return result;
    }

    void showReadOnlyFilePicker(String title, final List<ArchiveFile> files, final ReadOnlyFileSelection selection) {
        if (files == null || files.size() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前没有可查看的知识文件。")); return; }
        String[] labels = new String[files.size()];
        for (int i = 0; i < files.size(); i++) labels[i] = fileListLabel(files.get(i));
        new AlertDialog.Builder(this).setTitle(title).setItems(labels, new DialogInterface.OnClickListener() {
            @Override public void onClick(DialogInterface dialog, int which) {
                if (which >= 0 && which < files.size()) selection.open(files.get(which));
            }
        }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).show();
    }

    void loadReadOnlyFileDialog(final String title, final String url, final String token) {
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取“") + title + "”...");
        new Thread(new Runnable() { @Override public void run() {
            String content = ""; String error = null;
            try { content = getJson(url, token).optString("content", ""); }
            catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final String body = content; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("文件读取失败：") + failure); return; }
                showCollaborationTextDialog(title, "只读内容 · 来自 Windows 主机", body.length() == 0 ? "该文件暂无正文。" : body);
            }});
        }}).start();
    }

    void selectStudentArchiveSource() {
        showingProjectKnowledge = false;
        selectedKnowledgeProjectId = "";
        selectedKnowledgeProjectName = "";
        if (archiveSourceSpinner != null) archiveSourceSpinner.setSelection(0, false);
    }

    void loadProjectKnowledgeFiles(LearningProject project) {
        if (selectedStudent == null || project == null || !project.studentIds.contains(selectedStudent.id)) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生没有关联该项目。"));
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        showingProjectKnowledge = true;
        final long viewGeneration = ++archiveViewGeneration;
        selectedKnowledgeProjectId = project.id;
        selectedKnowledgeProjectName = project.name;
        allArchiveFiles.clear();
        archiveFiles.clear();
        renderArchiveFileList();
        archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取“") + project.name + com.qxmatrix.terminallearning.TerminalUiLocale.t("”项目知识..."));
        new Thread(new LoadProjectKnowledgeFilesTask(this, base, token, selectedStudent.id, project, viewGeneration)).start();
    }

    void loadArchiveFile(ArchiveFile file) {
        if (selectedStudent == null) return;
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) return;
        final long viewGeneration = ++archiveViewGeneration;
        if (showingProjectKnowledge && selectedKnowledgeProjectId.length() > 0) {
            new Thread(new LoadProjectKnowledgeFileTask(this, base, token, selectedStudent.id, selectedKnowledgeProjectId, selectedKnowledgeProjectName, file, viewGeneration)).start();
        } else {
            new Thread(new LoadArchiveFileTask(this, base, token, selectedStudent.id, file, viewGeneration)).start();
        }
    }

    void loadLearningReports() {
        if (selectedStudent == null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在同步学情报告..."));
        new Thread(new LoadLearningReportsTask(this, base, token, selectedStudent.id)).start();
    }

    void loadGrowthSummary() {
        if (selectedStudent == null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取成长模型..."));
        new Thread(new LoadGrowthSummaryTask(this, base, token, selectedStudent.id)).start();
    }

    void applyGrowthSummary(JSONObject payload, String error) {
        if (growthSummaryText == null) return;
        if (error != null) {
            growthSummaryText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型读取失败：") + error);
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型读取失败：") + error);
            return;
        }
        String fallbackMarkdown = payload == null ? "" : payload.optString("fallbackMarkdown", "");
        if (fallbackMarkdown.length() > 0) {
            String readable = readableGrowthMarkdown(fallbackMarkdown);
            growthSummaryText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型已同步 · 点击“查看成长模型”阅读详情"));
            showCollaborationTextDialog(com.qxmatrix.terminallearning.TerminalUiLocale.t("能力模型"), "主机兼容模式", readable);
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型已更新（兼容模式）。"));
            return;
        }
        JSONObject summary = payload == null ? null : payload.optJSONObject("summary");
        JSONArray abilities = payload == null ? null : payload.optJSONArray("abilities");
        JSONArray projectItems = payload == null ? null : payload.optJSONArray("projects");
        JSONArray evidence = payload == null ? null : payload.optJSONArray("recentEvidence");
        StringBuilder text = new StringBuilder();
        text.append("成长证据 ").append(summary == null ? 0 : summary.optInt("evidenceCount", 0))
            .append(" 条 · 已确认 ").append(summary == null ? 0 : summary.optInt("confirmedCount", 0))
            .append(" 条 · 观察中 ").append(summary == null ? 0 : summary.optInt("watchingCount", 0)).append(" 条\n");
        text.append("能力维度 ").append(summary == null ? 0 : summary.optInt("abilityCount", 0))
            .append(" 个 · 关联项目 ").append(summary == null ? 0 : summary.optInt("projectCount", 0)).append(" 个\n\n");
        text.append("## 能力画像\n");
        if (abilities == null || abilities.length() == 0) {
            text.append("- 暂无已形成的能力画像。\n");
        } else {
            for (int i = 0; i < abilities.length() && i < 8; i++) {
                JSONObject item = abilities.optJSONObject(i);
                if (item == null) continue;
                text.append("- ").append(item.optString("name", "待标注"))
                    .append("：").append(item.optString("maturityLabel", "证据不足"))
                    .append("，").append(item.optString("trendLabel", "尚不足以判断"))
                    .append("；证据 ").append(item.optInt("evidenceCount", 0)).append(" 条\n");
            }
        }
        text.append("\n## 项目贡献\n");
        if (projectItems == null || projectItems.length() == 0) {
            text.append("- 暂无项目贡献记录。\n");
        } else {
            for (int i = 0; i < projectItems.length() && i < 6; i++) {
                JSONObject item = projectItems.optJSONObject(i);
                if (item == null) continue;
                text.append("- ").append(item.optString("projectName", "未命名项目"))
                    .append("：").append(item.optString("reviewStatusLabel", "积累中"))
                    .append("；已确认 ").append(item.optInt("confirmedEvidenceCount", 0))
                    .append("/").append(item.optInt("evidenceCount", 0)).append(" 条\n");
            }
        }
        text.append("\n## 近期成长证据\n");
        if (evidence == null || evidence.length() == 0) {
            text.append("- 暂无已确认或观察中的成长证据。");
        } else {
            for (int i = 0; i < evidence.length() && i < 6; i++) {
                JSONObject item = evidence.optJSONObject(i);
                if (item == null) continue;
                text.append("- ").append(item.optString("title", "成长证据"))
                    .append("（").append(item.optString("statusLabel", "观察中"));
                String ability = item.optString("ability", "");
                if (ability.length() > 0) text.append(" · ").append(ability);
                text.append("）");
                if (i + 1 < evidence.length() && i < 5) text.append("\n");
            }
        }
        String summaryLine = "成长证据 " + (summary == null ? 0 : summary.optInt("evidenceCount", 0))
            + " 条 · 能力维度 " + (summary == null ? 0 : summary.optInt("abilityCount", 0))
            + " 个 · 关联项目 " + (summary == null ? 0 : summary.optInt("projectCount", 0)) + " 个";
        growthSummaryText.setText(summaryLine + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n点击“查看成长模型”阅读详情。"));
        showCollaborationTextDialog(com.qxmatrix.terminallearning.TerminalUiLocale.t("能力模型"), summaryLine, text.toString());
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("成长模型已更新。"));
    }

    String readableGrowthMarkdown(String markdown) {
        String updatedAt = "";
        String evidenceCount = "0";
        String confirmedCount = "0";
        String watchingCount = "0";
        String abilityCount = "0";
        String projectCount = "0";
        String section = "";
        int abilityRows = 0;
        int projectRows = 0;
        StringBuilder abilities = new StringBuilder();
        StringBuilder projects = new StringBuilder();
        String[] lines = (markdown == null ? "" : markdown).replace("\r", "").split("\n");
        for (String sourceLine : lines) {
            String line = sourceLine == null ? "" : sourceLine.trim();
            if (line.length() == 0) continue;
            if (line.startsWith("生成时间：")) {
                updatedAt = line.substring("生成时间：".length()).trim();
                continue;
            }
            if (line.matches("^##\\s+总览.*")) { section = "summary"; continue; }
            if (line.matches("^##\\s+能力画像.*")) { section = "abilities"; continue; }
            if (line.matches("^##\\s+项目贡献.*")) { section = "projects"; continue; }
            if (line.startsWith("## ") || line.startsWith(">")) { section = ""; continue; }
            if (line.matches("^\\|\\s*[-:| ]+\\s*\\|$")) continue;
            String[] cells = growthTableCells(line);
            if (cells.length < 2) continue;
            if ("summary".equals(section) && !"指标".equals(cells[0])) {
                if ("成长证据".equals(cells[0])) evidenceCount = cells[1];
                else if ("已确认".equals(cells[0])) confirmedCount = cells[1];
                else if ("观察中".equals(cells[0])) watchingCount = cells[1];
                else if ("能力维度".equals(cells[0])) abilityCount = cells[1];
                else if ("关联项目".equals(cells[0])) projectCount = cells[1];
            } else if ("abilities".equals(section) && cells.length >= 5 && !"能力".equals(cells[0]) && abilityRows < 8) {
                if (abilities.length() > 0) abilities.append("\n");
                abilities.append("- ").append(cells[0].length() == 0 ? "待标注" : cells[0])
                    .append("：").append(growthMaturityLabel(cells[1]))
                    .append("，").append(growthTrendLabel(cells[2]))
                    .append("；证据 ").append(cells[3]).append(" 条")
                    .append("，已确认 ").append(cells[4]).append(" 条");
                if (cells.length > 5) {
                    String names = safeGrowthNames(cells[5]);
                    if (names.length() > 0) abilities.append("；项目 ").append(names);
                }
                abilityRows++;
            } else if ("projects".equals(section) && cells.length >= 4 && !"项目".equals(cells[0]) && projectRows < 6) {
                if (projects.length() > 0) projects.append("\n");
                projects.append("- ").append(cells[0].length() == 0 ? "未命名项目" : cells[0])
                    .append("：").append(growthProjectStatusLabel(cells[1]))
                    .append("；已确认 ").append(cells[3]).append("/").append(cells[2]).append(" 条");
                projectRows++;
            }
        }
        StringBuilder text = new StringBuilder();
        if (updatedAt.length() > 0) text.append("更新时间：").append(updatedAt).append("\n");
        text.append("成长证据 ").append(evidenceCount).append(" 条 · 已确认 ").append(confirmedCount)
            .append(" 条 · 观察中 ").append(watchingCount).append(" 条\n")
            .append("能力维度 ").append(abilityCount).append(" 个 · 关联项目 ").append(projectCount).append(" 个\n\n")
            .append("## 能力画像\n").append(abilities.length() == 0 ? "- 暂无已形成的能力画像。" : abilities.toString())
            .append("\n\n## 项目贡献\n").append(projects.length() == 0 ? "- 暂无项目贡献记录。" : projects.toString());
        return text.toString();
    }

    String[] growthTableCells(String line) {
        String value = line == null ? "" : line.trim();
        if (!value.startsWith("|") || !value.endsWith("|")) return new String[0];
        String[] cells = value.substring(1, value.length() - 1).split("\\|", -1);
        for (int i = 0; i < cells.length; i++) cells[i] = cells[i].trim();
        return cells;
    }

    String growthMaturityLabel(String value) {
        if ("established".equals(value)) return "已形成";
        if ("emerging".equals(value)) return "正在形成";
        if ("observing".equals(value)) return "观察中";
        return "证据不足";
    }

    String growthTrendLabel(String value) {
        if ("improving".equals(value)) return "持续增强";
        if ("stable".equals(value)) return "保持稳定";
        return "尚不足以判断";
    }

    String growthProjectStatusLabel(String value) {
        if ("published".equals(value)) return "已发布";
        if ("not_started".equals(value)) return "尚无成长证据";
        return "积累中";
    }

    String safeGrowthNames(String value) {
        StringBuilder safe = new StringBuilder();
        String[] names = (value == null ? "" : value).split("[、,，]");
        for (String source : names) {
            String name = source == null ? "" : source.trim();
            if (name.length() == 0 || "-".equals(name) || name.matches("^[A-Za-z]:[\\\\/].*") || name.contains(":\\")) continue;
            if (safe.length() > 0) safe.append("、");
            safe.append(name);
            if (safe.length() > 80) break;
        }
        return safe.toString();
    }

    void loadLearningReport(String reportId) {
        if (selectedStudent == null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        selectedReportId = reportId;
        final long viewGeneration = ++archiveViewGeneration;
        updateReportButtonSelection();
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取") + reportTitleForId(reportId) + "...");
        new Thread(new LoadLearningReportTask(this, base, token, selectedStudent.id, reportId, viewGeneration)).start();
    }

    void applyLearningReportDialog(String title, String content, String error, String studentId, String path,
                                   String statusValue, String updatedAt, long viewGeneration) {
        if (viewGeneration != archiveViewGeneration) return;
        String body = content == null ? "" : content;
        boolean cached = false;
        if (error != null) {
            body = cachedMarkdown(studentId, path);
            cached = body != null && body.length() > 0;
            if (!cached) {
                showCollaborationTextDialog(title, "读取失败", "读取失败：" + collaborationFeatureError(error));
                status(com.qxmatrix.terminallearning.TerminalUiLocale.t("学情报告读取失败：") + collaborationFeatureError(error));
                return;
            }
        }
        String statusLabel = "published".equals(statusValue) ? "已发布"
            : (statusValue == null || statusValue.length() == 0 ? "状态未标注" : statusValue);
        String metadata = (cached ? "离线缓存" : statusLabel)
            + (updatedAt == null || updatedAt.length() == 0 ? "" : " · 更新 " + updatedAt);
        showCollaborationTextDialog(title, metadata, body.length() == 0 ? "该报告暂无正文。" : body);
        status(cached ? com.qxmatrix.terminallearning.TerminalUiLocale.t("正文读取失败，已显示最近离线缓存。") : title + com.qxmatrix.terminallearning.TerminalUiLocale.t("已打开。"));
    }

    void updateReportButtonSelection() {
        styleSelectableButton(reportProfileButton, "profile".equals(selectedReportId));
        styleSelectableButton(reportDailyButton, "daily".equals(selectedReportId));
        styleSelectableButton(reportChangesButton, "changes".equals(selectedReportId));
        styleSelectableButton(reportStageButton, "stage".equals(selectedReportId));
    }

    void styleSelectableButton(Button target, boolean selected) {
        if (target == null) return;
        int normal = selected ? accentColor() : accentLightColor();
        int pressed = selected ? mixColor(normal, Color.BLACK, 0.14f) : mixColor(normal, accentColor(), 0.18f);
        int disabled = Color.rgb(228, 234, 232);
        int[][] states = new int[][] {
            new int[] {-android.R.attr.state_enabled},
            new int[] {android.R.attr.state_pressed},
            new int[] {}
        };
        target.setTextColor(selected ? Color.WHITE : accentColor());
        target.setBackgroundTintList(new ColorStateList(states, new int[] {disabled, pressed, normal}));
        target.setSelected(selected);
        target.refreshDrawableState();
    }

    ArchiveFile reportArchiveFile(String reportId) {
        return new ArchiveFile(reportTitleForId(reportId) + ".md", "学情报告/" + reportFileNameForId(reportId));
    }

    String reportTitleForId(String reportId) {
        if ("changes".equals(reportId)) return "历史变化";
        if ("daily".equals(reportId)) return "每日行动建议";
        if ("stage".equals(reportId)) return "阶段总结";
        return "整体画像";
    }

    String reportFileNameForId(String reportId) {
        if ("changes".equals(reportId)) return "历史变化.md";
        if ("daily".equals(reportId)) return "每日行动建议.md";
        if ("stage".equals(reportId)) return "阶段总结.md";
        return "整体画像.md";
    }

    void pickMaterial() {
        if (selectedStudent == null && students.size() > 0) {
            int position = studentSpinner == null ? 0 : Math.max(0, studentSpinner.getSelectedItemPosition());
            selectedStudent = students.get(Math.min(position, students.size() - 1));
        }
        if (selectedStudent == null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未取得学生列表，无法确定资料归属。请先刷新学生或检查教师端授权。"));
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先刷新并选择学生。"));
            return;
        }
        String[] options = pendingSharedUris.size() > 0
            ? new String[] {"选择文件", "选择图片/截图", "拍照上传", "扫描 Downloads 最近文件", "上传已分享资料(" + pendingSharedUris.size() + ")"}
            : new String[] {"选择文件", "选择图片/截图", "拍照上传", "扫描 Downloads 最近文件"};
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传资料到主机"))
            .setItems(options, new UploadOptionClickListener(this))
            .show();
    }

    void startPickFiles() {
        Intent openDocument = buildFilePickIntent(Intent.ACTION_OPEN_DOCUMENT);
        if (launchPicker(openDocument, REQUEST_PICK_MATERIAL, "选择要上传到主机的学习资料")) return;

        Intent getContent = buildFilePickIntent(Intent.ACTION_GET_CONTENT);
        if (launchPicker(getContent, REQUEST_PICK_MATERIAL, "选择要上传到主机的学习资料")) return;

        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前平板的系统文件选择器不可用。可改用“选择图片/截图”“拍照上传”“扫描 Downloads 最近文件”，或从文件管理器分享文件到教育管家。"));
        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("系统文件选择器不可用，请改用其他上传方式。"));
    }

    Intent buildFilePickIntent(String action) {
        Intent intent = new Intent(action);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.putExtra(Intent.EXTRA_MIME_TYPES, MATERIAL_MIME_TYPES);
        return intent;
    }

    boolean launchPicker(Intent intent, int requestCode, String title) {
        try {
            startActivityForResult(Intent.createChooser(intent, title), requestCode);
            return true;
        } catch (Exception error) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("打开系统文件选择器失败：") + safeErrorMessage(error));
            return false;
        }
    }

    String safeErrorMessage(Exception error) {
        if (error == null) return "未知错误";
        String message = error.getMessage();
        return message == null || message.trim().length() == 0
            ? error.getClass().getSimpleName()
            : message.trim();
    }

    void discoverNearbyHosts() {
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在查找同一局域网内的 AI 教育管家主机..."));
        nearbyHostButton.setEnabled(false);
        new Thread(new NearbyHostDiscoveryTask(this)).start();
    }

    void toggleWaitForHostInvite() {
        if (waitingForHostInvite) {
            stopWaitingForHostInvite();
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已停止等待主机连接。"));
            return;
        }
        waitingForHostInvite = true;
        acquireTabletDiscoveryMulticastLock();
        waitHostButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("停止等待主机"));
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在等待 Windows 主机发现本平板。固定平板码：") + tabletMachineCode());
        new Thread(new Runnable() {
            @Override public void run() { runTabletDiscoveryListener(); }
        }).start();
    }

    void stopWaitingForHostInvite() {
        waitingForHostInvite = false;
        DatagramSocket socket = tabletDiscoverySocket;
        tabletDiscoverySocket = null;
        if (socket != null) socket.close();
        releaseTabletDiscoveryMulticastLock();
        if (waitHostButton != null) runOnUiThread(new Runnable() {
            @Override public void run() { waitHostButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("等待主机连接")); }
        });
    }

    void acquireTabletDiscoveryMulticastLock() {
        if (tabletDiscoveryMulticastLock != null && tabletDiscoveryMulticastLock.isHeld()) return;
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi == null) return;
            tabletDiscoveryMulticastLock = wifi.createMulticastLock("ai-edu-manager-tablet-discovery");
            tabletDiscoveryMulticastLock.setReferenceCounted(false);
            tabletDiscoveryMulticastLock.acquire();
        } catch (Exception error) {
            tabletDiscoveryMulticastLock = null;
        }
    }

    void releaseTabletDiscoveryMulticastLock() {
        WifiManager.MulticastLock lock = tabletDiscoveryMulticastLock;
        tabletDiscoveryMulticastLock = null;
        if (lock == null) return;
        try {
            if (lock.isHeld()) lock.release();
        } catch (Exception ignored) {
        }
    }

    void announceTabletDiscoveryPresence(DatagramSocket socket) {
        if (socket == null || socket.isClosed()) return;
        try {
            byte[] data = tabletDiscoveryPayload().toString().getBytes("UTF-8");
            socket.send(new DatagramPacket(data, data.length, InetAddress.getByName("255.255.255.255"), HOST_DISCOVERY_PORT));
        } catch (Exception ignored) {
        }
    }

    void runTabletDiscoveryListener() {
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket(null);
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(HOST_DISCOVERY_PORT));
            socket.setBroadcast(true);
            socket.setSoTimeout(700);
            tabletDiscoverySocket = socket;
            announceTabletDiscoveryPresence(socket);
            long lastPresenceAt = System.currentTimeMillis();
            while (waitingForHostInvite) {
                try {
                    byte[] buffer = new byte[16384];
                    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                    socket.receive(packet);
                    String text = new String(packet.getData(), 0, packet.getLength(), "UTF-8");
                    JSONObject json = new JSONObject(text);
                    String type = json.optString("type", "");
                    if (HOST_DISCOVERY_REQUEST_V2.equals(type)) {
                        String role = json.optString("searchRole", "tablet");
                        if ("tablet".equals(role) || "all".equals(role)) {
                            JSONObject response = tabletDiscoveryPayload();
                            byte[] data = response.toString().getBytes("UTF-8");
                            socket.send(new DatagramPacket(data, data.length, packet.getAddress(), packet.getPort()));
                        }
                    } else if ("AI_EDU_MANAGER_PAIR_INVITE".equals(type)
                        && deviceId().equals(json.optString("targetTabletId", ""))) {
                        final JSONObject invite = json;
                        final String senderAddress = packet.getAddress().getHostAddress();
                        runOnUiThread(new Runnable() {
                            @Override public void run() { showHostPairInvite(invite, senderAddress); }
                        });
                    }
                } catch (SocketTimeoutException ignored) {
                }
                if (System.currentTimeMillis() - lastPresenceAt >= 2000) {
                    announceTabletDiscoveryPresence(socket);
                    lastPresenceAt = System.currentTimeMillis();
                }
            }
        } catch (final Exception error) {
            if (waitingForHostInvite) runOnUiThread(new Runnable() {
                @Override public void run() { status(com.qxmatrix.terminallearning.TerminalUiLocale.t("等待主机连接失败：") + safeErrorMessage(error)); }
            });
        } finally {
            if (socket != null) socket.close();
            if (tabletDiscoverySocket == socket) {
                tabletDiscoverySocket = null;
                waitingForHostInvite = false;
                releaseTabletDiscoveryMulticastLock();
                runOnUiThread(new Runnable() {
                    @Override public void run() { if (waitHostButton != null) waitHostButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("等待主机连接")); }
                });
            }
        }
    }

    JSONObject tabletDiscoveryPayload() throws Exception {
        JSONObject json = new JSONObject();
        json.put("type", "AI_EDU_MANAGER_DISCOVERY");
        json.put("protocolVersion", PAIR_PROTOCOL_VERSION);
        json.put("role", "tablet");
        json.put("deviceId", deviceId());
        json.put("machineCode", tabletMachineCode());
        json.put("displayName", deviceName());
        json.put("appVersion", VERSION_NAME);
        json.put("discoveryPort", HOST_DISCOVERY_PORT);
        json.put("deviceRole", "teacher");
        json.put("capabilities", teacherCapabilities());
        return json;
    }

    JSONArray teacherCapabilities() {
        JSONArray capabilities = new JSONArray();
        capabilities.put("pair-request-v2");
        capabilities.put("bidirectional-discovery-v2");
        capabilities.put("teacher-terminal-v1");
        return capabilities;
    }

    void showHostPairInvite(final JSONObject invite, String senderAddress) {
        if (!waitingForHostInvite) return;
        final String hostName = invite.optString("hostName", "AI教育管家主机");
        final String hostCode = invite.optString("hostMachineCode", "");
        rememberHostIdentity(invite.optString("hostId", ""), hostCode, hostName);
        final int port = invite.optInt("port", 18777);
        final String base = "http://" + senderAddress + ":" + port;
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机请求连接"))
            .setMessage(hostName + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n固定主机码：") + hostCode + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n地址：") + senderAddress + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n\n确认是您正在操作的主机后再接受。"))
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("接受"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在接受 ") + hostName + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 的连接邀请..."));
                    new Thread(new PairInviteDecisionTask(MainActivity.this, base, invite, true)).start();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("拒绝"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    new Thread(new PairInviteDecisionTask(MainActivity.this, base, invite, false)).start();
                }
            })
            .show();
    }

    void showNearbyHosts(List<NearbyHost> hosts, String error) {
        nearbyHostButton.setEnabled(true);
        if (error != null && error.length() > 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("查找附近主机失败：") + error);
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未能完成附近主机搜索。"));
            return;
        }
        if (hosts == null || hosts.size() == 0) {
            lastNearbyHosts.clear();
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("未发现局域网主机。请确认 Windows 主机服务已启动、平板与电脑连接同一 Wi-Fi；当前网络也可能禁止局域网广播。"));
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未发现附近主机。"));
            return;
        }
        lastNearbyHosts.clear();
        lastNearbyHosts.addAll(hosts);
        final List<NearbyHost> found = hosts;
        String[] labels = new String[found.size()];
        for (int i = 0; i < found.size(); i++) {
            NearbyHost host = found.get(i);
            labels[i] = host.name + " · 在线" + (host.version.length() > 0 ? " · Windows " + host.version : "") + "\n" + host.primaryUrl();
            if (host.protocolVersion >= 2 && host.machineCode.length() > 0) {
                labels[i] = host.name + " · " + host.machineCode + " · 在线" + (host.version.length() > 0 ? " · Windows " + host.version : "") + "\n" + host.primaryUrl();
            }
        }
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("发现 ") + found.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 台附近主机，请选择要连接的电脑。"));
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择附近主机"))
            .setItems(labels, new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    startNearbyHostPair(found.get(which));
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void startNearbyHostPair(NearbyHost host) {
        if (host == null) return;
        if (host.protocolVersion >= 2 && host.deviceId.length() > 0 && host.machineCode.startsWith("H-")) {
            rememberHostIdentity(host.deviceId, host.machineCode, host.name);
            serverInput.setText(host.primaryUrl());
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已向 ") + host.name + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 发送连接请求，请在 Windows 主机端点击接受。"));
            new Thread(new PairRequestV2Task(MainActivity.this, host)).start();
        } else {
            promptNearbyHostPairCode(host);
        }
    }

    void filterNearbyHostsByCode() {
        final EditText codeInput = new EditText(this);
        codeInput.setHint(com.qxmatrix.terminallearning.TerminalUiLocale.t("例如 H-ABCD-2345"));
        codeInput.setSingleLine(true);
        codeInput.setPadding(dp(16), dp(8), dp(16), dp(8));
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("按固定主机码筛选"))
            .setMessage(lastNearbyHosts.size() == 0
                ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请先点击“查找局域网主机”。如果网络禁止广播，可继续使用二维码或粘贴连接信息。")
                : com.qxmatrix.terminallearning.TerminalUiLocale.t("输入主机端显示的固定主机码，从本次发现结果中筛选。"))
            .setView(codeInput)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("筛选"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    String query = codeInput.getText().toString().trim().toUpperCase();
                    if (query.length() == 0) {
                        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请输入固定主机码。"));
                        return;
                    }
                    ArrayList<NearbyHost> matches = new ArrayList<NearbyHost>();
                    for (NearbyHost host : lastNearbyHosts) {
                        if (host.protocolVersion >= 2
                            && host.deviceId.length() > 0
                            && host.machineCode.toUpperCase().contains(query)) matches.add(host);
                    }
                    if (matches.size() == 1) {
                        startNearbyHostPair(matches.get(0));
                    } else if (matches.size() > 1) {
                        showNearbyHosts(matches, "");
                    } else {
                        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("本次发现结果中没有主机码 ") + query + com.qxmatrix.terminallearning.TerminalUiLocale.t("。请重新查找或使用其他连接方式。"));
                        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未找到匹配主机。"));
                    }
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void promptNearbyHostPairCode(final NearbyHost host) {
        final EditText codeInput = new EditText(this);
        codeInput.setHint(com.qxmatrix.terminallearning.TerminalUiLocale.t("输入 Windows 端显示的6位配对码"));
        codeInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        codeInput.setSingleLine(true);
        codeInput.setPadding(dp(16), dp(8), dp(16), dp(8));
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接 ") + host.name)
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("请在 Windows 主机的“平板配对码”区域查看6位短码。"))
            .setView(codeInput)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    String code = codeInput.getText().toString().trim();
                    if (!code.matches("\\d{6}")) {
                        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请输入6位配对码。"));
                        return;
                    }
                    serverInput.setText(host.primaryUrl());
                    status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在向 ") + host.name + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 确认配对..."));
                    new Thread(new PairConfirmTask(MainActivity.this, host.urls, code)).start();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void startPairScan() {
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, "edu-pair-qr-" + System.currentTimeMillis() + ".jpg");
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/AI教育管家");
            }
            pendingPairQrUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (pendingPairQrUri == null) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法创建扫码照片文件，请改用粘贴连接信息。"));
                return;
            }
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, pendingPairQrUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, REQUEST_CAPTURE_PAIR_QR);
        } catch (Exception error) {
            pendingPairQrUri = null;
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开相机识别二维码，请点击“粘贴连接信息”粘贴 Windows 主机二维码内容。"));
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("二维码拍照识别不可用：请在 Windows 主机端点击“复制扫码内容”，再回到平板点击“粘贴连接信息”。"));
        }
    }

    void startStudentLoginScan() {
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, "edu-student-login-" + System.currentTimeMillis() + ".jpg");
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/AI\u6559\u80b2\u7ba1\u5bb6");
            }
            pendingPairQrUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (pendingPairQrUri == null) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u65e0\u6cd5\u521b\u5efa\u626b\u7801\u7167\u7247\uff0c\u8bf7\u76f4\u63a5\u8f93\u5165\u5b66\u751f ID\u3002"));
                return;
            }
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, pendingPairQrUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, REQUEST_CAPTURE_STUDENT_QR);
        } catch (Exception error) {
            pendingPairQrUri = null;
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u65e0\u6cd5\u6253\u5f00\u76f8\u673a\uff0c\u8bf7\u76f4\u63a5\u8f93\u5165\u5b66\u751f ID\u3002"));
        }
    }

    String decodeQrFromUri(Uri uri) throws Exception {
        InputStream boundsInput = openUriInput(uri);
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeStream(boundsInput, null, options);
        if (boundsInput != null) boundsInput.close();
        int maxSide = Math.max(options.outWidth, options.outHeight);
        int sampleSize = 1;
        while (maxSide / sampleSize > 1800) sampleSize *= 2;
        options = new BitmapFactory.Options();
        options.inSampleSize = sampleSize;
        InputStream input = openUriInput(uri);
        Bitmap bitmap = BitmapFactory.decodeStream(input, null, options);
        if (input != null) input.close();
        if (bitmap == null) throw new Exception("照片读取失败");
        String decoded = tryDecodeQrBitmap(bitmap);
        if (decoded.length() > 0) return decoded;
        throw new Exception("未识别到二维码，请让二维码尽量占满取景框并保持清晰");
    }

    String tryDecodeQrBitmap(Bitmap bitmap) {
        ArrayList<Bitmap> candidates = new ArrayList<Bitmap>();
        candidates.add(bitmap);
        candidates.add(scaleBitmap(bitmap, Math.min(2400, Math.max(bitmap.getWidth(), bitmap.getHeight()))));
        candidates.add(rotateBitmap(bitmap, 90));
        candidates.add(rotateBitmap(bitmap, 180));
        candidates.add(rotateBitmap(bitmap, 270));

        for (int i = 0; i < candidates.size(); i++) {
            Bitmap candidate = candidates.get(i);
            if (candidate == null) continue;
            String result = decodeBitmapDirect(candidate);
            if (result.length() > 0) return result;
            result = decodeBitmapCrops(candidate);
            if (result.length() > 0) return result;
        }
        return "";
    }

    String decodeBitmapDirect(Bitmap bitmap) {
        int width = bitmap.getWidth();
        int height = bitmap.getHeight();
        int[] pixels = new int[width * height];
        bitmap.getPixels(pixels, 0, width, 0, 0, width, height);
        RGBLuminanceSource source = new RGBLuminanceSource(width, height, pixels);
        return decodeLuminanceSource(source);
    }

    String decodeBitmapCrops(Bitmap bitmap) {
        int width = bitmap.getWidth();
        int height = bitmap.getHeight();
        float[] ratios = new float[] {0.82f, 0.68f, 0.52f};
        for (int i = 0; i < ratios.length; i++) {
            int cropW = Math.max(120, (int) (width * ratios[i]));
            int cropH = Math.max(120, (int) (height * ratios[i]));
            int left = Math.max(0, (width - cropW) / 2);
            int top = Math.max(0, (height - cropH) / 2);
            String result = decodeBitmapDirect(Bitmap.createBitmap(bitmap, left, top, Math.min(cropW, width - left), Math.min(cropH, height - top)));
            if (result.length() > 0) return result;
        }
        int gridW = Math.max(120, width / 2);
        int gridH = Math.max(120, height / 2);
        int[] lefts = new int[] {0, Math.max(0, width / 4), Math.max(0, width - gridW)};
        int[] tops = new int[] {0, Math.max(0, height / 4), Math.max(0, height - gridH)};
        for (int y = 0; y < tops.length; y++) {
            for (int x = 0; x < lefts.length; x++) {
                int left = Math.min(lefts[x], Math.max(0, width - gridW));
                int top = Math.min(tops[y], Math.max(0, height - gridH));
                String result = decodeBitmapDirect(Bitmap.createBitmap(bitmap, left, top, Math.min(gridW, width - left), Math.min(gridH, height - top)));
                if (result.length() > 0) return result;
            }
        }
        return "";
    }

    String decodeLuminanceSource(LuminanceSource source) {
        Map<DecodeHintType, Object> hints = new Hashtable<DecodeHintType, Object>();
        ArrayList<BarcodeFormat> formats = new ArrayList<BarcodeFormat>();
        formats.add(BarcodeFormat.QR_CODE);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, formats);
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        hints.put(DecodeHintType.CHARACTER_SET, "UTF-8");
        String result = decodeBinaryBitmap(new BinaryBitmap(new HybridBinarizer(source)), hints);
        if (result.length() > 0) return result;
        result = decodeBinaryBitmap(new BinaryBitmap(new GlobalHistogramBinarizer(source)), hints);
        if (result.length() > 0) return result;
        try {
            LuminanceSource inverted = source.invert();
            result = decodeBinaryBitmap(new BinaryBitmap(new HybridBinarizer(inverted)), hints);
            if (result.length() > 0) return result;
        } catch (Exception ignored) {
        }
        return "";
    }

    String decodeBinaryBitmap(BinaryBitmap bitmap, Map<DecodeHintType, Object> hints) {
        try {
            Result result = new MultiFormatReader().decode(bitmap, hints);
            return result == null ? "" : result.getText();
        } catch (Exception ignored) {
            return "";
        }
    }

    Bitmap rotateBitmap(Bitmap bitmap, int degrees) {
        try {
            Matrix matrix = new Matrix();
            matrix.postRotate(degrees);
            return Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
        } catch (Exception ignored) {
            return null;
        }
    }

    Bitmap scaleBitmap(Bitmap bitmap, int targetMaxSide) {
        try {
            int maxSide = Math.max(bitmap.getWidth(), bitmap.getHeight());
            if (maxSide >= targetMaxSide || maxSide <= 0) return bitmap;
            float scale = targetMaxSide / (float) maxSide;
            return Bitmap.createScaledBitmap(bitmap, Math.max(1, (int) (bitmap.getWidth() * scale)), Math.max(1, (int) (bitmap.getHeight() * scale)), true);
        } catch (Exception ignored) {
            return null;
        }
    }

    void startPickImages() {
        try {
            Intent pick = new Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
            pick.setType("image/*");
            if (pick.resolveActivity(getPackageManager()) != null) {
                startActivityForResult(pick, REQUEST_PICK_IMAGE);
                return;
            }
        } catch (Exception ignored) {
        }

        Intent getContent = new Intent(Intent.ACTION_GET_CONTENT);
        getContent.addCategory(Intent.CATEGORY_OPENABLE);
        getContent.setType("image/*");
        getContent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        if (!launchPicker(getContent, REQUEST_PICK_IMAGE, "选择图片或截图")) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开图片选择器，请尝试拍照或从相册分享图片到教育管家。"));
        }
    }

    void startTakePhoto() {
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, "edu-photo-" + System.currentTimeMillis() + ".jpg");
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/AI教育管家");
            }
            pendingCameraUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (pendingCameraUri == null) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法创建拍照文件。"));
                return;
            }
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, REQUEST_TAKE_PHOTO);
        } catch (Exception error) {
            pendingCameraUri = null;
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开相机：") + error.getMessage() + com.qxmatrix.terminallearning.TerminalUiLocale.t("。请改用“选择图片/截图”或从相册分享图片。"));
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_SCREEN_CAPTURE) {
            if (resultCode == RESULT_OK && data != null) {
                Intent serviceIntent = new Intent(this, CaptureProjectionService.class)
                    .setAction(CaptureProjectionService.ACTION_START)
                    .putExtra("result_code", resultCode)
                    .putExtra("result_data", data)
                    .putExtra("mode", pendingCaptureMode)
                    .putExtra("duration_ms", pendingCaptureDurationMinutes * 60L * 1000L)
                    .putExtra("student_id", selectedStudent == null ? "" : selectedStudent.id)
                    .putExtra("student_name", selectedStudent == null ? "" : selectedStudent.name)
                    .putExtra("project_id", pendingCaptureProjectId)
                    .putExtra("project_name", pendingCaptureProjectName)
                    .putExtra("course_id", activeCourse == null ? "" : activeCourse.id)
                    .putExtra("course_provider", activeCourse == null ? "" : activeCourse.provider)
                    .putExtra("course_url", activeCourse == null ? "" : activeCourse.currentUrl)
                    .putExtra("course_started_at", activeCourse == null ? 0L : activeCourseStartedAt)
                    .putExtra("auto_delivery", pendingCaptureAutoDelivery);
                getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE).edit()
                    .putString(CaptureProjectionService.KEY_PROJECT_ID, pendingCaptureProjectId)
                    .putString(CaptureProjectionService.KEY_PROJECT_NAME, pendingCaptureProjectName)
                    .putString(CaptureProjectionService.KEY_COURSE_ID, activeCourse == null ? "" : activeCourse.id)
                    .putString(CaptureProjectionService.KEY_COURSE_PROVIDER, activeCourse == null ? "" : activeCourse.provider)
                    .putString(CaptureProjectionService.KEY_COURSE_URL, activeCourse == null ? "" : activeCourse.currentUrl)
                    .putLong(CaptureProjectionService.KEY_COURSE_STARTED_AT, activeCourse == null ? 0L : activeCourseStartedAt)
                    .putBoolean("auto_delivery_enabled", pendingCaptureAutoDelivery)
                    .putString("capture_student_id", selectedStudent == null ? "" : selectedStudent.id)
                    .apply();
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(serviceIntent);
                else startService(serviceIntent);
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("屏幕资料采集已启动，通知栏可暂停、重点截取或结束。"));
                captureStatusText.postDelayed(new Runnable() {
                    @Override public void run() { refreshCaptureUi(); }
                }, 800L);
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未授权屏幕采集。"));
            }
            return;
        }
        if (requestCode == REQUEST_AUTO_DELIVERY_FOLDER) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri treeUri = data.getData();
                int flags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                try {
                    getContentResolver().takePersistableUriPermission(treeUri, flags | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    String folderName = treeUri.getLastPathSegment();
                    if (folderName == null || folderName.length() == 0) folderName = "已授权文件夹";
                    getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE).edit()
                        .putString(AutoDeliveryJobService.KEY_TREE_URI, treeUri.toString())
                        .putString(AutoDeliveryJobService.KEY_TREE_NAME, Uri.decode(folderName))
                        .apply();
                    toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递文件夹已授权，请确认投递位置后启用。"));
                } catch (Exception error) {
                    toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法保留文件夹授权：") + error.getMessage());
                }
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已取消文件夹授权。"));
            }
            updateAutoDeliveryUi();
            return;
        }
        if (requestCode == REQUEST_EXPORT_CONNECTION_BACKUP) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                writeConnectionBackup(data.getData());
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已取消导出连接备份。"));
            }
            return;
        }
        if (requestCode == REQUEST_IMPORT_CONNECTION_BACKUP) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                importConnectionBackup(data.getData());
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已取消导入连接备份。"));
            }
            return;
        }
        if (requestCode == REQUEST_SCAN_PAIR) {
            if (resultCode == RESULT_OK && data != null) {
                String payload = data.getStringExtra("SCAN_RESULT");
                if (payload == null || payload.trim().length() == 0) payload = data.getDataString();
                handlePairPayload(payload);
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未完成扫码绑定。"));
            }
            return;
        }
        if (requestCode == REQUEST_CAPTURE_PAIR_QR) {
            if (resultCode == RESULT_OK && pendingPairQrUri != null) {
                try {
                    String payload = decodeQrFromUri(pendingPairQrUri);
                    if (!handlePairPayload(payload)) {
                        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未识别到主机配对二维码，请靠近二维码并保持画面清晰。"));
                    }
                } catch (Exception error) {
                    toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("二维码识别失败：") + error.getMessage() + com.qxmatrix.terminallearning.TerminalUiLocale.t("。可改用粘贴连接信息。"));
                }
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未完成扫码绑定。"));
            }
            pendingPairQrUri = null;
            return;
        }
        if (requestCode == REQUEST_CAPTURE_STUDENT_QR) {
            if (resultCode == RESULT_OK && pendingPairQrUri != null) {
                try {
                    loginStudent(decodeQrFromUri(pendingPairQrUri));
                } catch (Exception error) {
                    toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u672a\u8bc6\u522b\u5230\u5b66\u751f\u767b\u5f55\u4e8c\u7ef4\u7801\uff0c\u8bf7\u91cd\u65b0\u626b\u7801\u6216\u8f93\u5165 ID\u3002"));
                }
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u5df2\u53d6\u6d88\u5b66\u751f\u626b\u7801\u3002"));
            }
            pendingPairQrUri = null;
            return;
        }
        if (requestCode == REQUEST_IMPORT_CONVERSATION_FILE) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) importConversationFile(data.getData());
            else toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已取消导入对话文件。"));
            return;
        }
        if ((requestCode == REQUEST_PICK_MATERIAL || requestCode == REQUEST_PICK_IMAGE) && resultCode == RESULT_OK && data != null) {
            List<Uri> uris = extractUris(data);
            if (uris.size() > 0) uploadMaterials(uris, true);
            return;
        }
        if (requestCode == REQUEST_TAKE_PHOTO) {
            if (resultCode == RESULT_OK && pendingCameraUri != null) {
                List<Uri> uris = new ArrayList<Uri>();
                uris.add(pendingCameraUri);
                uploadMaterials(uris, true);
            } else {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未拍照上传资料。"));
            }
            pendingCameraUri = null;
        }
    }

    void showDownloadsDialog() {
        final List<DownloadEntry> entries = scanDownloadEntries();
        if (entries.size() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有在 Downloads 中找到可上传的图片、PDF、Word、Excel、PPT、TXT 或 Markdown 文件。"));
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("Downloads 中暂无可上传资料。"));
            return;
        }
        final boolean[] checked = new boolean[entries.size()];
        String[] labels = new String[entries.size()];
        for (int i = 0; i < entries.size(); i++) {
            DownloadEntry entry = entries.get(i);
            labels[i] = entry.name + "  ·  " + entry.type + "  ·  " + formatSize(entry.size);
        }
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("扫描 Downloads 最近文件"))
            .setMultiChoiceItems(labels, checked, new DownloadsChoiceClickListener(checked))
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传选中"), new DownloadsUploadClickListener(this, entries, checked))
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    List<DownloadEntry> scanDownloadEntries() {
        ArrayList<DownloadEntry> entries = new ArrayList<DownloadEntry>();
        ArrayList<String> seen = new ArrayList<String>();
        collectMediaStoreDownloads(entries, seen);
        File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        collectDownloadFiles(downloadsDir, entries, seen, 0);
        sortDownloadEntries(entries);
        if (entries.size() <= 50) return entries;
        return new ArrayList<DownloadEntry>(entries.subList(0, 50));
    }

    void collectMediaStoreDownloads(ArrayList<DownloadEntry> entries, ArrayList<String> seen) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        Cursor cursor = null;
        try {
            Uri baseUri = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            String[] projection = new String[] {
                MediaStore.Downloads._ID,
                MediaStore.Downloads.DISPLAY_NAME,
                MediaStore.Downloads.SIZE,
                MediaStore.Downloads.DATE_MODIFIED,
                MediaStore.Downloads.MIME_TYPE
            };
            cursor = getContentResolver().query(baseUri, projection, null, null, MediaStore.Downloads.DATE_MODIFIED + " DESC");
            if (cursor == null) return;
            while (cursor.moveToNext() && entries.size() < 120) {
                long id = cursor.getLong(0);
                String name = cursor.getString(1);
                long size = cursor.isNull(2) ? 0 : cursor.getLong(2);
                long modifiedSeconds = cursor.isNull(3) ? 0 : cursor.getLong(3);
                String mime = cursor.getString(4);
                if (!isSupportedMaterialFile(name, mime)) continue;
                Uri uri = ContentUris.withAppendedId(baseUri, id);
                String key = uri.toString();
                if (seen.contains(key)) continue;
                seen.add(key);
                entries.add(new DownloadEntry(uri, name == null ? "Downloads-" + id : name, size, modifiedSeconds <= 0 ? 0 : modifiedSeconds * 1000, guessMaterialType(name, mime)));
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    void collectDownloadFiles(File dir, ArrayList<DownloadEntry> entries, ArrayList<String> seen, int depth) {
        if (dir == null || !dir.exists() || depth > 2) return;
        File[] children = dir.listFiles();
        if (children == null) return;
        for (int i = 0; i < children.length; i++) {
            File child = children[i];
            if (child.isDirectory()) {
                collectDownloadFiles(child, entries, seen, depth + 1);
                continue;
            }
            if (!isSupportedMaterialFile(child.getName(), "")) continue;
            try {
                String path = child.getCanonicalPath();
                if (seen.contains(path)) continue;
                seen.add(path);
                entries.add(new DownloadEntry(Uri.fromFile(child), child.getName(), child.length(), child.lastModified(), guessMaterialType(child.getName(), "")));
            } catch (Exception ignored) {
            }
        }
    }

    void sortDownloadEntries(ArrayList<DownloadEntry> entries) {
        for (int i = 0; i < entries.size(); i++) {
            int best = i;
            for (int j = i + 1; j < entries.size(); j++) {
                DownloadEntry current = entries.get(j);
                DownloadEntry selected = entries.get(best);
                if (current.modified > selected.modified
                    || (current.modified == selected.modified && current.name.compareToIgnoreCase(selected.name) < 0)) {
                    best = j;
                }
            }
            if (best != i) {
                DownloadEntry temp = entries.get(i);
                entries.set(i, entries.get(best));
                entries.set(best, temp);
            }
        }
    }

    boolean isSupportedMaterialFile(String name, String mime) {
        String lowerName = name == null ? "" : name.toLowerCase(Locale.ROOT);
        String lowerMime = mime == null ? "" : mime.toLowerCase(Locale.ROOT);
        if (lowerMime.startsWith("image/")) return true;
        if (lowerMime.equals("application/pdf") || lowerMime.equals("text/plain") || lowerMime.equals("text/markdown")) return true;
        if (lowerMime.contains("word") || lowerMime.contains("excel") || lowerMime.contains("sheet") || lowerMime.contains("powerpoint") || lowerMime.contains("presentation")) return true;
        return lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg") || lowerName.endsWith(".png") || lowerName.endsWith(".webp")
            || lowerName.endsWith(".pdf") || lowerName.endsWith(".doc") || lowerName.endsWith(".docx")
            || lowerName.endsWith(".xls") || lowerName.endsWith(".xlsx") || lowerName.endsWith(".ppt") || lowerName.endsWith(".pptx")
            || lowerName.endsWith(".txt") || lowerName.endsWith(".md") || lowerName.endsWith(".markdown");
    }

    String guessMaterialType(String name, String mime) {
        String lowerName = name == null ? "" : name.toLowerCase(Locale.ROOT);
        String lowerMime = mime == null ? "" : mime.toLowerCase(Locale.ROOT);
        if (lowerMime.startsWith("image/") || lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg") || lowerName.endsWith(".png") || lowerName.endsWith(".webp")) return "图片";
        if (lowerMime.equals("application/pdf") || lowerName.endsWith(".pdf")) return "PDF";
        if (lowerMime.contains("word") || lowerName.endsWith(".doc") || lowerName.endsWith(".docx")) return "Word";
        if (lowerMime.contains("excel") || lowerMime.contains("sheet") || lowerName.endsWith(".xls") || lowerName.endsWith(".xlsx")) return "Excel";
        if (lowerMime.contains("powerpoint") || lowerMime.contains("presentation") || lowerName.endsWith(".ppt") || lowerName.endsWith(".pptx")) return "PPT";
        if (lowerName.endsWith(".md") || lowerName.endsWith(".markdown") || lowerMime.equals("text/markdown")) return "Markdown";
        if (lowerName.endsWith(".txt") || lowerMime.equals("text/plain")) return "TXT";
        return "资料";
    }

    String formatSize(long size) {
        if (size <= 0) return "未知大小";
        if (size < 1024) return size + " B";
        if (size < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", size / 1024.0);
        return String.format(Locale.ROOT, "%.1f MB", size / 1024.0 / 1024.0);
    }

    List<Uri> extractUris(Intent intent) {
        List<Uri> result = new ArrayList<Uri>();
        if (intent == null) return result;
        ClipData clipData = intent.getClipData();
        if (clipData != null) {
            for (int i = 0; i < clipData.getItemCount(); i++) {
                Uri uri = clipData.getItemAt(i).getUri();
                if (uri != null) result.add(uri);
            }
        }
        Uri data = intent.getData();
        if (data != null && !result.contains(data)) result.add(data);
        Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (stream instanceof Uri && !result.contains((Uri) stream)) result.add((Uri) stream);
        try {
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) for (Uri uri : streams) if (uri != null && !result.contains(uri)) result.add(uri);
        } catch (Exception ignored) {}
        return result;
    }

    void handleIncomingShare(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        ConversationDraftStore.Draft draft = ConversationDraftStore.capture(this, intent);
        if (draft != null) {
            if (pendingConversationText.length() == 0) acceptConversationDraft(draft.text, draft.id);
            else status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已保存新的对话草稿；完成当前草稿后可继续导入。"));
            return;
        }
        List<Uri> uris = extractUris(intent);
        CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (uris.size() == 0 && sharedText != null && sharedText.toString().trim().length() > 0) {
            acceptConversationDraft(sharedText.toString());
            return;
        }
        if (uris.size() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未发现可接收的分享文件或对话正文。"));
            return;
        }
        pendingSharedUris.clear();
        pendingSharedUris.addAll(uris);
        updateSharedUploadButton();
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已接收 ") + uris.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个分享资料，请选择学生后点击“上传分享资料”。"));
    }

    void updateSharedUploadButton() {
        if (sharedUploadButton == null) return;
        if (pendingSharedUris.size() > 0) {
            sharedUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传分享资料(") + pendingSharedUris.size() + ")");
            sharedUploadButton.setVisibility(View.VISIBLE);
            sharedUploadButton.setEnabled(selectedStudent != null);
        } else {
            sharedUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传分享资料"));
            sharedUploadButton.setVisibility(View.GONE);
            sharedUploadButton.setEnabled(false);
        }
        if (retryFailedUploadButton != null) {
            retryFailedUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("重试失败资料(") + failedUploadUris.size() + ")");
            retryFailedUploadButton.setVisibility(failedUploadUris.size() > 0 ? View.VISIBLE : View.GONE);
            retryFailedUploadButton.setEnabled(selectedStudent != null && failedUploadUris.size() > 0);
        }
    }

    void openConversationImport() {
        if (pendingConversationText.length() > 0) {
            showConversationConfirmDialog();
            return;
        }
        final String[] actions = new String[] { "粘贴对话文字", "导入 .md / .txt / .json 文件", "导入公开 HTTPS 对话链接" };
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入对话"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("只读取主动粘贴、选择或输入的公开内容；不会读取其他应用的私有聊天数据库。"))
            .setItems(actions, new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    if (which == 0) showConversationPasteDialog();
                    else if (which == 1) startConversationFilePicker();
                    else showConversationLinkDialog();
                }
            }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show();
    }

    void showConversationPasteDialog() {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
        CharSequence value = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).coerceToText(this);
        final EditText input = new EditText(this);
        input.setHint(com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴当前或明确选中的对话内容")); input.setMinLines(8); input.setMaxLines(16); input.setGravity(Gravity.TOP);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        if (value != null) input.setText(value.toString());
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴对话文字")).setView(input)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("预览并选择目标"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) { acceptConversationDraft(input.getText().toString()); }
            }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show();
    }

    void startConversationFilePicker() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "text/plain", "text/markdown", "application/json" });
        try { startActivityForResult(intent, REQUEST_IMPORT_CONVERSATION_FILE); }
        catch (Exception error) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开对话文件选择器：") + error.getMessage()); }
    }

    void importConversationFile(final Uri uri) {
        new Thread(new Runnable() { @Override public void run() {
            String content = "", error = null; InputStream input = null;
            try {
                input = getContentResolver().openInputStream(uri); if (input == null) throw new Exception("无法读取文件");
                java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream(); byte[] buffer = new byte[16384]; int read, total = 0;
                while ((read = input.read(buffer)) != -1) { total += read; if (total > 5 * 1024 * 1024) throw new Exception("对话文件超过 5 MB"); output.write(buffer, 0, read); }
                content = new String(output.toByteArray(), "UTF-8");
            } catch (Exception failure) { error = failure.getMessage(); }
            finally { if (input != null) try { input.close(); } catch (Exception ignored) {} }
            final String text = content, failure = error;
            runOnUiThread(new Runnable() { @Override public void run() { if (failure != null) toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入失败：") + failure); else acceptConversationDraft(text); }});
        }}).start();
    }

    void showConversationLinkDialog() {
        final EditText input = new EditText(this); input.setHint(com.qxmatrix.terminallearning.TerminalUiLocale.t("https://公开分享链接")); input.setSingleLine(true);
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入公开 HTTPS 对话链接")).setView(input)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("读取并预览"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) { previewTeacherConversationLink(input.getText().toString().trim()); }
            }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show();
    }

    void previewTeacherConversationLink(final String url) {
        if (selectedStudent == null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。")); return; }
        if (!url.toLowerCase(Locale.ROOT).startsWith("https://")) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("只支持公开 HTTPS 链接。")); return; }
        final String base = normalizedBaseUrl(), token = dataToken(), expectedStudentId = selectedStudent.id;
        new Thread(new Runnable() { @Override public void run() {
            JSONObject result = null; String error = null;
            try { result = postJson(base + "/api/conversation-import/link-preview", new JSONObject().put("studentId", expectedStudentId).put("url", url), token); }
            catch (Exception failure) { error = failure.getMessage(); }
            final JSONObject payload = result; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("链接读取失败：") + failure); return; }
                if (selectedStudent == null || !expectedStudentId.equals(selectedStudent.id)) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已切换，已丢弃旧预览。")); return; }
                acceptConversationDraft(payload.optString("content", ""));
            }});
        }}).start();
    }

    void acceptConversationDraft(String rawText) {
        acceptConversationDraft(rawText, "");
    }

    void acceptConversationDraft(String rawText, String draftId) {
        String text = rawText == null ? "" : rawText.trim();
        if (text.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话正文不能为空。"));
            return;
        }
        if (text.matches("(?i)^https://\\S+$")) {
            previewTeacherConversationLink(text);
            return;
        }
        if (text.length() > MAX_CONVERSATION_CHARS) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话超过 60000 字，请只发送当前对话或选定片段。"));
            return;
        }
        pendingConversationText = text;
        pendingConversationDraftId = draftId == null || draftId.length() == 0
            ? "conversation-draft-manual-" + java.util.UUID.randomUUID().toString() : draftId;
        conversationLastResult = "";
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_PENDING_CONVERSATION_TEXT, pendingConversationText)
            .putString(PREF_PENDING_CONVERSATION_DRAFT_ID, pendingConversationDraftId)
            .apply();
        updateConversationImportUi();
        if (selectedStudent == null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已收到智能体对话，请先选择学生。 "));
            return;
        }
        showConversationConfirmDialog();
    }

    void restoreNextConversationDraft() {
        if (pendingConversationText.length() > 0) return;
        List<ConversationDraftStore.Draft> drafts = ConversationDraftStore.pending(this);
        if (drafts.size() == 0) return;
        ConversationDraftStore.Draft draft = drafts.get(0);
        acceptConversationDraft(draft.text, draft.id);
    }

    void updateConversationImportUi() {
        if (conversationImportButton == null || conversationImportStatusText == null) return;
        if (conversationSubmitInProgress) {
            conversationImportButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在发送到主机..."));
            conversationImportButton.setEnabled(false);
            conversationImportStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在等待主机保存回执，请稍候。 "));
            return;
        }
        if (pendingConversationText.length() > 0) {
            conversationImportButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("继续发送对话"));
            conversationImportButton.setEnabled(selectedStudent != null);
            conversationImportStatusText.setText(selectedStudent == null
                ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已保留对话草稿；选择学生后即可发送。")
                : com.qxmatrix.terminallearning.TerminalUiLocale.t("已准备好对话；默认存入“") + selectedStudent.name + com.qxmatrix.terminallearning.TerminalUiLocale.t("”的教育档案。 "));
            return;
        }
        conversationImportButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("粘贴智能体对话"));
        conversationImportButton.setEnabled(true);
        conversationImportStatusText.setText(conversationLastResult.length() > 0
            ? conversationLastResult
            : com.qxmatrix.terminallearning.TerminalUiLocale.t("也可以在其他智能体应用中点击“分享”，直接选择教师端。 "));
    }

    void showConversationConfirmDialog() {
        if (pendingConversationText.length() == 0) {
            updateConversationImportUi();
            return;
        }
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。 "));
            return;
        }
        final String expectedStudentId = selectedStudent.id;
        final ArrayList<UploadTarget> targets = new ArrayList<UploadTarget>();
        targets.add(new UploadTarget("student", selectedStudent.id, selectedStudent.name + "的教育档案", selectedStudent.id));
        for (LearningProject project : projectsForSelectedStudent()) {
            targets.add(new UploadTarget("project", project.id, "关联项目：" + project.name, selectedStudent.id));
        }
        ArrayList<String> labels = new ArrayList<String>();
        for (UploadTarget target : targets) labels.add(target.name);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(20), dp(8), dp(20), 0);
        TextView preview = new TextView(this);
        String body = pendingConversationText.length() > 800 ? pendingConversationText.substring(0, 800) + "…" : pendingConversationText;
        preview.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话预览\n") + body);
        preview.setTextSize(13);
        preview.setTextColor(Color.rgb(50, 76, 70));
        preview.setMaxLines(8);
        panel.addView(preview);
        TextView targetLabel = label(com.qxmatrix.terminallearning.TerminalUiLocale.t("存入位置"));
        targetLabel.setPadding(0, dp(12), 0, dp(4));
        panel.addView(targetLabel);
        final Spinner targetSpinner = new Spinner(this);
        ArrayAdapter<String> targetAdapter = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, labels);
        targetAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        targetSpinner.setAdapter(targetAdapter);
        panel.addView(targetSpinner);
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("发送智能体对话"))
            .setView(panel)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("发送到主机"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int position = targetSpinner.getSelectedItemPosition();
                    if (position < 0 || position >= targets.size()) position = 0;
                    if (selectedStudent == null || !expectedStudentId.equals(selectedStudent.id)) {
                        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已切换，请重新确认。 "));
                        return;
                    }
                    submitConversation(targets.get(position));
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void submitConversation(final UploadTarget target) {
        if (conversationSubmitInProgress || pendingConversationText.length() == 0) return;
        if (selectedStudent == null || !selectedStudent.id.equals(target.studentId)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("对话目标学生已变化，请重新确认。 "));
            return;
        }
        if ("project".equals(target.type)) {
            boolean linked = false;
            for (LearningProject project : projectsForSelectedStudent()) if (project.id.equals(target.id)) linked = true;
            if (!linked) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("该项目已不再关联所选学生，请重新选择。 "));
                return;
            }
        }
        final String base = normalizedBaseUrl();
        final String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先连接 Windows 主机。 "));
            return;
        }
        final String text = pendingConversationText;
        final String digest = sha256Text(text);
        try {
            JSONObject payload = new JSONObject();
            payload.put("schema", "edu-manager.agent-conversation-submission.v1");
            payload.put("sourceAgent", "android-teacher-import");
            payload.put("sourceNodeId", deviceId());
            payload.put("sessionId", "android-conversation-" + digest.substring(0, 24));
            payload.put("title", conversationTitle(text));
            payload.put("scopeType", target.type);
            payload.put("scopeId", target.id);
            payload.put("studentHint", target.studentId);
            if ("project".equals(target.type)) payload.put("targetProject", target.id);
            JSONArray messages = new JSONArray();
            JSONObject message = new JSONObject();
            message.put("messageId", "android-message-" + digest.substring(0, 24));
            message.put("role", "unknown");
            message.put("content", text);
            messages.put(message);
            payload.put("messages", messages);
            payload.put("submittedAt", isoNow());
            payload.put("submissionId", pendingConversationDraftId);
            payload.put("idempotencyKey", "android-conversation-" + sha256Text(deviceId() + "|" + pendingConversationDraftId + "|" + digest + "|" + target.type + "|" + target.id).substring(0, 32));
            conversationSubmitInProgress = true;
            updateConversationImportUi();
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在将智能体对话发送到主机..."));
            final JSONObject requestBody = payload;
            new Thread(new Runnable() {
                @Override public void run() {
                    JSONObject result = null;
                    String error = null;
                    try {
                        JSONObject confirmationRequest = new JSONObject()
                            .put("studentId", target.studentId)
                            .put("draftId", pendingConversationDraftId.length() > 0 ? pendingConversationDraftId : requestBody.optString("sessionId"))
                            .put("draftVersion", 1)
                            .put("submission", requestBody);
                        JSONObject confirmation = postJson(base + "/api/conversation-import/preview-confirmation", confirmationRequest, token);
                        requestBody.put("confirmationToken", confirmation.optString("confirmationToken", ""));
                        result = postJson(base + "/api/agent/conversation/submit", requestBody, token);
                    } catch (Exception failure) {
                        error = failure.getMessage();
                    }
                    final JSONObject response = result;
                    final String failureMessage = error;
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            applyConversationSubmissionResult(response, failureMessage, target, digest);
                        }
                    });
                }
            }).start();
        } catch (Exception error) {
            conversationSubmitInProgress = false;
            updateConversationImportUi();
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法准备对话：") + error.getMessage());
        }
    }

    void applyConversationSubmissionResult(JSONObject result, String error, UploadTarget target, String submittedDigest) {
        conversationSubmitInProgress = false;
        if (error != null) {
            conversationImportStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("发送失败：") + error + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n对话草稿已保留，可点击重试。 "));
            conversationImportButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("重试发送对话"));
            conversationImportButton.setEnabled(selectedStudent != null);
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("智能体对话发送失败，草稿已保留。 "));
            return;
        }
        JSONObject receipt = result == null ? null : result.optJSONObject("receipt");
        String receiptStatus = receipt == null ? "" : receipt.optString("status", "");
        String friendly;
        if ((result != null && result.optBoolean("deduplicated", false)) || "deduplicated".equals(receiptStatus)) {
            friendly = "该对话已经存入“" + target.name + "”，无需重复上传。 ";
        } else if ((result != null && result.optBoolean("awaitingAttribution", false)) || "awaiting_attribution".equals(receiptStatus)) {
            friendly = "对话已发送，正在等待主机确认归属。 ";
        } else {
            friendly = "已存入“" + target.name + "”。 ";
        }
        if (sha256Text(pendingConversationText).equals(submittedDigest)) {
            if (pendingConversationDraftId.length() > 0) ConversationDraftStore.complete(this, pendingConversationDraftId);
            pendingConversationText = "";
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .remove(PREF_PENDING_CONVERSATION_TEXT)
                .remove(PREF_PENDING_CONVERSATION_DRAFT_ID)
                .apply();
            pendingConversationDraftId = "";
        }
        conversationLastResult = friendly;
        updateConversationImportUi();
        status(friendly);
        toast(friendly);
        restoreNextConversationDraft();
    }


    EditText collaborationField(String hint) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setMinLines(2);
        field.setMaxLines(5);
        field.setGravity(Gravity.TOP);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        return field;
    }

    void showLearningStatusDialog(final boolean teacher) {
        if (selectedStudent == null) { toast(teacher ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("请先进入学生空间。")); return; }
        final String expectedStudentId = selectedStudent.id;
        LinearLayout panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(dp(18), dp(8), dp(18), 0);
        TextView note = label(teacher ? "教师根据与学生的谈话代为记录。表单内容与学生端完全一致。" : "记录当前学习状态，提交后可在历史记录中查看。");
        panel.addView(note);
        final Spinner state = new Spinner(this);
        ArrayAdapter<String> states = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, new String[] { "顺利", "一般", "遇到困难" });
        states.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); state.setAdapter(states); panel.addView(state);
        final EditText current = collaborationField("当前在学内容");
        final EditText completed = collaborationField("已完成事项");
        final EditText difficulties = collaborationField("遇到的困难");
        final EditText next = collaborationField("下一步计划");
        final EditText help = collaborationField("需要的帮助");
        final EditText notes = collaborationField("补充说明");
        JSONObject restoredStatus = null;
        SharedPreferences statusPrefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (expectedStudentId.equals(statusPrefs.getString("pending_learning_status_student", ""))
            && teacher == statusPrefs.getBoolean("pending_learning_status_teacher", false)) {
            try { restoredStatus = new JSONObject(statusPrefs.getString("pending_learning_status_json", "")); } catch (Exception ignored) {}
        }
        String restoredSubmissionId = restoredStatus == null ? "" : restoredStatus.optString("submissionId", "");
        final String statusSubmissionId = restoredSubmissionId.length() > 0 ? restoredSubmissionId : "learning-status-" + java.util.UUID.randomUUID().toString();
        if (restoredStatus != null) {
            String restoredState = restoredStatus.optString("overallState", "normal");
            state.setSelection("smooth".equals(restoredState) ? 0 : "difficult".equals(restoredState) ? 2 : 1);
            current.setText(restoredStatus.optString("currentContent", "")); completed.setText(restoredStatus.optString("completed", ""));
            difficulties.setText(restoredStatus.optString("difficulties", "")); next.setText(restoredStatus.optString("nextPlan", ""));
            help.setText(restoredStatus.optString("helpNeeded", "")); notes.setText(restoredStatus.optString("notes", ""));
        }
        panel.addView(current); panel.addView(completed); panel.addView(difficulties); panel.addView(next); panel.addView(help); panel.addView(notes);
        final TextView history = label(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取最近记录…")); panel.addView(history);
        ScrollView scroll = new ScrollView(this); scroll.addView(panel);
        final AlertDialog dialog = new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习状态 · ") + selectedStudent.name).setView(scroll)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("提交"), null).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).create();
        dialog.setOnShowListener(new DialogInterface.OnShowListener() {
            @Override public void onShow(DialogInterface ignored) {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View view) {
                        if (selectedStudent == null || !expectedStudentId.equals(selectedStudent.id)) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生已切换，请重新填写。")); dialog.dismiss(); return; }
                        try {
                            JSONObject body = new JSONObject();
                            body.put("submissionId", statusSubmissionId);
                            body.put("overallState", state.getSelectedItemPosition() == 0 ? "smooth" : state.getSelectedItemPosition() == 1 ? "normal" : "difficult");
                            body.put("currentContent", current.getText().toString()); body.put("completed", completed.getText().toString());
                            body.put("difficulties", difficulties.getText().toString()); body.put("nextPlan", next.getText().toString());
                            body.put("helpNeeded", help.getText().toString()); body.put("notes", notes.getText().toString());
                            submitLearningStatus(teacher, expectedStudentId, body, dialog);
                        } catch (Exception error) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法准备学习状态：") + error.getMessage()); }
                    }
                });
                loadLearningStatusHistory(teacher, expectedStudentId, history);
            }
        });
        dialog.show();
    }

    String learningStatusPath(boolean teacher, String studentId) {
        return teacher ? "/api/teacher-session/students/" + safeEncode(studentId) + "/learning-status" : "/api/student-session/learning-status";
    }

    String collaborationFeatureError(String message) {
        String value = message == null ? "请求失败" : message;
        if (value.contains("HTTP 404") || value.contains("Not Found")) {
            return "当前 Windows 主机未包含此功能，请启动与本客户端匹配的新版主机候选。";
        }
        return value;
    }

    void loadLearningStatusHistory(final boolean teacher, final String studentId, final TextView view) {
        final String base = normalizedBaseUrl(), token = dataToken();
        if (base.length() == 0 || token.length() == 0) { view.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接主机后可查看历史记录。")); return; }
        new Thread(new Runnable() { @Override public void run() {
            String text;
            try {
                JSONObject result = getJson(base + learningStatusPath(teacher, studentId), token);
                JSONArray entries = result.optJSONArray("entries"); StringBuilder lines = new StringBuilder("最近记录");
                int count = entries == null ? 0 : Math.min(3, entries.length());
                for (int i = 0; i < count; i++) {
                    JSONObject item = entries.optJSONObject(i); if (item == null) continue;
                    lines.append("\n").append(i + 1).append(". ").append("teacher".equals(item.optString("recordedByRole")) ? "教师谈话代填" : "学生自填")
                        .append(" · ").append(item.optString("createdAt")).append("\n   ").append(item.optString("currentContent", item.optString("notes", "")));
                }
                if (count == 0) lines.append("\n暂无记录");
                text = lines.toString();
            } catch (Exception error) { text = "历史记录读取失败：" + collaborationFeatureError(error.getMessage()); }
            final String value = text; runOnUiThread(new Runnable() { @Override public void run() { view.setText(value); }});
        }}).start();
    }

    void submitLearningStatus(final boolean teacher, final String studentId, final JSONObject body, final AlertDialog dialog) {
        final String base = normalizedBaseUrl(), token = dataToken();
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString("pending_learning_status_student", studentId)
            .putBoolean("pending_learning_status_teacher", teacher)
            .putString("pending_learning_status_json", body.toString()).apply();
        if (base.length() == 0 || token.length() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学习状态已在本机暂存；连接主机后重新打开即可按原提交号发送。")); dialog.dismiss(); return; }
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        new Thread(new Runnable() { @Override public void run() {
            String error = null;
            try { postJson(base + learningStatusPath(teacher, studentId), body, token); }
            catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final String failure = error; runOnUiThread(new Runnable() { @Override public void run() {
                if (failure == null) {
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove("pending_learning_status_student")
                        .remove("pending_learning_status_teacher").remove("pending_learning_status_json").apply();
                    dialog.dismiss(); toast(teacher ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已按谈话内容代填学习状态。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("学习状态已提交。"));
                }
                else { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true); toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("提交失败：") + failure); }
            }});
        }}).start();
    }

    void chooseProjectComprehensiveReport(final boolean teacher) {
        if (selectedStudent == null) { toast(teacher ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("请先进入学生空间。")); return; }
        final ArrayList<LearningProject> available = new ArrayList<LearningProject>(projectsForSelectedStudent());
        if (available.size() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生没有关联项目。")); return; }
        String[] labels = new String[available.size()]; for (int i = 0; i < available.size(); i++) labels[i] = available.get(i).name;
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择项目综合报告")).setItems(labels, new DialogInterface.OnClickListener() {
            @Override public void onClick(DialogInterface dialog, int which) { loadProjectComprehensiveReport(teacher, selectedStudent.id, available.get(which)); }
        }).show();
    }

    void loadProjectComprehensiveReport(final boolean teacher, final String studentId, final LearningProject project) {
        final String base = normalizedBaseUrl(), token = dataToken();
        final String path = teacher
            ? "/api/teacher-session/students/" + safeEncode(studentId) + "/projects/" + safeEncode(project.id) + "/comprehensive-report"
            : "/api/student-session/projects/" + safeEncode(project.id) + "/comprehensive-report";
        new Thread(new Runnable() { @Override public void run() {
            JSONObject result = null; String error = null;
            try { result = getJson(base + path, token); } catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final JSONObject payload = result; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("报告读取失败：") + failure); return; }
                String statusValue = payload.optString("status", "empty");
                String content = payload.optString("content", "");
                showCollaborationTextDialog(project.name + com.qxmatrix.terminallearning.TerminalUiLocale.t("综合报告"), "状态：" + statusValue + "\n更新时间：" + payload.optString("updatedAt", ""), content.length() == 0 ? "主机尚未生成该项目综合报告。" : content);
            }});
        }}).start();
    }

    void showCollaborationTextDialog(String title, String metadata, String content) {
        MarkdownReadOnlyDialog.show(this, title, metadata, content, true);
    }

    void openWeeklyKnowledgeGrowth(final boolean teacher) {
        if (selectedStudent == null) { toast(teacher ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("请先进入学生空间。")); return; }
        final String studentId = selectedStudent.id, base = normalizedBaseUrl(), token = dataToken();
        final String weeksPath = teacher ? "/api/teacher-session/students/" + safeEncode(studentId) + "/knowledge-growth/weeks" : "/api/student-session/knowledge-growth/weeks";
        new Thread(new Runnable() { @Override public void run() {
            JSONObject result = null; String error = null;
            try { result = getJson(base + weeksPath, token); } catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final JSONObject payload = result; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("知识增长图读取失败：") + failure); return; }
                JSONArray weeks = payload.optJSONArray("weeks"); if (weeks == null || weeks.length() == 0) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机尚未生成知识增长图。")); return; }
                final String[] labels = new String[weeks.length()]; for (int i = 0; i < weeks.length(); i++) labels[i] = weeks.optString(i);
                new AlertDialog.Builder(MainActivity.this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择周次")).setItems(labels, new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface dialog, int which) { loadWeeklyKnowledgeGrowthImage(teacher, studentId, labels[which]); }
                }).show();
            }});
        }}).start();
    }

    void loadWeeklyKnowledgeGrowthImage(final boolean teacher, final String studentId, final String week) {
        final String base = normalizedBaseUrl(), token = dataToken();
        final String path = teacher ? "/api/teacher-session/students/" + safeEncode(studentId) + "/knowledge-growth/" + safeEncode(week) + "/image"
            : "/api/student-session/knowledge-growth/" + safeEncode(week) + "/image";
        new Thread(new Runnable() { @Override public void run() {
            JSONObject result = null; String error = null;
            try { result = getJson(base + path, token); } catch (Exception failure) { error = collaborationFeatureError(failure.getMessage()); }
            final JSONObject payload = result; final String failure = error;
            runOnUiThread(new Runnable() { @Override public void run() {
                if (failure != null) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("知识增长图读取失败：") + failure); return; }
                showWeeklyKnowledgeGrowthImage(week, payload.optString("imageBase64", ""), payload.optString("mimeType", "image/svg+xml"));
            }});
        }}).start();
    }

    void showWeeklyKnowledgeGrowthImage(final String week, final String imageBase64, final String mimeType) {
        WebView preview = new WebView(this); preview.getSettings().setJavaScriptEnabled(false); preview.setBackgroundColor(Color.WHITE);
        preview.loadDataWithBaseURL(null, "<html><body style='margin:0'><img style='width:100%;height:auto' src='data:" + mimeType + ";base64," + imageBase64 + "'/></body></html>", "text/html", "UTF-8", null);
        final AlertDialog dialog = new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("每周知识增长 · ") + week).setView(preview)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).setNeutralButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享"), null).create();
        dialog.setOnShowListener(new DialogInterface.OnShowListener() { @Override public void onShow(DialogInterface ignored) {
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(new View.OnClickListener() { @Override public void onClick(View view) { shareKnowledgeGrowthImage(week, imageBase64, mimeType); }});
        }});
        dialog.show();
    }

    void shareKnowledgeGrowthImage(String week, String imageBase64, String mimeType) {
        try {
            File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS); if (dir == null) dir = getCacheDir(); if (!dir.exists()) dir.mkdirs();
            boolean png = "image/png".equalsIgnoreCase(mimeType);
            File file = new File(dir, "knowledge-growth-" + week + (png ? ".png" : ".svg"));
            FileOutputStream output = new FileOutputStream(file); output.write(android.util.Base64.decode(imageBase64, android.util.Base64.DEFAULT)); output.close();
            Uri uri = Uri.parse("content://" + APK_PROVIDER_AUTHORITY + "/" + file.getName());
            Intent share = new Intent(Intent.ACTION_SEND).setType(png ? "image/png" : "image/svg+xml").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(share, "分享每周知识增长图"));
        } catch (Exception error) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("分享失败：") + error.getMessage()); }
    }

    String safeEncode(String value) {
        try { return encode(value); } catch (Exception error) { return Uri.encode(String.valueOf(value)); }
    }


    String sha256Text(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(String.valueOf(value == null ? "" : value).getBytes("UTF-8"));
            StringBuilder hex = new StringBuilder();
            for (byte item : bytes) hex.append(String.format(Locale.ROOT, "%02x", item & 0xff));
            return hex.toString();
        } catch (Exception error) {
            return Integer.toHexString(String.valueOf(value).hashCode()) + "00000000000000000000000000000000";
        }
    }

    String conversationTitle(String text) {
        String first = String.valueOf(text == null ? "" : text).split("\\r?\\n", 2)[0].trim();
        if (first.length() > 48) first = first.substring(0, 48) + "…";
        return first.length() == 0 ? "智能体对话" : "智能体对话 · " + first;
    }

    String isoNow() {
        java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return format.format(new java.util.Date());
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshCaptureUi();
        updateAutoDeliveryUi();
        if ("personal".equals(terminalMode) && getSharedPreferences(AutoDeliveryJobService.PREFS, MODE_PRIVATE).getBoolean(AutoDeliveryJobService.KEY_ENABLED, false)) {
            AutoDeliveryJobService.schedule(this);
            AutoDeliveryJobService.runNow(this, false);
            if (autoDeliveryStatusText != null) autoDeliveryStatusText.postDelayed(new Runnable() {
                @Override public void run() { updateAutoDeliveryUi(); }
            }, 1200L);
        }
    }

    void maybeStartCaptureFromIntent(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("start_screen_capture", false)) return;
        intent.removeExtra("start_screen_capture");
        if (captureStatusText != null) captureStatusText.postDelayed(new Runnable() {
            @Override public void run() { showCaptureSetupDialog(); }
        }, 300L);
    }

    String captureStatus() {
        return getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE)
            .getString(CaptureProjectionService.KEY_STATUS, "idle");
    }

    void refreshCaptureUi() {
        if (captureStatusText == null) return;
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        String state = prefs.getString(CaptureProjectionService.KEY_STATUS, "idle");
        int saved = prefs.getInt(CaptureProjectionService.KEY_SAVED, 0);
        int candidate = prefs.getInt(CaptureProjectionService.KEY_CANDIDATE, 0);
        int dedup = prefs.getInt(CaptureProjectionService.KEY_DEDUP, 0);
        int highlighted = prefs.getInt(CaptureProjectionService.KEY_HIGHLIGHTED, 0);
        String mode = prefs.getString("mode", "smart");
        boolean autoDelivery = prefs.getBoolean("auto_delivery_enabled", false);
        String autoDeliveryStatus = prefs.getString(CaptureAutoDeliveryJobService.KEY_STATUS, "");
        String stateLabel = "capturing".equals(state) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("正在采集") : "paused".equals(state) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已暂停") : "completed".equals(state) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("待上传") : com.qxmatrix.terminallearning.TerminalUiLocale.t("尚未启动");
        captureStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("采集状态：") + stateLabel + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 模式 ") + captureModeLabel(mode) + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 检测 ") + candidate + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 保留 ") + saved + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 去重 ") + dedup + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 重点 ") + highlighted
            + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n结束后：") + (autoDelivery ? com.qxmatrix.terminallearning.TerminalUiLocale.t("自动投递（离线会重试）") : com.qxmatrix.terminallearning.TerminalUiLocale.t("保留本机，手动上传"))
            + (autoDeliveryStatus.length() > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("\n自动投递：") + autoDeliveryStatus : ""));
        boolean active = "capturing".equals(state) || "paused".equals(state);
        captureStartButton.setText(active ? com.qxmatrix.terminallearning.TerminalUiLocale.t("结束采集") : com.qxmatrix.terminallearning.TerminalUiLocale.t("开始屏幕采集"));
        capturePauseButton.setEnabled(active);
        capturePauseButton.setText("paused".equals(state) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("继续采集") : com.qxmatrix.terminallearning.TerminalUiLocale.t("暂停采集"));
        int pending = pendingCapturedFiles().size();
        boolean canUpload = !active && pending > 0 && selectedStudent != null && !uploadInProgress;
        captureUploadButton.setEnabled(canUpload);
        if (uploadInProgress && captureUploadUrisInFlight.size() > 0) {
            captureUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在上传 ") + captureUploadUrisInFlight.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 张…"));
            captureUploadButton.setTextColor(Color.WHITE);
            captureUploadButton.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(119, 91, 190)));
        } else if ("succeeded".equals(captureUploadVisualState)) {
            captureUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传完成"));
            captureUploadButton.setTextColor(Color.WHITE);
            captureUploadButton.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(36, 153, 104)));
        } else if ("failed".equals(captureUploadVisualState)) {
            captureUploadButton.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传失败，点击重试"));
            captureUploadButton.setTextColor(Color.WHITE);
            captureUploadButton.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(210, 118, 43)));
        } else {
            captureUploadButton.setText(pending > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("上传采集资料(") + pending + ")" : com.qxmatrix.terminallearning.TerminalUiLocale.t("上传采集资料"));
            captureUploadButton.setTextColor(canUpload ? Color.WHITE : Color.rgb(122, 137, 133));
            captureUploadButton.setBackgroundTintList(ColorStateList.valueOf(canUpload ? accentColor() : Color.rgb(224, 231, 229)));
        }
        if (courseCaptureButton != null) {
            courseCaptureButton.setEnabled(selectedStudent != null);
            courseCaptureButton.setText(active
                ? com.qxmatrix.terminallearning.TerminalUiLocale.t("结束课程资料采集")
                : (pending > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("待确认上传 · 再次采集") : com.qxmatrix.terminallearning.TerminalUiLocale.t("待开始：采集课程资料")));
        }
    }

    String captureModeLabel(String mode) {
        if ("interval".equals(mode)) return "固定间隔";
        if ("change".equals(mode)) return "内容变化";
        return "智能混合";
    }

    void handleCapturePrimary() {
        String state = captureStatus();
        if ("capturing".equals(state) || "paused".equals(state)) {
            startService(new Intent(this, CaptureProjectionService.class).setAction(CaptureProjectionService.ACTION_STOP));
            captureStatusText.postDelayed(new Runnable() {
                @Override public void run() { refreshCaptureUi(); }
            }, 600L);
            return;
        }
        showCaptureSetupDialog();
    }

    void showCaptureSetupDialog() {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先进入学生账号，再开始屏幕采集。"));
            return;
        }
        final String[] labels = new String[] { "智能混合（推荐）", "内容变化", "固定间隔" };
        final String[] values = new String[] { "smart", "change", "interval" };
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择屏幕采集模式"))
            .setSingleChoiceItems(labels, 0, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一步"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int checked = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    if (checked < 0) checked = 0;
                    pendingCaptureMode = values[checked];
                    showCaptureProjectDialog();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    List<LearningProject> projectsForSelectedStudent() {
        ArrayList<LearningProject> result = new ArrayList<LearningProject>();
        if (selectedStudent == null) return result;
        for (LearningProject project : projects) {
            if (!"sealed".equals(project.status) && project.studentIds.contains(selectedStudent.id)) result.add(project);
        }
        return result;
    }

    void showCaptureProjectDialog() {
        final List<LearningProject> bound = projectsForSelectedStudent();
        if (bound.size() == 0) {
            pendingCaptureProjectId = "";
            pendingCaptureProjectName = "";
            showCaptureDurationDialog();
            return;
        }
        final String[] labels = new String[bound.size() + 1];
        labels[0] = "不关联项目（上传到学生资料库）";
        int checked = 0;
        for (int i = 0; i < bound.size(); i++) {
            labels[i + 1] = "关联项目：" + bound.get(i).name;
            if (bound.get(i).id.equals(pendingCaptureProjectId)) checked = i + 1;
        }
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("关联学习项目（可选）"))
            .setSingleChoiceItems(labels, checked, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一步"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int selected = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    if (selected > 0) {
                        LearningProject project = bound.get(selected - 1);
                        pendingCaptureProjectId = project.id;
                        pendingCaptureProjectName = project.name;
                    } else {
                        pendingCaptureProjectId = "";
                        pendingCaptureProjectName = "";
                    }
                    showCaptureDurationDialog();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void showCaptureDurationDialog() {
        final String[] labels = new String[] { "15 分钟", "30 分钟", "45 分钟", "60 分钟", "90 分钟", "120 分钟" };
        final int[] minutes = new int[] { 15, 30, 45, 60, 90, 120 };
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("设置最长采集时间"))
            .setSingleChoiceItems(labels, 1, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("授权并开始"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int checked = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    if (checked < 0) checked = 1;
                    pendingCaptureDurationMinutes = minutes[checked];
                    showCaptureAutoDeliveryDialog();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void showCaptureAutoDeliveryDialog() {
        final boolean lastChoice = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(PREF_CAPTURE_AUTO_DELIVERY_DEFAULT, false);
        final String target = pendingCaptureProjectName.length() > 0
            ? "学生“" + (selectedStudent == null ? "" : selectedStudent.name) + "”的项目“" + pendingCaptureProjectName + "”"
            : (selectedStudent == null ? "当前学生资料库" : "学生“" + selectedStudent.name + "”的资料库");
        final String[] choices = new String[] {
            "采集结束后自动投递到" + target + "（离线时后台重试）",
            "保留在本机采集箱，稍后手动上传"
        };
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认学生与采集投递"))
            .setSingleChoiceItems(choices, lastChoice ? 0 : 1, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("授权并开始"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int checked = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    pendingCaptureAutoDelivery = checked == 0;
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .putBoolean(PREF_CAPTURE_AUTO_DELIVERY_DEFAULT, pendingCaptureAutoDelivery)
                        .apply();
                    requestScreenCapturePermission();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void requestScreenCapturePermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQUEST_NOTIFICATION_PERMISSION);
        }
        MediaProjectionManager manager = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前设备不支持屏幕采集。"));
            return;
        }
        startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_SCREEN_CAPTURE);
    }

    void toggleCapturePause() {
        String state = captureStatus();
        String action = "paused".equals(state) ? CaptureProjectionService.ACTION_RESUME : CaptureProjectionService.ACTION_PAUSE;
        startService(new Intent(this, CaptureProjectionService.class).setAction(action));
        captureStatusText.postDelayed(new Runnable() {
            @Override public void run() { refreshCaptureUi(); }
        }, 400L);
    }

    List<File> pendingCapturedFiles() {
        ArrayList<File> files = new ArrayList<File>();
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        String dirPath = prefs.getString(CaptureProjectionService.KEY_CAPTURE_DIR, "");
        if (dirPath.length() == 0) return files;
        File dir = new File(dirPath);
        if (selectedStudent == null || !CaptureStorage.isInside(dir, CaptureStorage.studentDir(this, selectedStudent.id))) return files;
        File[] children = dir.listFiles();
        Set<String> uploaded = new HashSet<String>(prefs.getStringSet("uploaded_paths", new HashSet<String>()));
        if (children == null) return files;
        for (File child : children) {
            if (CaptureStorage.isImage(child) && !uploaded.contains(child.getAbsolutePath())) {
                files.add(child);
            }
        }
        return files;
    }

    void showCaptureManager() {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先进入学生账号，再查看采集资料。"));
            return;
        }
        final File studentRoot = CaptureStorage.studentDir(this, selectedStudent.id);
        if (!studentRoot.exists()) studentRoot.mkdirs();
        File[] listed = studentRoot.listFiles();
        final ArrayList<File> sessions = new ArrayList<File>();
        if (listed != null) for (File file : listed) if (file.isDirectory() && CaptureStorage.isInside(file, studentRoot)) sessions.add(file);
        File[] sorted = sessions.toArray(new File[sessions.size()]);
        Arrays.sort(sorted, new Comparator<File>() {
            @Override public int compare(File left, File right) {
                return Long.compare(right.lastModified(), left.lastModified());
            }
        });

        int imageTotal = 0;
        for (File session : sorted) imageTotal += CaptureStorage.imageCount(session);
        final AlertDialog[] managerDialog = new AlertDialog[1];
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(8), dp(16), dp(12));
        TextView summary = label(selectedStudent.name + " · " + sorted.length + " 个会话 · " + imageTotal + " 张图片 · " + formatCaptureBytes(CaptureStorage.sizeOf(studentRoot)));
        content.addView(summary);
        TextView scopeHint = new TextView(this);
        scopeHint.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("这里只显示当前学生的采集资料。清理已上传图片不会删除尚未上传的资料；删除整个会话需要再次确认。"));
        scopeHint.setTextSize(13);
        scopeHint.setTextColor(Color.rgb(87, 107, 103));
        scopeHint.setPadding(0, 0, 0, dp(8));
        content.addView(scopeHint);

        Button cleanupUploaded = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("清理当前学生已上传图片"), false);
        content.addView(cleanupUploaded);
        cleanupUploaded.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View view) {
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("清理已上传图片"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("只删除当前学生中已经上传成功的图片及其说明文件，未上传图片会保留。"))
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认清理"), new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface dialog, int which) {
                            int removed = deleteUploadedCaptureFiles(studentRoot);
                            if (managerDialog[0] != null) managerDialog[0].dismiss();
                            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已清理 ") + removed + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 张已上传图片。"));
                            showCaptureManager();
                        }
                    })
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                    .show();
            }
        });

        if (sorted.length == 0) {
            TextView empty = new TextView(this);
            empty.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生还没有屏幕采集会话。"));
            empty.setTextSize(14);
            empty.setPadding(0, dp(12), 0, dp(12));
            content.addView(empty);
        }
        for (final File session : sorted) {
            final boolean active = isActiveCaptureSession(session);
            JSONObject metadata = readCaptureMetadata(session);
            String project = metadata.optString("projectName", "");
            String status = active ? "正在采集" : metadata.optString("status", "已结束");
            LinearLayout sessionBlock = card();
            sessionBlock.setBackgroundColor(Color.rgb(246, 250, 249));
            TextView title = label(captureSessionTime(session) + " · " + CaptureStorage.imageCount(session) + " 张 · " + status);
            sessionBlock.addView(title);
            if (project.length() > 0) {
                TextView projectText = new TextView(this);
                projectText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("关联项目：") + project);
                projectText.setTextSize(12);
                projectText.setTextColor(Color.rgb(87, 107, 103));
                sessionBlock.addView(projectText);
            }
            HorizontalScrollView strip = new HorizontalScrollView(this);
            LinearLayout thumbnails = new LinearLayout(this);
            thumbnails.setOrientation(LinearLayout.HORIZONTAL);
            File[] sessionFiles = session.listFiles();
            int shown = 0;
            if (sessionFiles != null) {
                Arrays.sort(sessionFiles, new Comparator<File>() {
                    @Override public int compare(File left, File right) { return Long.compare(left.lastModified(), right.lastModified()); }
                });
                for (final File image : sessionFiles) {
                    if (!CaptureStorage.isImage(image) || shown >= 16) continue;
                    ImageView thumbnail = new ImageView(this);
                    thumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    thumbnail.setImageBitmap(decodeCapturePreview(image, dp(112), dp(84)));
                    LinearLayout.LayoutParams thumbParams = new LinearLayout.LayoutParams(dp(112), dp(84));
                    thumbParams.setMargins(0, dp(8), dp(8), dp(8));
                    thumbnail.setLayoutParams(thumbParams);
                    thumbnail.setContentDescription("查看采集图片 " + image.getName());
                    thumbnail.setOnClickListener(new View.OnClickListener() {
                        @Override public void onClick(View view) { showCaptureImage(image); }
                    });
                    thumbnails.addView(thumbnail);
                    shown += 1;
                }
            }
            strip.addView(thumbnails);
            sessionBlock.addView(strip);
            Button deleteSession = button(active ? com.qxmatrix.terminallearning.TerminalUiLocale.t("采集中，暂不可删除") : com.qxmatrix.terminallearning.TerminalUiLocale.t("删除整个会话"), false);
            deleteSession.setEnabled(!active);
            sessionBlock.addView(deleteSession);
            deleteSession.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View view) {
                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("删除整个采集会话"))
                        .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("将删除本机中的该会话及全部图片。主机端已上传的资料不受影响。"))
                        .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认删除"), new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface dialog, int which) {
                                boolean removed = deleteCaptureSession(session, studentRoot);
                                if (managerDialog[0] != null) managerDialog[0].dismiss();
                                toast(removed ? com.qxmatrix.terminallearning.TerminalUiLocale.t("采集会话已删除。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("未能删除采集会话，请稍后重试。"));
                                showCaptureManager();
                            }
                        })
                        .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                        .show();
                }
            });
            content.addView(sessionBlock);
        }

        int legacyCount = legacyCaptureSessionCount();
        if (legacyCount > 0) {
            TextView legacy = new TextView(this);
            legacy.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("检测到 ") + legacyCount + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个升级前未标记学生的旧采集会话。为避免串档，这里不显示其中内容。"));
            legacy.setTextSize(12);
            legacy.setTextColor(Color.rgb(126, 98, 45));
            legacy.setPadding(0, dp(8), 0, dp(4));
            content.addView(legacy);
            Button cleanupLegacy = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅清理旧版已上传图片"), false);
            content.addView(cleanupLegacy);
            cleanupLegacy.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View view) {
                    int removed = deleteUploadedLegacyCaptureFiles();
                    toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已清理 ") + removed + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 张旧版已上传图片，未上传内容已保留。"));
                }
            });
        }

        ScrollView scroll = new ScrollView(this);
        scroll.addView(content);
        managerDialog[0] = new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("采集资料管理"))
            .setView(scroll)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null)
            .create();
        managerDialog[0].show();
    }

    JSONObject readCaptureMetadata(File session) {
        try {
            File metadata = new File(session, "session.json");
            if (!metadata.isFile()) return new JSONObject();
            return new JSONObject(readStream(new FileInputStream(metadata)));
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    JSONObject readCaptureItemMetadata(Uri uri) {
        try {
            if (uri == null || !"file".equals(uri.getScheme()) || uri.getPath() == null) return new JSONObject();
            File metadata = new File(uri.getPath() + ".json");
            if (!metadata.isFile()) return new JSONObject();
            return new JSONObject(readStream(new FileInputStream(metadata)));
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    JSONObject readCaptureSessionMetadata(Uri uri) {
        try {
            if (uri == null || !"file".equals(uri.getScheme()) || uri.getPath() == null) return new JSONObject();
            File image = new File(uri.getPath());
            File parent = image.getParentFile();
            return parent == null ? new JSONObject() : readCaptureMetadata(parent);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    String captureSessionTime(File session) {
        JSONObject metadata = readCaptureMetadata(session);
        long time = metadata.optLong("startedAt", session.lastModified());
        return android.text.format.DateFormat.format("yyyy-MM-dd HH:mm", new java.util.Date(time)).toString();
    }

    Bitmap decodeCapturePreview(File image, int width, int height) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(image.getAbsolutePath(), bounds);
        int sample = 1;
        while (bounds.outWidth / sample > width * 2 || bounds.outHeight / sample > height * 2) sample *= 2;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = Math.max(1, sample);
        return BitmapFactory.decodeFile(image.getAbsolutePath(), options);
    }

    void showCaptureImage(File image) {
        if (selectedStudent == null || !CaptureStorage.isInside(image, CaptureStorage.studentDir(this, selectedStudent.id))) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("该图片不属于当前学生。"));
            return;
        }
        ImageView preview = new ImageView(this);
        preview.setAdjustViewBounds(true);
        preview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        preview.setImageBitmap(decodeCapturePreview(image, dp(900), dp(900)));
        preview.setPadding(dp(8), dp(8), dp(8), dp(8));
        new AlertDialog.Builder(this).setTitle(image.getName()).setView(preview).setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null).show();
    }

    boolean isActiveCaptureSession(File session) {
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        String status = prefs.getString(CaptureProjectionService.KEY_STATUS, "idle");
        String currentDir = prefs.getString(CaptureProjectionService.KEY_CAPTURE_DIR, "");
        return ("capturing".equals(status) || "paused".equals(status)) && currentDir.length() > 0 && sameCapturePath(session, new File(currentDir));
    }

    boolean sameCapturePath(File left, File right) {
        try { return left.getCanonicalPath().equals(right.getCanonicalPath()); }
        catch (Exception ignored) { return false; }
    }

    int deleteUploadedCaptureFiles(File allowedRoot) {
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        HashSet<String> uploaded = new HashSet<String>(prefs.getStringSet("uploaded_paths", new HashSet<String>()));
        HashSet<String> retained = new HashSet<String>(uploaded);
        int removed = 0;
        for (String path : uploaded) {
            File image = new File(path);
            if (!CaptureStorage.isImage(image) || !CaptureStorage.isInside(image, allowedRoot)) continue;
            if (!image.exists() || image.delete()) removed += image.exists() ? 0 : 1;
            File sidecar = new File(path + ".json");
            if (CaptureStorage.isInside(sidecar, allowedRoot)) sidecar.delete();
            retained.remove(path);
        }
        prefs.edit().putStringSet("uploaded_paths", retained).apply();
        return removed;
    }

    boolean deleteCaptureSession(File session, File studentRoot) {
        if (isActiveCaptureSession(session) || !CaptureStorage.isInside(session, studentRoot)) return false;
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        HashSet<String> uploaded = new HashSet<String>(prefs.getStringSet("uploaded_paths", new HashSet<String>()));
        HashSet<String> retained = new HashSet<String>();
        for (String path : uploaded) if (!CaptureStorage.isInside(new File(path), session)) retained.add(path);
        boolean removed = CaptureStorage.deleteTree(session, studentRoot);
        if (removed) prefs.edit().putStringSet("uploaded_paths", retained).apply();
        return removed;
    }

    int legacyCaptureSessionCount() {
        File root = CaptureStorage.root(this);
        File[] children = root.listFiles();
        int count = 0;
        if (children != null) for (File child : children) if (child.isDirectory() && child.getName().startsWith("android-capture-")) count += 1;
        return count;
    }

    int deleteUploadedLegacyCaptureFiles() {
        File root = CaptureStorage.root(this);
        SharedPreferences prefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
        HashSet<String> uploaded = new HashSet<String>(prefs.getStringSet("uploaded_paths", new HashSet<String>()));
        HashSet<String> retained = new HashSet<String>(uploaded);
        int removed = 0;
        for (String path : uploaded) {
            File image = new File(path);
            File parent = image.getParentFile();
            boolean legacy = parent != null && parent.getName().startsWith("android-capture-") && parent.getParentFile() != null && sameCapturePath(parent.getParentFile(), root);
            if (!legacy || !CaptureStorage.isImage(image) || !CaptureStorage.isInside(image, root)) continue;
            if (!image.exists() || image.delete()) removed += image.exists() ? 0 : 1;
            File sidecar = new File(path + ".json");
            if (CaptureStorage.isInside(sidecar, root)) sidecar.delete();
            retained.remove(path);
        }
        prefs.edit().putStringSet("uploaded_paths", retained).apply();
        return removed;
    }

    String formatCaptureBytes(long bytes) {
        if (bytes < 1024L) return bytes + " B";
        if (bytes < 1024L * 1024L) return String.format(Locale.ROOT, "%.1f KB", bytes / 1024d);
        return String.format(Locale.ROOT, "%.1f MB", bytes / (1024d * 1024d));
    }

    void uploadCapturedScreenshots() {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择截图所属学生。"));
            return;
        }
        String captureStudentId = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE).getString("capture_student_id", "");
        if (captureStudentId.length() > 0 && !captureStudentId.equals(selectedStudent.id)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("\u8fd9\u6279\u91c7\u96c6\u8d44\u6599\u5c5e\u4e8e\u4e0a\u4e00\u4f4d\u5b66\u751f\uff0c\u4e0d\u80fd\u4e0a\u4f20\u5230\u5f53\u524d\u5b66\u751f\u3002"));
            return;
        }
        List<File> files = pendingCapturedFiles();
        if (files.size() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前采集会话没有待上传截图。"));
            return;
        }
        ArrayList<Uri> uris = new ArrayList<Uri>();
        for (File file : files) uris.add(Uri.fromFile(file));
        captureUploadUrisInFlight.clear();
        captureUploadUrisInFlight.addAll(uris);
        chooseUploadTarget(uris, true, true);
    }

    void uploadPendingSharedMaterials() {
        if (pendingSharedUris.size() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有待上传的分享资料。"));
            return;
        }
        uploadMaterials(new ArrayList<Uri>(pendingSharedUris), true);
    }

    void retryFailedUploads() {
        processMaterialUploadQueue(true, true);
    }

    void uploadMaterial(Uri uri) {
        List<Uri> uris = new ArrayList<Uri>();
        uris.add(uri);
        uploadMaterials(uris, true);
    }

    void uploadMaterials(List<Uri> uris, boolean reloadAfterFinish) {
        chooseUploadTarget(uris, reloadAfterFinish, false);
    }

    void chooseUploadTarget(final List<Uri> uris, final boolean reloadAfterFinish, boolean preferCaptureProject) {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        if (uris == null || uris.size() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("没有可上传的资料。"));
            return;
        }
        final ArrayList<UploadTarget> targets = new ArrayList<UploadTarget>();
        targets.add(new UploadTarget("student", selectedStudent.id, selectedStudent.name + "原始资料库", selectedStudent.id));
        targets.add(new UploadTarget("student", selectedStudent.id, selectedStudent.name + (com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish() ? " · Health records" : " · 健康档案原始资料库"), selectedStudent.id, "health"));

        List<LearningProject> bound = projectsForSelectedStudent();
        for (LearningProject project : bound) {
            targets.add(new UploadTarget("project", project.id, project.name + "项目原始资料库", selectedStudent.id));
        }
        String captureProjectId = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE).getString("capture_project_id", "");
        int checked = 0;
        if (preferCaptureProject && captureProjectId.length() > 0) {
            for (int i = 0; i < targets.size(); i++) if ("project".equals(targets.get(i).type) && captureProjectId.equals(targets.get(i).id)) checked = i;
        }
        final String[] labels = new String[targets.size()];
        for (int i = 0; i < targets.size(); i++) labels[i] = targets.get(i).name;
        final int initialChecked = checked;
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择资料上传位置"))
            .setSingleChoiceItems(labels, initialChecked, null)
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("确认上传"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    int position = ((AlertDialog) dialog).getListView().getCheckedItemPosition();
                    if (position < 0 || position >= targets.size()) position = initialChecked;
                    uploadMaterialsToTarget(new ArrayList<Uri>(uris), reloadAfterFinish, targets.get(position));
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void uploadMaterialsToTarget(List<Uri> uris, boolean reloadAfterFinish, UploadTarget target) {
        if (uploadInProgress) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已有资料正在上传，请稍候。"));
            return;
        }
        String base = normalizedBaseUrl();
        String token = dataToken();
        if (!uploadTargetMatchesCurrentSelection(target)) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生或项目选择已变化，请重新选择上传位置。"));
            return;
        }
        if (base.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先保存主机连接地址。"));
            return;
        }
        if (materialUploadQueue == null) initializeMaterialUploadQueue();
        if (materialUploadQueue == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机上传队列当前不可用，请检查存储空间后重试。"));
            return;
        }
        uploadInProgress = true;
        activeUploadTargetType = target.type;
        activeUploadTargetId = target.id;
        activeUploadStudentId = target.studentId;
        ProjectMaterialUploadQueue.UiScope uiScope = new ProjectMaterialUploadQueue.UiScope(
            ++uploadUiScopeGeneration, target.studentId, target.type, target.id,
            base, sha256Text(token));
        captureUploadVisualState = "uploading";
        refreshCaptureUi();
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在保存 ") + uris.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个资料到本机上传队列..."));
        setUploadQueueText("上传队列：正在固定学生、项目、主机和文件内容。");
        new Thread(new UploadMaterialsTask(this, base, token, target, new ArrayList<Uri>(uris),
            reloadAfterFinish, uiScope)).start();
    }

    boolean uploadTargetMatchesCurrentSelection(UploadTarget target) {
        if (target == null || selectedStudent == null || !target.studentId.equals(selectedStudent.id)) return false;
        if ("student".equals(target.type)) return target.id.equals(selectedStudent.id);
        if (!"project".equals(target.type)) return false;
        for (LearningProject project : projects) {
            if (target.id.equals(project.id) && !"sealed".equals(project.status)
                && project.studentIds.contains(selectedStudent.id)) return true;
        }
        return false;
    }

    boolean isUploadUiScopeCurrent(ProjectMaterialUploadQueue.UiScope scope) {
        if (scope == null || !scope.matches(uploadUiScopeGeneration,
            selectedStudent == null ? "" : selectedStudent.id,
            activeUploadTargetType, activeUploadTargetId,
            normalizedBaseUrl(), sha256Text(dataToken()), materialHostId(), materialHostGeneration())) return false;
        return uploadTargetMatchesCurrentSelection(new UploadTarget(
            scope.targetType, scope.targetId, scope.targetId, scope.studentId));
    }

    void invalidateUploadUiScopeIfStudentChanged() {
        String currentStudentId = selectedStudent == null ? "" : selectedStudent.id;
        if (activeUploadStudentId.length() > 0 && !activeUploadStudentId.equals(currentStudentId)) {
            uploadUiScopeGeneration++;
            activeUploadTargetType = "";
            activeUploadTargetId = "";
            activeUploadStudentId = "";
        }
    }

    void initializeMaterialUploadQueue() {
        try {
            materialUploadQueue = new ProjectMaterialUploadQueue(
                new File(getFilesDir(), "project-material-upload-queue-v1"), 100L * 1024L * 1024L);
            materialUploadQueue.recoverInterrupted();
            refreshMaterialUploadQueueUi();
        } catch (Exception error) {
            materialUploadQueue = null;
            setUploadQueueText("上传队列不可用：" + error.getMessage());
        }
    }

    void rememberMaterialHostState(JSONObject response) {
        if (response == null) return;
        String hostId = response.optString("hostId", "").trim();
        String generation = response.optString("dataGeneration", "").trim();
        SharedPreferences.Editor editor = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
        if (hostId.length() > 0) editor.putString(PREF_HOST_DEVICE_ID, hostId);
        if (hostId.length() > 0 && generation.length() > 0) {
            editor.putString(PREF_HOST_DATA_GENERATION, generation);
        } else {
            // Never combine a newly observed (or unidentified) host with another host's saved generation.
            editor.remove(PREF_HOST_DATA_GENERATION);
        }
        editor.apply();
    }

    ProjectMaterialUploadQueue.RuntimeScope verifyMaterialRuntimeScope(String base, String token) throws Exception {
        String currentBase = base == null ? "" : base.trim();
        String currentToken = token == null ? "" : token.trim();
        if (currentBase.length() == 0 || currentToken.length() == 0) {
            throw new Exception("当前主机地址或设备凭据为空");
        }
        // Resolve the public host identity before attaching a bearer token. This keeps a
        // credential issued by a newly paired host from ever being sent to an old URL.
        JSONObject response = getJson(currentBase + "/api/health", "");
        String observedHostId = response.optString("hostId", "").trim();
        String observedGeneration = response.optString("dataGeneration", "").trim();
        String credentialHostId = materialHostId();
        if (observedHostId.length() == 0 || observedGeneration.length() == 0) {
            throw new Exception("当前主机未返回可核验的主机身份和资料代次");
        }
        if (credentialHostId.length() == 0 || !observedHostId.equals(credentialHostId)) {
            throw new Exception("当前地址对应的主机与设备凭据绑定主机不一致，请重新连接主机");
        }
        rememberMaterialHostState(response);
        ProjectMaterialUploadQueue.RuntimeScope runtime = new ProjectMaterialUploadQueue.RuntimeScope(
            observedHostId, observedGeneration,
            deviceId(), currentBase, true);
        if (!runtime.complete()) throw new Exception("当前主机未返回可核验的主机身份和资料代次");
        return runtime;
    }

    String materialHostId() {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_HOST_DEVICE_ID, "").trim();
    }

    String materialHostGeneration() {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_HOST_DATA_GENERATION, "").trim();
    }

    private boolean healthRefreshScheduled;
    private int healthRefreshAttempts;
    private void scheduleHealthReceiptRefresh() {
        if(healthRefreshScheduled||healthRefreshAttempts>=6||isFinishing()||isDestroyed())return;
        healthRefreshScheduled=true;
        final String base=normalizedBaseUrl(),token=dataToken();
        getWindow().getDecorView().postDelayed(()->{
            if(isFinishing()||isDestroyed()||!base.equals(normalizedBaseUrl())||!token.equals(dataToken())){
                healthRefreshScheduled=false;
                return;
            }
            healthRefreshAttempts++;
            new Thread(()->{
                try{
                    ProjectMaterialUploadQueue.RuntimeScope runtime=verifyMaterialRuntimeScope(base,token);
                    materialUploadQueue.refreshPublications(new TeacherMaterialQueueTransport(MainActivity.this,runtime,token),runtime);
                }catch(Exception ignored){}
                runOnUiThread(()->{
                    healthRefreshScheduled=false;
                    if(!isFinishing()&&!isDestroyed())refreshMaterialUploadQueueUi();
                });
            }).start();
        },20000L);
    }

    void refreshMaterialUploadQueueUi() {
        if (materialUploadQueue == null) return;
        try {
            List<ProjectMaterialUploadQueue.Item> items = materialUploadQueue.list();
            boolean followPublication=false;
            int pending = 0;
            int received = 0;
            int unknown = 0;
            int paused = 0;
            int failed = 0;
            for (ProjectMaterialUploadQueue.Item item : items) {
                if (ProjectMaterialUploadQueue.STATE_RECEIVED.equals(item.state)) {
                    received++;
                    if(com.qxmatrix.terminallearning.HealthIntake.receiptPending(item.archiveStatus,item.indicatorStatus,item.digestionStatus)&&item.publicationChecks<6)followPublication=true;
                }
                else if (ProjectMaterialUploadQueue.STATE_RECEIPT_UNKNOWN.equals(item.state)) unknown++;
                else if (ProjectMaterialUploadQueue.STATE_PAUSED_AUTH.equals(item.state)
                    || ProjectMaterialUploadQueue.STATE_PAUSED_SCOPE.equals(item.state)) paused++;
                else if (ProjectMaterialUploadQueue.STATE_FAILED.equals(item.state)) failed++;
                else pending++;
            }
            if(followPublication)scheduleHealthReceiptRefresh();else healthRefreshAttempts=0;
            StringBuilder summary = new StringBuilder(com.qxmatrix.terminallearning.TerminalUiLocale.t("持久上传记录：待处理 ") + pending + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 待核对 ") + unknown
                + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 已暂停 ") + paused + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 已接收 ") + received + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 失败 ") + failed + "。"
                + (unknown > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("\n待核对项会保留原学生/项目和原请求，先查回执，不会整批盲目重传。") : ""));
            int shown = 0;
            for (int i = items.size() - 1; i >= 0 && shown < 5; i--) {
                ProjectMaterialUploadQueue.Item item = items.get(i);
                summary.append("\n").append(shown + 1).append(". ").append(item.filename)
                    .append(" → ").append(item.targetName.length() > 0 ? item.targetName : item.targetId)
                    .append(com.qxmatrix.terminallearning.TerminalUiLocale.t("〔学生 ")).append(item.studentId).append("〕· ").append(materialQueueStateLabel(item.state));
                    if (ProjectMaterialUploadQueue.STATE_RECEIVED.equals(item.state) && item.archiveStatus.matches("archived|held|reused")) {
                        boolean en=com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish();
                        boolean held="held".equals(item.archiveStatus);
                        summary.append("\n   ").append(held?(en?"Original retained only":"仅保留原件"):
                            "reused".equals(item.archiveStatus)?(en?"Original reused":"复用原件"):(en?"Archived":"已归档"))
                            .append(" · ").append(item.studentId).append(held?"":"/健康/raw").append(" · ").append(item.requestId).append(com.qxmatrix.terminallearning.HealthIntake.digestion(item.digestionStatus,en)).append(com.qxmatrix.terminallearning.HealthIntake.indicator(item.indicatorStatus,en));
                    }
                shown++;
            }
            if (items.size() > shown) summary.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("\n…另有 ")).append(items.size() - shown).append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" 条本机上传记录"));
            setUploadQueueText(summary.toString());
            if (retryFailedUploadButton != null) {
                retryFailedUploadButton.setVisibility((pending + unknown + paused) > 0 ? View.VISIBLE : View.GONE);
                retryFailedUploadButton.setEnabled(!uploadInProgress && (pending + unknown + paused) > 0);
                retryFailedUploadButton.setText(paused > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("授权恢复后继续核对") : com.qxmatrix.terminallearning.TerminalUiLocale.t("继续上传队列"));
            }
        } catch (Exception error) {
            setUploadQueueText(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传队列读取失败：") + error.getMessage());
        }
    }

    String materialQueueStateLabel(String state) {
        if (ProjectMaterialUploadQueue.STATE_RECEIVED.equals(state)) return com.qxmatrix.terminallearning.TerminalUiLocale.t("主机已接收");
        if (ProjectMaterialUploadQueue.STATE_RECEIPT_UNKNOWN.equals(state)) return "接收结果待核对";
        if (ProjectMaterialUploadQueue.STATE_PAUSED_AUTH.equals(state)) return "授权失效，已暂停";
        if (ProjectMaterialUploadQueue.STATE_PAUSED_SCOPE.equals(state)) return "原目标不可用，已暂停";
        if (ProjectMaterialUploadQueue.STATE_FAILED.equals(state)) return "本机资料异常";
        if (ProjectMaterialUploadQueue.STATE_UPLOADING.equals(state)) return "上传中";
        if (ProjectMaterialUploadQueue.STATE_QUERYING.equals(state)) return "正在查询回执";
        return "已存本机，待上传";
    }

    void processMaterialUploadQueue(boolean reloadAfterFinish, boolean resumeAuthorization) {
        if (uploadInProgress) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已有资料队列正在处理，请稍候。"));
            return;
        }
        if (materialUploadQueue == null) initializeMaterialUploadQueue();
        if (materialUploadQueue == null) return;
        final String token = dataToken();
        final String base = normalizedBaseUrl();
        if (token.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("设备授权不可用，队列仍保存在本机；请重新连接主机后继续。"));
            refreshMaterialUploadQueueUi();
            return;
        }
        uploadInProgress = true;
        final boolean reload = reloadAfterFinish;
        final boolean resume = resumeAuthorization;
        setUploadQueueText("上传队列：正在逐项查询原回执并处理未接收项...");
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    ProjectMaterialUploadQueue.RuntimeScope runtime = verifyMaterialRuntimeScope(base, token);
                    if (resume) materialUploadQueue.resumeAuthorization(runtime.hostId, runtime.deviceId);
                    ProjectMaterialUploadQueue.BatchResult result = materialUploadQueue.process(
                        new TeacherMaterialQueueTransport(MainActivity.this, runtime, token), runtime, 100);
                    final String message = "队列核对完成：已接收 " + result.received + "，待核对 "
                        + result.unknown + "，等待重试 " + result.waiting + "，失败/暂停 "
                        + (result.failed + result.pausedAuthorization) + "。";
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            uploadInProgress = false;
                            status(message);
                            if (uploadResultText != null) uploadResultText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish()
                                ? "Queue check completed. See the current status below."
                                : "队列核对已完成，当前状态请查看下方持久上传记录。");
                            refreshMaterialUploadQueueUi();
                            if (reload) loadStudents();
                        }
                    });
                } catch (final Exception error) {
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            uploadInProgress = false;
                            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("上传队列处理失败：") + error.getMessage());
                            refreshMaterialUploadQueueUi();
                        }
                    });
                }
            }
        }).start();
    }

    String materialUploadExtraQuery(Uri uri) throws Exception {
        boolean captureFile = "file".equals(uri.getScheme()) && uri.getPath() != null
            && uri.getPath().contains("screen-captures");
        if (!captureFile) return "&sourceType=android_terminal_file";
        SharedPreferences capturePrefs = getSharedPreferences(CaptureProjectionService.PREFS, Activity.MODE_PRIVATE);
        JSONObject itemMetadata = readCaptureItemMetadata(uri);
        JSONObject sessionMetadata = readCaptureSessionMetadata(uri);
        String sessionId = itemMetadata.optString("sessionId", sessionMetadata.optString("sessionId",
            capturePrefs.getString(CaptureProjectionService.KEY_SESSION_ID, "")));
        StringBuilder query = new StringBuilder("&sourceType=android_screenshot&captureSessionId=")
            .append(encode(sessionId));
        String courseId = itemMetadata.optString("courseId", sessionMetadata.optString("courseId",
            capturePrefs.getString(CaptureProjectionService.KEY_COURSE_ID, "")));
        if (courseId.length() > 0) {
            String courseUrl = itemMetadata.optString("courseUrl", sessionMetadata.optString("courseUrl",
                capturePrefs.getString(CaptureProjectionService.KEY_COURSE_URL, "")));
            long courseStartedAt = itemMetadata.optLong("courseStartedAt", sessionMetadata.optLong("courseStartedAt",
                capturePrefs.getLong(CaptureProjectionService.KEY_COURSE_STARTED_AT, 0L)));
            long courseCompletedAt = sessionMetadata.optLong("courseCompletedAt",
                capturePrefs.getLong(CaptureProjectionService.KEY_COURSE_COMPLETED_AT, 0L));
            query.append("&courseId=").append(encode(courseId))
                .append("&courseUrl=").append(encode(courseUrl))
                .append("&courseStartedAt=").append(encode(String.valueOf(courseStartedAt)))
                .append("&courseCompletedAt=").append(encode(String.valueOf(courseCompletedAt)));
        }
        return query.toString();
    }

    void setUploadQueueText(String text) {
        if (uploadQueueText != null) uploadQueueText.setText(text);
    }

    void updateDigestStatusCard() {
        if (digestStatusText == null) return;
        if (selectedStudent == null) {
            digestStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料状态：请选择学生。"));
            updateStudentProgressCard();
            return;
        }
        int waiting = selectedStudent.pendingDigestCount + selectedStudent.submittedDigestCount;
        StringBuilder text = new StringBuilder();
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("资料状态：已上传 ")).append(selectedStudent.rawFileCount);
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 待消化 ")).append(waiting);
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 已消化 ")).append(selectedStudent.processedDigestCount);
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 档案 ")).append(selectedStudent.archiveFileCount);
        if (selectedStudent.digestMessage.length() > 0) {
            text.append("\n").append(com.qxmatrix.terminallearning.TerminalUiLocale.t(selectedStudent.digestMessage));
        } else if (selectedStudent.digestStatus.length() > 0) {
            text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("\n状态：")).append(selectedStudent.digestStatus);
        }
        digestStatusText.setText(text.toString());
        updateStudentProgressCard();
    }

    String localDayKey() {
        return android.text.format.DateFormat.format("yyyy-MM-dd", new java.util.Date()).toString();
    }

    void dismissDailyReminder() {
        if (selectedStudent == null) return;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString("daily_reminder_dismissed_" + selectedStudent.id, localDayKey())
            .apply();
        updateStudentProgressCard();
    }

    void updateStudentProgressCard() {
        if (studentProgressText == null || dailyReminderPanel == null) return;
        if (selectedStudent == null) {
            studentProgressText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，将显示已提交资料、知识化处理、近期新增和提交频率。"));
            dailyReminderPanel.setVisibility(View.GONE);
            return;
        }
        int trend = selectedStudent.recentUploadTrend;
        String trendText = trend > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("比前 7 天多 ") + trend : trend < 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("比前 7 天少 ") + Math.abs(trend) : com.qxmatrix.terminallearning.TerminalUiLocale.t("与前 7 天持平");
        studentProgressText.setText(
            com.qxmatrix.terminallearning.TerminalUiLocale.t("已提交资料 ") + selectedStudent.rawFileCount + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 份 · 已完成知识化 ") + selectedStudent.knowledgeAssetCount + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 份\n"
                + "近 7 天新增 ") + selectedStudent.recentUploadCount7 + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 份（") + trendText + com.qxmatrix.terminallearning.TerminalUiLocale.t("） · 近 30 天活跃 ") + selectedStudent.activeDays30 + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 天\n"
                + "最近一次消化后新增或待整理 ") + selectedStudent.newSinceLastDigestCount + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 份")
        );
        String dismissed = getSharedPreferences(PREFS, MODE_PRIVATE).getString("daily_reminder_dismissed_" + selectedStudent.id, "");
        boolean show = selectedStudent.submittedTodayCount == 0 && !localDayKey().equals(dismissed);
        dailyReminderPanel.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) dailyReminderText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("今日学习资料提醒\n记得提交本日学习资料。可以选择今天新增的作业、笔记、截图或项目文件。"));
    }

    void updateConnectionSummary(String state, int studentCount) {
        String last = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_LAST_CONNECTED_AT, "");
        StringBuilder text = new StringBuilder();
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接状态：")).append(com.qxmatrix.terminallearning.TerminalUiLocale.t(state)).append("\n");
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机地址：")).append(normalizedBaseUrl().length() > 0 ? normalizedBaseUrl() : com.qxmatrix.terminallearning.TerminalUiLocale.t("未填写")).append("\n");
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("本机设备：")).append(deviceName()).append("\n");
        text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生总数：")).append(studentCount).append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" 位"));
        String lastSuccessfulUrl = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_LAST_SUCCESSFUL_URL, "");
        if (lastSuccessfulUrl != null && lastSuccessfulUrl.length() > 0) {
            text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("\n最近通道：")).append(connectionChannelLabel(lastSuccessfulUrl)).append(" · ").append(lastSuccessfulUrl);
        }
        if (last != null && last.length() > 0) text.append(com.qxmatrix.terminallearning.TerminalUiLocale.t("\n最近连接成功：")).append(last);
        connectionSummaryText.setText(text.toString());
        updateConnectionHint(state, studentCount);
    }

    void updateConnectionHint(String state, int studentCount) {
        if (connectionHintText == null) return;
        String lower = state == null ? "" : state.toLowerCase(Locale.ROOT);
        String hint;
        if (lower.contains("成功") || lower.contains("connected") || lower.contains("已连接")) {
            hint = studentCount <= 0
                ? "连接排查：主机已连通，但当前设备没有可访问学生。请在 Windows 主机服务的设备列表中勾选学生访问范围。"
                : "连接正常：可以上传资料到主机，也可以刷新查看学情档案。";
        } else if (lower.contains("超时") || lower.contains("不可达") || lower.contains("拒绝") || lower.contains("timeout") || lower.contains("refused")) {
            hint = "连接排查：主机地址或端口当前不可达。请确认 Windows 主机服务已启动；若 Tailscale 地址已变化，请复制最新连接信息并点击“刷新主机地址”。";
        } else if (lower.contains("token") || lower.contains("授权失效") || lower.contains("401") || lower.contains("403")) {
            hint = "连接排查：授权可能已失效。请在 Windows 主机端撤销旧设备后，重新扫码绑定。";
        } else {
            hint = "连接排查：先确认 Windows 首页选择“主机-终端模式”并启动主机服务；平板与电脑连接同一 Wi-Fi；如果仍失败，请重新扫码绑定。";
        }
        connectionHintText.setText(hint);
    }

    void markConnectedNow() {
        String time = android.text.format.DateFormat.format("yyyy-MM-dd HH:mm:ss", new java.util.Date()).toString();
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_LAST_CONNECTED_AT, time).apply();
    }

    void applyUploadResult(int success, int total, List<Uri> failed, List<String> failureLabels,
                           UploadTarget target, ProjectMaterialUploadQueue.UiScope uiScope) {
        uploadInProgress = false;
        boolean uiScopeCurrent = isUploadUiScopeCurrent(uiScope);
        if (captureUploadUrisInFlight.size() > 0) {
            HashSet<String> failedValues = new HashSet<String>();
            for (Uri uri : failed) failedValues.add(uri.toString());
            SharedPreferences capturePrefs = getSharedPreferences(CaptureProjectionService.PREFS, MODE_PRIVATE);
            HashSet<String> uploadedPaths = new HashSet<String>(capturePrefs.getStringSet("uploaded_paths", new HashSet<String>()));
            for (Uri uri : captureUploadUrisInFlight) {
                if (!failedValues.contains(uri.toString()) && "file".equals(uri.getScheme()) && uri.getPath() != null) {
                    uploadedPaths.add(uri.getPath());
                }
            }
            capturePrefs.edit().putStringSet("uploaded_paths", uploadedPaths).apply();
            captureUploadUrisInFlight.clear();
            if (uiScopeCurrent) refreshCaptureUi();
        }
        if (!uiScopeCurrent) {
            refreshMaterialUploadQueueUi();
            return;
        }
        captureUploadVisualState = failed.size() > 0 ? "failed" : "succeeded";
        lastFailedUploadTarget = failed.size() > 0 ? target : null;
        failedUploadUris.clear();
        failedUploadUris.addAll(failed);
        StringBuilder text = new StringBuilder();
        String targetName = target == null ? (selectedStudent == null ? "当前学生原始资料库" : selectedStudent.name + "原始资料库") : target.name;
        if (success == total) text.append("最近上传结果：全部成功，").append(success).append(" 个资料已进入主机。");
        else if (com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish())
            text.append("Some items are not yet confirmed. See the current queue status below.");
        else text.append("部分资料尚未确认接收，请查看下方持久上传记录中的当前状态。");
        if (success > 0) text.append("\n已上传到：").append(targetName).append("。");
        if (failureLabels.size() > 0) {
            text.append(com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish() ? "\nItems requiring attention:" : "\n待处理资料：");
            int limit = Math.min(3, failureLabels.size());
            for (int i = 0; i < limit; i++) text.append("\n").append(i + 1).append(". ").append(failureLabels.get(i));
            if (failureLabels.size() > limit) text.append(com.qxmatrix.terminallearning.TerminalUiLocale.isEnglish() ? "\n... More items: " : "\n... 其他待处理资料：").append(failureLabels.size() - limit);
        }
        uploadResultText.setText(text.toString());
        updateSharedUploadButton();
        refreshCaptureUi();
        if (failed.size() == 0 && captureUploadButton != null) {
            captureUploadButton.postDelayed(new Runnable() {
                @Override public void run() {
                    captureUploadVisualState = "idle";
                    refreshCaptureUi();
                }
            }, 1800L);
        }
    }

    private void openTerminalLearning() { openTerminalLearning(""); }
    private void openTerminalLearning(String requestedAction) {
        final String studentId = selectedStudent == null ? "" : selectedStudent.id;
        final String base = normalizedBaseUrl(), token = dataToken();
        com.qxmatrix.terminallearning.TerminalLearningDialog.openAction(this,
            new com.qxmatrix.terminallearning.TerminalLearningDialog.Transport() {
                @Override public JSONObject get(String route) throws Exception { return getJson(base + route, token); }
                @Override public JSONObject post(String route, JSONObject body) throws Exception { return postJson(base + route, body, token); }
                @Override public String hostId() { return base; }
            }, studentId, true, requestedAction);
    }

    private void showTeacherLearningOverview(final int offset) {
        final String base = normalizedBaseUrl(), token = dataToken();
        new Thread(new Runnable() { @Override public void run() {
            String text;
            int next = -1;
            try {
                JSONObject result = getJson(base + "/api/teacher/learning-overview?offset=" + offset + "&limit=50", token);
                JSONArray items = result.optJSONArray("items");
                StringBuilder out = new StringBuilder(com.qxmatrix.terminallearning.TerminalUiLocale.t("仅展示练习状态，不据此判断掌握程度。\n\n"));
                if (items != null) for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.optJSONObject(i); if (item == null) continue;
                    String status = item.optString("currentCardStatus");
                    out.append(item.optString("studentName")).append("：")
                            .append("ready".equals(status) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("待开始") : "started".equals(status) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("正在作答") : "completed".equals(status) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已提交") : "none".equals(status) ? com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无卡片") : com.qxmatrix.terminallearning.TerminalUiLocale.t("暂不可用"))
                            .append(com.qxmatrix.terminallearning.TerminalUiLocale.t("，已提交 ")).append(item.optInt("completedCount")).append(com.qxmatrix.terminallearning.TerminalUiLocale.t(" 张\n"));
                }
                text = out.toString();
                if (offset + (items == null ? 0 : items.length()) < result.optInt("total")) next = offset + items.length();
            } catch (Exception error) { text = com.qxmatrix.terminallearning.TerminalUiLocale.t("当前主机暂不支持或无法读取练习进展：") + error.getMessage(); }
            final String content = text; final int nextOffset = next;
            runOnUiThread(new Runnable() { @Override public void run() {
                ScrollView scroll = new ScrollView(MainActivity.this);
                TextView view = new TextView(MainActivity.this); view.setText(content); view.setTextSize(16); view.setPadding(dp(18), dp(12), dp(18), dp(12));
                scroll.addView(view);
                AlertDialog.Builder builder = new AlertDialog.Builder(MainActivity.this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("学生练习进展")).setView(scroll).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.dialogClose(), null);
                if (nextOffset >= 0) builder.setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("下一页"), new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface dialog, int which) { showTeacherLearningOverview(nextOffset); }
                });
                builder.show();
            }});
        }}).start();
    }

    JSONObject getJson(String urlText, String token) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(urlText).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(15000);
        connection.setRequestProperty("Accept", "application/json");
        if (token != null && token.length() > 0) {
            connection.setRequestProperty("Authorization", "Bearer " + token);
        }
        int code = connection.getResponseCode();
        InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
        String body = readStream(stream);
        JSONObject json = body.length() > 0 ? new JSONObject(body) : new JSONObject();
        if (code < 200 || code >= 300 || !json.optBoolean("ok", true)) {
            throw new Exception("HTTP " + code + ": " + json.optString("message", "请求失败"));
        }
        return json;
    }

    JSONObject postJson(String urlText, JSONObject body) throws Exception {
        return postJson(urlText, body, "");
    }

    JSONObject postJson(String urlText, JSONObject body, String token) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(urlText).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(15000);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        if (token != null && token.length() > 0) {
            connection.setRequestProperty("Authorization", "Bearer " + token);
        }
        byte[] data = body.toString().getBytes("UTF-8");
        OutputStream output = connection.getOutputStream();
        output.write(data);
        output.flush();
        output.close();

        int code = connection.getResponseCode();
        InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
        String responseBody = readStream(stream);
        JSONObject json = responseBody.length() > 0 ? new JSONObject(responseBody) : new JSONObject();
        if (code < 200 || code >= 300 || !json.optBoolean("ok", true)) {
            throw new Exception("HTTP " + code + ": " + json.optString("message", "请求失败"));
        }
        return json;
    }

    JSONObject postFile(String urlText, String token, Uri uri) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(urlText).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(45000);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("Authorization", "Bearer " + token);
        connection.setRequestProperty("Content-Type", "application/octet-stream");
        connection.setChunkedStreamingMode(16384);

        InputStream input = openUriInput(uri);
        OutputStream output = connection.getOutputStream();
        byte[] buffer = new byte[16384];
        int read;
        while (input != null && (read = input.read(buffer)) != -1) {
            output.write(buffer, 0, read);
        }
        if (input != null) input.close();
        output.flush();
        output.close();

        int code = connection.getResponseCode();
        InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
        String body = readStream(stream);
        JSONObject json = body.length() > 0 ? new JSONObject(body) : new JSONObject();
        if (code < 200 || code >= 300 || !json.optBoolean("ok", true)) {
            throw new Exception(json.optString("message", "HTTP " + code));
        }
        return json;
    }

    String readStream(InputStream stream) throws Exception {
        if (stream == null) return "";
        BufferedReader reader = new BufferedReader(new InputStreamReader(stream, "UTF-8"));
        StringBuilder builder = new StringBuilder();
        String line;
        while ((line = reader.readLine()) != null) builder.append(line).append('\n');
        reader.close();
        return builder.toString().trim();
    }

    InputStream openUriInput(Uri uri) throws Exception {
        if (uri != null && "file".equalsIgnoreCase(uri.getScheme())) {
            return new FileInputStream(new File(uri.getPath()));
        }
        return getContentResolver().openInputStream(uri);
    }

    String normalizedBaseUrl() {
        String value = connectionMode() == 2 && remoteInput != null && remoteInput.getText().toString().trim().length() > 0
            ? remoteInput.getText().toString().trim()
            : serverInput.getText().toString().trim();
        return normalizeServerUrlValue(value);
    }

    String normalizeServerUrlValue(String rawValue) {
        String value = rawValue == null ? "" : rawValue.trim();
        if (value.length() == 0) return "";
        if (!value.startsWith("http://") && !value.startsWith("https://")) value = "http://" + value;
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        return value;
    }

    String normalizedRemoteUrl() {
        if (remoteInput == null) return "";
        return normalizeServerUrlValue(remoteInput.getText().toString());
    }

    boolean isTailscaleServerUrl(String url) {
        String host = serverHost(url);
        if (host.endsWith(".ts.net")) return true;
        String[] parts = host.split("\\.");
        if (parts.length != 4) return false;
        try {
            int first = Integer.parseInt(parts[0]);
            int second = Integer.parseInt(parts[1]);
            return first == 100 && second >= 64 && second <= 127;
        } catch (Exception ignored) {
            return false;
        }
    }

    boolean isLanServerUrl(String url) {
        String host = serverHost(url);
        if ("127.0.0.1".equals(host) || "localhost".equals(host)) return true;
        String[] parts = host.split("\\.");
        if (parts.length != 4) return false;
        try {
            int first = Integer.parseInt(parts[0]);
            int second = Integer.parseInt(parts[1]);
            return first == 10 || (first == 192 && second == 168) || (first == 172 && second >= 16 && second <= 31);
        } catch (Exception ignored) {
            return false;
        }
    }

    String serverHost(String url) {
        String host = normalizeServerUrlValue(url).replace("http://", "").replace("https://", "");
        int slash = host.indexOf('/');
        if (slash >= 0) host = host.substring(0, slash);
        int colon = host.indexOf(':');
        if (colon >= 0) host = host.substring(0, colon);
        return host.toLowerCase(Locale.ROOT);
    }

    List<String> storedConnectionCandidates() {
        ArrayList<String> values = new ArrayList<String>();
        String raw = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_ENDPOINT_CANDIDATES, "");
        if (raw == null || raw.trim().length() == 0) return values;
        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                String value = normalizeServerUrlValue(array.optString(i, ""));
                if (value.length() > 0 && !values.contains(value)) values.add(value);
            }
        } catch (Exception ignored) {
        }
        return values;
    }

    void rememberConnectionCandidates(List<String> candidates) {
        List<String> ordered = orderedServerUrls(candidates);
        JSONArray array = new JSONArray();
        for (int i = 0; i < ordered.size(); i++) array.put(ordered.get(i));
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_ENDPOINT_CANDIDATES, array.toString()).apply();
    }

    List<String> connectionCandidates() {
        ArrayList<String> candidates = new ArrayList<String>();
        String manual = normalizedRemoteUrl();
        String current = normalizeServerUrlValue(serverInput == null ? "" : serverInput.getText().toString());
        if (connectionMode() == 2) {
            if (manual.length() > 0) candidates.add(manual);
            else if (current.length() > 0) candidates.add(current);
            return orderedServerUrls(candidates);
        }
        if (current.length() > 0) candidates.add(current);
        // Older installations keep the valid Tailscale endpoint in the remote field.
        // The automatic mode must include it as a fallback instead of reserving it for
        // manual mode only.
        if (connectionMode() == 1 && manual.length() > 0 && isTailscaleServerUrl(manual)) {
            candidates.add(manual);
        }
        candidates.addAll(storedConnectionCandidates());
        ArrayList<String> filtered = new ArrayList<String>();
        for (int i = 0; i < candidates.size(); i++) {
            String candidate = normalizeServerUrlValue(candidates.get(i));
            if (candidate.length() == 0) continue;
            if (connectionMode() == 0 && !isLanServerUrl(candidate)) continue;
            if (!filtered.contains(candidate)) filtered.add(candidate);
        }
        return orderedServerUrls(filtered);
    }

    void rememberSuccessfulEndpoint(String base) {
        final String normalized = normalizeServerUrlValue(base);
        if (normalized.length() == 0) return;
        serverInput.setText(normalized);
        ArrayList<String> candidates = new ArrayList<String>();
        candidates.add(normalized);
        candidates.addAll(storedConnectionCandidates());
        rememberConnectionCandidates(candidates);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_SERVER_URL, normalized)
            .putString(PREF_LAST_SUCCESSFUL_URL, normalized)
            .apply();
    }

    int connectionMode() {
        if (connectionModeSpinner == null) return 1;
        int selected = connectionModeSpinner.getSelectedItemPosition();
        return selected < 0 ? 1 : selected;
    }

    String connectionModeLabel() {
        int mode = connectionMode();
        if (mode == 0) return "仅局域网";
        if (mode == 2) return "手动远程地址";
        return "局域网 + Tailscale";
    }

    String apiToken() {
        return tokenInput.getText().toString().trim();
    }

    void loadPrefs() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        serverInput.setText(prefs.getString(PREF_SERVER_URL, ""));
        tokenInput.setText(prefs.getString(PREF_API_TOKEN, ""));
        terminalMode = "personal";
        studentSessionToken = prefs.getString(PREF_STUDENT_SESSION_TOKEN, "");
        pendingConversationText = prefs.getString(PREF_PENDING_CONVERSATION_TEXT, "");
        pendingConversationDraftId = prefs.getString(PREF_PENDING_CONVERSATION_DRAFT_ID, "");
        if (remoteInput != null) remoteInput.setText(prefs.getString(PREF_REMOTE_URL, ""));
        suppressPreferenceCallbacks = true;
        layoutMode = clamp(prefs.getInt(PREF_LAYOUT_MODE, layoutMode), 0, 2);
        skinIndex = clamp(prefs.getInt(PREF_SKIN, skinIndex), 0, 4);
        if (layoutModeSpinner != null) layoutModeSpinner.setSelection(layoutMode);
        if (skinSpinner != null) skinSpinner.setSelection(skinIndex);
        if (connectionModeSpinner != null) connectionModeSpinner.setSelection(prefs.getInt(PREF_CONNECTION_MODE, 1));
        suppressPreferenceCallbacks = false;
        updateStudentSessionUi();
        updateConversationImportUi();
        updateConnectionSummary("未连接", students.size());
    }

    void savePrefs() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_SERVER_URL, serverInput.getText().toString().trim())
            .putString(PREF_API_TOKEN, apiToken())
            .putString(PREF_REMOTE_URL, normalizedRemoteUrl())
            .putInt(PREF_CONNECTION_MODE, connectionMode())
            .putInt(PREF_LAYOUT_MODE, layoutMode)
            .putInt(PREF_SKIN, skinIndex)
            .apply();
    }

    void saveDeviceCredentials(String base, String token) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_SERVER_URL, base)
            .putString(PREF_API_TOKEN, token)
            .remove(PREF_STUDENT_SESSION_TOKEN)
            .commit();
        studentSessionToken = "";
    }

    void rememberHostIdentity(String hostId, String machineCode, String displayName) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(PREF_HOST_DEVICE_ID, hostId == null ? "" : hostId)
            .putString(PREF_HOST_MACHINE_CODE, machineCode == null ? "" : machineCode)
            .putString(PREF_HOST_DISPLAY_NAME, displayName == null ? "" : displayName)
            .apply();
        if (machineCodeText != null) machineCodeText.setText(connectedIdentityText());
    }

    String connectedIdentityText() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String hostCode = prefs.getString(PREF_HOST_MACHINE_CODE, "");
        String hostName = prefs.getString(PREF_HOST_DISPLAY_NAME, "");
        String own = com.qxmatrix.terminallearning.TerminalUiLocale.t("本平板固定机器码：") + tabletMachineCode();
        if (hostCode == null || hostCode.length() == 0) return own + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n当前尚未保存固定主机码。");
        return own + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n当前主机：") + (hostName == null || hostName.length() == 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("AI教育管家主机") : hostName) + " · " + hostCode;
    }

    void startExportConnectionBackup() {
        savePrefs();
        if (normalizedBaseUrl().length() == 0 || apiToken().length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先保存并成功连接主机，再导出连接备份。"));
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, "AI教育管家-教师端连接备份-" + System.currentTimeMillis() + ".json");
        try {
            startActivityForResult(intent, REQUEST_EXPORT_CONNECTION_BACKUP);
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开备份文件保存位置：") + error.getMessage());
        }
    }

    void writeConnectionBackup(Uri uri) {
        OutputStream output = null;
        try {
            JSONObject backup = new JSONObject();
            backup.put("kind", CONNECTION_BACKUP_KIND);
            backup.put("protocolVersion", CONNECTION_BACKUP_VERSION);
            backup.put("appVersion", VERSION_NAME);
            backup.put("exportedAt", System.currentTimeMillis());
            backup.put("deviceId", deviceId());
            backup.put("deviceName", deviceName());
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            backup.put("tabletMachineCode", tabletMachineCode());
            backup.put("hostId", prefs.getString(PREF_HOST_DEVICE_ID, ""));
            backup.put("hostMachineCode", prefs.getString(PREF_HOST_MACHINE_CODE, ""));
            backup.put("hostDisplayName", prefs.getString(PREF_HOST_DISPLAY_NAME, ""));
            backup.put("serverUrl", normalizedBaseUrl());
            backup.put("remoteUrl", normalizedRemoteUrl());
            backup.put("endpointCandidates", new JSONArray(storedConnectionCandidates()));
            backup.put("connectionMode", connectionMode());
            backup.put("apiToken", apiToken());
            output = getContentResolver().openOutputStream(uri, "wt");
            if (output == null) throw new Exception("无法写入所选文件");
            output.write(backup.toString(2).getBytes("UTF-8"));
            output.flush();
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接备份已导出，请妥善保管。"));
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已导出当前连接备份。备份包含设备授权凭据，请勿转发给无关人员。"));
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("导出连接备份失败：") + error.getMessage());
        } finally {
            if (output != null) try { output.close(); } catch (Exception ignored) {}
        }
    }

    void startImportConnectionBackup() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        try {
            startActivityForResult(intent, REQUEST_IMPORT_CONNECTION_BACKUP);
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开连接备份选择器：") + error.getMessage());
        }
    }

    void importConnectionBackup(Uri uri) {
        try {
            String text = readConnectionBackupText(uri);
            final JSONObject backup = new JSONObject(text);
            if (!CONNECTION_BACKUP_KIND.equals(backup.optString("kind", ""))) {
                throw new Exception("不是 AI 教育管家教师端连接备份");
            }
            if (backup.optInt("protocolVersion", 0) > CONNECTION_BACKUP_VERSION) {
                throw new Exception("备份版本过新，请先升级教师端");
            }
            if (backup.optString("serverUrl", "").trim().length() == 0 || backup.optString("apiToken", "").trim().length() == 0) {
                throw new Exception("备份缺少主机地址或授权凭据");
            }
            final String backupDeviceId = backup.optString("deviceId", "").trim();
            if (backupDeviceId.length() > 0 && !backupDeviceId.equals(deviceId())) {
                new AlertDialog.Builder(this)
                    .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复原设备身份？"))
                    .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("该备份来自另一安装身份。仅当这是同一台平板重装后的恢复操作时继续；继续后将使用备份中的设备授权。"))
                    .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("恢复并连接"), new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface dialog, int which) {
                            applyConnectionBackup(backup, true);
                        }
                    })
                    .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
                    .show();
                return;
            }
            applyConnectionBackup(backup, false);
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("导入连接备份失败：") + error.getMessage());
        }
    }

    String readConnectionBackupText(Uri uri) throws Exception {
        InputStream input = null;
        BufferedReader reader = null;
        try {
            input = openUriInput(uri);
            if (input == null) throw new Exception("无法读取所选文件");
            reader = new BufferedReader(new InputStreamReader(input, "UTF-8"));
            StringBuilder builder = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                builder.append(line).append('\n');
                if (builder.length() > 512 * 1024) throw new Exception("连接备份文件过大");
            }
            return builder.toString();
        } finally {
            if (reader != null) try { reader.close(); } catch (Exception ignored) {}
            else if (input != null) try { input.close(); } catch (Exception ignored) {}
        }
    }

    void applyConnectionBackup(JSONObject backup, boolean restoreDeviceIdentity) {
        try {
            String serverUrl = backup.optString("serverUrl", "").trim();
            String remoteUrl = backup.optString("remoteUrl", "").trim();
            String token = backup.optString("apiToken", "").trim();
            int mode = clamp(backup.optInt("connectionMode", 1), 0, 2);
            String backupDeviceId = backup.optString("deviceId", "").trim();
            serverInput.setText(serverUrl);
            tokenInput.setText(token);
            if (remoteInput != null) remoteInput.setText(remoteUrl);
            JSONArray endpointCandidates = backup.optJSONArray("endpointCandidates");
            ArrayList<String> restoredCandidates = new ArrayList<String>();
            if (endpointCandidates != null) {
                for (int i = 0; i < endpointCandidates.length(); i++) {
                    String candidate = normalizeServerUrlValue(endpointCandidates.optString(i, ""));
                    if (candidate.length() > 0) restoredCandidates.add(candidate);
                }
            }
            if (serverUrl.length() > 0) restoredCandidates.add(serverUrl);
            if (remoteUrl.length() > 0) restoredCandidates.add(remoteUrl);
            rememberConnectionCandidates(restoredCandidates);
            if (connectionModeSpinner != null) connectionModeSpinner.setSelection(mode);
            SharedPreferences.Editor editor = getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(PREF_SERVER_URL, serverUrl)
                .putString(PREF_API_TOKEN, token)
                .putString(PREF_REMOTE_URL, remoteUrl)
                .putString(PREF_HOST_DEVICE_ID, backup.optString("hostId", ""))
                .putString(PREF_HOST_MACHINE_CODE, backup.optString("hostMachineCode", ""))
                .putString(PREF_HOST_DISPLAY_NAME, backup.optString("hostDisplayName", ""))
                .putInt(PREF_CONNECTION_MODE, mode);
            if (restoreDeviceIdentity && backupDeviceId.length() > 0) editor.putString(PREF_DEVICE_ID, backupDeviceId);
            if (!editor.commit()) throw new Exception("无法保存连接配置");
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接备份已导入，正在连接主机。"));
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接备份已恢复，正在验证主机和设备授权..."));
            connectAndLoadStudents();
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("应用连接备份失败：") + error.getMessage());
        }
    }

    void loadVisualPrefsOnly() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        layoutMode = clamp(prefs.getInt(PREF_LAYOUT_MODE, 0), 0, 2);
        skinIndex = clamp(prefs.getInt(PREF_SKIN, 1), 0, 4);
    }

    void saveVisualPrefs() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putInt(PREF_LAYOUT_MODE, layoutMode)
            .putInt(PREF_SKIN, skinIndex)
            .apply();
    }

    void applyRequestedOrientation() {
        if (layoutMode == 1) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else if (layoutMode == 2) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    String deviceId() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String id = prefs.getString(PREF_DEVICE_ID, "");
        if (id == null || id.length() == 0) {
            id = "tablet-" + java.util.UUID.randomUUID().toString();
            prefs.edit().putString(PREF_DEVICE_ID, id).apply();
        }
        return id;
    }

    String tabletMachineCode() {
        final String alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(("tablet:" + deviceId()).getBytes("UTF-8"));
            StringBuilder body = new StringBuilder();
            for (int i = 0; body.length() < 8; i++) {
                int value = bytes[i % bytes.length] & 0xff;
                body.append(alphabet.charAt(value % alphabet.length()));
            }
            return "T-" + body.substring(0, 4) + "-" + body.substring(4, 8);
        } catch (Exception error) {
            return "T-UNKNOWN";
        }
    }

    String deviceName() {
        String maker = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.trim();
        String model = Build.MODEL == null ? "" : Build.MODEL.trim();
        String name = (maker + " " + model).trim();
        return name.length() == 0 ? "Android 教师端" : "教师端 · " + name;
    }

    String cacheKey(String prefix, String studentId, String path) {
        return prefix + studentId + "_" + String.valueOf(path == null ? "" : path).hashCode();
    }

    void cacheArchiveFiles(String studentId, List<ArchiveFile> files) {
        try {
            JSONArray array = new JSONArray();
            for (int i = 0; i < files.size(); i++) {
                JSONObject item = new JSONObject();
                item.put("name", files.get(i).name);
                item.put("path", files.get(i).path);
                array.put(item);
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(CACHE_ARCHIVE_FILES_PREFIX + studentId, array.toString())
                .putLong(CACHE_TIME_PREFIX + studentId, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
        }
    }

    List<ArchiveFile> readCachedArchiveFiles(String studentId) {
        ArrayList<ArchiveFile> result = new ArrayList<ArchiveFile>();
        String text = getSharedPreferences(PREFS, MODE_PRIVATE).getString(CACHE_ARCHIVE_FILES_PREFIX + studentId, "");
        if (text == null || text.length() == 0) return result;
        try {
            JSONArray array = new JSONArray(text);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item != null) result.add(new ArchiveFile(item));
            }
        } catch (Exception ignored) {
        }
        return result;
    }

    void cacheMarkdown(String studentId, ArchiveFile file, String content) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(cacheKey(CACHE_MARKDOWN_PREFIX, studentId, file.path), content)
            .putString(cacheKey(CACHE_MARKDOWN_TITLE_PREFIX, studentId, file.path), file.name)
            .putLong(cacheKey(CACHE_TIME_PREFIX, studentId, file.path), System.currentTimeMillis())
            .apply();
    }

    String cachedMarkdown(String studentId, String path) {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getString(cacheKey(CACHE_MARKDOWN_PREFIX, studentId, path), "");
    }

    String cacheTimeText(String studentId, String path) {
        if (studentId == null || studentId.length() == 0 || path == null || path.length() == 0) return "";
        long time = getSharedPreferences(PREFS, MODE_PRIVATE).getLong(cacheKey(CACHE_TIME_PREFIX, studentId, path), 0);
        if (time <= 0) return "";
        return android.text.format.DateFormat.format("MM-dd HH:mm", new java.util.Date(time)).toString();
    }

    String archiveListCacheTimeText(String studentId) {
        if (studentId == null || studentId.length() == 0) return "";
        long time = getSharedPreferences(PREFS, MODE_PRIVATE).getLong(CACHE_TIME_PREFIX + studentId, 0);
        if (time <= 0) return "";
        return android.text.format.DateFormat.format("MM-dd HH:mm", new java.util.Date(time)).toString();
    }

    boolean handlePairPayload(String text) {
        return handlePairPayload(text, false);
    }

    boolean handlePairPayload(String text, boolean refreshAddressOnly) {
        if (text == null) return false;
        String payload = extractPairPayload(text.trim());
        if (payload.length() == 0) return false;
        try {
            JSONObject json = new JSONObject(payload);
            if (!"AI_EDU_MANAGER_PAIR".equals(json.optString("type"))) return false;
            ArrayList<String> lanCandidates = new ArrayList<String>();
            ArrayList<String> tailscaleCandidates = new ArrayList<String>();
            ArrayList<String> urls = new ArrayList<String>();
            if (json.optString("serverUrl", "").length() > 0) lanCandidates.add(json.optString("serverUrl"));
            JSONArray lanUrls = json.optJSONArray("lanUrls");
            if (lanUrls != null) {
                for (int i = 0; i < lanUrls.length(); i++) {
                    String url = lanUrls.optString(i, "");
                    if (url.length() > 0) lanCandidates.add(url);
                }
            }
            if (json.optString("tailscaleUrl", "").length() > 0) tailscaleCandidates.add(json.optString("tailscaleUrl"));
            JSONArray tailscaleUrls = json.optJSONArray("tailscaleUrls");
            if (tailscaleUrls != null) {
                for (int i = 0; i < tailscaleUrls.length(); i++) {
                    String url = tailscaleUrls.optString(i, "");
                    if (url.length() > 0) tailscaleCandidates.add(url);
                }
            }
            if (connectionMode() == 2 && normalizedRemoteUrl().length() > 0) urls.add(normalizedRemoteUrl());
            urls.addAll(lanCandidates);
            if (connectionMode() != 0) urls.addAll(tailscaleCandidates);
            List<String> orderedUrls = orderedServerUrls(urls);
            String base = orderedUrls.size() > 0 ? orderedUrls.get(0) : "";
            String pairCode = json.optString("pairCode", "");
            if (base.length() == 0 || (!refreshAddressOnly && pairCode.length() == 0)) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("配对内容缺少主机地址或配对码。"));
                return true;
            }
            String incomingHostId = json.optString("hostId", "").trim();
            String savedHostId = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_HOST_DEVICE_ID, "").trim();
            if (refreshAddressOnly && incomingHostId.length() > 0 && savedHostId.length() > 0 && !incomingHostId.equals(savedHostId)) {
                status(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新主机地址已停止：剪贴板信息属于另一台 Windows 主机。"));
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机身份不一致，未修改当前连接。"));
                return true;
            }
            rememberConnectionCandidates(orderedUrls);
            if (incomingHostId.length() > 0) {
                rememberHostIdentity(incomingHostId, json.optString("hostMachineCode", ""), json.optString("hostDisplayName", ""));
            }
            serverInput.setText(base);
            if (refreshAddressOnly) {
                savePrefs();
                status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已刷新主机候选地址，正在保留原授权重新连接..."));
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("主机地址已刷新，无需重新授权。"));
                connectAndLoadStudents();
                return true;
            }
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在向主机确认配对..."));
            new Thread(new PairConfirmTask(this, orderedUrls, pairCode)).start();
            return true;
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法识别配对内容：") + error.getMessage());
            return true;
        }
    }

    String extractPairPayload(String text) {
        if (text == null) return "";
        String trimmed = text.trim();
        if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
        String[] lines = trimmed.split("\\r?\\n");
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            int index = line.indexOf('=');
            if (index <= 0) continue;
            String key = line.substring(0, index).trim();
            String value = line.substring(index + 1).trim();
            if ("pairPayload".equalsIgnoreCase(key)) return value;
        }
        return "";
    }

    void refreshHostAddress() {
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("刷新主机地址"))
            .setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先在 Windows 主机的“主机连接”中复制最新学生终端连接信息。本操作只更新局域网、MagicDNS 和 Tailscale 地址，保留当前设备授权。"))
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("从剪贴板刷新"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    pasteConnectionInfo(true);
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null)
            .show();
    }

    void pasteConnectionInfo() {
        pasteConnectionInfo(false);
    }

    void pasteConnectionInfo(boolean refreshAddressOnly) {
        ClipboardManager manager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (manager == null || !manager.hasPrimaryClip()) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("剪贴板里没有连接信息。"));
            return;
        }
        ClipData clip = manager.getPrimaryClip();
        if (clip == null || clip.getItemCount() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("剪贴板里没有连接信息。"));
            return;
        }
        CharSequence text = clip.getItemAt(0).coerceToText(this);
        if (text == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法读取剪贴板内容。"));
            return;
        }
        String pasted = text.toString().trim();
        if (handlePairPayload(pasted, refreshAddressOnly)) return;
        if (pasted.startsWith("http://") || pasted.startsWith("https://")) {
            String refreshed = pickPreferredServerUrl(pasted);
            serverInput.setText(refreshed);
            ArrayList<String> directCandidates = new ArrayList<String>();
            directCandidates.add(refreshed);
            directCandidates.addAll(storedConnectionCandidates());
            rememberConnectionCandidates(directCandidates);
            savePrefs();
            toast(refreshAddressOnly ? com.qxmatrix.terminallearning.TerminalUiLocale.t("主机地址已刷新，无需重新授权。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("已粘贴连接地址。"));
            if (refreshAddressOnly) connectAndLoadStudents();
            return;
        }
        String serverUrl = "";
        List<String> candidateUrls = new ArrayList<String>();
        String[] lines = pasted.split("\\r?\\n");
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            int index = line.indexOf('=');
            if (index <= 0) continue;
            String key = line.substring(0, index).trim();
            String value = line.substring(index + 1).trim();
            if ("serverUrl".equalsIgnoreCase(key)) {
                serverUrl = value;
                candidateUrls.add(value);
            }
            if ("lanUrls".equalsIgnoreCase(key)) {
                String[] urls = value.split(",");
                for (int j = 0; j < urls.length; j++) {
                    if (urls[j].trim().length() > 0) candidateUrls.add(urls[j].trim());
                }
            }
            if ("tailscaleUrls".equalsIgnoreCase(key)) {
                String[] urls = value.split(",");
                if (connectionMode() != 0) {
                    for (int j = 0; j < urls.length; j++) {
                        if (urls[j].trim().length() > 0) candidateUrls.add(urls[j].trim());
                    }
                }
            }
            if ("connectionMode".equalsIgnoreCase(key)) {
                if ("lan_only".equalsIgnoreCase(value) && connectionModeSpinner != null) connectionModeSpinner.setSelection(0);
                else if ("manual".equalsIgnoreCase(value) && connectionModeSpinner != null) connectionModeSpinner.setSelection(2);
                else if (connectionModeSpinner != null) connectionModeSpinner.setSelection(1);
            }
            if ("apiToken".equalsIgnoreCase(key) && !refreshAddressOnly) tokenInput.setText(value);
        }
        if (candidateUrls.size() > 0) {
            serverInput.setText(pickPreferredServerUrl(candidateUrls));
            rememberConnectionCandidates(candidateUrls);
        } else if (serverUrl.length() > 0) {
            serverInput.setText(serverUrl);
        }
        savePrefs();
        toast(refreshAddressOnly ? com.qxmatrix.terminallearning.TerminalUiLocale.t("主机地址已刷新，无需重新授权。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("已粘贴连接信息。"));
        if (refreshAddressOnly) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已刷新主机候选地址，正在保留原授权重新连接..."));
            connectAndLoadStudents();
        }
    }

    String pickPreferredServerUrl(String urlsText) {
        List<String> urls = new ArrayList<String>();
        String[] pieces = urlsText.split("[,\\s]+");
        for (int i = 0; i < pieces.length; i++) {
            if (pieces[i].startsWith("http://") || pieces[i].startsWith("https://")) urls.add(pieces[i]);
        }
        return pickPreferredServerUrl(urls);
    }

    String pickPreferredServerUrl(List<String> urls) {
        List<String> ordered = orderedServerUrls(urls);
        return ordered.size() > 0 ? ordered.get(0) : "";
    }

    List<String> orderedServerUrls(List<String> urls) {
        ArrayList<String> ordered = new ArrayList<String>();
        if (urls == null) return ordered;
        for (int i = 0; i < urls.size(); i++) {
            String url = urls.get(i) == null ? "" : urls.get(i).trim();
            if (url.length() == 0 || ordered.contains(url)) continue;
            ordered.add(url);
        }
        for (int i = 0; i < ordered.size(); i++) {
            int best = i;
            for (int j = i + 1; j < ordered.size(); j++) {
                if (serverUrlScore(ordered.get(j)) < serverUrlScore(ordered.get(best))) best = j;
            }
            if (best != i) {
                String temp = ordered.get(i);
                ordered.set(i, ordered.get(best));
                ordered.set(best, temp);
            }
        }
        return ordered;
    }

    int serverUrlScore(String url) {
        if (connectionMode() == 2 && normalizedRemoteUrl().length() > 0 && normalizedRemoteUrl().equals(url)) return -100;
        String host = url.replace("http://", "").replace("https://", "");
        int slash = host.indexOf('/');
        if (slash >= 0) host = host.substring(0, slash);
        int colon = host.indexOf(':');
        if (colon >= 0) host = host.substring(0, colon);
        String[] parts = host.split("\\.");
        if (host.endsWith(".ts.net")) return 90;
        if (parts.length < 2) return 200;
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            if (a == 192 && b == 168) return 10;
            if (a == 10) return 20;
            if (a == 172 && b >= 16 && b <= 31) return 30;
            if (a == 100 && b >= 64 && b <= 127) return 100;
        } catch (Exception ignored) {
            return 200;
        }
        return 80;
    }

    void copyMarkdown() {
        if (currentMarkdown.length() == 0) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前没有可复制的档案正文。"));
            return;
        }
        ClipboardManager manager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (manager != null) {
            manager.setPrimaryClip(ClipData.newPlainText("markdown", currentMarkdown));
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制档案正文。"));
        }
    }

    void updateContactCard() {
        if (selectedStudent == null) {
            contactText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择学生后，可查看该学生绑定的企业微信或 QQ 联系入口。"));
            openWeComButton.setEnabled(false);
            openQQButton.setEnabled(false);
            copyConsultPromptButton.setEnabled(false);
            copyDigestPromptButton.setEnabled(false);
            return;
        }
        String channel = normalizeRemoteChannel(selectedStudent.remoteChannel);
        boolean hasWeCom = "wecom".equals(channel) || "both".equals(channel);
        boolean hasQQ = "qq".equals(channel) || "both".equals(channel);
        StringBuilder text = new StringBuilder();
        text.append(selectedStudent.name).append("：");
        if (hasWeCom && hasQQ) text.append("已绑定企业微信和 QQ。");
        else if (hasWeCom) text.append("已绑定企业微信。");
        else if (hasQQ) text.append("已绑定 QQ。");
        else text.append("主机端尚未配置联系渠道。");
        text.append("\n").append(contactInstruction(channel));
        text.append("\n绑定状态：").append(remoteStatusLabel(selectedStudent.remoteBindingStatus));
        if (selectedStudent.remoteBoundAt.length() > 0) {
            text.append("（").append(selectedStudent.remoteBoundAt).append("）");
        }
        if (selectedStudent.remoteContact.length() > 0) {
            text.append("\n备注：").append(selectedStudent.remoteContact);
        }
        if (selectedStudent.remoteNote.length() > 0) {
            text.append("\n说明：").append(normalizeRemoteNote(selectedStudent.remoteNote, channel));
        }
        contactText.setText(text.toString());
        openWeComButton.setEnabled(hasWeCom);
        openQQButton.setEnabled(hasQQ);
        copyConsultPromptButton.setEnabled(true);
        copyDigestPromptButton.setEnabled(true);
    }

    String normalizeRemoteChannel(String value) {
        if (value == null) return "none";
        String channel = value.trim().toLowerCase(Locale.ROOT);
        if ("wecom".equals(channel) || "qq".equals(channel) || "both".equals(channel)) return channel;
        return "none";
    }

    String contactInstruction(String channel) {
        if ("qq".equals(channel)) return "请在QQ中联系AI教育管家，复制咨询提示。";
        if ("both".equals(channel)) return "请在企业微信或QQ中联系AI教育管家，复制咨询提示。";
        if ("wecom".equals(channel)) return "请在企业微信中联系AI教育管家，复制咨询提示。";
        return "请先联系服务人员完成教育管家远控绑定。";
    }

    String normalizeRemoteNote(String note, String channel) {
        if (note == null) return "";
        if ("qq".equals(channel)) return note.replace("企业微信", "QQ");
        if ("wecom".equals(channel)) return note.replace("QQ", "企业微信");
        return note;
    }

    String remoteStatusLabel(String value) {
        String status = value == null ? "unbound" : value.trim().toLowerCase(Locale.ROOT);
        if ("bound".equals(status)) return "已绑定";
        if ("pending".equals(status)) return "待确认";
        return "未绑定";
    }

    void openWeCom() {
        openExternalApp(new String[] {"com.tencent.wework", "com.tencent.weworklocal"}, "wxwork://", "企业微信");
    }

    void openQQ() {
        openExternalApp(new String[] {"com.tencent.mobileqq", "com.tencent.minihd.qq", "com.tencent.tim"}, "mqq://", "QQ");
    }

    void chooseAgentApp() {
        Intent query = new Intent(Intent.ACTION_MAIN);
        query.addCategory(Intent.CATEGORY_LAUNCHER);
        final List<android.content.pm.ResolveInfo> apps = new ArrayList<android.content.pm.ResolveInfo>();
        for (android.content.pm.ResolveInfo item : getPackageManager().queryIntentActivities(query, 0)) {
            if (item.activityInfo != null && !getPackageName().equals(item.activityInfo.packageName)) apps.add(item);
        }
        java.util.Collections.sort(apps, new android.content.pm.ResolveInfo.DisplayNameComparator(getPackageManager()));
        if (apps.isEmpty()) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未发现可打开的应用，请先安装需要使用的 Agent。")); return; }
        String[] labels = new String[apps.size()];
        for (int i = 0; i < apps.size(); i++) labels[i] = apps.get(i).loadLabel(getPackageManager()) + " · " + apps.get(i).activityInfo.packageName;
        new AlertDialog.Builder(this).setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("选择已安装的 Agent 应用")).setItems(labels, new android.content.DialogInterface.OnClickListener() {
          @Override public void onClick(android.content.DialogInterface dialog, int which) {
            android.content.pm.ActivityInfo selected = apps.get(which).activityInfo;
            Intent launch = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            launch.setClassName(selected.packageName, selected.name);
            try { startActivity(launch); } catch (Exception error) { toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开所选应用：") + error.getMessage()); }
          }
        }).setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("取消"), null).show();
    }

    void openMarvis() {
        openAgentApp(
            new String[] {"com.tencent.marvis", "com.tencent.marvis.android", "com.tencent.marvisapp", "com.marvis.app", "com.tencent.jarvis", "com.tencent.ai.marvis", "com.tencent.aigc.marvis"},
            "marvis://",
            "https://marvis.qq.com/",
            "Marvis",
            new String[] {"marvis", "马维斯", "瑪維斯", "jarvis", "贾维斯", "騰訊marvis", "腾讯marvis"}
        );
    }

    void openObsidian() {
        openAgentApp(
            new String[] {"md.obsidian"},
            "obsidian://",
            "https://obsidian.md/download",
            "Obsidian",
            new String[] {"obsidian", "黑曜石"}
        );
    }

    boolean isTailscaleInstalled() {
        return getPackageManager().getLaunchIntentForPackage("com.tailscale.ipn") != null;
    }

    void openTailscaleDownload() {
        openUrl(TAILSCALE_APK_URL);
    }

    void openTailscaleApp() {
        Intent launch = getPackageManager().getLaunchIntentForPackage("com.tailscale.ipn");
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(launch);
            return;
        }
        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未检测到本机 Tailscale，正在打开下载地址。"));
        openTailscaleDownload();
    }

    void openAgentApp(String[] packageNames, String fallbackUri, String downloadUrl, String appName, String[] labelNeedles) {
        try {
            for (int i = 0; i < packageNames.length; i++) {
                Intent launch = getPackageManager().getLaunchIntentForPackage(packageNames[i]);
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(launch);
                    return;
                }
            }
            Intent labelLaunch = findLauncherIntentByLabel(labelNeedles);
            if (labelLaunch != null) {
                labelLaunch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(labelLaunch);
                return;
            }
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUri));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (view.resolveActivity(getPackageManager()) != null) {
                startActivity(view);
                return;
            }
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("未检测到本机 ") + appName + com.qxmatrix.terminallearning.TerminalUiLocale.t("，正在打开下载页面。"));
            openUrl(downloadUrl);
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开") + appName + "：" + error.getMessage());
        }
    }

    Intent findLauncherIntentByLabel(String[] labelNeedles) {
        if (labelNeedles == null || labelNeedles.length == 0) return null;
        PackageManager packageManager = getPackageManager();
        Intent mainIntent = new Intent(Intent.ACTION_MAIN, null);
        mainIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps = packageManager.queryIntentActivities(mainIntent, 0);
        for (int i = 0; i < apps.size(); i++) {
            ResolveInfo info = apps.get(i);
            String label = String.valueOf(info.loadLabel(packageManager)).toLowerCase(Locale.ROOT);
            String packageName = info.activityInfo == null ? "" : String.valueOf(info.activityInfo.packageName).toLowerCase(Locale.ROOT);
            String activityName = info.activityInfo == null ? "" : String.valueOf(info.activityInfo.name).toLowerCase(Locale.ROOT);
            String haystack = label + " " + packageName + " " + activityName;
            for (int n = 0; n < labelNeedles.length; n++) {
                String needle = labelNeedles[n] == null ? "" : labelNeedles[n].toLowerCase(Locale.ROOT);
                if (needle.length() > 0 && haystack.contains(needle)) {
                    Intent launch = packageManager.getLaunchIntentForPackage(info.activityInfo.packageName);
                    if (launch != null) return launch;
                    Intent direct = new Intent(Intent.ACTION_MAIN);
                    direct.addCategory(Intent.CATEGORY_LAUNCHER);
                    direct.setClassName(info.activityInfo.packageName, info.activityInfo.name);
                    return direct;
                }
            }
        }
        return null;
    }

    void openExternalApp(String[] packageNames, String fallbackUri, String appName) {
        try {
            for (int i = 0; i < packageNames.length; i++) {
                Intent launch = getPackageManager().getLaunchIntentForPackage(packageNames[i]);
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(launch);
                    return;
                }
            }
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUri));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (view.resolveActivity(getPackageManager()) != null) {
                startActivity(view);
                return;
            }
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前平板未检测到") + appName + com.qxmatrix.terminallearning.TerminalUiLocale.t("。请确认已安装并允许从桌面正常打开。"));
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开") + appName + "：" + error.getMessage());
        }
    }

    void copyConsultPrompt() {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        copyPlainText("consult-prompt", "我是" + selectedStudent.name + "的家长，想咨询：");
        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制咨询提示。"));
    }

    void copyDigestPrompt() {
        if (selectedStudent == null) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择学生。"));
            return;
        }
        copyPlainText("digest-prompt", "/消化" + selectedStudent.name + "原始资料库中的新资料");
        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制消化提示。"));
    }

    void copyPlainText(String label, String text) {
        ClipboardManager manager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (manager != null) {
            manager.setPrimaryClip(ClipData.newPlainText(label, text));
        }
    }

    void openUserAgreement() {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(USER_AGREEMENT_URL));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception error) {
            copyPlainText("user-agreement", USER_AGREEMENT_URL);
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制用户协议链接。"));
        }
    }

    void openPrivacyPolicy() {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(PRIVACY_POLICY_URL));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception error) {
            copyPlainText("privacy-policy", PRIVACY_POLICY_URL);
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制隐私政策链接。"));
        }
    }

    void checkForUpdate() { checkForUpdate(false); }

    void checkForUpdate(boolean automatic) {
        if (!automatic) {
            updateCheckStatus(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在检查教师端更新..."));
            if (settingsStatusText != null) settingsStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在检查教师端更新..."));
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在检查更新..."));
        }
        new Thread(new TabletUpdateCheckTask(this, automatic)).start();
    }

    void showUpdatePrompt(final String versionName, String notes, final String url, final String sha256) {
        new AlertDialog.Builder(this)
            .setTitle(com.qxmatrix.terminallearning.TerminalUiLocale.t("发现新版本 ") + versionName)
            .setMessage((notes == null || notes.length() == 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("有可用更新。") : notes) + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n\n是否现在下载更新？"))
            .setPositiveButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("现在下载更新"), new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在下载新版 APK…"));
                    new Thread(new DownloadApkTask(MainActivity.this, url, sha256)).start();
                }
            })
            .setNegativeButton(com.qxmatrix.terminallearning.TerminalUiLocale.t("稍后提醒"), null)
            .show();
    }

    void openUrl(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception error) {
            toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("无法打开下载地址：") + error.getMessage());
        }
    }

    File updateApkFile() {
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = getCacheDir();
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "AI-edu-manager-teacher-terminal-update.apk");
    }

    boolean verifyDownloadedApkSignature(File apkFile) {
        try {
            int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            android.content.pm.PackageInfo current = getPackageManager().getPackageInfo(getPackageName(), flags);
            android.content.pm.PackageInfo candidate = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
            if (candidate == null || !getPackageName().equals(candidate.packageName)) return false;
            android.content.pm.Signature[] currentSignatures = Build.VERSION.SDK_INT >= 28
                ? current.signingInfo.getApkContentsSigners() : current.signatures;
            android.content.pm.Signature[] candidateSignatures = Build.VERSION.SDK_INT >= 28
                ? candidate.signingInfo.getApkContentsSigners() : candidate.signatures;
            if (currentSignatures == null || candidateSignatures == null || currentSignatures.length != candidateSignatures.length) return false;
            java.util.HashSet<String> currentDigests = new java.util.HashSet<String>();
            java.util.HashSet<String> candidateDigests = new java.util.HashSet<String>();
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (android.content.pm.Signature signature : currentSignatures) currentDigests.add(android.util.Base64.encodeToString(digest.digest(signature.toByteArray()), android.util.Base64.NO_WRAP));
            for (android.content.pm.Signature signature : candidateSignatures) candidateDigests.add(android.util.Base64.encodeToString(digest.digest(signature.toByteArray()), android.util.Base64.NO_WRAP));
            return currentDigests.equals(candidateDigests);
        } catch (Exception error) {
            return false;
        }
    }

    void installDownloadedApk(File apkFile, String fallbackUrl) {
        if (apkFile == null || !apkFile.exists() || apkFile.length() == 0) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("APK 下载文件不存在，正在打开下载页面。"));
            openUrl(fallbackUrl);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请允许本应用安装未知应用，然后再次点击检查更新。"));
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(settings);
                return;
            }
            Uri uri = Uri.parse("content://" + APK_PROVIDER_AUTHORITY + "/" + Uri.encode(apkFile.getName()));
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(intent);
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("APK 已下载完成，请在系统安装界面确认更新。"));
        } catch (Exception error) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("调起系统安装失败，正在打开下载页面：") + error.getMessage());
            openUrl(fallbackUrl);
        }
    }

    void copyDiagnostics() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        StringBuilder builder = new StringBuilder();
        builder.append("AI教育管家教师端诊断\n");
        builder.append("version=").append(VERSION_NAME).append(" code=").append(VERSION_CODE).append("\n");
        builder.append("serverUrl=").append(serverInput.getText().toString().trim()).append("\n");
        builder.append("remoteUrl=").append(remoteInput.getText().toString().trim()).append("\n");
        builder.append("connectionMode=").append(connectionModeSpinner.getSelectedItemPosition()).append("\n");
        builder.append("lastConnectedAt=").append(prefs.getString(PREF_LAST_CONNECTED_AT, "")).append("\n");
        builder.append("student=").append(selectedStudent == null ? "" : selectedStudent.name).append("\n");
        builder.append("cachedStudents=").append(students.size()).append("\n");
        builder.append("failedUploads=").append(failedUploadUris.size()).append("\n");
        builder.append("status=").append(statusText.getText()).append("\n");
        copyPlainText("tablet-diagnostics", builder.toString());
        toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已复制诊断信息。"));
    }

    String displayName(Uri uri) {
        if (uri != null && "file".equalsIgnoreCase(uri.getScheme())) {
            File file = new File(uri.getPath());
            return file.getName().replaceAll("[\\\\/:*?\"<>|]", "_");
        }
        String name = null;
        Cursor cursor = null;
        try {
            cursor = getContentResolver().query(uri, null, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) name = cursor.getString(index);
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
        if (name == null || name.trim().length() == 0) {
            String path = uri.getLastPathSegment();
            name = path == null ? "tablet-material" : path;
        }
        return name.replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    String encode(String value) throws Exception {
        return URLEncoder.encode(value, "UTF-8").replace("+", "%20");
    }

    String connectionErrorMessage(String url, String detail) {
        String safeDetail = detail == null ? "未知错误" : detail;
        String state = connectionFailureState(safeDetail);
        String message = state + "：" + safeDetail;
        if ("授权失效".equals(state)) {
            message += "\n主机已经连通，但设备凭据被拒绝。请在 Windows 主机端重新绑定当前设备。";
        } else if ("连接超时".equals(state) || "主机地址不可达".equals(state) || "端口连接被拒绝".equals(state)) {
            message += "\n请确认 Windows 主机服务正在运行，并检查当前主机地址。若 Tailscale 地址已经变化，可复制 Windows 最新连接信息后点击“刷新主机地址”，原有授权会保留。";
        }
        return message;
    }

    String connectionFailureState(String detail) {
        String lower = detail == null ? "" : detail.toLowerCase(Locale.ROOT);
        if (lower.contains("http 401") || lower.contains("http 403") || lower.contains("unauthorized") || lower.contains("forbidden") || lower.contains("token")) return "授权失效";
        if (lower.contains("timed out") || lower.contains("timeout") || lower.contains("after 8000ms")) return "连接超时";
        if (lower.contains("refused") || lower.contains("econnrefused")) return "端口连接被拒绝";
        if (lower.contains("failed to connect") || lower.contains("unreachable") || lower.contains("unknown host") || lower.contains("unable to resolve")) return "主机地址不可达";
        return "连接失败";
    }

    String connectionChannelLabel(String url) {
        if (isTailscaleServerUrl(url)) return serverHost(url).endsWith(".ts.net") ? "Tailscale 智能地址" : "Tailscale";
        if (isLanServerUrl(url)) return "局域网";
        return "远程网络";
    }

    void applyStudents(List<Student> result, List<LearningProject> projectResult, String error, boolean requiresApproval) {
        if (error != null) {
            status(com.qxmatrix.terminallearning.TerminalUiLocale.t("读取学生失败：") + error);
            updateConnectionSummary(connectionFailureState(error), students.size());
            return;
        }
        allStudents.clear();
        allStudents.addAll(result);
        projects.clear();
        if (projectResult != null) projects.addAll(projectResult);
        applyStudentFilter(studentSearchInput == null ? "" : studentSearchInput.getText().toString());
        uploadButton.setEnabled(allStudents.size() > 0);
        updateStudentSessionUi();
        updateSharedUploadButton();
        updateDigestStatusCard();
        refreshArchiveSources();
        updateConnectionSummary(com.qxmatrix.terminallearning.TerminalUiLocale.t("已连接 · 教师终端"), allStudents.size());
        status(requiresApproval
            ? com.qxmatrix.terminallearning.TerminalUiLocale.t("教师设备尚未获得教师终端角色，请重新配对。")
            : (allStudents.size() > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("已读取 ") + allStudents.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个学生。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("主机服务中还没有学生。")));
        authorizationPollsRemaining = 0;
        refreshMaterialUploadQueueUi();
        if (!uploadInProgress && dataToken().length() > 0) processMaterialUploadQueue(false, true);
    }

    void applyStudentFilter(String query) {
        String normalized = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        String previousId = selectedStudent == null ? "" : selectedStudent.id;
        students.clear();
        for (Student student : allStudents) {
            String haystack = (student.name + "\n" + student.id + "\n" + student.grade).toLowerCase(Locale.ROOT);
            if (normalized.length() == 0 || haystack.contains(normalized)) students.add(student);
        }
        if (studentAdapter == null) return;
        studentAdapter.clear();
        for (Student student : students) studentAdapter.add(student.displayName());
        studentAdapter.notifyDataSetChanged();
        int selectedIndex = 0;
        if (previousId.length() > 0) {
            for (int i = 0; i < students.size(); i++) {
                if (previousId.equals(students.get(i).id)) { selectedIndex = i; break; }
            }
        }
        selectedStudent = students.size() > 0 ? students.get(selectedIndex) : null;
        if (studentSpinner != null && students.size() > 0) studentSpinner.setSelection(selectedIndex);
        applySelectedStudentState();
        status(normalized.length() == 0
            ? com.qxmatrix.terminallearning.TerminalUiLocale.t("当前显示全部 ") + students.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个学生。")
            : com.qxmatrix.terminallearning.TerminalUiLocale.t("检索到 ") + students.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 个学生。") );
    }

    void applySelectedStudentState() {
        invalidateUploadUiScopeIfStudentChanged();
        showingProjectKnowledge = false;
        selectedKnowledgeProjectId = "";
        selectedKnowledgeProjectName = "";
        pendingCaptureProjectId = "";
        pendingCaptureProjectName = "";
        updateSharedUploadButton();
        updateConversationImportUi();
        updateDigestStatusCard();
        refreshCaptureUi();
        refreshArchiveSources();
        loadArchiveFiles();
        updateStudentSessionUi();
        if (studentSessionText != null) studentSessionText.setText(selectedStudent == null
            ? com.qxmatrix.terminallearning.TerminalUiLocale.t("没有符合条件的学生。")
            : com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生：") + selectedStudent.name + (selectedStudent.grade.length() > 0 ? " · " + com.qxmatrix.terminallearning.TerminalUiLocale.gradeCaption(selectedStudent.grade) : "") + com.qxmatrix.terminallearning.TerminalUiLocale.t("\n可上传到学生资料库或其关联项目。") );
    }

    void loadCourses() {
        courses.clear();
        renderCourses();
        if (selectedStudent == null) {
            if (courseStatusText != null) courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("教师端不提供课程模块。"));
            return;
        }
        final String base = normalizedBaseUrl();
        final String studentId = selectedStudent.id;
        final String token = dataToken();
        if (base.length() == 0 || token.length() == 0) {
            if (courseStatusText != null) courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("连接并授权主机后读取课程。"));
            return;
        }
        if (courseStatusText != null) courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("正在读取当前学生的课程目录…"));
        new Thread(new Runnable() {
            @Override public void run() {
                JSONObject payload = null;
                String error = null;
                try {
                    payload = getJson(base + "/api/students/" + encode(studentId) + "/courses", token);
                } catch (Exception failure) {
                    error = failure.getMessage();
                }
                final JSONObject result = payload;
                final String message = error;
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        applyCourses(result, message, studentId);
                    }
                });
            }
        }).start();
    }

    void applyCourses(JSONObject payload, String error, String expectedStudentId) {
        if (selectedStudent == null || !selectedStudent.id.equals(expectedStudentId)) return;
        courses.clear();
        if (error != null) {
            courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程目录读取失败：") + error);
            renderCourses();
            return;
        }
        if (!expectedStudentId.equals(payload == null ? "" : payload.optString("studentId", ""))) {
            courseStatusText.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("课程目录学生范围不匹配，已停止展示。"));
            renderCourses();
            return;
        }
        JSONArray array = payload.optJSONArray("courses");
        if (array != null) {
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                Course course = new Course(item);
                if (course.isSafe()) courses.add(course);
            }
        }
        courseStatusText.setText(courses.isEmpty()
            ? com.qxmatrix.terminallearning.TerminalUiLocale.t("当前学生没有已启用且已分配的课程。")
            : com.qxmatrix.terminallearning.TerminalUiLocale.t("目录版本 ") + payload.optString("catalogVersion", "") + " · " + courses.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 门课程"));
        renderCourses();
    }

    void renderCourses() {
        if (courseListContainer == null) return;
        courseListContainer.removeAllViews();
        if (courses.isEmpty()) return;
        for (final Course course : courses) {
            LinearLayout item = card();
            item.setPadding(dp(12), dp(12), dp(12), dp(12));
            boolean phoneLayout = isPhoneLayout();
            LinearLayout body = new LinearLayout(this);
            body.setOrientation(phoneLayout ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
            body.setGravity(Gravity.TOP);
            ImageView cover = new ImageView(this);
            cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
            cover.setAdjustViewBounds(true);
            cover.setBackgroundColor(Color.rgb(235, 242, 240));
            LinearLayout.LayoutParams coverParams = phoneLayout
                ? new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(168))
                : new LinearLayout.LayoutParams(dp(112), dp(74));
            coverParams.setMargins(0, 0, phoneLayout ? 0 : dp(12), phoneLayout ? dp(10) : 0);
            body.addView(cover, coverParams);
            LinearLayout copy = stack();
            TextView title = label(course.name + " · " + course.provider);
            title.setTextSize(16);
            copy.addView(title);
            TextView summary = label(course.summary);
            summary.setTextSize(13);
            copy.addView(summary);
            LinearLayout.LayoutParams copyParams = phoneLayout
                ? new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                : new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            body.addView(copy, copyParams);
            item.addView(body);
            TextView boundary = label(course.accountRequirement + "\n" + course.legalNotice);
            boundary.setTextSize(12);
            boundary.setTextColor(Color.rgb(87, 107, 103));
            boundary.setPadding(0, dp(8), 0, dp(8));
            item.addView(boundary);
            Button open = button(com.qxmatrix.terminallearning.TerminalUiLocale.t("安全打开课程"), true);
            open.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View view) {
                    openCourseBrowser(course);
                }
            });
            LinearLayout action = row();
            action.addView(open);
            item.addView(action);
            courseListContainer.addView(item);
            loadCourseCover(course, cover);
        }
    }

    void loadCourseCover(final Course course, final ImageView cover) {
        if (course.coverUrl.length() == 0) return;
        final String url = normalizedBaseUrl() + course.coverUrl;
        final String token = dataToken();
        new Thread(new Runnable() {
            @Override public void run() {
                Bitmap bitmap = null;
                HttpURLConnection connection = null;
                try {
                    connection = (HttpURLConnection) new URL(url).openConnection();
                    connection.setConnectTimeout(5000);
                    connection.setReadTimeout(8000);
                    if (token.length() > 0) connection.setRequestProperty("Authorization", "Bearer " + token);
                    bitmap = BitmapFactory.decodeStream(connection.getInputStream());
                } catch (Exception ignored) {
                } finally {
                    if (connection != null) connection.disconnect();
                }
                final Bitmap loaded = bitmap;
                if (loaded != null) runOnUiThread(new Runnable() {
                    @Override public void run() {
                        if (courses.contains(course)) cover.setImageBitmap(loaded);
                    }
                });
            }
        }).start();
    }

    void applyArchiveFiles(List<ArchiveFile> result, String error) {
        if (error != null) {
            if (selectedStudent != null) {
                List<ArchiveFile> cached = readCachedArchiveFiles(selectedStudent.id);
                if (cached.size() > 0) {
                    allArchiveFiles.clear();
                    allArchiveFiles.addAll(cached);
                    applyArchiveCategoryFilter();
                    archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("已显示离线缓存档案"));
                    status(com.qxmatrix.terminallearning.TerminalUiLocale.t("档案刷新失败，已显示最近缓存：") + error);
                    return;
                }
            }
            archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("档案读取失败"));
            currentMarkdown = "";
            updateMarkdownDisplay(error);
            allArchiveFiles.clear();
            archiveFiles.clear();
            renderArchiveFileList();
            return;
        }
        allArchiveFiles.clear();
        allArchiveFiles.addAll(result);
        if (selectedStudent != null) cacheArchiveFiles(selectedStudent.id, result);
        applyArchiveCategoryFilter();
        if (selectedStudent != null) status(com.qxmatrix.terminallearning.TerminalUiLocale.t("档案已同步：") + archiveListCacheTimeText(selectedStudent.id));
    }

    void applyProjectKnowledgeFiles(String projectId, String projectName, List<ArchiveFile> result, String error) {
        if (!showingProjectKnowledge || !projectId.equals(selectedKnowledgeProjectId)) return;
        if (error != null) {
            archiveTitle.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("项目知识读取失败"));
            currentMarkdown = "";
            updateMarkdownDisplay("读取“" + projectName + "”项目知识失败：" + error);
            allArchiveFiles.clear();
            archiveFiles.clear();
            renderArchiveFileList();
            return;
        }
        allArchiveFiles.clear();
        allArchiveFiles.addAll(result);
        applyArchiveCategoryFilter();
        archiveTitle.setText(result.size() > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择“") + projectName + com.qxmatrix.terminallearning.TerminalUiLocale.t("”中的知识文件。") : "“" + projectName + com.qxmatrix.terminallearning.TerminalUiLocale.t("”暂无可查看的知识文件。"));
        status(com.qxmatrix.terminallearning.TerminalUiLocale.t("已读取“") + projectName + com.qxmatrix.terminallearning.TerminalUiLocale.t("”项目知识：") + result.size() + com.qxmatrix.terminallearning.TerminalUiLocale.t(" 份。"));
        if (archiveFiles.size() > 0) loadArchiveFile(archiveFiles.get(0));
    }

    void applyArchiveCategoryFilter() {
        archiveFiles.clear();
        String keyword = archiveSearchInput == null ? "" : archiveSearchInput.getText().toString().trim().toLowerCase(Locale.ROOT);
        for (int i = 0; i < allArchiveFiles.size(); i++) {
            ArchiveFile file = allArchiveFiles.get(i);
            String haystack = ((file.path == null ? "" : file.path) + "/" + (file.name == null ? "" : file.name)).toLowerCase(Locale.ROOT);
            if ((selectedArchiveCategory == 4 || selectedArchiveCategory == classifyArchiveFile(file)) && (keyword.length() == 0 || haystack.contains(keyword))) {
                archiveFiles.add(file);
            }
        }
        renderArchiveFileList();
        archiveTitle.setText(archiveFiles.size() > 0
            ? (showingProjectKnowledge ? com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择“") + selectedKnowledgeProjectName + com.qxmatrix.terminallearning.TerminalUiLocale.t("”中的知识文件。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("请选择档案。"))
            : (showingProjectKnowledge ? com.qxmatrix.terminallearning.TerminalUiLocale.t("当前项目暂无匹配的知识文件。") : com.qxmatrix.terminallearning.TerminalUiLocale.t("暂无 Markdown 档案。")));
        if (archiveFiles.size() == 0) {
            String emptyMessage = allArchiveFiles.size() == 0
                ? (showingProjectKnowledge ? "当前关联项目还没有可查看的 Markdown 知识。" : "Windows 主机中还没有该学生的学情分析 Markdown。")
                : "该分类下暂无 Markdown 文档。";
            updateMarkdownDisplay(emptyMessage);
            currentMarkdown = "";
        }
    }

    void renderArchiveFileList() {
        if (archiveAdapter == null) return;
        archiveAdapter.clear();
        if (archiveFiles.size() == 0) {
            String emptyText = allArchiveFiles.size() == 0
                ? (showingProjectKnowledge ? "暂无项目知识。" : "\u6682\u65e0 Markdown \u6863\u6848\u3002")
                : "\u8be5\u5206\u7c7b\u4e0b\u6682\u65e0 Markdown \u6587\u6863\u3002";
            archiveAdapter.add(emptyText);
            archiveAdapter.notifyDataSetChanged();
            updateMarkdownDisplay(emptyText);
            return;
        }
        for (int i = 0; i < archiveFiles.size(); i++) {
            archiveAdapter.add(fileListLabel(archiveFiles.get(i)));
        }
        archiveAdapter.notifyDataSetChanged();
    }

    String fileListLabel(ArchiveFile file) {
        String name = file.name == null || file.name.length() == 0 ? "Markdown" : file.name;
        String path = file.path == null ? "" : file.path;
        StringBuilder builder = new StringBuilder(name);
        if (path.length() > 0 && !path.equals(name)) builder.append("\n").append(path);
        return builder.toString();
    }

    int classifyArchiveFile(ArchiveFile file) {
        String name = file.name == null ? "" : file.name.toLowerCase(Locale.ROOT);
        if ("index.md".equals(name)) return 3;
        String haystack = ((file.path == null ? "" : file.path) + "/" + name).toLowerCase(Locale.ROOT);
        if (haystack.contains("摘要库") || haystack.contains("摘要") || haystack.contains("summary") || haystack.contains("digest")) return 0;
        if (haystack.contains("咨询精华库") || haystack.contains("问答") || haystack.contains("qa") || haystack.contains("q&a") || haystack.contains("对话") || haystack.contains("咨询") || haystack.contains("精华")) return 2;
        if (haystack.contains("综合库") || haystack.contains("综合") || haystack.contains("学情") || haystack.contains("汇总") || haystack.contains("分析") || haystack.contains("report") || haystack.contains("overview") || haystack.contains("总览") || haystack.contains("周报") || haystack.contains("月报") || haystack.contains("阶段")) return 1;
        return 3;
    }

    void applyMarkdown(String title, String content, String error, String studentId, String path) {
        archiveTitle.setText(title);
        if (error != null) {
            String lookupStudentId = studentId == null || studentId.length() == 0 ? (selectedStudent == null ? "" : selectedStudent.id) : studentId;
            String cached = lookupStudentId.length() == 0 || path == null || path.length() == 0 ? "" : cachedMarkdown(lookupStudentId, path);
            if (cached != null && cached.length() > 0) {
                currentMarkdown = cached;
                updateMarkdownDisplay(cached);
                String cacheTime = cacheTimeText(lookupStudentId, path);
                archiveTitle.setText(title + com.qxmatrix.terminallearning.TerminalUiLocale.t("（离线缓存") + (cacheTime.length() > 0 ? "：" + cacheTime : "") + "）");
                status(com.qxmatrix.terminallearning.TerminalUiLocale.t("正文读取失败，已显示最近缓存：") + error);
            } else {
                markdownView.setText(com.qxmatrix.terminallearning.TerminalUiLocale.t("读取失败：") + error);
                currentMarkdown = "";
                updateMarkdownDisplay("读取失败：" + error);
            }
        } else {
            currentMarkdown = content;
            updateMarkdownDisplay(content.length() == 0 ? "该 Markdown 文件为空。" : content);
            markdownView.setText(content.length() == 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t("该 Markdown 文件为空。") : content);
            updateMarkdownDisplay(content.length() == 0 ? "该 Markdown 文件为空。" : content);
            if (studentId != null && path != null) {
                String cacheTime = cacheTimeText(studentId, path);
                if (cacheTime.length() > 0) archiveTitle.setText(title + com.qxmatrix.terminallearning.TerminalUiLocale.t("（缓存：") + cacheTime + "）");
            }
        }
    }

    void updateMarkdownDisplay(String markdown) {
        String value = markdown == null ? "" : markdown;
        if (markdownView != null) {
            markdownView.setText(value);
            markdownView.setTextSize(markdownFontSize);
            markdownView.setVisibility(markdownRendered ? View.GONE : View.VISIBLE);
        }
        if (markdownWebView != null) {
            markdownWebView.setVisibility(markdownRendered ? View.VISIBLE : View.GONE);
            if (markdownRendered) {
                markdownWebView.loadDataWithBaseURL(
                    "https://local.edu-manager/",
                    markdownHtml(value),
                    "text/html",
                    "UTF-8",
                    null
                );
            }
        }
        if (markdownModeButton != null) markdownModeButton.setText(markdownRendered ? com.qxmatrix.terminallearning.TerminalUiLocale.t("查看原文") : com.qxmatrix.terminallearning.TerminalUiLocale.t("阅读模式"));
    }

    String markdownHtml(String markdown) {
        StringBuilder body = new StringBuilder();
        String[] lines = markdown.replace("\r\n", "\n").replace('\r', '\n').split("\n", -1);
        boolean inCode = false;
        boolean inList = false;
        boolean inTable = false;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            String trimmed = line.trim();
            if (trimmed.startsWith("```")) {
                if (inTable) {
                    body.append("</tbody></table></div>");
                    inTable = false;
                }
                if (inList) {
                    body.append("</ul>");
                    inList = false;
                }
                if (inCode) body.append("</code></pre>");
                else body.append("<pre><code>");
                inCode = !inCode;
                continue;
            }
            if (inCode) {
                body.append(escapeHtml(line)).append('\n');
                continue;
            }
            if (trimmed.length() == 0) {
                if (inTable) {
                    body.append("</tbody></table></div>");
                    inTable = false;
                }
                if (inList) {
                    body.append("</ul>");
                    inList = false;
                }
                body.append("<div class=\"space\"></div>");
                continue;
            }
            if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
                if (inList) {
                    body.append("</ul>");
                    inList = false;
                }
                if (!inTable) {
                    body.append("<div class=\"table-wrap\"><table><tbody>");
                    inTable = true;
                }
                String[] cells = trimmed.substring(1, trimmed.length() - 1).split("\\|", -1);
                boolean separator = true;
                for (int c = 0; c < cells.length; c++) {
                    if (!cells[c].trim().matches(":?-{3,}:?")) separator = false;
                }
                if (!separator) {
                    body.append("<tr>");
                    for (int c = 0; c < cells.length; c++) {
                        String tag = i > 0 && lines[i - 1].trim().startsWith("|") && lines[i - 1].trim().endsWith("|") ? "td" : "th";
                        body.append('<').append(tag).append('>').append(inlineMarkdown(cells[c].trim())).append("</").append(tag).append('>');
                    }
                    body.append("</tr>");
                }
                continue;
            }
            if (inTable) {
                body.append("</tbody></table></div>");
                inTable = false;
            }
            if (trimmed.startsWith("- ") || trimmed.startsWith("* ") || trimmed.startsWith("+ ")) {
                if (!inList) {
                    body.append("<ul>");
                    inList = true;
                }
                body.append("<li>").append(inlineMarkdown(trimmed.substring(2))).append("</li>");
                continue;
            }
            if (inList) {
                body.append("</ul>");
                inList = false;
            }
            if (trimmed.startsWith("### ")) body.append("<h3>").append(inlineMarkdown(trimmed.substring(4))).append("</h3>");
            else if (trimmed.startsWith("## ")) body.append("<h2>").append(inlineMarkdown(trimmed.substring(3))).append("</h2>");
            else if (trimmed.startsWith("# ")) body.append("<h1>").append(inlineMarkdown(trimmed.substring(2))).append("</h1>");
            else if (trimmed.startsWith("> ")) body.append("<blockquote>").append(inlineMarkdown(trimmed.substring(2))).append("</blockquote>");
            else if (trimmed.matches("-{3,}|\\*{3,}|_{3,}")) body.append("<hr>");
            else body.append("<p>").append(inlineMarkdown(line)).append("</p>");
        }
        if (inCode) body.append("</code></pre>");
        if (inList) body.append("</ul>");
        if (inTable) body.append("</tbody></table></div>");
        return "<!doctype html><html><head><meta charset=\"utf-8\"><style>"
            + "body{margin:0;padding:14px 14px 34px;background:#fff;color:#21312f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:" + markdownFontSize + "px;line-height:1.78;}"
            + "h1,h2,h3{color:#0f766e;margin:16px 0 8px;line-height:1.32;}h1{font-size:1.7em;}h2{font-size:1.35em;}h3{font-size:1.13em;}p{margin:0 0 10px;}a{color:#0f766e;font-weight:700;}strong{font-weight:800;}em{color:#3c5652;}"
            + "blockquote{margin:10px 0;padding:10px 12px;border-left:4px solid #7dd3c7;border-radius:10px;background:#eefaf7;color:#49605c;}ul{margin:0 0 12px;padding-left:24px;}li{margin:5px 0;}"
            + "code{padding:2px 5px;border-radius:6px;background:#e9f4f0;color:#0f5f54;font-family:monospace;}pre{overflow-x:auto;margin:10px 0;padding:12px;border-radius:12px;background:#10201f;color:#e8fff8;}pre code{padding:0;background:transparent;color:inherit;white-space:pre;}"
            + ".table-wrap{overflow-x:auto;margin:12px 0;}table{min-width:560px;width:100%;border-collapse:collapse;font-size:.92em;}th,td{border:1px solid #d7e7e2;padding:8px;text-align:left;vertical-align:top;}th{background:#edf8f4;color:#0f766e;}hr{border:0;border-top:1px solid #d7e7e2;margin:14px 0;}.space{height:8px;}"
            + "</style></head><body>" + body.toString() + "</body></html>";
    }

    String inlineMarkdown(String text) {
        String value = escapeHtml(text);
        value = value.replaceAll("`([^`]+)`", "<code>$1</code>");
        value = value.replaceAll("\\*\\*([^*]+)\\*\\*", "<strong>$1</strong>");
        value = value.replaceAll("\\*([^*]+)\\*", "<em>$1</em>");
        value = value.replaceAll("\\[([^\\]]+)\\]\\((https?://[^)\\s]+)\\)", "<a href=\"$2\">$1</a>");
        return value;
    }

    String escapeHtml(String value) {
        if (value == null) return "";
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    void status(String message) {
        statusText.setText(message);
        if (settingsStatusText != null && (message.contains("更新") || message.contains("版本") || message.contains("下载"))) {
            settingsStatusText.setText(message);
        }
    }

    void updateCheckStatus(String message) {
        status(message);
        if (settingsStatusText != null) settingsStatusText.setText(message);
    }

    void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    private LinearLayout card() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(14), dp(12), dp(14), dp(12));
        layout.setBackgroundColor(Color.argb(238, 255, 255, 255));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.setMargins(0, 0, 0, dp(14));
        layout.setLayoutParams(params);
        return layout;
    }

    private LinearLayout stack() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ));
        return layout;
    }

    private LinearLayout collapsiblePanel(String title, String description, View content) {
        LinearLayout shell = card();
        LinearLayout body = stack();
        if (description != null && description.trim().length() > 0) {
            TextView hint = label(description);
            hint.setTypeface(null, 0);
            hint.setTextColor(Color.rgb(87, 107, 103));
            body.addView(hint);
        }
        body.addView(content);
        body.setVisibility(View.GONE);

        Button toggle = button("▶ " + title, false);
        LinearLayout.LayoutParams toggleParams = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(52)
        );
        toggleParams.setMargins(0, 0, 0, dp(4));
        toggle.setLayoutParams(toggleParams);
        toggle.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        toggle.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                boolean expanding = body.getVisibility() != View.VISIBLE;
                body.setVisibility(expanding ? View.VISIBLE : View.GONE);
                toggle.setText((expanding ? "▼ " : "▶ ") + title);
            }
        });
        shell.addView(toggle);
        shell.addView(body);
        return shell;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(isPhoneLayout() ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        layout.setPadding(0, dp(8), 0, 0);
        return layout;
    }

    private TextView label(String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(14);
        view.setTypeface(null, 1);
        view.setTextColor(Color.rgb(33, 49, 47));
        view.setPadding(0, dp(6), 0, dp(4));
        return view;
    }

    private EditText input(String hint) {
        EditText editText = new EditText(this);
        editText.setSingleLine(true);
        editText.setTextSize(15);
        editText.setHint(hint);
        editText.setPadding(dp(10), 0, dp(10), 0);
        return editText;
    }

    private Button button(String text, boolean primary) {
        Button button = new Button(this);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextColor(primary ? Color.WHITE : accentColor());
        int normal = primary ? accentColor() : accentLightColor();
        int pressed = primary ? Color.rgb(15, 112, 91) : Color.rgb(201, 232, 224);
        int disabled = Color.rgb(228, 234, 232);
        int[][] states = new int[][] {
            new int[] {-android.R.attr.state_enabled},
            new int[] {android.R.attr.state_pressed},
            new int[] {}
        };
        button.setBackgroundTintList(new ColorStateList(states, new int[] {disabled, pressed, normal}));
        LinearLayout.LayoutParams params = isPhoneLayout()
            ? new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48))
            : new LinearLayout.LayoutParams(0, dp(48), 1);
        params.setMargins(0, 0, isPhoneLayout() ? 0 : dp(8), isPhoneLayout() ? dp(8) : 0);
        button.setLayoutParams(params);
        return button;
    }

    private boolean isPhoneLayout() {
        if (layoutMode == 1) return false;
        if (layoutMode == 2) return true;
        return getResources().getDisplayMetrics().widthPixels < dp(720);
    }

    private int accentColor() {
        switch (skinIndex) {
            case 1: return Color.rgb(215, 52, 132);
            case 2: return Color.rgb(46, 150, 91);
            case 3: return Color.rgb(124, 76, 176);
            case 4: return Color.rgb(220, 116, 43);
            default: return Color.rgb(16, 111, 196);
        }
    }

    private int accentLightColor() {
        switch (skinIndex) {
            case 1: return Color.rgb(255, 232, 243);
            case 2: return Color.rgb(231, 248, 238);
            case 3: return Color.rgb(242, 233, 255);
            case 4: return Color.rgb(255, 240, 224);
            default: return Color.rgb(232, 244, 255);
        }
    }

    private int mixColor(int base, int overlay, float overlayWeight) {
        float weight = Math.max(0f, Math.min(1f, overlayWeight));
        float baseWeight = 1f - weight;
        return Color.rgb(
            Math.round(Color.red(base) * baseWeight + Color.red(overlay) * weight),
            Math.round(Color.green(base) * baseWeight + Color.green(overlay) * weight),
            Math.round(Color.blue(base) * baseWeight + Color.blue(overlay) * weight)
        );
    }

    private int pageBackgroundColor() {
        switch (skinIndex) {
            case 1: return Color.rgb(255, 247, 251);
            case 2: return Color.rgb(246, 252, 248);
            case 3: return Color.rgb(250, 247, 255);
            case 4: return Color.rgb(255, 249, 242);
            default: return Color.rgb(246, 250, 255);
        }
    }

    private int skinBackgroundResource() {
        switch (skinIndex) {
            case 1: return R.drawable.skin_pink;
            case 2: return R.drawable.skin_green;
            case 3: return R.drawable.skin_purple;
            case 4: return R.drawable.skin_orange;
            default: return R.drawable.skin_blue;
        }
    }

    private int clamp(int value, int min, int max) {
        if (value < min) return min;
        if (value > max) return max;
        return value;
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}

class Course {
    final String id;
    final String name;
    final String provider;
    final String url;
    final String coverUrl;
    final String summary;
    final String accountRequirement;
    final String legalNotice;
    final Set<String> allowedHosts = new HashSet<String>();
    String currentUrl;

    Course(JSONObject json) {
        this.id = json.optString("courseId", "");
        this.name = json.optString("name", id);
        this.provider = json.optString("provider", "");
        this.url = json.optString("url", "");
        this.currentUrl = this.url;
        this.coverUrl = json.optString("coverUrl", "");
        this.summary = json.optString("summary", "");
        this.accountRequirement = json.optString("accountRequirement", "账号与收费要求以课程提供方页面为准。");
        this.legalNotice = json.optString("legalNotice", "AI教育管家仅提供访问入口和用户主动发起的资料采集。");
        JSONArray hosts = json.optJSONArray("allowedHosts");
        if (hosts != null) {
            for (int i = 0; i < hosts.length(); i++) {
                String host = hosts.optString(i, "").trim().toLowerCase(Locale.US);
                if (host.length() > 0) allowedHosts.add(host);
            }
        }
    }

    boolean isSafe() {
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            return id.length() > 0
                && ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                && host != null
                && uri.getUserInfo() == null
                && allowedHosts.contains(host.toLowerCase(Locale.US));
        } catch (Exception ignored) {
            return false;
        }
    }
}

class Student {
    final String id;
    final String name;
    final String grade;
    final String remoteChannel;
    final String remoteContact;
    final String remoteNote;
    final String remoteBindingStatus;
    final String remoteBoundAt;
    final int rawFileCount;
    final int archiveFileCount;
    final int pendingDigestCount;
    final int submittedDigestCount;
    final int processedDigestCount;
    final String lastDigestAt;
    final String digestStatus;
    final String digestMessage;
    final int submittedTodayCount;
    final int recentUploadCount7;
    final int recentUploadTrend;
    final int activeDays30;
    final int knowledgeAssetCount;
    final int newSinceLastDigestCount;

    Student(JSONObject json) {
        this.id = json.optString("id", json.optString("name", ""));
        this.name = json.optString("name", this.id);
        this.grade = json.optString("grade", "");
        this.remoteChannel = json.optString("remoteChannel", "none");
        this.remoteContact = json.optString("remoteContact", "");
        this.remoteNote = json.optString("remoteNote", "");
        this.remoteBindingStatus = json.optString("remoteBindingStatus", "unbound");
        this.remoteBoundAt = json.optString("remoteBoundAt", "");
        this.rawFileCount = json.optInt("rawFileCount", 0);
        this.archiveFileCount = json.optInt("archiveFileCount", 0);
        this.pendingDigestCount = json.optInt("pendingDigestCount", 0);
        this.submittedDigestCount = json.optInt("submittedDigestCount", 0);
        this.processedDigestCount = json.optInt("processedDigestCount", 0);
        this.lastDigestAt = json.optString("lastDigestAt", "");
        this.digestStatus = json.optString("digestStatus", "idle");
        this.digestMessage = json.optString("digestMessage", "");
        JSONObject progress = json.optJSONObject("progress");
        this.submittedTodayCount = progress == null ? json.optInt("submittedTodayCount", 0) : progress.optInt("submittedTodayCount", json.optInt("submittedTodayCount", 0));
        this.recentUploadCount7 = progress == null ? json.optInt("recentUploadCount7", 0) : progress.optInt("recentUploadCount7", json.optInt("recentUploadCount7", 0));
        this.recentUploadTrend = progress == null ? json.optInt("recentUploadTrend", 0) : progress.optInt("recentTrend", json.optInt("recentUploadTrend", 0));
        this.activeDays30 = progress == null ? json.optInt("activeDays30", 0) : progress.optInt("activeDays30", json.optInt("activeDays30", 0));
        this.knowledgeAssetCount = progress == null ? json.optInt("knowledgeAssetCount", this.processedDigestCount) : progress.optInt("knowledgeAssetCount", this.processedDigestCount);
        this.newSinceLastDigestCount = progress == null ? json.optInt("newSinceLastDigestCount", 0) : progress.optInt("newSinceLastDigestCount", json.optInt("newSinceLastDigestCount", 0));
    }

    String displayName() {
        if (System.currentTimeMillis() >= 0) {
            String base = grade.length() > 0 ? name + " · " + com.qxmatrix.terminallearning.TerminalUiLocale.gradeCaption(grade) : name;
            int waiting = pendingDigestCount + submittedDigestCount;
            String digest = waiting > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 待整理 ") + waiting : (lastDigestAt.length() > 0 ? com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 已整理") : com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 待上传"));
            return base + digest + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 档案 ") + archiveFileCount;
        }
        String base = grade.length() > 0 ? name + " · " + com.qxmatrix.terminallearning.TerminalUiLocale.gradeCaption(grade) : name;
        return base + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 原始资料 ") + rawFileCount + com.qxmatrix.terminallearning.TerminalUiLocale.t(" · 档案 ") + archiveFileCount;
    }
}

class NestedScrollTouchGuard implements View.OnTouchListener {
    private final ScrollView parent;

    NestedScrollTouchGuard(ScrollView parent) {
        this.parent = parent;
    }

    @Override
    public boolean onTouch(View view, MotionEvent event) {
        if (parent != null) {
            int action = event.getActionMasked();
            parent.requestDisallowInterceptTouchEvent(action != MotionEvent.ACTION_UP && action != MotionEvent.ACTION_CANCEL);
        }
        return false;
    }
}

class LearningProject {
    final String id;
    final String name;
    final String status;
    final String materialStorageMode;
    final String materialMigrationState;
    final JSONObject materialOperations;
    final List<String> studentIds = new ArrayList<String>();

    LearningProject(JSONObject json) {
        this.id = json.optString("id", "");
        this.name = json.optString("name", this.id);
        this.status = json.optString("status", "active");
        this.materialStorageMode = json.optString("materialStorageMode", "legacy");
        this.materialMigrationState = json.optString("materialMigrationState", "not_started");
        JSONObject capabilities = json.optJSONObject("materialCapabilities");
        JSONObject operations = capabilities == null ? null : capabilities.optJSONObject("operations");
        this.materialOperations = operations == null ? new JSONObject() : operations;
        JSONArray array = json.optJSONArray("studentIds");
        if (array != null) for (int i = 0; i < array.length(); i++) studentIds.add(array.optString(i, ""));
    }

    boolean supportsMaterialViews() {
        return "workspace-v1".equals(materialStorageMode) && materialOperations.optBoolean("list", false);
    }

    String migrationLabel() {
        if ("running".equals(materialMigrationState)) return " · 主机迁移中";
        if ("partial".equals(materialMigrationState)) return " · 部分统一";
        if ("attention".equals(materialMigrationState)) return " · 迁移待核对";
        return "";
    }

    ProjectMaterialsDialog.ProjectRef asMaterialProject() {
        return new ProjectMaterialsDialog.ProjectRef(id, name, status, materialStorageMode,
            materialMigrationState, materialOperations);
    }
}

class UploadTarget {
    final String type;
    final String id;
    final String name;
    final String studentId;

    final String domainIntent;
    UploadTarget(String type, String id, String name, String studentId) {
        this(type,id,name,studentId,"auto");
    }
    UploadTarget(String type, String id, String name, String studentId, String intent) {
        this.domainIntent = intent;
        this.type = type;
        this.id = id;
        this.name = name;
        this.studentId = studentId;
    }
}

class ArchiveFile {
    final String name;
    final String path;

    ArchiveFile(JSONObject json) {
        this.name = json.optString("name", json.optString("path", "Markdown"));
        this.path = json.optString("path", name);
    }

    ArchiveFile(String name, String path) {
        this.name = name;
        this.path = path;
    }
}

class DownloadEntry {
    final Uri uri;
    final String name;
    final long size;
    final long modified;
    final String type;

    DownloadEntry(Uri uri, String name, long size, long modified, String type) {
        this.uri = uri;
        this.name = name;
        this.size = size;
        this.modified = modified;
        this.type = type;
    }
}

class UploadOptionClickListener implements DialogInterface.OnClickListener {
    private final MainActivity activity;

    UploadOptionClickListener(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public void onClick(DialogInterface dialog, int which) {
        if (which == 0) activity.startPickFiles();
        else if (which == 1) activity.startPickImages();
        else if (which == 2) activity.startTakePhoto();
        else if (which == 3) activity.showDownloadsDialog();
        else activity.uploadPendingSharedMaterials();
    }
}

class DownloadsChoiceClickListener implements DialogInterface.OnMultiChoiceClickListener {
    private final boolean[] checked;

    DownloadsChoiceClickListener(boolean[] checked) {
        this.checked = checked;
    }

    @Override
    public void onClick(DialogInterface dialog, int which, boolean isChecked) {
        checked[which] = isChecked;
    }
}

class DownloadsUploadClickListener implements DialogInterface.OnClickListener {
    private final MainActivity activity;
    private final List<DownloadEntry> entries;
    private final boolean[] checked;

    DownloadsUploadClickListener(MainActivity activity, List<DownloadEntry> entries, boolean[] checked) {
        this.activity = activity;
        this.entries = entries;
        this.checked = checked;
    }

    @Override
    public void onClick(DialogInterface dialog, int which) {
        ArrayList<Uri> selected = new ArrayList<Uri>();
        for (int i = 0; i < entries.size(); i++) {
            if (checked[i]) selected.add(entries.get(i).uri);
        }
        if (selected.size() == 0) {
            activity.toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("请先选择要上传的文件。"));
            return;
        }
        activity.uploadMaterials(selected, true);
    }
}

class NearbyHost {
    final String name;
    final String version;
    final List<String> urls;
    final int protocolVersion;
    final String deviceId;
    final String machineCode;
    final String discoveryEndpoint;

    NearbyHost(String name, String version, List<String> urls, int protocolVersion, String deviceId, String machineCode, String discoveryEndpoint) {
        this.name = name == null || name.trim().length() == 0 ? "AI教育管家主机" : name.trim();
        this.version = version == null ? "" : version.trim();
        this.urls = urls == null ? new ArrayList<String>() : urls;
        this.protocolVersion = protocolVersion;
        this.deviceId = deviceId == null ? "" : deviceId.trim();
        this.machineCode = machineCode == null ? "" : machineCode.trim();
        this.discoveryEndpoint = discoveryEndpoint == null ? "" : discoveryEndpoint.trim();
    }

    String primaryUrl() {
        return urls.size() > 0 ? urls.get(0) : "";
    }
}

class NearbyHostDiscoveryTask implements Runnable {
    private final MainActivity activity;

    NearbyHostDiscoveryTask(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public void run() {
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            socket.setSoTimeout(350);
            JSONObject requestJson = new JSONObject();
            requestJson.put("type", MainActivity.HOST_DISCOVERY_REQUEST_V2);
            requestJson.put("protocolVersion", MainActivity.PAIR_PROTOCOL_VERSION);
            requestJson.put("requestId", "discover-" + java.util.UUID.randomUUID().toString());
            requestJson.put("searchRole", "host");
            byte[] requestBytes = requestJson.toString().getBytes("UTF-8");
            DatagramPacket request = new DatagramPacket(requestBytes, requestBytes.length, InetAddress.getByName("255.255.255.255"), MainActivity.HOST_DISCOVERY_PORT);
            socket.send(request);
            byte[] legacyBytes = MainActivity.HOST_DISCOVERY_REQUEST_V1.getBytes("UTF-8");
            socket.send(new DatagramPacket(legacyBytes, legacyBytes.length, InetAddress.getByName("255.255.255.255"), MainActivity.HOST_DISCOVERY_PORT));

            long deadline = System.currentTimeMillis() + 2600;
            ArrayList<NearbyHost> hosts = new ArrayList<NearbyHost>();
            while (System.currentTimeMillis() < deadline) {
                try {
                    byte[] buffer = new byte[8192];
                    DatagramPacket response = new DatagramPacket(buffer, buffer.length);
                    socket.receive(response);
                    String text = new String(response.getData(), 0, response.getLength(), "UTF-8");
                    JSONObject json = new JSONObject(text);
                    if (!"AI_EDU_MANAGER_DISCOVERY".equals(json.optString("type", ""))) continue;
                    int port = json.optInt("port", 18777);
                    ArrayList<String> urls = new ArrayList<String>();
                    urls.add("http://" + response.getAddress().getHostAddress() + ":" + port);
                    String serverUrl = json.optString("serverUrl", "");
                    if (serverUrl.length() > 0) urls.add(serverUrl);
                    JSONArray lanUrls = json.optJSONArray("lanUrls");
                    if (lanUrls != null) {
                        for (int i = 0; i < lanUrls.length(); i++) {
                            String url = lanUrls.optString(i, "");
                            if (url.length() > 0) urls.add(url);
                        }
                    }
                    List<String> ordered = activity.orderedServerUrls(urls);
                    int protocolVersion = json.optInt("protocolVersion", 1);
                    String hostDeviceId = json.optString("deviceId", "");
                    String hostMachineCode = json.optString("machineCode", "");
                    String discoveryEndpoint = response.getAddress().getHostAddress() + ":" + port;
                    NearbyHost incoming = new NearbyHost(
                        json.optString("displayName", json.optString("hostName", "AI教育管家主机")),
                        json.optString("appVersion", ""), ordered, protocolVersion, hostDeviceId, hostMachineCode,
                        discoveryEndpoint
                    );
                    int replaceAt = -1;
                    for (int i = hosts.size() - 1; i >= 0; i--) {
                        NearbyHost existing = hosts.get(i);
                        boolean sameEndpoint = discoveryEndpoint.equals(existing.discoveryEndpoint);
                        boolean sameIdentity = hostDeviceId.length() > 0
                            && existing.deviceId.length() > 0
                            && hostDeviceId.equals(existing.deviceId);
                        if (!sameEndpoint && !sameIdentity) continue;
                        if (replaceAt < 0 || i < replaceAt) replaceAt = i;
                        if (existing.protocolVersion > incoming.protocolVersion) incoming = existing;
                        hosts.remove(i);
                    }
                    if (replaceAt < 0 || replaceAt > hosts.size()) hosts.add(incoming);
                    else hosts.add(replaceAt, incoming);
                } catch (SocketTimeoutException ignored) {
                }
            }
            activity.runOnUiThread(new NearbyHostsResultTask(activity, hosts, null));
        } catch (Exception error) {
            activity.runOnUiThread(new NearbyHostsResultTask(activity, null, error.getMessage()));
        } finally {
            if (socket != null) socket.close();
        }
    }
}

class NearbyHostsResultTask implements Runnable {
    private final MainActivity activity;
    private final List<NearbyHost> hosts;
    private final String error;

    NearbyHostsResultTask(MainActivity activity, List<NearbyHost> hosts, String error) {
        this.activity = activity;
        this.hosts = hosts;
        this.error = error;
    }

    @Override public void run() {
        activity.showNearbyHosts(hosts, error);
    }
}

class ConnectTask implements Runnable {
    private final MainActivity activity;
    private final List<String> bases;

    ConnectTask(MainActivity activity, List<String> bases) {
        this.activity = activity;
        this.bases = bases == null ? new ArrayList<String>() : bases;
    }

    @Override
    public void run() {
        String lastBase = bases.size() > 0 ? bases.get(0) : "";
        String lastError = "没有可用主机地址";
        for (int i = 0; i < bases.size(); i++) {
            String base = bases.get(i);
            lastBase = base;
            final String attemptBase = base;
            final int attemptIndex = i;
            activity.runOnUiThread(new StatusTask(activity,
                "正在尝试" + activity.connectionChannelLabel(attemptBase) + "主机地址（" + (attemptIndex + 1) + "/" + bases.size() + "）..."));
            try {
                JSONObject health = activity.getJson(base + "/api/health", null);
                String token = activity.apiToken();
                if (token.length() == 0) throw new Exception("缺少设备授权信息，请重新粘贴 Windows 连接信息或扫码绑定。");
                JSONObject heartbeat = activity.postJson(base + "/api/device/heartbeat", new JSONObject(), token);
                JSONObject device = heartbeat.optJSONObject("device");
                boolean requiresApproval = false;
                if (device == null) {
                    JSONObject enrollBody = new JSONObject();
                    enrollBody.put("deviceId", activity.deviceId());
                    enrollBody.put("deviceName", activity.deviceName());
                    enrollBody.put("deviceRole", "teacher");
                    enrollBody.put("capabilities", activity.teacherCapabilities());
                    JSONObject enrollment = activity.postJson(base + "/api/device/enroll", enrollBody, token);
                    String deviceToken = enrollment.optString("token", "");
                    if (deviceToken.length() == 0) throw new Exception("主机未返回独立设备授权信息。");
                    token = deviceToken;
                    requiresApproval = enrollment.optBoolean("requiresApproval", true);
                    activity.saveDeviceCredentials(base, token);
                    activity.runOnUiThread(new ConnectionCredentialsTask(activity, base, token));
                } else {
                    if (!"teacher".equals(device.optString("deviceRole", "student"))) {
                        throw new Exception("当前设备凭据属于学生终端，请清除旧连接后重新配对教师端。");
                    }
                    requiresApproval = "pending".equals(device.optString("authorizationStatus", ""));
                }
                activity.markConnectedNow();
                activity.runOnUiThread(new ConnectionEndpointTask(activity, base));
                JSONObject license = health.optJSONObject("license");
                String licenseText = "主机未激活";
                if (license != null) {
                    String status = license.optString("status", "inactive");
                    if ("active".equals(status)) {
                        licenseText = "主机已激活：" + license.optString("planLabel", "已授权");
                    } else if ("expired".equals(status)) {
                        licenseText = "主机授权已过期";
                    }
                }
                String channel = activity.connectionChannelLabel(base);
                activity.runOnUiThread(new StatusTask(activity, requiresApproval
                    ? "已通过 " + channel + " 连接主机，教师设备已登记并等待 Windows 授权。"
                    : "已通过 " + channel + " 连接主机，版本：" + health.optString("version", "未知") + "；" + licenseText));
                activity.runOnUiThread(new ConnectionSummaryTask(activity, requiresApproval ? "已连接，待 Windows 授权" : "已连接", activity.students.size()));
                new TeacherBootstrapTask(activity, base, token).run();
                return;
            } catch (Exception error) {
                lastError = error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
                if (i + 1 < bases.size()) {
                    final String nextBase = bases.get(i + 1);
                    activity.runOnUiThread(new StatusTask(activity,
                        activity.connectionChannelLabel(attemptBase) + "连接失败，正在自动尝试"
                            + activity.connectionChannelLabel(nextBase) + "..."));
                }
            }
        }
        activity.runOnUiThread(new StatusTask(activity, activity.connectionErrorMessage(lastBase, lastError)
            + (bases.size() > 1 ? "\n已自动尝试 " + bases.size() + " 个候选地址。" : "")));
        activity.runOnUiThread(new ConnectionSummaryTask(activity, activity.connectionFailureState(lastError), activity.students.size()));
    }
}

class ConnectionEndpointTask implements Runnable {
    private final MainActivity activity;
    private final String base;

    ConnectionEndpointTask(MainActivity activity, String base) {
        this.activity = activity;
        this.base = base;
    }

    @Override public void run() {
        activity.rememberSuccessfulEndpoint(base);
    }
}

class ConnectionCandidatesTask implements Runnable {
    private final MainActivity activity;
    private final List<String> candidates;

    ConnectionCandidatesTask(MainActivity activity, List<String> candidates) {
        this.activity = activity;
        this.candidates = candidates == null ? new ArrayList<String>() : candidates;
    }

    @Override public void run() {
        activity.rememberConnectionCandidates(candidates);
    }
}

class PairRequestV2Task implements Runnable {
    private final MainActivity activity;
    private final NearbyHost host;

    PairRequestV2Task(MainActivity activity, NearbyHost host) {
        this.activity = activity;
        this.host = host;
    }

    @Override public void run() {
        String base = host.primaryUrl();
        try {
            if (base.length() == 0) throw new Exception("没有可用主机地址");
            String requestId = "pair-" + java.util.UUID.randomUUID().toString();
            String requestToken = java.util.UUID.randomUUID().toString().replace("-", "")
                + java.util.UUID.randomUUID().toString().replace("-", "");
            JSONObject body = new JSONObject();
            body.put("requestId", requestId);
            body.put("requestToken", requestToken);
            body.put("hostId", host.deviceId);
            body.put("hostMachineCode", host.machineCode);
            body.put("tabletId", activity.deviceId());
            body.put("tabletMachineCode", activity.tabletMachineCode());
            body.put("tabletName", activity.deviceName());
            body.put("deviceRole", "teacher");
            body.put("capabilities", activity.teacherCapabilities());
            activity.postJson(base + "/api/pair/request", body);
            for (int attempt = 0; attempt < 30; attempt++) {
                Thread.sleep(4000);
                String query = base + "/api/pair/status?requestId=" + activity.encode(requestId)
                    + "&requestToken=" + activity.encode(requestToken);
                JSONObject status = activity.getJson(query, null);
                JSONObject request = status.optJSONObject("request");
                String state = request == null ? "" : request.optString("status", "");
                if ("accepted".equals(state)) {
                    String token = status.optString("token", "");
                    if (token.length() == 0) throw new Exception("主机已接受，但未返回设备授权凭据");
                    activity.runOnUiThread(new PairResultTask(activity, base, token, null));
                    return;
                }
                if ("rejected".equals(state) || "cancelled".equals(state) || "expired".equals(state)) {
                    throw new Exception("连接请求已" + ("rejected".equals(state) ? "被主机拒绝" : "结束或过期"));
                }
            }
            JSONObject cancelBody = new JSONObject();
            cancelBody.put("requestId", requestId);
            cancelBody.put("requestToken", requestToken);
            try { activity.postJson(base + "/api/pair/cancel", cancelBody); } catch (Exception ignored) {}
            throw new Exception("等待主机接受超时，请重新发起连接");
        } catch (Exception error) {
            activity.runOnUiThread(new PairResultTask(activity, base, "", error.getMessage()));
        }
    }
}

class PairInviteDecisionTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final JSONObject invite;
    private final boolean accepted;

    PairInviteDecisionTask(MainActivity activity, String base, JSONObject invite, boolean accepted) {
        this.activity = activity;
        this.base = base;
        this.invite = invite;
        this.accepted = accepted;
    }

    @Override public void run() {
        try {
            JSONObject body = new JSONObject();
            body.put("requestId", invite.optString("requestId", ""));
            body.put("requestToken", invite.optString("requestToken", ""));
            body.put("tabletId", activity.deviceId());
            body.put("tabletMachineCode", activity.tabletMachineCode());
            body.put("tabletName", activity.deviceName());
            body.put("deviceRole", "teacher");
            body.put("capabilities", activity.teacherCapabilities());
            if (!accepted) {
                activity.postJson(base + "/api/pair/reject", body);
                activity.runOnUiThread(new StatusTask(activity, "已拒绝主机连接邀请。"));
                return;
            }
            JSONObject json = activity.postJson(base + "/api/pair/tablet-accept", body);
            String token = json.optString("token", "");
            if (token.length() == 0) throw new Exception("主机未返回设备授权凭据");
            activity.stopWaitingForHostInvite();
            activity.runOnUiThread(new PairResultTask(activity, base, token, null));
        } catch (Exception error) {
            activity.runOnUiThread(new PairResultTask(activity, base, "", error.getMessage()));
        }
    }
}

class PairConfirmTask implements Runnable {
    private final MainActivity activity;
    private final List<String> bases;
    private final String pairCode;

    PairConfirmTask(MainActivity activity, List<String> bases, String pairCode) {
        this.activity = activity;
        this.bases = bases == null ? new ArrayList<String>() : bases;
        this.pairCode = pairCode;
    }

    @Override
    public void run() {
        try {
            if (bases.size() == 0) throw new Exception("没有可用主机地址");
            activity.runOnUiThread(new ConnectionCandidatesTask(activity, bases));
            if (bases.size() > 1) {
                String lastError = "";
                for (int i = 0; i < bases.size(); i++) {
                    String candidateBase = bases.get(i);
                    try {
                        JSONObject body = new JSONObject();
                        body.put("pairCode", pairCode);
                        body.put("deviceId", activity.deviceId());
                        body.put("deviceName", activity.deviceName());
                        body.put("deviceRole", "teacher");
                        body.put("capabilities", activity.teacherCapabilities());
                        JSONObject json = activity.postJson(candidateBase + "/api/pair/confirm", body);
                        String token = json.optString("token", "");
                        if (token.length() == 0) throw new Exception("涓绘満鏈繑鍥炶澶?token");
                        activity.runOnUiThread(new PairResultTask(activity, candidateBase, token, null));
                        return;
                    } catch (Exception error) {
                        lastError = candidateBase + " -> " + error.getMessage();
                    }
                }
                activity.runOnUiThread(new PairResultTask(activity, bases.get(0), "", lastError.length() > 0 ? lastError : "所有主机地址均连接失败"));
                return;
            }
            String base = bases.get(0);
            JSONObject body = new JSONObject();
            body.put("pairCode", pairCode);
            body.put("deviceId", activity.deviceId());
            body.put("deviceName", activity.deviceName());
            body.put("deviceRole", "teacher");
            body.put("capabilities", activity.teacherCapabilities());
            JSONObject json = activity.postJson(base + "/api/pair/confirm", body);
            String token = json.optString("token", "");
            if (token.length() == 0) throw new Exception("主机未返回设备 token");
            activity.runOnUiThread(new PairResultTask(activity, base, token, null));
        } catch (Exception error) {
            String fallback = bases.size() > 0 ? bases.get(0) : "";
            activity.runOnUiThread(new PairResultTask(activity, fallback, "", error.getMessage()));
        }
    }
}

class PairResultTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String error;

    PairResultTask(MainActivity activity, String base, String token, String error) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.error = error;
    }

    @Override
    public void run() {
        if (error != null) {
            activity.status(com.qxmatrix.terminallearning.TerminalUiLocale.t("绑定主机失败：") + error);
            activity.toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("绑定主机失败。"));
            return;
        }
        activity.serverInput.setText(base);
        activity.tokenInput.setText(token);
        activity.rememberSuccessfulEndpoint(base);
        activity.savePrefs();
        activity.markConnectedNow();
        activity.status(com.qxmatrix.terminallearning.TerminalUiLocale.t("教师端已连接，请在 Windows 主机端授权该设备；授权后将自动载入全部学生。"));
        activity.updateConnectionSummary("已连接，等待 Windows 授权", activity.students.size());
        activity.toast(com.qxmatrix.terminallearning.TerminalUiLocale.t("已连接主机，等待教师端授权。"));
        activity.beginAuthorizationPolling();
    }
}

class StudentSessionApplyTask implements Runnable {
    private final MainActivity activity;
    private final JSONObject payload;
    private final String error;

    StudentSessionApplyTask(MainActivity activity, JSONObject payload, String error) {
        this.activity = activity;
        this.payload = payload;
        this.error = error;
    }

    @Override public void run() {
        activity.applyStudentSession(payload == null ? new JSONObject() : payload, error);
    }
}

class TeacherBootstrapTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String deviceToken;

    TeacherBootstrapTask(MainActivity activity, String base, String deviceToken) {
        this.activity = activity;
        this.base = base;
        this.deviceToken = deviceToken;
    }

    @Override public void run() {
        try {
            JSONObject studentsJson = activity.getJson(base + "/api/students", deviceToken);
            JSONObject authorization = studentsJson.optJSONObject("authorization");
            String deviceRole = authorization == null ? "" : authorization.optString("deviceRole", "");
            if (!"teacher".equals(deviceRole)) {
                throw new Exception("主机未将当前设备识别为教师终端，请重新配对。");
            }
            List<Student> students = new ArrayList<Student>();
            JSONArray studentArray = studentsJson.optJSONArray("students");
            if (studentArray != null) {
                for (int i = 0; i < studentArray.length(); i++) {
                    JSONObject item = studentArray.optJSONObject(i);
                    if (item != null) students.add(new Student(item));
                }
            }

            JSONObject projectsJson = activity.getJson(base + "/api/projects", deviceToken);
            activity.rememberMaterialHostState(projectsJson);
            List<LearningProject> projects = new ArrayList<LearningProject>();
            JSONArray projectArray = projectsJson.optJSONArray("projects");
            if (projectArray != null) {
                for (int i = 0; i < projectArray.length(); i++) {
                    JSONObject item = projectArray.optJSONObject(i);
                    if (item != null) projects.add(new LearningProject(item));
                }
            }
            activity.runOnUiThread(new StudentsResultTask(activity, students, projects, null, false));
        } catch (Exception error) {
            activity.runOnUiThread(new StudentsResultTask(
                activity,
                new ArrayList<Student>(),
                new ArrayList<LearningProject>(),
                error.getMessage(),
                false
            ));
        }
    }
}

class BootstrapStudentSessionTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String deviceToken;
    private final String existingSessionToken;

    BootstrapStudentSessionTask(MainActivity activity, String base, String deviceToken, String existingSessionToken) {
        this.activity = activity;
        this.base = base;
        this.deviceToken = deviceToken;
        this.existingSessionToken = existingSessionToken == null ? "" : existingSessionToken;
    }

    @Override public void run() {
        try {
            JSONObject modeJson = activity.getJson(base + "/api/device/mode", deviceToken);
            JSONObject device = modeJson.optJSONObject("device");
            final String mode = device == null ? "shared" : device.optString("terminalMode", "shared");
            if (existingSessionToken.length() > 0) {
                try {
                    JSONObject session = activity.getJson(base + "/api/student-session/me", existingSessionToken);
                    session.put("terminalMode", mode);
                    activity.runOnUiThread(new StudentSessionApplyTask(activity, session, null));
                    return;
                } catch (Exception ignored) {
                }
            }
            if ("personal".equals(mode)) {
                JSONObject session = activity.postJson(base + "/api/student-session/auto", new JSONObject(), deviceToken);
                session.put("terminalMode", mode);
                activity.runOnUiThread(new StudentSessionApplyTask(activity, session, null));
                return;
            }
            activity.runOnUiThread(new Runnable() {
                @Override public void run() {
                    activity.terminalMode = mode;
                    activity.clearStudentSession("\u8bf7\u626b\u7801\u6216\u8f93\u5165\u5b66\u751f ID \u8fdb\u5165\u672c\u4eba\u8d44\u6599\u3002");
                    activity.updateConnectionSummary("\u5df2\u8fde\u63a5\uff0c\u7b49\u5f85\u5b66\u751f\u8fdb\u5165", 0);
                }
            });
        } catch (Exception error) {
            activity.runOnUiThread(new StudentSessionApplyTask(activity, null, error.getMessage()));
        }
    }
}

class StudentLoginTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String deviceToken;
    private final String loginValue;

    StudentLoginTask(MainActivity activity, String base, String deviceToken, String loginValue) {
        this.activity = activity;
        this.base = base;
        this.deviceToken = deviceToken;
        this.loginValue = loginValue;
    }

    @Override public void run() {
        try {
            JSONObject body = new JSONObject();
            body.put(loginValue.trim().startsWith("{") ? "qrPayload" : "loginId", loginValue);
            JSONObject session = activity.postJson(base + "/api/student-session/login", body, deviceToken);
            activity.runOnUiThread(new StudentSessionApplyTask(activity, session, null));
        } catch (Exception error) {
            activity.runOnUiThread(new StudentSessionApplyTask(activity, null, error.getMessage()));
        }
    }
}

class StudentLogoutTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String sessionToken;

    StudentLogoutTask(MainActivity activity, String base, String sessionToken) {
        this.activity = activity;
        this.base = base;
        this.sessionToken = sessionToken;
    }

    @Override public void run() {
        try { activity.postJson(base + "/api/student-session/logout", new JSONObject(), sessionToken); } catch (Exception ignored) {}
        activity.runOnUiThread(new Runnable() {
            @Override public void run() { activity.clearStudentSession("\u5df2\u9000\u51fa\u5f53\u524d\u5b66\u751f\u3002"); }
        });
    }
}

class SetTerminalModeTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String deviceToken;
    private final String mode;

    SetTerminalModeTask(MainActivity activity, String base, String deviceToken, String mode) {
        this.activity = activity;
        this.base = base;
        this.deviceToken = deviceToken;
        this.mode = mode;
    }

    @Override public void run() {
        try {
            JSONObject body = new JSONObject();
            body.put("terminalMode", mode);
            activity.postJson(base + "/api/device/mode", body, deviceToken);
            activity.runOnUiThread(new Runnable() {
                @Override public void run() { activity.clearStudentSession("\u7ec8\u7aef\u6a21\u5f0f\u5df2\u66f4\u65b0\u3002"); }
            });
            new BootstrapStudentSessionTask(activity, base, deviceToken, "").run();
        } catch (Exception error) {
            activity.runOnUiThread(new StudentSessionApplyTask(activity, null, error.getMessage()));
        }
    }
}

class LoadArchiveFilesTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;
    private final long viewGeneration;

    LoadArchiveFilesTask(MainActivity activity, String base, String token, String studentId, long viewGeneration) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        try {
            JSONObject json = activity.getJson(base + "/api/students/" + activity.encode(studentId) + "/archive/files", token);
            JSONArray array = json.optJSONArray("files");
            List<ArchiveFile> result = new ArrayList<ArchiveFile>();
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.optJSONObject(i);
                    if (item != null) {
                        ArchiveFile file = new ArchiveFile(item);
                        String lower = file.path.toLowerCase();
                        if (lower.endsWith(".md") && !lower.equals("agent.md") && !lower.equals("log.md")) {
                            result.add(file);
                        }
                    }
                }
            }
            activity.runOnUiThread(new ArchiveFilesResultTask(activity, result, null, viewGeneration));
            for (int i = 0; i < result.size(); i++) {
                ArchiveFile file = result.get(i);
                try {
                    String url = base + "/api/students/" + activity.encode(studentId) + "/archive/file?path=" + activity.encode(file.path);
                    JSONObject fileJson = activity.getJson(url, token);
                    activity.cacheMarkdown(studentId, file, fileJson.optString("content", ""));
                } catch (Exception ignored) {
                }
            }
        } catch (Exception error) {
            activity.runOnUiThread(new ArchiveFilesResultTask(activity, null, error.getMessage(), viewGeneration));
        }
    }
}

class LoadArchiveFileTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;
    private final ArchiveFile file;
    private final long viewGeneration;

    LoadArchiveFileTask(MainActivity activity, String base, String token, String studentId, ArchiveFile file, long viewGeneration) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
        this.file = file;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        try {
            String url = base + "/api/students/" + activity.encode(studentId) + "/archive/file?path=" + activity.encode(file.path);
            JSONObject json = activity.getJson(url, token);
            String content = json.optString("content", "");
            activity.cacheMarkdown(studentId, file, content);
            activity.runOnUiThread(new MarkdownResultTask(activity, studentId, file.path, file.name, content, null, viewGeneration));
        } catch (Exception error) {
            activity.runOnUiThread(new MarkdownResultTask(activity, studentId, file.path, file.name, "", error.getMessage(), viewGeneration));
        }
    }
}

class LoadProjectKnowledgeFilesTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;
    private final LearningProject project;
    private final long viewGeneration;

    LoadProjectKnowledgeFilesTask(MainActivity activity, String base, String token, String studentId, LearningProject project, long viewGeneration) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
        this.project = project;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        try {
            if (!project.studentIds.contains(studentId)) throw new Exception("当前学生没有关联该项目");
            JSONObject json = activity.getJson(base + "/api/projects/" + activity.encode(project.id) + "/archive/files", token);
            JSONArray array = json.optJSONArray("files");
            List<ArchiveFile> result = new ArrayList<ArchiveFile>();
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.optJSONObject(i);
                    if (item == null) continue;
                    ArchiveFile file = new ArchiveFile(item);
                    String lower = file.path.toLowerCase(Locale.ROOT);
                    if (lower.endsWith(".md") && !lower.endsWith("/agent.md") && !lower.endsWith("/log.md") && !lower.equals("agent.md") && !lower.equals("log.md")) {
                        result.add(file);
                    }
                }
            }
            activity.runOnUiThread(new ProjectKnowledgeFilesResultTask(activity, project.id, project.name, result, null, viewGeneration));
        } catch (Exception error) {
            activity.runOnUiThread(new ProjectKnowledgeFilesResultTask(activity, project.id, project.name, null, error.getMessage(), viewGeneration));
        }
    }
}

class LoadProjectKnowledgeFileTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;
    private final String projectId;
    private final String projectName;
    private final ArchiveFile file;
    private final long viewGeneration;

    LoadProjectKnowledgeFileTask(MainActivity activity, String base, String token, String studentId, String projectId, String projectName, ArchiveFile file, long viewGeneration) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
        this.projectId = projectId;
        this.projectName = projectName;
        this.file = file;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        String cacheScope = studentId + "-project-" + projectId;
        try {
            String url = base + "/api/projects/" + activity.encode(projectId) + "/archive/file?path=" + activity.encode(file.path);
            JSONObject json = activity.getJson(url, token);
            String content = json.optString("content", "");
            activity.cacheMarkdown(cacheScope, file, content);
            activity.runOnUiThread(new MarkdownResultTask(activity, cacheScope, file.path, projectName + " · " + file.name, content, null, viewGeneration));
        } catch (Exception error) {
            activity.runOnUiThread(new MarkdownResultTask(activity, cacheScope, file.path, projectName + " · " + file.name, "", error.getMessage(), viewGeneration));
        }
    }
}

class LoadLearningReportsTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;

    LoadLearningReportsTask(MainActivity activity, String base, String token, String studentId) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
    }

    @Override
    public void run() {
        try {
            JSONObject json = activity.getJson(base + "/api/students/" + activity.encode(studentId) + "/reports", token);
            JSONArray array = json.optJSONArray("reports");
            int count = 0;
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.optJSONObject(i);
                    if (item == null) continue;
                    String reportId = item.optString("id", "");
                    if (reportId.length() == 0) continue;
                    try {
                        String url = base + "/api/students/" + activity.encode(studentId) + "/reports/" + activity.encode(reportId);
                        JSONObject detail = activity.getJson(url, token);
                        ArchiveFile file = new ArchiveFile(
                            detail.optString("title", activity.reportTitleForId(reportId)),
                            "学情报告/" + detail.optString("fileName", activity.reportFileNameForId(reportId))
                        );
                        String content = detail.optString("content", "");
                        activity.cacheMarkdown(studentId, file, content);
                        activity.cacheMarkdown(studentId, activity.reportArchiveFile(reportId), content);
                        count++;
                    } catch (Exception ignored) {
                    }
                }
            }
            activity.runOnUiThread(new StatusTask(activity, "学情报告已同步：" + count + " 份。"));
        } catch (Exception error) {
            activity.runOnUiThread(new StatusTask(activity, "学情报告同步失败：" + error.getMessage()));
        }
    }
}

class LoadGrowthSummaryTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;

    LoadGrowthSummaryTask(MainActivity activity, String base, String token, String studentId) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
    }

    @Override
    public void run() {
        try {
            JSONObject json = activity.getJson(base + "/api/students/" + activity.encode(studentId) + "/growth-summary", token);
            activity.runOnUiThread(new GrowthSummaryResultTask(activity, json, null));
        } catch (Exception error) {
            try {
                JSONObject listing = activity.getJson(base + "/api/students/" + activity.encode(studentId) + "/archive/files", token);
                JSONArray files = listing.optJSONArray("files");
                String growthPath = "";
                if (files != null) {
                    for (int i = 0; i < files.length(); i++) {
                        JSONObject item = files.optJSONObject(i);
                        String path = item == null ? "" : item.optString("path", "");
                        String normalized = path.replace("\\", "/").toLowerCase();
                        if (normalized.endsWith("成长模型/growth-index.md") || normalized.endsWith("/growth-index.md")) {
                            growthPath = path;
                            break;
                        }
                    }
                }
                if (growthPath.length() == 0) throw new Exception("主机尚未生成成长模型索引。");
                String url = base + "/api/students/" + activity.encode(studentId) + "/archive/file?path=" + activity.encode(growthPath);
                JSONObject fileJson = activity.getJson(url, token);
                JSONObject fallback = new JSONObject();
                fallback.put("ok", true);
                fallback.put("fallbackMarkdown", fileJson.optString("content", ""));
                activity.runOnUiThread(new GrowthSummaryResultTask(activity, fallback, null));
            } catch (Exception fallbackError) {
                String message = fallbackError.getMessage();
                if (message == null || message.length() == 0) message = error.getMessage();
                activity.runOnUiThread(new GrowthSummaryResultTask(activity, null, message));
            }
        }
    }
}

class LoadLearningReportTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final String studentId;
    private final String reportId;
    private final long viewGeneration;

    LoadLearningReportTask(MainActivity activity, String base, String token, String studentId, String reportId, long viewGeneration) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.studentId = studentId;
        this.reportId = reportId;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        ArchiveFile fallback = activity.reportArchiveFile(reportId);
        try {
            String url = base + "/api/students/" + activity.encode(studentId) + "/reports/" + activity.encode(reportId);
            JSONObject json = activity.getJson(url, token);
            ArchiveFile file = new ArchiveFile(
                json.optString("title", activity.reportTitleForId(reportId)),
                "学情报告/" + json.optString("fileName", activity.reportFileNameForId(reportId))
            );
            String content = json.optString("content", "");
            activity.cacheMarkdown(studentId, file, content);
            activity.cacheMarkdown(studentId, fallback, content);
            activity.runOnUiThread(new LearningReportResultTask(activity, studentId, file.path, file.name, content, null,
                json.optString("status", ""), json.optString("updatedAt", ""), viewGeneration));
        } catch (Exception error) {
            activity.runOnUiThread(new LearningReportResultTask(activity, studentId, fallback.path, fallback.name, "", error.getMessage(),
                "", "", viewGeneration));
        }
    }
}

class UploadMaterialsTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;
    private final UploadTarget target;
    private final List<Uri> uris;
    private final boolean reloadAfterFinish;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    UploadMaterialsTask(MainActivity activity, String base, String token, UploadTarget target,
                        List<Uri> uris, boolean reloadAfterFinish,
                        ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.base = base;
        this.token = token;
        this.target = target;
        this.uris = uris;
        this.reloadAfterFinish = reloadAfterFinish;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        final ArrayList<String> requestIds = new ArrayList<String>();
        final ArrayList<Uri> requestUris = new ArrayList<Uri>();
        final ArrayList<String> enqueueFailures = new ArrayList<String>();
        ProjectMaterialUploadQueue.RuntimeScope verifiedRuntime = null;
        String runtimeProblem = "";
        try {
            verifiedRuntime = activity.verifyMaterialRuntimeScope(base, token);
            uiScope.bindRuntime(verifiedRuntime);
        } catch (Exception error) {
            runtimeProblem = error.getMessage() == null ? "当前主机范围不可核验" : error.getMessage();
        }
        final String fixedHostId = verifiedRuntime == null ? "" : verifiedRuntime.hostId;
        final String fixedGeneration = verifiedRuntime == null ? "" : verifiedRuntime.dataGeneration;
        for (int i = 0; i < uris.size(); i++) {
            final Uri uri = uris.get(i);
            final String fileName = activity.displayName(uri);
            try {
                activity.runOnUiThread(new UploadQueueStatusTask(activity, "上传队列：正在保存 "
                    + (i + 1) + "/" + uris.size() + " 到本机稳定副本：" + fileName, uiScope));
                boolean captureFile = "file".equals(uri.getScheme()) && uri.getPath() != null && uri.getPath().contains("screen-captures");
                ProjectMaterialUploadQueue.EnqueueRequest request = new ProjectMaterialUploadQueue.EnqueueRequest();
                request.hostId = fixedHostId;
                request.hostBaseUrl = base;
                request.dataGeneration = fixedGeneration;
                request.deviceId = activity.deviceId();
                request.studentId = target.studentId;
                request.targetType = target.type;
                request.targetId = target.id;
                request.targetName = target.name;
                request.filename = fileName;
                request.sourceType = captureFile ? "android_screenshot" : "android_terminal_file";
                request.extraQuery = activity.materialUploadExtraQuery(uri);
                request.domainIntent = target.domainIntent;
                ProjectMaterialUploadQueue.Item queued = activity.materialUploadQueue.enqueue(request,
                    new ProjectMaterialUploadQueue.Source() {
                        @Override public InputStream open() throws Exception {
                            return activity.openUriInput(uri);
                        }
                    });
                requestIds.add(queued.requestId);
                requestUris.add(uri);
            } catch (Exception error) {
                enqueueFailures.add(fileName + "：" + error.getMessage());
            }
        }
        if (verifiedRuntime != null) {
            try {
                activity.materialUploadQueue.process(
                    new TeacherMaterialQueueTransport(activity, verifiedRuntime, token), verifiedRuntime, 100);
            } catch (Exception error) {
                enqueueFailures.add("队列处理：" + error.getMessage());
            }
        } else {
            enqueueFailures.add("当前主机身份/资料代次不可核验，未发起网络上传；每项稳定副本均已保留等待人工核对（"
                + runtimeProblem + "）");
        }

        int success = 0;
        ArrayList<Uri> failedUris = new ArrayList<Uri>();
        ArrayList<String> failureLabels = new ArrayList<String>();
        ArrayList<Uri> uploadedUris = new ArrayList<Uri>();
        try {
            List<ProjectMaterialUploadQueue.Item> queueItems = activity.materialUploadQueue.list();
            for (int i = 0; i < requestIds.size(); i++) {
                ProjectMaterialUploadQueue.Item matched = null;
                for (ProjectMaterialUploadQueue.Item item : queueItems) {
                    if (requestIds.get(i).equals(item.requestId)) { matched = item; break; }
                }
                Uri uri = requestUris.get(i);
                if (matched != null && ProjectMaterialUploadQueue.STATE_RECEIVED.equals(matched.state)) {
                    success++;
                    uploadedUris.add(uri);
                } else {
                    failedUris.add(uri);
                    String state = matched == null ? "queue_record_missing" : matched.state;
                    failureLabels.add(activity.displayName(uri) + "（" + state + "）");
                }
            }
        } catch (Exception error) {
            enqueueFailures.add("读取逐项回执：" + error.getMessage());
            for (Uri uri : requestUris) if (!failedUris.contains(uri) && !uploadedUris.contains(uri)) {
                failedUris.add(uri);
                failureLabels.add(activity.displayName(uri) + "（待核对）");
            }
        }
        for (String failure : enqueueFailures) failureLabels.add(failure);
        activity.pendingSharedUris.removeAll(uploadedUris);
        int unresolved = uris.size() - success;
        if (unresolved == 0) {
            activity.runOnUiThread(new StatusTask(activity, "上传完成：" + success + " 个资料已进入" + target.name + "。", uiScope));
            activity.runOnUiThread(new ToastTask(activity, "上传完成：" + success + " 个资料。", uiScope));
        } else {
            activity.runOnUiThread(new StatusTask(activity, "本批资料已逐项结算：主机已接收 " + success
                + "/" + uris.size() + "，其余 " + unresolved + " 个保留在本机队列等待核对。", uiScope));
            activity.runOnUiThread(new ToastTask(activity, "部分资料尚未确认接收，已保留原范围和本机副本。", uiScope));
        }
        activity.runOnUiThread(new UploadResultTask(activity, success, uris.size(), failedUris,
            failureLabels, target, uiScope));
        activity.runOnUiThread(new Runnable() {
            @Override public void run() { activity.refreshMaterialUploadQueueUi(); }
        });
        activity.runOnUiThread(new ClearSharedUploadTask(activity, uiScope));
        if (reloadAfterFinish) {
            activity.runOnUiThread(new StartLoadStudentsTask(activity, uiScope));
        }
    }
}

class TeacherMaterialQueueTransport implements ProjectMaterialUploadQueue.Transport {
    private final MainActivity activity;
    private final ProjectMaterialUploadQueue.RuntimeScope runtime;
    private final String token;

    TeacherMaterialQueueTransport(MainActivity activity, ProjectMaterialUploadQueue.RuntimeScope runtime, String token) {
        this.activity = activity;
        this.runtime = runtime;
        this.token = token == null ? "" : token;
    }

    @Override
    public ProjectMaterialUploadQueue.ReceiptResult queryReceipt(ProjectMaterialUploadQueue.Item item)
        throws ProjectMaterialUploadQueue.QueueTransportException {
        try {
            assertRuntimeItem(item);
            String url = runtime.baseUrl + "/api/uploads/receipt?targetType=" + activity.encode(item.targetType)
                + "&targetId=" + activity.encode(item.targetId)
                + "&studentId=" + activity.encode(item.studentId)
                + "&uploadId=" + activity.encode(item.requestId);
            JSONObject json = requestJson("GET", url, item, null, true);
            JSONObject receipt = json.optJSONObject("receipt");
            ProjectMaterialUploadQueue.ReceiptResult result = new ProjectMaterialUploadQueue.ReceiptResult(
                json.optString("status", ""), json.optString("hostId", ""),
                json.optString("dataGeneration", ""),
                json.optString("targetType", ""), json.optString("targetId", ""),
                json.optString("studentId", ""), receiptIdentifier(json, receipt),
                receipt == null ? -1L : receipt.optLong("size", -1L),
                receipt == null ? "" : receipt.optString("sha256", ""),
                receipt == null ? "" : receipt.optString("materialId", ""),
                receipt == null ? 0 : receipt.optInt("materialVersion", 0));
            result.archiveStatus=json.optString("archiveStatus","");
            result.indicatorStatus=json.optString("indicatorStatus","");
            result.digestionStatus=json.optString("digestionStatus","");
            return result;
        } catch (ProjectMaterialUploadQueue.QueueTransportException error) {
            throw error;
        } catch (Exception error) {
            throw ProjectMaterialUploadQueue.QueueTransportException.retryable("receipt_query_failed", error.getMessage());
        }
    }

    @Override
    public ProjectMaterialUploadQueue.UploadResult upload(ProjectMaterialUploadQueue.Item item, File stablePayload)
        throws ProjectMaterialUploadQueue.QueueTransportException {
        try {
            assertRuntimeItem(item);
            UploadTarget target = new UploadTarget(item.targetType, item.targetId, item.targetName, item.studentId);
            String url = legacyCompatibleUploadUrl(runtime.baseUrl, target, item.filename);
            url += "&uploadId=" + activity.encode(item.requestId) + item.extraQuery;
            if ("student".equals(item.targetType)) {
                String domain = com.qxmatrix.terminallearning.HealthIntake.intent(item.filename,item.domainIntent);
                com.qxmatrix.terminallearning.HealthIntake.probe(runtime.baseUrl,token,item.studentId,item.dataGeneration,domain);
                url += "&domainIntent="+domain;
            }
            JSONObject json = requestJson("POST", url, item, stablePayload, false);
            JSONObject file = null;
            JSONArray files = json.optJSONArray("files");
            if (files != null && files.length() == 1) file = files.optJSONObject(0);
            JSONObject evidence = file == null ? json : file;
            String receiptStatus = consistentField(json, evidence, "receiptStatus");
            String receiptId = receiptIdentifier(json, evidence);
            boolean legacy = receiptStatus.length() == 0 || json.optString("hostId", "").length() == 0
                || json.optString("dataGeneration", "").length() == 0
                || json.optString("targetType", "").length() == 0
                || json.optString("targetId", "").length() == 0
                || json.optString("studentId", "").length() == 0
                || receiptId.length() == 0 || evidence.optLong("size", -1L) < 0
                || evidence.optString("sha256", "").length() == 0
                || (files != null && files.length() != 1);
            ProjectMaterialUploadQueue.UploadResult result = new ProjectMaterialUploadQueue.UploadResult(
                receiptStatus, json.optString("hostId", ""), json.optString("dataGeneration", ""),
                json.optString("targetType", ""), json.optString("targetId", ""),
                json.optString("studentId", ""), receiptId,
                evidence.optLong("size", -1L), evidence.optString("sha256", ""),
                evidence.optString("materialId", ""), evidence.optInt("materialVersion", 0), legacy);
            result.archiveStatus=json.optString("archiveStatus","");
            result.indicatorStatus=json.optString("indicatorStatus","");
            result.digestionStatus=json.optString("digestionStatus","");
            return result;
        } catch (ProjectMaterialUploadQueue.QueueTransportException error) {
            throw error;
        } catch (Exception error) {
            throw ProjectMaterialUploadQueue.QueueTransportException.unknown(error.getMessage());
        }
    }

    private String legacyCompatibleUploadUrl(String base, UploadTarget target, String fileName) throws Exception {
        return "project".equals(target.type)
            ? base + "/api/projects/" + activity.encode(target.id) + "/materials?filename=" + activity.encode(fileName)
                + "&studentId=" + activity.encode(target.studentId)
            : base + "/api/students/" + activity.encode(target.id) + "/materials?filename=" + activity.encode(fileName);
    }

    private void assertRuntimeItem(ProjectMaterialUploadQueue.Item item)
        throws ProjectMaterialUploadQueue.QueueTransportException {
        if (runtime == null || !runtime.complete() || token.trim().length() == 0 || item == null
            || !runtime.hostId.equals(item.hostId)
            || !runtime.dataGeneration.equals(item.dataGeneration)
            || !runtime.deviceId.equals(item.deviceId)) {
            throw ProjectMaterialUploadQueue.QueueTransportException.permanent("runtime_scope_changed",
                "当前运行主机、资料代次或设备凭据与排队记录不一致；未联系记录中的旧主机。");
        }
    }

    private String consistentField(JSONObject outer, JSONObject evidence, String name) {
        String outerValue = outer == null ? "" : outer.optString(name, "").trim();
        String evidenceValue = evidence == null ? "" : evidence.optString(name, "").trim();
        if (outerValue.length() > 0 && evidenceValue.length() > 0 && !outerValue.equals(evidenceValue)) return "";
        return outerValue.length() > 0 ? outerValue : evidenceValue;
    }

    private String receiptIdentifier(JSONObject outer, JSONObject evidence) {
        ArrayList<String> values = new ArrayList<String>();
        for (JSONObject source : new JSONObject[] { outer, evidence }) {
            if (source == null) continue;
            for (String name : new String[] { "uploadId", "receiptId", "clientRequestId" }) {
                String value = source.optString(name, "").trim();
                if (value.length() > 0 && !values.contains(value)) values.add(value);
            }
        }
        return values.size() == 1 ? values.get(0) : "";
    }

    private JSONObject requestJson(String method, String url, ProjectMaterialUploadQueue.Item item,
                                   File payload, boolean receiptQuery)
        throws ProjectMaterialUploadQueue.QueueTransportException {
        HttpURLConnection connection = null;
        boolean uploadStarted = false;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(8000);
            connection.setInstanceFollowRedirects(false);
            connection.setReadTimeout(payload == null ? 15000 : 45000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept", "application/json");
            if (token.length() > 0) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (item.dataGeneration.length() > 0) {
                connection.setRequestProperty("X-Edu-Data-Generation", item.dataGeneration);
            }
            if (payload != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/octet-stream");
                connection.setRequestProperty("X-Edu-Content-Sha256", item.sha256);
                connection.setFixedLengthStreamingMode(item.size);
                InputStream input = new BufferedInputStream(new FileInputStream(payload));
                OutputStream output = connection.getOutputStream();
                uploadStarted = true;
                try {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
                    output.flush();
                } finally {
                    try { input.close(); } catch (Exception ignored) {}
                    try { output.close(); } catch (Exception ignored) {}
                }
            }
            int code = connection.getResponseCode();
            InputStream stream = code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream();
            String text = activity.readStream(stream);
            JSONObject json = text.length() > 0 ? new JSONObject(text) : new JSONObject();
            if (code >= 200 && code < 300 && json.optBoolean("ok", true)) return json;
            String errorCode = json.optString("code", "http_" + code);
            String message = json.optString("message", "HTTP " + code);
            if (code == 401 || code == 403) throw ProjectMaterialUploadQueue.QueueTransportException.auth(message);
            if (receiptQuery && code == 404) {
                throw ProjectMaterialUploadQueue.QueueTransportException.receiptUnsupported(message);
            }
            if (code == 408 || code == 425 || code == 429 || code >= 500) {
                if (uploadStarted) throw ProjectMaterialUploadQueue.QueueTransportException.unknown(message);
                throw ProjectMaterialUploadQueue.QueueTransportException.retryable(errorCode, message);
            }
            if ("host_data_generation_changed".equals(errorCode) || "upload_in_progress".equals(errorCode)) {
                throw ProjectMaterialUploadQueue.QueueTransportException.unknown(message);
            }
            throw ProjectMaterialUploadQueue.QueueTransportException.permanent(errorCode, message);
        } catch (ProjectMaterialUploadQueue.QueueTransportException error) {
            throw error;
        } catch (Exception error) {
            if (uploadStarted) throw ProjectMaterialUploadQueue.QueueTransportException.unknown(error.getMessage());
            throw ProjectMaterialUploadQueue.QueueTransportException.retryable("network_unavailable", error.getMessage());
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}

class UploadResultTask implements Runnable {
    private final MainActivity activity;
    private final int success;
    private final int total;
    private final List<Uri> failed;
    private final List<String> failureLabels;
    private final UploadTarget target;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    UploadResultTask(MainActivity activity, int success, int total, List<Uri> failed,
                     List<String> failureLabels, UploadTarget target,
                     ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.success = success;
        this.total = total;
        this.failed = failed;
        this.failureLabels = failureLabels;
        this.target = target;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        activity.applyUploadResult(success, total, failed, failureLabels, target, uiScope);
    }
}

class ConnectionSummaryTask implements Runnable {
    private final MainActivity activity;
    private final String state;
    private final int studentCount;

    ConnectionSummaryTask(MainActivity activity, String state, int studentCount) {
        this.activity = activity;
        this.state = state;
        this.studentCount = studentCount;
    }

    @Override
    public void run() {
        activity.updateConnectionSummary(state, studentCount);
    }
}

class StartLoadStudentsTask implements Runnable {
    private final MainActivity activity;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    StartLoadStudentsTask(MainActivity activity, ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        if (activity.isUploadUiScopeCurrent(uiScope)) activity.loadStudents();
    }
}

class ClearSharedUploadTask implements Runnable {
    private final MainActivity activity;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    ClearSharedUploadTask(MainActivity activity, ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        if (activity.isUploadUiScopeCurrent(uiScope)) activity.updateSharedUploadButton();
    }
}

class StatusTask implements Runnable {
    private final MainActivity activity;
    private final String message;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    StatusTask(MainActivity activity, String message) {
        this(activity, message, null);
    }

    StatusTask(MainActivity activity, String message, ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.message = message;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        if (uiScope == null || activity.isUploadUiScopeCurrent(uiScope)) activity.status(message);
    }
}

class UploadQueueStatusTask implements Runnable {
    private final MainActivity activity;
    private final String message;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    UploadQueueStatusTask(MainActivity activity, String message,
                          ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.message = message;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        if (activity.isUploadUiScopeCurrent(uiScope)) activity.setUploadQueueText(message);
    }
}

class ToastTask implements Runnable {
    private final MainActivity activity;
    private final String message;
    private final ProjectMaterialUploadQueue.UiScope uiScope;

    ToastTask(MainActivity activity, String message) {
        this(activity, message, null);
    }

    ToastTask(MainActivity activity, String message, ProjectMaterialUploadQueue.UiScope uiScope) {
        this.activity = activity;
        this.message = message;
        this.uiScope = uiScope;
    }

    @Override
    public void run() {
        if (uiScope == null || activity.isUploadUiScopeCurrent(uiScope)) activity.toast(message);
    }
}

class StudentsResultTask implements Runnable {
    private final MainActivity activity;
    private final List<Student> result;
    private final List<LearningProject> projects;
    private final String error;
    private final boolean requiresApproval;

    StudentsResultTask(MainActivity activity, List<Student> result, List<LearningProject> projects, String error, boolean requiresApproval) {
        this.activity = activity;
        this.result = result;
        this.projects = projects;
        this.error = error;
        this.requiresApproval = requiresApproval;
    }

    @Override
    public void run() {
        activity.applyStudents(result, projects, error, requiresApproval);
    }
}

class ConnectionCredentialsTask implements Runnable {
    private final MainActivity activity;
    private final String base;
    private final String token;

    ConnectionCredentialsTask(MainActivity activity, String base, String token) {
        this.activity = activity;
        this.base = base;
        this.token = token;
    }

    @Override
    public void run() {
        activity.serverInput.setText(base);
        activity.tokenInput.setText(token);
    }
}

class ArchiveFilesResultTask implements Runnable {
    private final MainActivity activity;
    private final List<ArchiveFile> result;
    private final String error;
    private final long viewGeneration;

    ArchiveFilesResultTask(MainActivity activity, List<ArchiveFile> result, String error, long viewGeneration) {
        this.activity = activity;
        this.result = result;
        this.error = error;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        if (viewGeneration != activity.archiveViewGeneration) return;
        activity.applyArchiveFiles(result, error);
    }
}

class ProjectKnowledgeFilesResultTask implements Runnable {
    private final MainActivity activity;
    private final String projectId;
    private final String projectName;
    private final List<ArchiveFile> result;
    private final String error;
    private final long viewGeneration;

    ProjectKnowledgeFilesResultTask(MainActivity activity, String projectId, String projectName, List<ArchiveFile> result, String error, long viewGeneration) {
        this.activity = activity;
        this.projectId = projectId;
        this.projectName = projectName;
        this.result = result;
        this.error = error;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        if (viewGeneration != activity.archiveViewGeneration) return;
        activity.applyProjectKnowledgeFiles(projectId, projectName, result == null ? new ArrayList<ArchiveFile>() : result, error);
    }
}

class GrowthSummaryResultTask implements Runnable {
    private final MainActivity activity;
    private final JSONObject payload;
    private final String error;

    GrowthSummaryResultTask(MainActivity activity, JSONObject payload, String error) {
        this.activity = activity;
        this.payload = payload;
        this.error = error;
    }

    @Override
    public void run() {
        activity.applyGrowthSummary(payload, error);
    }
}

class LearningReportResultTask implements Runnable {
    private final MainActivity activity;
    private final String studentId, path, title, content, error, status, updatedAt;
    private final long viewGeneration;

    LearningReportResultTask(MainActivity activity, String studentId, String path, String title, String content,
                             String error, String status, String updatedAt, long viewGeneration) {
        this.activity = activity; this.studentId = studentId; this.path = path; this.title = title;
        this.content = content; this.error = error; this.status = status; this.updatedAt = updatedAt;
        this.viewGeneration = viewGeneration;
    }

    @Override public void run() {
        activity.applyLearningReportDialog(title, content, error, studentId, path, status, updatedAt, viewGeneration);
    }
}

class MarkdownResultTask implements Runnable {
    private final MainActivity activity;
    private final String studentId;
    private final String path;
    private final String title;
    private final String content;
    private final String error;
    private final long viewGeneration;

    MarkdownResultTask(MainActivity activity, String studentId, String path, String title, String content, String error, long viewGeneration) {
        this.activity = activity;
        this.studentId = studentId;
        this.path = path;
        this.title = title;
        this.content = content;
        this.error = error;
        this.viewGeneration = viewGeneration;
    }

    @Override
    public void run() {
        if (viewGeneration != activity.archiveViewGeneration) return;
        activity.applyMarkdown(title, content, error, studentId, path);
    }
}

class TabletUpdateCheckTask implements Runnable {
    private final MainActivity activity;
    private final boolean automatic;

    TabletUpdateCheckTask(MainActivity activity) {
        this(activity, false);
    }

    TabletUpdateCheckTask(MainActivity activity, boolean automatic) {
        this.activity = activity;
        this.automatic = automatic;
    }

    @Override
    public void run() {
        try {
            JSONObject json = activity.getJson(MainActivity.UPDATE_MANIFEST_URL, null);
            int versionCode = json.optInt("teacherTerminalVersionCode", 0);
            String versionName = json.optString("teacherTerminalVersionName", "");
            String url = json.optString("teacherTerminalUrl", "");
            boolean englishUi = "en".equals(activity.getSharedPreferences("edu-ui-language", 0).getString("locale", "zh-CN"));
            String notes = englishUi ? json.optString("teacherTerminalNotesEn", json.optString("teacherTerminalNotes", "")) : json.optString("teacherTerminalNotes", "");
            String sha256 = json.optString("teacherTerminalSha256", "");
            if (versionCode > MainActivity.VERSION_CODE && url.length() > 0) {
                final String displayVersion = versionName.length() > 0 ? versionName : String.valueOf(versionCode);
                final String releaseNotes = notes, downloadUrl = url, expectedSha256 = sha256;
                activity.runOnUiThread(new Runnable() { @Override public void run() {
                    activity.showUpdatePrompt(displayVersion, releaseNotes, downloadUrl, expectedSha256);
                }});
            } else if (!automatic) {
                activity.runOnUiThread(() -> activity.updateCheckStatus(com.qxmatrix.terminallearning.TerminalUiLocale.t("当前教师端已是最新版本 v") + MainActivity.VERSION_NAME));
            }
        } catch (Exception error) {
            if (!automatic) activity.runOnUiThread(() -> activity.updateCheckStatus(com.qxmatrix.terminallearning.TerminalUiLocale.t("检查更新失败：") + error.getMessage()));
        }
    }
}

class DownloadApkTask implements Runnable {
    private final MainActivity activity;
    private final String url;
    private final String expectedSha256;

    DownloadApkTask(MainActivity activity, String url) {
        this(activity, url, "");
    }

    DownloadApkTask(MainActivity activity, String url, String expectedSha256) {
        this.activity = activity;
        this.url = url;
        this.expectedSha256 = expectedSha256 == null ? "" : expectedSha256.trim();
    }

    @Override
    public void run() {
        HttpURLConnection connection = null;
        try {
            File target = activity.updateApkFile();
            URL targetUrl = new URL(url);
            connection = (HttpURLConnection) targetUrl.openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(30000);
            connection.setRequestMethod("GET");
            connection.connect();
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) throw new RuntimeException("HTTP " + code);
            int total = connection.getContentLength();
            InputStream input = connection.getInputStream();
            FileOutputStream output = new FileOutputStream(target);
            byte[] buffer = new byte[32 * 1024];
            long downloaded = 0;
            int lastPercent = -1;
            try {
                while (true) {
                    int read = input.read(buffer);
                    if (read < 0) break;
                    output.write(buffer, 0, read);
                    downloaded += read;
                    if (total > 0) {
                        int percent = (int) Math.min(100, downloaded * 100 / total);
                        if (percent >= lastPercent + 10 || percent == 100) {
                            lastPercent = percent;
                            activity.runOnUiThread(new StatusTask(activity, "正在下载新版 APK：" + percent + "%"));
                        }
                    } else if (downloaded > 0 && downloaded % (1024 * 1024) < buffer.length) {
                        activity.runOnUiThread(new StatusTask(activity, "正在下载新版 APK：" + (downloaded / 1024 / 1024) + " MB"));
                    }
                }
            } finally {
                try { output.close(); } catch (Exception ignored) {}
                try { input.close(); } catch (Exception ignored) {}
            }
            if (expectedSha256.length() > 0 && !expectedSha256.equalsIgnoreCase(sha256File(target))) {
                target.delete();
                throw new SecurityException("APK SHA-256 校验失败");
            }
            if (!activity.verifyDownloadedApkSignature(target)) {
                target.delete();
                throw new SecurityException("APK 签名或包名与当前应用不一致");
            }
            activity.runOnUiThread(new StatusTask(activity, "新版 APK 下载完成，正在打开系统安装界面。"));
            activity.runOnUiThread(new InstallApkTask(activity, target, url));
        } catch (Exception error) {
            activity.runOnUiThread(new StatusTask(activity, "应用内下载失败，正在打开下载页面：" + error.getMessage()));
            activity.runOnUiThread(new OpenUrlTask(activity, url));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String sha256File(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        FileInputStream input = new FileInputStream(file); byte[] buffer = new byte[32768]; int read;
        try { while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read); } finally { input.close(); }
        StringBuilder hex = new StringBuilder(); for (byte value : digest.digest()) hex.append(String.format(Locale.ROOT, "%02X", value & 0xff));
        return hex.toString();
    }
}

class InstallApkTask implements Runnable {
    private final MainActivity activity;
    private final File file;
    private final String fallbackUrl;

    InstallApkTask(MainActivity activity, File file, String fallbackUrl) {
        this.activity = activity;
        this.file = file;
        this.fallbackUrl = fallbackUrl;
    }

    @Override
    public void run() {
        activity.installDownloadedApk(file, fallbackUrl);
    }
}

class OpenUrlTask implements Runnable {
    private final MainActivity activity;
    private final String url;

    OpenUrlTask(MainActivity activity, String url) {
        this.activity = activity;
        this.url = url;
    }

    @Override
    public void run() {
        activity.openUrl(url);
    }
}
