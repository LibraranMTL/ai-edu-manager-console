package com.qxmatrix.edumanager.standalone

import org.json.JSONArray
import org.json.JSONObject

object EnglishProjectReport {
    fun build(project:ProjectRecord,metrics:JSONObject,evidence:JSONArray):JSONObject {
        val rows=DevelopmentScoring.rows(evidence);val registry=rows.first { it.getString("id").startsWith("project-registry:") }.getString("id")
        val knowledge=rows.filter { it.optString("kind")=="knowledge" };val outputs=rows.filter { it.optString("kind")=="output" }
        val materials=metrics.optInt("materials");val pending=metrics.optInt("pendingMaterials");val digest=metrics.optInt("pendingDigest");val unavailable=metrics.optInt("unavailable")
        fun item(title:String,status:String,detail:String,ids:List<String>)=JSONObject().put("title",title).put("status",status).put("detail",detail).put("evidenceIds",JSONArray(ids))
        val progress=JSONArray().put(item("Material collection",if(materials>0)"observed" else "unverified","$materials project materials are registered; $pending await organization.",listOf(registry)))
            .put(item("Knowledge organization",if(knowledge.isEmpty())"unverified" else if(digest>0)"in_progress" else "observed","${knowledge.size} knowledge documents are verifiable; $digest materials await processing.",listOf(registry)+knowledge.take(8).map { it.getString("id") }))
            .put(item("Recorded outputs",if(outputs.isEmpty())"unverified" else "observed","${outputs.size} files were observed in the output directory.",outputs.take(20).map { it.getString("id") }.ifEmpty { listOf(registry) }))
        val risks=JSONArray();fun risk(description:String,mitigation:String){risks.put(JSONObject().put("description",description).put("mitigation",mitigation).put("evidenceIds",JSONArray(listOf(registry))))}
        if(pending>0)risk("$pending materials still need classification; this summary may be incomplete.","Confirm their classification, then refresh the report.")
        if(digest>0)risk("$digest materials have not been processed into knowledge.","Process supported materials and inspect failures.")
        if(unavailable>0)risk("$unavailable registered originals are unavailable.","Restore access to the same original bytes without replacing the registry entry.")
        val action=when {pending>0->"Confirm classification of pending materials";digest>0->"Process pending materials";outputs.isEmpty()->"Save verifiable stage outputs";else->"Compare recorded outputs with the project objectives"}
        val next=JSONArray().put(JSONObject().put("action",action).put("rationale","File presence and quantities describe recorded activity; they do not establish quality, mastery or individual contribution.").put("evidenceIds",JSONArray(listOf(registry))))
        val deliverables=JSONArray(if(outputs.isEmpty())listOf(JSONObject().put("title","No output files have been observed").put("status","not_observed").put("evidenceIds",JSONArray(listOf(registry))))else outputs.take(100).map { JSONObject().put("title",it.optString("title")).put("status","available").put("evidenceIds",JSONArray(listOf(it.getString("id")))) })
        val missing=JSONArray();if(materials==0)missing.put("Project materials are missing");if(knowledge.isEmpty())missing.put("No verifiable knowledge outputs");if(outputs.isEmpty())missing.put("No recorded output files");if(project.objective.isBlank())missing.put("The project objective is not recorded")
        return JSONObject().put("stageSummary","Project status: ${project.status}. $materials materials, ${knowledge.size} knowledge documents and ${outputs.size} output files are recorded.")
            .put("progress",progress).put("risks",risks).put("nextActions",next).put("deliverables",deliverables).put("missingInformation",missing)
    }
    fun markdown(project:ProjectRecord,payload:JSONObject):String=buildString {
        val report=payload.getJSONObject("report")
        appendLine("---\ntype: project_progress_report\nproject_id: ${project.id}\nstatus: published\nreport_locale: en\nevidence_fingerprint: ${payload.getString("evidenceFingerprint")}\ngenerated_at: ${payload.getString("generatedAt")}\n---\n")
        appendLine("# ${project.name} · Project progress and outcomes\n\n> This report summarizes verifiable recorded activity, not output quality, learning mastery or personal contribution.\n")
        appendLine("## Stage summary\n\n${report.getString("stageSummary")}\n")
        fun ids(row:JSONObject)=row.getJSONArray("evidenceIds").let { a->(0 until a.length()).joinToString(", "){a.getString(it)} }
        appendLine("## Project progress\n");DevelopmentScoring.rows(report.getJSONArray("progress")).forEach {appendLine("- **${it.getString("title")}** (${it.getString("status")}): ${it.getString("detail")} [Evidence:${ids(it)}]")}
        appendLine("\n## Risks and blockers\n");DevelopmentScoring.rows(report.getJSONArray("risks")).forEach {appendLine("- ${it.getString("description")} ${it.getString("mitigation")} [Evidence:${ids(it)}]")}
        appendLine("\n## Next actions\n");DevelopmentScoring.rows(report.getJSONArray("nextActions")).forEach {appendLine("- ${it.getString("action")}: ${it.getString("rationale")} [Evidence:${ids(it)}]")}
        appendLine("\n## Outputs\n");DevelopmentScoring.rows(report.getJSONArray("deliverables")).forEach {appendLine("- ${it.getString("title")} (${it.getString("status")}) [Evidence:${ids(it)}]")}
        appendLine("\n## Missing information\n");val missing=report.getJSONArray("missingInformation");for(i in 0 until missing.length())appendLine("- ${missing.getString(i)}")
    }
}
