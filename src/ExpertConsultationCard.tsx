import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React from 'react';
import { ArrowRight, BriefcaseBusiness } from 'lucide-react';
import './learning-workbench.css';

export type ExpertConsultationSource = 'windows_home' | 'windows_report' | 'windows_career_navigation';

export function ExpertConsultationCard({ sourcePage, onAuthorize, className = '' }: {
  sourcePage: ExpertConsultationSource;
  onAuthorize: () => void;
  className?: string;
}) {
  useHostUiLocale();
  return <section className={`panel workbench-expert expert-consultation-card ${className}`.trim()} data-expert-source={sourcePage}>
    <BriefcaseBusiness size={24} aria-hidden="true" />
    <div>
      <span className="eyebrow">{hs("真人专家", false, false)}</span>
      <h2>{hs("请求真人专家解读咨询", false, false)}</h2>
      <p>{hs("先核对准备上传的学情范围。点击本身不会上传、创建咨询单或改变授权。", false, false)}</p>
      <button className="primary" type="button" onClick={onAuthorize} aria-label={ht("授权上传学情资料，进入范围预览")}>
        {hs("授权上传学情资料", false, false)}<ArrowRight size={18} aria-hidden="true" />
      </button>
    </div>
  </section>;
}
