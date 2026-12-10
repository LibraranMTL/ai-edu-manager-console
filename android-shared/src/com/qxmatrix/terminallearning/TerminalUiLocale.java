package com.qxmatrix.terminallearning;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** Only explicit program-owned UI call sites invoke t(); original content is never traversed. */
public final class TerminalUiLocale {
    private static JSONObject catalog=new JSONObject();
    private static String locale="zh-CN";
    private static boolean loaded;
    private static UiSystemMessageTranslator systemMessages = new UiSystemMessageTranslator(java.util.Collections.emptyMap());
    public static synchronized void initialize(Context context){
        locale=context.getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN");
        android.content.res.Configuration configuration=new android.content.res.Configuration(context.getResources().getConfiguration());
        configuration.setLocale("en".equals(locale)?java.util.Locale.ENGLISH:java.util.Locale.SIMPLIFIED_CHINESE);
        context.getResources().updateConfiguration(configuration,context.getResources().getDisplayMetrics());
        if(loaded)return;
        try(InputStream input=context.getAssets().open("edu-ui-en.json");ByteArrayOutputStream output=new ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);
            catalog=new JSONObject(new String(output.toByteArray(),"UTF-8"));
            java.util.Map<String,String> messages=new java.util.LinkedHashMap<>();
            java.util.Iterator<String> keys=catalog.keys();
            while(keys.hasNext()){String key=keys.next();messages.put(key,catalog.getString(key));}
            systemMessages=new UiSystemMessageTranslator(messages);loaded=true;
        }catch(Exception error){/* Chinese UI remains usable; original content is never translated as a fallback. */}
    }
    public static String t(String source){return "en".equals(locale)?catalog.optString(source,source):source;}
    public static boolean isEnglish(){return "en".equals(locale);}
    public static String f(String source,Object... values){return UiSystemMessageTranslator.format(t(source),values);}
    public static String dialogClose() { return "en".equals(locale) ? "Close" : "关闭"; }
    /** For application-owned error receipts and status feedback only, never source documents. */
    public static String systemMessage(String source) { return "en".equals(locale) ? systemMessages.translate(source) : source; }
    public static String gradeCaption(String source) {
        if (!"en".equals(locale) || source == null) return source;
        if (source.matches("(?:[1-9]|1[0-2])年级")) return "Grade " + source.substring(0, source.length()-2);
        switch (source) {
            case "研究生": case "博士": case "博士后": case "大学": case "幼儿园": case "学前": case "小学": case "初中": case "高中":
            case "大一": case "大二": case "大三": case "大四": return t(source);
            default: return source;
        }
    }
    public static void choose(Activity activity){initialize(activity);new AlertDialog.Builder(activity).setTitle("界面语言 / Interface language")
        .setSingleChoiceItems(new String[]{"简体中文","English"},"en".equals(locale)?1:0,(dialog,index)->{
            locale=index==1?"en":"zh-CN";activity.getSharedPreferences("edu-ui-language",0).edit().putString("locale",locale).apply();dialog.dismiss();activity.recreate();
        }).setNegativeButton(t("取消"),null).show();}
}
