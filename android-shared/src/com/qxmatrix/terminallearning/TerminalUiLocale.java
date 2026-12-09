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
    public static synchronized void initialize(Context context){
        locale=context.getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN");
        android.content.res.Configuration configuration=new android.content.res.Configuration(context.getResources().getConfiguration());
        configuration.setLocale("en".equals(locale)?java.util.Locale.ENGLISH:java.util.Locale.SIMPLIFIED_CHINESE);
        context.getResources().updateConfiguration(configuration,context.getResources().getDisplayMetrics());
        if(loaded)return;
        try(InputStream input=context.getAssets().open("edu-ui-en.json");ByteArrayOutputStream output=new ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);
            catalog=new JSONObject(new String(output.toByteArray(),"UTF-8"));loaded=true;
        }catch(Exception error){/* Chinese UI remains usable; original content is never translated as a fallback. */}
    }
    public static String t(String source){return "en".equals(locale)?catalog.optString(source,source):source;}
    public static String f(String source,Object... values){String result=t(source);for(int i=values.length-1;i>=0;i--)result=result.replace("{"+i+"}",String.valueOf(values[i]));return result;}
    public static void choose(Activity activity){initialize(activity);new AlertDialog.Builder(activity).setTitle("界面语言 / Interface language")
        .setSingleChoiceItems(new String[]{"简体中文","English"},"en".equals(locale)?1:0,(dialog,index)->{
            locale=index==1?"en":"zh-CN";activity.getSharedPreferences("edu-ui-language",0).edit().putString("locale",locale).apply();dialog.dismiss();activity.recreate();
        }).setNegativeButton(t("取消"),null).show();}
}
