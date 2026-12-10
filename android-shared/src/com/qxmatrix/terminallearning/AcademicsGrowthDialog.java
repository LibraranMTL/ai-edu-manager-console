package com.qxmatrix.terminallearning;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.net.Uri;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.qxmatrix.markdown.MarkdownReadOnlyDialog;
import org.json.JSONArray;
import org.json.JSONObject;

/** Authorized host results only. There are no write or scoring requests in this reader. */
public final class AcademicsGrowthDialog {
    private final Activity activity;
    private final TerminalLearningDialog.Transport transport;
    private final String studentId;
    private final boolean teacher;
    private String module;
    private boolean english;
    private boolean local;
    private int days = 90, page = 0, request = 0;
    private LinearLayout body;
    private AlertDialog dialog;
    private AcademicsGrowthDialog(Activity a, TerminalLearningDialog.Transport t, String id, boolean teacher, String module) {
        this.activity=a; this.transport=t; this.studentId=id; this.teacher=teacher; this.module=module;
        english="en".equals(a.getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN"));
    }
    public static void open(Activity a,TerminalLearningDialog.Transport t,String id,boolean teacher,String module) {
        if(id==null||id.isEmpty())return;
        new AcademicsGrowthDialog(a,t,id,teacher,module).show();
    }
    public static void open(Activity a,TerminalLearningDialog.Transport t,String id,boolean teacher,String module,boolean local) {
        if(id==null||id.isEmpty())return;
        AcademicsGrowthDialog reader=new AcademicsGrowthDialog(a,t,id,teacher,module);reader.local=local;reader.show();
    }
    private String tr(String zh,String en){return english?en:zh;}
    private TextView text(String value){TextView v=new TextView(activity);v.setText(value);v.setTextSize(16);v.setPadding(14,12,14,12);return v;}
    private void button(String title,Runnable work){Button b=new Button(activity);b.setText(title);b.setOnClickListener(v->work.run());body.addView(b);}
    private void show(){
        body=new LinearLayout(activity);body.setOrientation(LinearLayout.VERTICAL);
        ScrollView scroll=new ScrollView(activity);scroll.addView(body);
        dialog=new AlertDialog.Builder(activity).setTitle(tr("学业与成长","Academics and growth")).setView(scroll)
            .setNegativeButton(tr("关闭","Close"),null).create();
        dialog.setOnDismissListener(v->request++);dialog.show();load();
    }
    private String route(String reportId){return (teacher?"/api/teacher/students/"+Uri.encode(studentId):"/api/student-session")+
        "/academics-growth?module="+module+"&periodDays="+days+(reportId.isEmpty()?"":"&reportId="+Uri.encode(reportId));}
    private void load(){
        final int serial=++request;body.removeAllViews();body.addView(text(tr("正在读取…","Loading…")));
        new Thread(()->{try{JSONObject value=transport.get(route(""));activity.runOnUiThread(()->{if(serial==request&&dialog.isShowing())render(value);});}
            catch(Exception error){activity.runOnUiThread(()->{if(serial!=request||!dialog.isShowing())return;body.removeAllViews();body.addView(text((local?tr("本机成长数据暂不可读取，请返回后重试；已有资料保留。","Local growth data is unavailable. Go back and retry; existing materials are preserved."):tr("主机暂不支持此模块或读取失败，请更新主机后重试。","This module is unavailable. Update the paired host and retry."))));button(tr("重试","Retry"),this::load);});}}).start();
    }
    private JSONArray array(JSONObject object,String key){JSONArray a=object==null?null:object.optJSONArray(key);return a==null?new JSONArray():a;}
    private String number(JSONObject o,String key){return o==null||o.isNull(key)?"—":o.optString(key,"—");}
    private void render(JSONObject value){
        body.removeAllViews();
        button(english?"中文":"English",()->{TerminalUiLocale.choose(activity);});
        body.addView(text((local?tr("本机计算结果 · 只读查看","Local assessment · Read-only view"):tr("主机计算结果 · 当前授权范围内只读","Host assessment · Read-only within your authorization"))));
        String[] tabs="preschool".equals(module)?new String[]{tr("成长总览","Growth overview"),tr("成长指标","Growth indicators"),tr("档案记录","Archive records"),tr("阶段报告","Stage reports")}:
            new String[]{tr("导航概览","Navigation overview"),tr("学业导航表","Academic navigation"),tr("未来就业表","Career readiness"),tr("项目规划表","Project planning"),tr("诊断报告","Diagnostic reports")};
        for(int i=0;i<tabs.length;i++){final int index=i;button((page==i?"● ":"")+tabs[i],()->{page=index;render(value);});}
        if("preschool".equals(module)){
            button(tr("观察周期：","Observation period: ")+days+tr("天（切换）"," days (switch)"),()->{days=days==90?30:90;load();});
            JSONObject dashboard=value.optJSONObject("dashboard");
            if(page==0&&dashboard!=null)body.addView(text(tr("已观察 / 连续跟踪 / 材料 / 活动","Observed / tracked / materials / activities")+"\n"+
                dashboard.optInt("observed")+" / "+dashboard.optInt("tracked")+" / "+dashboard.optInt("materialCount")+" / "+dashboard.optInt("activities")));
            if(page<=1){JSONArray rows=array(value,"objectives");for(int i=0;i<rows.length();i++){
                JSONObject row=rows.optJSONObject(i);if(row==null)continue;JSONObject labels=row.optJSONObject("labels"),band=row.optJSONObject("band");
                body.addView(text(row.optString("id")+" · "+(labels==null?"":labels.optString(english?"en":"zh"))+"\n"+tr("总分：","Total: ")+number(row,"total")+" · "+tr("期望：","Expected: ")+(band==null?"—":number(band,"low")+"–"+number(band,"high"))));
                body.addView(new Trend(activity,array(dashboard,"checkpoints"),row.optString("id")));
            }}
            if(page==2){JSONArray materials=array(value,"materials");for(int i=0;i<materials.length();i++){JSONObject row=materials.optJSONObject(i);if(row!=null)body.addView(text(row.optString("name")+" · "+row.optString("recordedAt")));}
                JSONArray observations=array(value,"observations");for(int i=0;i<observations.length();i++){JSONObject row=observations.optJSONObject(i);if(row!=null)body.addView(text(row.optString("dimensionId")+" · "+row.optString("observedAt")+"\n"+row.optString("excerpt")));}}
        }else{
            JSONObject nav=value.optJSONObject("navigation");if(nav==null)return;
            JSONObject labels=english?nav.optJSONObject("english"):nav;if(labels==null)labels=nav;
            if(page==0){body.addView(text(nav.optString("projectName")));for(String key:new String[]{"ani","fei","pmi","lsi"})body.addView(text(key.toUpperCase()+" · "+(nav.optBoolean("assessed")?("lsi".equals(key)?number(nav,key):number(nav.optJSONObject(key),"score")):"—")));}
            if(page==1||page==2){String key=page==1?"ani":"fei";JSONObject metric=nav.optJSONObject(key);JSONArray stages=array(labels,"stageNames"),columns=array(labels.optJSONObject("columns"),key),points=array(metric,"points");
                for(int i=0;i<points.length();i++){JSONObject point=points.optJSONObject(i);if(point==null)continue;String excerpt="—";for(String source:new String[]{"evidence","pending","plans"}){JSONObject row=array(point,source).optJSONObject(0);if(row!=null){excerpt=row.optString("excerpt",row.optString("goal","—"));break;}}
                    String status=point.optString("status");String state="evidence".equals(status)?tr("已举证","Evidence available"):"both".equals(status)?tr("举证＋规划","Evidence and plan"):"plan".equals(status)?tr("已规划","Planned"):"pending".equals(status)?tr("待核验","Pending verification"):tr("缺资料","Missing evidence");
                    body.addView(text(state+" · "+key.toUpperCase()+" "+point.optInt("id")+" · "+stages.optString(point.optInt("stage"))+" · "+columns.optString(point.optInt("column"))+"\n"+excerpt));}}
            if(page==3){JSONArray levels=array(labels,"milestones"),requirements=array(labels,"requirements");JSONObject proof=nav.optJSONObject("projectProof");for(int i=0;i<levels.length();i++){
                JSONObject row=array(proof,"levels").optJSONObject(i);body.addView(text((i+1)+" · "+levels.optString(i)+"\n"+(row==null?requirements.optString(i):row.optString("excerpt"))));}}
        }
        if(page==tabs.length-1){JSONArray reports=array(value,"preschool".equals(module)?"preschoolReports":"careerHistory");if(reports.length()==0)body.addView(text((local?tr("本机尚无已保存的报告版本。","No saved report versions on this device."):tr("主机尚无已保存的报告版本。","The host has no saved report versions."))));
            for(int i=reports.length()-1;i>=0;i--){JSONObject row=reports.optJSONObject(i);if(row!=null)button(row.optString("createdAt",row.optString("at"))+" · "+row.optString("reportLocale"),()->readReport(row.optString("id")));}}
    }
    private void readReport(String id){final int serial=++request;new Thread(()->{try{JSONObject result=transport.get(route(id)),report=result.optJSONObject("report");if(report==null)throw new Exception();
        activity.runOnUiThread(()->{if(serial!=request||!dialog.isShowing())return;String warning=array(result,"unavailable").length()>0?tr("部分历史来源已失效或撤回","Some historical sources are unavailable or withdrawn"):"";
            MarkdownReadOnlyDialog.show(activity,report.optString("title",tr("报告","Report")),report.optString("reportLocale")+" · "+warning,report.optString("content"),teacher);});
        }catch(Exception error){activity.runOnUiThread(()->{if(serial==request&&dialog.isShowing())new AlertDialog.Builder(activity).setMessage(tr("报告暂不可读取。","The report is unavailable.")).setPositiveButton(tr("知道了","OK"),null).show();});}}).start();}
    private static final class Trend extends View {
        final JSONArray checkpoints;final String objective;final Paint paint=new Paint(3);
        Trend(Activity activity,JSONArray rows,String id){super(activity);checkpoints=rows;objective=id;setMinimumHeight(100);setContentDescription(id);}
        private JSONObject objective(JSONObject point){JSONArray rows=point==null?null:point.optJSONArray("objectives");if(rows!=null)for(int j=0;j<rows.length();j++){JSONObject row=rows.optJSONObject(j);if(row!=null&&objective.equals(row.optString("id")))return row;}return null;}
        private long time(JSONObject point){try{java.text.SimpleDateFormat format=new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",java.util.Locale.US);format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));return format.parse(point.optString("at").substring(0,19)).getTime();}catch(Exception error){return -1;}}
        @Override protected void onDraw(Canvas canvas){super.onDraw(canvas);double maximum=1;long first=Long.MAX_VALUE,last=Long.MIN_VALUE;
            for(int i=0;i<checkpoints.length();i++){JSONObject point=checkpoints.optJSONObject(i),row=objective(point);long at=time(point);if(at<0)continue;first=Math.min(first,at);last=Math.max(last,at);if(row!=null){if(!row.isNull("total"))maximum=Math.max(maximum,row.optDouble("total"));JSONObject band=row.optJSONObject("band");if(band!=null)maximum=Math.max(maximum,band.optDouble("high"));}}
            if(first==Long.MAX_VALUE)return;boolean connected=false;float lastX=0,lastY=0,bandX=0,bandLow=0,bandHigh=0;boolean bandConnected=false;
            for(int i=0;i<checkpoints.length();i++){JSONObject point=checkpoints.optJSONObject(i),row=objective(point);long at=time(point);if(at<0){connected=false;bandConnected=false;continue;}
                float x=first==last?getWidth()/2f:12+(getWidth()-24f)*(at-first)/(float)(last-first);JSONObject band=row==null?null:row.optJSONObject("band");
                if(band!=null){float low=(float)(getHeight()-12-(getHeight()-24)*band.optDouble("low")/maximum),high=(float)(getHeight()-12-(getHeight()-24)*band.optDouble("high")/maximum);
                    if(bandConnected){android.graphics.Path area=new android.graphics.Path();area.moveTo(bandX,bandHigh);area.lineTo(x,high);area.lineTo(x,low);area.lineTo(bandX,bandLow);area.close();paint.setColor(0x22237953);paint.setStyle(Paint.Style.FILL);canvas.drawPath(area,paint);}bandX=x;bandLow=low;bandHigh=high;bandConnected=true;
                }else bandConnected=false;
                if(row==null||row.isNull("total")){connected=false;continue;}float y=(float)(getHeight()-12-(getHeight()-24)*row.optDouble("total")/maximum);paint.setColor(0xff237953);paint.setStrokeWidth(3);if(connected)canvas.drawLine(lastX,lastY,x,y,paint);canvas.drawCircle(x,y,4,paint);lastX=x;lastY=y;connected=true;
            }
        }
    }
}
