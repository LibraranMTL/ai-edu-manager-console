package com.qxmatrix.edumanager.standalone

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class DevelopmentScoringGoldenTest {
    @Test fun targetProgressCountsEvidenceRatherThanPlans() {
        val records=listOf(JSONObject("{table:'ani',pointId:1,kind:'plan',goal:'goal',action:'action',due:'2026-12-10',at:'2026-12-01'}"))
        val metrics=DevelopmentScoring.navigation(records,null,"2026-12-09")
        val target=JSONObject("{items:[{table:'ani',pointId:1,due:'2026-12-08'},{table:'fei',pointId:1,due:'2026-12-10'}]}")
        val progress=DevelopmentScoring.targetProgress(target,metrics,"2026-12-09")
        assertEquals(0,progress.getInt("done"));assertEquals(1,progress.getInt("expected"));assertEquals(-50.0,progress.getDouble("deviation"),0.0)
        assertTrue(DevelopmentScoring.targetProgress(null,metrics,"2026-12-09").isNull("actual"))
    }
    private fun compare(expected:Any?,actual:Any?,path:String="root") {
        when {
            expected is JSONObject -> {assertTrue(path,actual is JSONObject);actual as JSONObject;assertEquals(path,expected.keySet(),actual.keySet());expected.keys().forEach { compare(expected.get(it),actual.get(it),"$path.$it") }}
            expected is JSONArray -> {assertTrue(path,actual is JSONArray);actual as JSONArray;assertEquals(path,expected.length(),actual.length());for(i in 0 until expected.length())compare(expected.get(i),actual.get(i),"$path[$i]")}
            expected is Number -> {assertTrue(path,actual is Number);assertEquals(path,expected.toDouble(),(actual as Number).toDouble(),1e-10)}
            else -> assertEquals(path,expected,actual)
        }
    }
    @Test fun windowsAndAndroidScoresMatch() {
        val fixture=JSONObject(javaClass.classLoader!!.getResourceAsStream("development-golden.json")!!.bufferedReader().readText())
        DevelopmentScoring.rows(fixture.getJSONArray("scores")).forEachIndexed { index,row ->
            compare(row.getJSONObject("expected"),DevelopmentScoring.scoreDimension(row.getJSONObject("definition"),DevelopmentScoring.rows(row.getJSONArray("observations")),DevelopmentScoring.millis(row.getString("now"))!!),"score[$index]")
        }
        DevelopmentScoring.rows(fixture.getJSONArray("navigation")).forEachIndexed { index,row ->
            compare(row.getJSONObject("expected"),DevelopmentScoring.navigation(DevelopmentScoring.rows(row.getJSONArray("records")),row.optJSONObject("project"),row.getString("asOf")),"navigation[$index]")
        }
    }
    @Test fun partialObjectivesAndUnknownAgeRemainUnknown(){
        assertNull(DevelopmentScoring.objectiveTotal(listOf(JSONObject("{id:'a'}"),JSONObject("{id:'b'}")),listOf(JSONObject("{dimensionId:'a',level:4}"))))
        assertNull(DevelopmentScoring.ageMonths("",System.currentTimeMillis()))
        assertEquals("unknown",DevelopmentScoring.classify(null,JSONObject("{low:3,high:5}")))
    }
}
