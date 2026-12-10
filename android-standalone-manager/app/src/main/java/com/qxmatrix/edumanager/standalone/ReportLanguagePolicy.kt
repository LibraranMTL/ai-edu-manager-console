package com.qxmatrix.edumanager.standalone

object ReportLanguagePolicy {
    fun locale(student:StudentRecord)=when(student.toJson().optString("reportLocale","zh-CN")){"en","en-US","en-GB"->"en";else->"zh-CN"}
    fun instruction(student:StudentRecord)=if(locale(student)=="en")"Write all newly generated report/research headings, prose and recommendations in English. Preserve original names, quotations, URLs, evidence IDs, code and schema enum values. Missing evidence must remain unknown; never invent it." else "新报告和研究正文使用简体中文；保留原始姓名、引文、网址、证据ID及枚举值。缺少证据保持未知，禁止编造。"
    val headings=mapOf("整体画像" to "Learning profile","历史变化" to "Learning changes","阶段总结" to "Stage summary","每周行动建议" to "Weekly action plan",
        "一句话画像" to "Profile at a glance","学习优势" to "Learning strengths","当前短板" to "Areas to develop","兴趣与动力" to "Interests and motivation","学习习惯与执行力" to "Study habits and follow-through","适合的学习方式" to "Suitable learning approaches","家长沟通注意点" to "Communication with parents","依据来源" to "Evidence sources",
        "最近 7 天变化" to "Changes over the past 7 days","最近 30 天变化" to "Changes over the past 30 days","能力变化" to "Changes in skills","习惯变化" to "Changes in habits","问题变化" to "Changes in challenges","目标变化" to "Changes in goals",
        "本阶段核心进展" to "Key progress this stage","主要问题" to "Main challenges","关键证据" to "Key evidence","下一阶段目标" to "Goals for the next stage","建议行动" to "Suggested actions",
        "每周重点" to "Weekly priorities","每日固定动作" to "Daily routines","阶段性里程碑" to "Stage milestones","给学生" to "For students","给家长" to "For parents","给老师" to "For teachers","本周不建议做的事" to "Avoid this week","观察点" to "Observation points")
    fun definition(student:StudentRecord,value:LearningReportDefinition)=if(locale(student)!="en")value else value.copy(target="Students / parents / teachers",title=headings[value.title]?:value.title,fileName=value.id+".md",summaryHeading=headings[value.summaryHeading]?:value.summaryHeading,sections=value.sections.map { headings[it]?:it })
}
