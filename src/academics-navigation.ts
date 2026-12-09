export type AcademicArea='learning'|'development'|'career'|'guidance';
type Tab={id:string;label:string;section:string;view?:string};
export const academicTabs:Record<AcademicArea,Tab[]>={
 learning:[{id:'learning-reports',label:'学情报告',section:'reports'},{id:'learning-materials',label:'学情档案',section:'archive'},{id:'knowledge-mastery',label:'知识点掌握',section:'knowledge-mastery'},{id:'learning-cards',label:'学习卡片',section:'learning-cards'},{id:'learning-state',label:'学习状态',section:'reports'},{id:'learning-companion',label:'学习导师',section:'learning-companion'}],
 development:[{id:'development-overview',label:'发展概览',section:'development'},{id:'development-records',label:'成长记录',section:'development'},{id:'development-report',label:'阶段报告',section:'development'}],
 career:[{id:'career-overview',label:'导航概览',section:'career-navigation'},{id:'career-ani',label:'学业导航表',section:'career-navigation'},{id:'career-fei',label:'未来就业表',section:'career-navigation'},{id:'career-pmi',label:'项目规划表',section:'career-navigation'},{id:'career-report',label:'诊断报告',section:'career-navigation'}],
 guidance:['规划总览','升学路径','择校建议','专业探索','职业岗位'].map((label,i)=>({id:'guidance-'+['overview','pathways','schools','majors','careers'][i],label,section:'guidance',view:['overview','pathways','schools','majors','careers'][i]})),
};
export function academicAreaForSection(section:string):AcademicArea{return section==='guidance'?'guidance':section==='development'?'development':section==='career-navigation'?'career':'learning';}
export function readAcademicLocation(student?:{id:string;grade?:string}|null){try{const v=JSON.parse(localStorage.getItem('academic-location:'+student?.id)||'null');if(v&&academicTabs[v.area as AcademicArea]?.some(t=>t.id===v.tab&&t.section===v.section))return v as {area:AcademicArea;tab:string;section:string};}catch{}const area:AcademicArea=/幼儿|学前|[大中小]班/.test(student?.grade||'')?'development':'learning';const t=academicTabs[area][0];return {area,tab:t.id,section:t.section};}
export function saveAcademicLocation(id:string|undefined,value:{area:AcademicArea;tab:string;section:string}){if(!id)return;try{localStorage.setItem('academic-location:'+id,JSON.stringify(value));}catch{}}
