package com.qxmatrix.edumanager.standalone

import com.qxmatrix.terminallearning.TerminalUiLocale

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import org.json.JSONObject
import com.qxmatrix.terminallearning.AcademicsGrowthDialog
import com.qxmatrix.terminallearning.TerminalLearningDialog

class AcademicsGrowthActivity:Activity() {
    private lateinit var studentId:String
    private lateinit var module:String
    private var busy=false
    private val en get()=getSharedPreferences("edu-ui-language",0).getString("locale","zh-CN")=="en"
    private fun t(zh:String,english:String)=if(en)english else zh
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
        com.qxmatrix.terminallearning.TerminalUiLocale.initialize(this)
        studentId=intent.getStringExtra("studentId").orEmpty();module=intent.getStringExtra("module")?:"preschool"
        if(module !in setOf("preschool","career")||runCatching { StudentIndexRepository(this).requireExact(studentId) }.isFailure){finish();return}
        render()
    }
    private fun render(){
        val body=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(22,22,22,22) }
        fun button(title:String,work:()->Unit){body.addView(Button(this).apply { text=title;setOnClickListener { work() } })}
        button(t("学业与成长","Academics and growth")+" · "+StudentIndexRepository(this).requireExact(studentId).name){ }
        button(if(en)TerminalUiLocale.t("中文") else "English"){com.qxmatrix.terminallearning.TerminalUiLocale.choose(this)}
        button(t("查看总览、指标和报告","View overview, indicators and reports")){openReader()}
        button(t("更新材料分析","Analyze new materials")){runWork { AcademicsGrowthService(this).analyze(studentId) }}
        button(t("生成并保存报告版本","Generate and save report version")){runWork { AcademicsGrowthService(this).saveReport(studentId,module) }}
        button(t("报告生成语言（独立于界面）","Report language (independent of interface)")){
            val student=StudentIndexRepository(this).requireExact(studentId)
            AlertDialog.Builder(this).setTitle(t("新报告语言；历史正文保持原样","New report language; existing documents are preserved"))
                .setSingleChoiceItems(arrayOf(t("简体中文","Simplified Chinese"),"English"),if(ReportLanguagePolicy.locale(student)=="en")1 else 0){dialog,index->StudentIndexRepository(this).setReportLocale(studentId,if(index==1)"en" else "zh-CN");dialog.dismiss()}.setNegativeButton(t("取消","Cancel"),null).show()
        }
        if(module=="career"){
            button(t("选择关联项目","Select a linked project")){selectProject()}
            button(t("确认评估范围","Confirm assessment scope")){scope()}
            button(t("设置阶段目标","Set a stage target")){target()}
            button(t("新增或更新点位规划","Add or update a point plan")){plan()}
            button(t("核对待确认依据","Verify pending evidence")){reviewEvidence()}
        }
        button(t("返回","Back")){finish()};setContentView(ScrollView(this).apply { addView(body) })
    }
    private fun openReader(){
        val service=AcademicsGrowthService(this)
        AcademicsGrowthDialog.open(this,object:TerminalLearningDialog.Transport{
            override fun get(route:String):JSONObject {val uri=android.net.Uri.parse("https://education.local$route");require(uri.path=="/api/student-session/academics-growth");return service.read(studentId,uri.getQueryParameter("module")?:module,uri.getQueryParameter("periodDays")?.toIntOrNull()?:90,uri.getQueryParameter("reportId").orEmpty())}
            override fun post(route:String,body:JSONObject):JSONObject=error("Read only")
            override fun hostId()="android-local:$studentId"
        },studentId,false,module,true)
    }
    private fun runWork(work:()->JSONObject){if(busy)return;busy=true
        val waiting=AlertDialog.Builder(this).setMessage(t("正在处理，已保存的版本会保留…","Working; saved versions are preserved…")).setCancelable(false).show()
        Thread { val result=runCatching { LicenseManager(this).requireActive();work() };runOnUiThread {busy=false;if(isFinishing||isDestroyed)return@runOnUiThread;waiting.dismiss()
            result.onSuccess { AlertDialog.Builder(this).setMessage(t("处理完成。","Completed.")+if(it.optJSONArray("errors")?.length()?.let { count->count>0 }==true)"\n"+t("部分材料未采用，请查看原始记录。","Some materials were not adopted. Review the source records.")else "").setPositiveButton(t("查看","View")){_,_->openReader()}.show() }
                .onFailure { AlertDialog.Builder(this).setMessage(com.qxmatrix.terminallearning.TerminalUiLocale.t(com.qxmatrix.terminallearning.TerminalUiLocale.systemMessage(it.message)?:t("未完成","Not completed"))).setPositiveButton(t("知道了","OK"),null).show() }
        }}.start()
    }
    private fun form():LinearLayout=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(22,0,22,0) }
    private fun input(body:LinearLayout,hint:String,value:String="")=EditText(this).apply { this.hint=hint;setText(value);body.addView(this) }
    private fun scope(){val body=form();val term=input(body,t("学期 / 评估范围","Term / assessment scope"));val date=input(body,"YYYY-MM-DD",Timestamp.now().take(10))
        val labels=if(en)listOf("Home","Kindergarten","Lower Primary","Middle Primary","Upper Primary","Lower Secondary","Upper Secondary","University","Postgraduate","Employment","Entrepreneurship","Industry")else listOf("家庭","幼儿园","小学低","小学中","小学高","初中","高中","大学","研究生","就业","创业","产业")
        val stage=Spinner(this).apply { adapter=ArrayAdapter(this@AcademicsGrowthActivity,android.R.layout.simple_spinner_dropdown_item,labels);body.addView(this) }
        AlertDialog.Builder(this).setTitle(t("确认评估范围","Confirm assessment scope")).setView(body).setNegativeButton(t("取消","Cancel"),null).setPositiveButton(t("保存","Save")){_,_->runWork { AcademicsGrowthService(this).updateCareer(studentId,JSONObject().put("scope",JSONObject().put("term",term.text.toString()).put("asOf",date.text.toString()).put("stage",stage.selectedItemPosition))) }}.show()
    }
    private fun plan(){val body=form();val table=Spinner(this).apply { adapter=ArrayAdapter(this@AcademicsGrowthActivity,android.R.layout.simple_spinner_dropdown_item,listOf("ANI","FEI"));body.addView(this) }
        val point=input(body,t("点位编号","Point number"));point.inputType=android.text.InputType.TYPE_CLASS_NUMBER
        val goal=input(body,t("目标","Goal"));val action=input(body,t("具体行动","Action"));val due=input(body,"YYYY-MM-DD")
        AlertDialog.Builder(this).setTitle(t("点位规划","Point plan")).setView(body).setNegativeButton(t("取消","Cancel"),null).setPositiveButton(t("保存","Save")){_,_->runWork { AcademicsGrowthService(this).updateCareer(studentId,JSONObject().put("plan",JSONObject().put("table",if(table.selectedItemPosition==0)"ani" else "fei").put("pointId",point.text.toString().toInt()).put("goal",goal.text.toString()).put("action",action.text.toString()).put("due",due.text.toString()))) }}.show()
    }
    private fun target(){val body=form();val title=input(body,t("阶段目标","Stage target"));val due=input(body,"YYYY-MM-DD");val grade=input(body,t("目标年级1–12（选填）","Target grade 1–12 (optional)"));val level=input(body,t("项目级别1–13（选填）","Project level 1–13 (optional)"))
        val points=(1..72).map { "ani" to it }+(1..48).map { "fei" to it };val checked=BooleanArray(points.size)
        body.addView(Button(this).apply {text=t("选择目标点位","Select target points");setOnClickListener {AlertDialog.Builder(this@AcademicsGrowthActivity).setMultiChoiceItems(points.map { it.first.uppercase()+" "+it.second }.toTypedArray(),checked){_,index,value->checked[index]=value}.setPositiveButton(t("完成","Done"),null).show()} })
        AlertDialog.Builder(this).setTitle(t("设置阶段目标","Set a stage target")).setView(body).setNegativeButton(t("取消","Cancel"),null).setPositiveButton(t("保存并确认","Save and confirm")){_,_->runWork {
            val items=org.json.JSONArray(points.filterIndexed { index,_->checked[index] }.map { org.json.JSONObject().put("table",it.first).put("pointId",it.second).put("due",due.text.toString()) })
            AcademicsGrowthService(this).updateCareer(studentId,JSONObject().put("target",JSONObject().put("title",title.text.toString()).put("due",due.text.toString()).put("grade",if(grade.text.isBlank())JSONObject.NULL else grade.text.toString().toInt()).put("level",if(level.text.isBlank())JSONObject.NULL else level.text.toString().toInt()).put("confirmed",true).put("items",items)))
        }}.show()
    }
    private fun selectProject(){
        val projects=ProjectRepository(this).list().filter { studentId in it.studentIds }
        AlertDialog.Builder(this).setTitle(t("选择关联项目","Select a linked project"))
            .setItems((listOf(t("不关联项目","No linked project"))+projects.map { it.name }).toTypedArray()){_,index->runWork { AcademicsGrowthService(this).updateCareer(studentId,JSONObject().put("projectId",if(index==0)"" else projects[index-1].id)) }}.show()
    }
    private fun reviewEvidence(){
        Thread { val result=runCatching { AcademicsGrowthService(this).career(studentId).getJSONObject("navigation") }
            runOnUiThread {if(isFinishing||isDestroyed)return@runOnUiThread;result.onSuccess { nav->
                val proof=nav.optJSONObject("projectProof")
                val rows=listOf("ani","fei").flatMap { table->DevelopmentScoring.rows(nav.getJSONObject(table).getJSONArray("points")).flatMap { DevelopmentScoring.rows(it.optJSONArray("pending")) } }+
                    DevelopmentScoring.rows(proof?.optJSONArray("levels"))+listOf("fields","groups").flatMap { field->proof?.optJSONObject(field)?.let { values->values.keys().asSequence().mapNotNull { values.optJSONObject(it) }.toList() }.orEmpty() }
                val pending=rows.filter { it.optString("reviewStatus")=="pending" }.distinctBy { it.optString("id") }
                AlertDialog.Builder(this).setTitle(t("核对待确认依据","Verify pending evidence"))
                    .setItems(pending.map { it.optString("excerpt").take(100) }.toTypedArray()){_,index->
                        val selected=pending[index];val body=form();body.addView(android.widget.TextView(this).apply {text=selected.optString("excerpt")})
                        val date=input(body,t("材料中的发生日期 YYYY-MM-DD","Observation date in the source YYYY-MM-DD"),selected.optString("effectiveDate"))
                        fun review(status:String)=runWork {AcademicsGrowthService(this).updateCareer(studentId,JSONObject().put("review",JSONObject().put("id",selected.getString("id")).put("status",status).put("effectiveDate",date.text.toString())))}
                        AlertDialog.Builder(this).setView(body).setNegativeButton(t("驳回","Reject")){_,_->review("rejected")}.setPositiveButton(t("确认依据","Confirm evidence")){_,_->review("approved")}.show()
                    }.setNegativeButton(t("关闭","Close"),null).show()
            }.onFailure {AlertDialog.Builder(this).setMessage(t("读取失败，请重试。","Read failed. Please retry.")).setPositiveButton(t("知道了","OK"),null).show()} }
        }.start()
    }
}
