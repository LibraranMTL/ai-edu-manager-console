import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React from 'react';
export type Audience = {type:string;studentIds:string[];grade:string};
export const currentAudience = (id:string):Audience => ({type:'students',studentIds:id?[id]:[],grade:''});
export function PublicationAudience({value,onChange,students}:{value:Audience;onChange:(value:Audience)=>void;students:Array<{id:string;name:string;grade?:string}>}) {
  useHostUiLocale();
  return <fieldset className="publication-audience"><legend>{hs("谁可以使用", false, false)}</legend><label>{hs("学生范围", false, false)}<select value={value.type} onChange={e=>onChange({...value,type:e.target.value})}><option value="students">{hs("指定学生", false, false)}</option><option value="grade">{hs("指定年级", false, false)}</option><option value="all">{hs("全部本机学生", false, false)}</option></select></label>
    {value.type==='grade'?<label>{hs("年级", false, false)}<select value={value.grade} onChange={e=>onChange({...value,grade:e.target.value})}><option value="">{hs("请选择", false, false)}</option>{[...new Set(students.map(s=>s.grade).filter(Boolean))].map(g=><option key={g}>{g}</option>)}</select></label>:null}
    {value.type==='students'?<div className="publication-students">{students.map(s=><label key={s.id}><input type="checkbox" checked={value.studentIds.includes(s.id)} onChange={e=>onChange({...value,studentIds:e.target.checked?[...value.studentIds,s.id]:value.studentIds.filter(id=>id!==s.id)})}/>{s.name}<small>{s.grade||ht("未设置年级")}</small></label>)}</div>:null}
    <small>{hs("发布后，已配对学生刷新即可看到。开始使用时才建立个人学习记录。", false, false)}</small>
  </fieldset>;
}
