package com.qxmatrix.edumanager.standalone

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.pow

/** Pure implementation of development-scoring-v1 and scheme6-trial-v1. */
object DevelopmentScoring {
    const val DAY = 86400000L
    fun rows(array: JSONArray?): List<JSONObject> = if(array==null) emptyList() else (0 until array.length()).mapNotNull { array.optJSONObject(it) }
    fun millis(value: String): Long? = runCatching { Instant.parse(value).toEpochMilli() }.getOrNull()
        ?: runCatching { LocalDate.parse(value).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull()
    fun iso(value: Long): String = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC).format(Instant.ofEpochMilli(value))
    fun ageMonths(birth: String, at: Long): Int? = runCatching {
        val b=LocalDate.parse(birth);val d=Instant.ofEpochMilli(at).atOffset(ZoneOffset.UTC).toLocalDate()
        if(d<b)null else (d.year-b.year)*12+d.monthValue-b.monthValue-if(d.dayOfMonth<b.dayOfMonth)1 else 0
    }.getOrNull()
    fun expected(bands: JSONArray?, months: Int?): JSONObject? = months?.let { age -> rows(bands).firstOrNull { age>=it.optInt("minMonths")&&age<it.optInt("maxMonths") } }
    fun classify(value: Int?, band: JSONObject?): String = if(value==null||band==null)"unknown" else if(value<band.optInt("low"))"below" else if(value>band.optInt("high"))"above" else "within"
    fun scoreDimension(definition: JSONObject, observations: List<JSONObject>, now: Long): JSONObject {
        val valid=observations.filter { o -> val level=o.opt("level")
            o.optString("dimensionId")==definition.optString("id")&&!o.optBoolean("revoked")&&o.optString("rubricVersion").isNotEmpty()&&level is Number&&level.toDouble()==level.toInt().toDouble()&&level.toInt() in 0..definition.optInt("maxLevel") }
        val dated=valid.filter { o -> millis(o.optString("observedAt"))?.let { it<=now&&it>=now-90*DAY }==true }
        val groups=linkedMapOf<String,JSONObject>()
        dated.forEach { o -> val key=o.optString("sourceGroupId");val previous=groups[key]
            if(previous==null||millis(o.getString("observedAt"))!!>millis(previous.getString("observedAt"))!!)groups[key]=o }
        val selected=groups.values.toList()
        fun weight(o:JSONObject)=(if(o.optString("confidence")=="high")1.0 else .6)*(if(o.optString("assistance")=="independent")1.0 else .6)*2.0.pow(-(now-millis(o.getString("observedAt"))!!)/(30.0*DAY))
        val total=selected.sumOf(::weight);var accumulated=0.0;var level:Int?=null
        for(row in selected.sortedBy { it.getInt("level") }){accumulated+=weight(row);if(accumulated>=total/2){level=row.getInt("level");break}}
        val times=selected.map { millis(it.getString("observedAt"))!! }
        val conflicts=selected.filter { a -> selected.any { b -> a.optString("id")!=b.optString("id")&&abs(millis(a.getString("observedAt"))!!-millis(b.getString("observedAt"))!!)<=7*DAY&&abs(a.getInt("level")-b.getInt("level"))>=3 } }.map { it.optString("id") }
        return JSONObject().put("dimensionId",definition.getString("id")).put("level",level?:JSONObject.NULL)
            .put("confidence",if(selected.size>=2&&conflicts.isEmpty())"medium" else "low")
            .put("coverage",JSONObject().put("materials",valid.size).put("groups",groups.size).put("spanDays",if(times.isEmpty())0.0 else (times.max()-times.min()).toDouble()/DAY))
            .put("evidenceIds",JSONArray(selected.map { it.optString("id") })).put("conflicts",JSONArray(conflicts))
            .put("validFrom",times.minOrNull()?.let(::iso)?:"").put("validTo",times.maxOrNull()?.let(::iso)?:"")
    }
    fun objectiveTotal(definitions: List<JSONObject>, scores: List<JSONObject>): Int? {
        val values=definitions.map { definition -> scores.find { it.optString("dimensionId")==definition.optString("id") }?.opt("level") }
        return if(values.isNotEmpty()&&values.all { it is Number&&it.toDouble()==it.toInt().toDouble() }) values.sumOf { (it as Number).toInt() } else null
    }
    fun publishable(score:JSONObject,observations:List<JSONObject>,studentId:String):Boolean {
        if(score.isNull("level")||score.optString("confidence")=="low"||score.optJSONArray("conflicts")?.length()!=0)return false
        val ids=score.optJSONArray("evidenceIds")?:return false
        val selected=(0 until ids.length()).mapNotNull { index -> observations.find { it.optString("id")==ids.optString(index) } }
        return selected.size>=2&&selected.all { it.optString("studentId")==studentId&&it.optString("excerpt").isNotBlank()&&it.optString("sourceGroupId").isNotBlank()&&millis(it.optString("observedAt"))!=null }&&
            selected.map { it.optString("sourceUri") }.filter { it.isNotBlank() }.distinct().size>=2&&selected.map { it.optString("sourceGroupId") }.distinct().size>=2&&
            (millis(score.optString("validTo"))!!-millis(score.optString("validFrom"))!!)>=7*DAY
    }
    fun navigation(records:List<JSONObject>,project:JSONObject?,asOf:String,requireReview:Boolean=true):JSONObject {
        val metrics=JSONObject()
        for((key,count) in listOf("ani" to 6,"fei" to 4)){
            val points=(0 until 12*count).map { index ->
                val refs=records.filter { r -> val dateCheck=(!requireReview||r.optString("kind")!="evidence"||r.optString("reviewStatus")=="approved"||r.optString("effectiveDate").isNotBlank())
                    r.optString("table")==key&&r.optInt("pointId")==index+1&&(!dateCheck||(r.optString("effectiveDate").ifBlank { r.optString("at").take(10) })<=asOf.take(10))&&!r.optBoolean("revoked") }
                val candidates=refs.filter { it.optString("kind")=="evidence"&&it.optString("sourceUri").isNotBlank()&&it.optString("reviewStatus") !in setOf("rejected","revoked") }
                val evidence=candidates.filter { !requireReview||it.optString("reviewStatus")=="approved" };val pending=candidates.filter { requireReview&&it.optString("reviewStatus")!="approved" }
                val plans=refs.filter { it.optString("kind")=="plan"&&listOf("goal","action","due").all { key -> it.optString(key).isNotBlank() } }
                JSONObject().put("id",index+1).put("stage",index/count).put("column",index%count).put("evidence",JSONArray(evidence)).put("pending",JSONArray(pending)).put("plans",JSONArray(plans))
                    .put("status",if(evidence.isNotEmpty()){if(plans.isNotEmpty())"both" else "evidence"}else if(plans.isNotEmpty())"plan" else if(pending.isNotEmpty())"pending" else "missing")
            }
            val facts=points.count { it.getJSONArray("evidence").length()>0 };val plans=points.count { it.getJSONArray("plans").length()>0 };val hits=points.count { it.optString("status") in setOf("both","plan","evidence") }
            metrics.put(key,JSONObject().put("points",JSONArray(points)).put("facts",facts).put("plans",plans).put("hits",hits).put("total",points.size).put("score",100.0*hits/points.size))
        }
        var pmi:JSONObject?=null
        if(project!=null){
            fun accepted(p:JSONObject?)=p!=null&&p.optBoolean("verified")&&p.optString("at").isNotBlank()&&p.optString("effectiveDate").ifBlank { p.optString("at").take(10) }<=asOf.take(10)&&(!requireReview||p.optString("reviewStatus")=="approved")
            val levels=project.optJSONArray("levels");var level=0
            if(levels!=null)for(i in 0 until levels.length()){if(!accepted(levels.optJSONObject(i)))break;level++};level=level.coerceAtMost(13)
            val core=listOf("name","baseline","qcd").count { accepted(project.optJSONObject("fields")?.optJSONObject(it)) }
            val groups=(4..15).count { accepted(project.optJSONObject("groups")?.optJSONObject(it.toString())) }
            pmi=JSONObject().put("level",level).put("coreCount",core).put("groupCount",groups).put("score",(8040*(2.0.pow(level)-1)/8191+200*core+1360.0*groups/12)/100)
        }
        return metrics.put("pmi",pmi?:JSONObject.NULL).put("lsi",if(pmi==null)JSONObject.NULL else (metrics.getJSONObject("ani").getDouble("score")+metrics.getJSONObject("fei").getDouble("score")+pmi.getDouble("score"))/3)
    }
    fun targetProgress(target:JSONObject?,metrics:JSONObject,asOf:String):JSONObject {
        val items=rows(target?.optJSONArray("items"));val gaps=items.filter { point -> metrics.optJSONObject(point.optString("table"))?.optJSONArray("points")?.optJSONObject(point.optInt("pointId")-1)?.optJSONArray("evidence")?.length()?.let { it>0 }!=true }
        val done=items.size-gaps.size;val expected=items.count { it.optString("due")<=asOf }
        return JSONObject().put("total",items.size).put("done",done).put("expected",expected).put("gaps",JSONArray(gaps)).put("overdue",gaps.count { it.optString("due")<asOf })
            .put("actual",if(items.isEmpty())JSONObject.NULL else 100.0*done/items.size).put("planned",if(items.isEmpty())JSONObject.NULL else 100.0*expected/items.size).put("deviation",if(items.isEmpty())JSONObject.NULL else 100.0*(done-expected)/items.size)
    }

}
