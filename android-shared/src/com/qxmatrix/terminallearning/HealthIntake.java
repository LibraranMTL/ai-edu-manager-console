package com.qxmatrix.terminallearning;

import java.io.*;
import java.net.*;
import java.util.Locale;
import org.json.JSONObject;

/** Metadata-only capability check before opening the upload stream. */
public final class HealthIntake {
    private HealthIntake() {}
    public static String intent(String name, String chosen) {
        if ("health".equals(chosen) || "health".equals(intent(name,false))) return "health";
        return "education".equals(chosen) ? "education" : "auto";
    }
    public static String intent(String name, boolean automatic) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.matches(".*(体检|健康|病历|化验|医院|门诊|接种|health|medical|check[ -]?up).*")
            ? "health" : automatic ? "unclassified" : "auto";
    }
    private static IOException unavailable(boolean changed) {
        if (TerminalUiLocale.isEnglish()) return new IOException(changed ?
            "Student or host changed. File retained locally." :
            "Secure intake unavailable. Check the student and upload permission.");
        return new IOException(changed ? "学生或主机已变化，原件保留在本机。" : "安全归档不可用，请核对目标学生与上传权限。");
    }
    public static String probe(String base, String token, String sid, String generation, String domain) throws Exception {
        String id = URLEncoder.encode(sid,"UTF-8");
        String path = "/api/uploads/receipt?targetType=student&intakeProbe=2&domainIntent="+domain+"&targetId="+id+"&studentId="+id;
        HttpURLConnection c = (HttpURLConnection)new URL(base+path).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(8000);
            c.setReadTimeout(10000);
            c.setRequestProperty("Authorization","Bearer "+token);
            if(c.getResponseCode()!=200)throw unavailable(false);
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try(InputStream in = c.getInputStream()){
                byte[] buf=new byte[1024];
                int n;
                while((n=in.read(buf))!=-1){
                    if(body.size()+n>8192)throw unavailable(false);
                    body.write(buf,0,n);
                }
            }
            JSONObject r = new JSONObject(body.toString("UTF-8"));
            String epoch=r.optString("dataGeneration","");
            if(r.optInt("intakeContract")!=2||sid.length()==0||!sid.equals(r.optString("studentId"))||
                epoch.length()==0||generation.length()>0&&!epoch.equals(generation))
                throw unavailable(true);
            return epoch;
        } finally {c.disconnect();}
    }
    public static String studentDestinationLabel(String studentName, String intent, String archiveStatus, boolean en) {
        // A host health receipt also identifies automatic and historical queue entries.
        boolean health = "health".equals(intent) || "archived".equals(archiveStatus)
            || "held".equals(archiveStatus) || "reused".equals(archiveStatus);
        String library = health ? (en ? "Health source library" : "健康档案原始资料库")
            : (en ? "Student original materials library" : "学生原始资料库");
        return library + " · " + studentName;
    }
    public static boolean receiptPending(String archiveStatus,String indicatorStatus,String digestionStatus) {
        return "pending".equals(indicatorStatus)||"pending".equals(digestionStatus)||
            "held".equals(archiveStatus)&&(digestionStatus==null||digestionStatus.isEmpty());
    }
    public static String digestion(String status, boolean en) {
        if("pending".equals(status))return en?" · Awaiting digestion":" · 待消化";
        if("partial".equals(status))return en?" · Partially digested":" · 部分消化";
        if("completed".equals(status))return en?" · Digested":" · 消化完成";
        if("indicator_unresolved".equals(status))return en?" · Evidence pending":" · 指标待核验";
        if("unreadable".equals(status))return en?" · Readability pending":" · 原件待识别";
        if("identity_conflict".equals(status))return en?" · Identity conflict":" · 身份冲突";
        return "";
    }
    public static String indicator(String status, boolean en) {
        if("published".equals(status))return en?" · Indicators published":" · 指标已发布";
        if("partial".equals(status))return en?" · Some indicators published":" · 部分指标已发布";
        if("pending".equals(status))return en?" · Indicators pending":" · 指标待发布";
        if("none".equals(status))return en?" · No publishable indicators":" · 无可发布指标";
        return "";
    }
}
