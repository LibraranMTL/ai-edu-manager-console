package com.qxmatrix.edumanager.standalone

import org.json.JSONObject

object PlanningOverviewDocument {
    fun create(row:ScopedContentEntity):JSONObject {
        val payload=JSONObject(row.payload);require(payload.optString("module")=="overview")
        val locale=payload.optJSONObject("inputSnapshot")?.optString("reportLocale","zh-CN")?:"zh-CN"
        val en=locale=="en";fun t(zh:String,english:String)=if(en)english else zh
        val title=t("规划总览","Planning overview")
        val lines=mutableListOf("# $title","",row.createdAt,"",t("参考建议；保留事实、推断与待核实内容的区分。","Reference recommendations; distinguish facts, inferences and unverified information."),"")
        val result=payload.getJSONObject("result");val fields=mapOf("title" to t("标题","Title"),"priorities" to t("重点","Priorities"),"nextActions" to t("下一步行动","Next actions"),"missingInformation" to t("待补充信息","Missing information"))
        DevelopmentScoring.rows(result.optJSONArray("items")).forEach { item ->fields.forEach { (key,label)->if(item.optString(key).isNotBlank()){lines+="## $label";lines+="";lines+=item.getString(key).replace("<","&lt;").replace(">","&gt;");lines+=""} } }
        val content=lines.joinToString("\n")+"\n"
        return JSONObject().put("id",row.id).put("reportType","planning_overview").put("title",title).put("reportLocale",locale).put("createdAt",row.createdAt)
            .put("content",content).put("contentSha256",ScopedContentPolicy.hash(content.toByteArray()))
    }
}
