package com.qxmatrix.edumanager.standalone

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

object AcademicReportPolicy {
    private fun cell(value:Any?)=(if(value==null||value==JSONObject.NULL)"—" else value.toString()).replace("|","\\|").replace(Regex("[\\r\\n]+")," ").replace("<","&lt;").replace(">","&gt;")
    fun document(student:StudentRecord,view:JSONObject,module:String,days:Int):JSONObject {
        val en=ReportLanguagePolicy.locale(student)=="en";fun t(zh:String,english:String)=if(en)english else zh
        val type=if(module=="preschool")"preschool_stage_report" else "academic_navigation_report"
        val title=if(module=="preschool")t("学前成长阶段报告","Preschool stage report")else t("学业导航诊断报告","Academic navigation diagnostic report")
        val date=if(module=="preschool")Timestamp.now().take(10)else view.getJSONObject("scope").getString("asOf")
        val lines=mutableListOf("# $title","",cell(student.name),"",t("评估日期：","Assessment date: ")+date,"")
        val refs=mutableListOf<JSONObject>()
        if(module=="preschool"){
            lines+=t("观察周期：","Observation period: ")+days+t("天"," days");lines+=""
            lines+="| "+listOf(t("指标","Indicator"),t("总分","Total"),t("年龄期望范围","Expected age range"),t("状态","Status")).joinToString(" | ")+" |";lines+="| --- | --- | --- | --- |"
            val states=mapOf("below" to t("低于期望","Below expected range"),"within" to t("符合期望","Within expected range"),"above" to t("高于期望","Above expected range"),"unknown" to t("证据或规则不足","Insufficient evidence or rules"))
            val objectives=DevelopmentScoring.rows(view.optJSONArray("objectives"))
            objectives.forEach { row ->val band=row.optJSONObject("band");lines+="| "+listOf(row.optString("id")+" · "+row.optJSONObject("labels")?.optString(if(en)"en" else "zh"),row.opt("total"),if(band==null)"—" else band.optString("low")+"–"+band.optString("high"),states[row.optString("classification")]?:"—").joinToString(" | ",transform=::cell)+" |" }
            val points=DevelopmentScoring.rows(view.optJSONObject("dashboard")?.optJSONArray("checkpoints"))
            lines+=listOf("",t("## 阶段监测汇总表","## Continuous monitoring"),"")
            if(points.isNotEmpty()){
                lines+="| "+(listOf(t("指标","Indicator"))+points.map { it.optString("at").take(10) }).joinToString(" | ")+" |";lines+="| "+List(points.size+1){"---"}.joinToString(" | ")+" |"
                objectives.forEach { objective ->lines+="| "+(listOf(objective.optString("id"))+points.map { point->DevelopmentScoring.rows(point.optJSONArray("objectives")).find { it.optString("id")==objective.optString("id") }?.opt("total") }).joinToString(" | ",transform=::cell)+" |" }
            }else lines+=t("暂无可比较的历史观察。","No comparable historical observations.")
            lines+=listOf("",t("## 依据摘录","## Evidence excerpts"),"")
            DevelopmentScoring.rows(view.optJSONArray("observations")).forEach { row ->lines+="- "+cell(row.optString("observedAt").take(10))+" · "+cell(row.optString("dimensionId"))+" · "+cell(row.optString("excerpt"));refs+=row }
            lines+=listOf("",t("缺少观察保持未知；分值描述材料中的行为表现，不作为临床诊断。","Missing observations remain unknown; these scores describe observed behavior and are not a clinical diagnosis."))
        }else{
            val labels=if(en)view.optJSONObject("english")?:view else view
            lines+=t("评估范围：","Assessment scope: ")+cell(view.getJSONObject("scope").optString("term"));lines+=t("关联项目：","Project: ")+cell(view.optString("projectName"));lines+=""
            for(key in listOf("ani","fei")){
                lines+="## "+key.uppercase()+" · "+cell(view.getJSONObject(key).opt("score"));lines+=""
                lines+="| "+listOf(t("点位","Point"),t("学段","Stage"),t("维度","Dimension"),t("证据或规划","Evidence or plan")).joinToString(" | ")+" |";lines+="| --- | --- | --- | --- |"
                DevelopmentScoring.rows(view.getJSONObject(key).getJSONArray("points")).forEach { point ->
                    val evidence=DevelopmentScoring.rows(point.optJSONArray("evidence"));val pending=DevelopmentScoring.rows(point.optJSONArray("pending"));refs+=evidence+pending
                    lines+="| "+listOf(key.uppercase()+" "+point.optInt("id"),labels.optJSONArray("stageNames")?.optString(point.optInt("stage")),labels.optJSONObject("columns")?.optJSONArray(key)?.optString(point.optInt("column")),evidence.firstOrNull()?.optString("excerpt")?:pending.firstOrNull()?.optString("excerpt")?:DevelopmentScoring.rows(point.optJSONArray("plans")).firstOrNull()?.optString("goal")?:"—").joinToString(" | ",transform=::cell)+" |"
                }
            }
            lines+=listOf("",t("## 项目规划表","## Project planning"),"","PMI · "+cell(view.optJSONObject("pmi")?.opt("score")),"LSI · "+cell(view.opt("lsi")),t("指数表示举证与规划覆盖，规划不代表已达成。","Indices describe evidence and planning coverage. A plan does not establish achievement."))
            val proof=view.optJSONObject("projectProof")
            if(proof!=null){
                val levels=proof.optJSONArray("levels");val names=labels.optJSONArray("milestones")
                for(index in 0 until (names?.length()?:0)){val row=levels?.optJSONObject(index);lines+="- "+cell(names?.optString(index))+" · "+cell(row?.optString("excerpt"));if(row!=null)refs+=row}
                for(field in listOf("fields","groups")){val values=proof.optJSONObject(field)?:continue;values.keys().forEach { key->val row=values.optJSONObject(key);lines+="- "+cell(key)+" · "+cell(row?.optString("excerpt"));if(row!=null)refs+=row }}
            }

        }
        val content=lines.joinToString("\n")+"\n";val hash=ScopedContentPolicy.hash(content.toByteArray())
        return JSONObject().put("schema","edu-manager.academic-report.v1").put("id",UUID.randomUUID().toString()).put("studentId",student.id).put("reportType",type).put("title",title).put("reportLocale",ReportLanguagePolicy.locale(student))
            .put("createdAt",Timestamp.now()).put("assessmentDate",date).put("periodDays",days).put("content",content).put("contentSha256",hash).put("fingerprint",hash).put("snapshot",view)
            .put("references",JSONArray(refs.map { JSONObject().put("id",it.optString("id")).put("materialId",it.optString("materialId")).put("sha256",it.optString("sha256")) }))
    }
}
