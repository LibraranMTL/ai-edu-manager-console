import {ht,hf,useUiLocale,LanguageControl} from './secondary-ui-locale';
import { type MouseEvent, useEffect, useRef } from 'react';
import { MarkdownView } from './MarkdownView';

type Growth = {
  updatedAt?: string;
  summary?: { evidenceCount?: number; confirmedCount?: number; watchingCount?: number; abilityCount?: number; projectCount?: number };
  abilities?: { name: string; maturityLabel: string; trendLabel: string; evidenceCount: number; projectNames?: string[] }[];
  projects?: { projectName: string; reviewStatusLabel: string; confirmedEvidenceCount: number; abilityNames?: string[] }[];
  recentEvidence?: { evidenceId: string; title: string; statusLabel: string; ability: string; projectName?: string; updatedAt?: string }[];
};

type PlanningCandidate = { id?: string; name?: string; title?: string; [field: string]: unknown };
type PlanningCurrent = {
  version?: number; verifiedAt?: string; createdAt?: string; sources?: { title?: string; url?: string }[];
  candidates?: PlanningCandidate[]; sections?: Record<string, Record<string, unknown>>;
  [field: string]: unknown;
};

export type TeacherDocument = {
  title: string;
  student: string;
  message?: string;
  meta?: string;
  markdown?: string;
  imageBase64?: string;
};

const guidanceFields: Record<string, string> = {
  findings: '规划发现', nearTermActions: '近期行动', conditions: '适用条件', limitations: '局限',
  alternatives: '备选方案', notice: '说明', studentBasis: '学生依据', routeOptions: '建议路径',
  milestones: '里程碑', facts: '已核实事实', inferences: '分析判断', missing: '待补充信息',
  actions: '建议行动', sourceUrls: '来源', majorOptions: '专业方向', trialCourses: '体验课程',
  roleOptions: '职业方向', practiceTasks: '实践任务',
};

const topicFields: Record<string, string> = {
  category: '类别', realWorldProblem: '真实问题', fitReason: '推荐理由', path: '实施路径',
  expectedOutcomes: '预期成果', durationWeeks: '预计周数', difficulty: '难度', feasibility: '可行性', verifyItems: '待核验事项',
};

const competitionFields: Record<string, string> = {
  category: '类别', scope: '范围', organizer: '主办方', eligibility: '参赛资格', deadline: '截止时间',
  season: '赛季', fees: '费用', status: '状态', matchReasons: '匹配理由', preparation: '准备事项',
  risks: '注意事项', missing: '待核验信息', officialUrl: '官方网站', sourceUrls: '参考来源',
};

function displayDate(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(date);
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function webLink(value: string, label?: string) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    return '[' + (label || url.hostname).replace(/[\[\]\r\n]/g, '') + '](' + url.href.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')';
  } catch { return ''; }
}

function fieldMarkdown(value: unknown, urls: boolean) {
  const format = (item: unknown) => urls ? webLink(text(item)) : text(item);
  return Array.isArray(value) ? value.map(format).filter(Boolean).map(item => '- ' + item).join('\n') : format(value);
}

function sectionsMarkdown(data: Record<string, unknown>, fields: Record<string, string>, level = 2) {
  return Object.entries(fields).map(([key, label]) => {
    const content = fieldMarkdown(data[key], key === 'officialUrl' || key === 'sourceUrls');
    return content ? '#'.repeat(level) + ' ' + label + '\n\n' + content : '';
  }).filter(Boolean).join('\n\n');
}

export function renderPlanning(kind: 'guidance' | 'topics' | 'competitions', data: {
  current?: PlanningCurrent | null; needsRefresh?: boolean; configurationWarning?: string;
}) {
  const current = data.current;
  if (!current) return { message: '主机尚未生成此类内容。', meta: '' };
  const date = displayDate(current.verifiedAt || current.createdAt);
  const meta = [current.version ? '第 ' + current.version + ' 版' : '', date ? '更新于 ' + date : ''].filter(Boolean).join(' · ');
  const warning = [data.needsRefresh ? ht('学生资料已有变化，阅读时请核对最新依据。') : '', data.configurationWarning].filter(Boolean);
  const blocks = warning.map(item => '> ' + item);
  if (kind === 'guidance') {
    blocks.push(sectionsMarkdown(current, guidanceFields));
    for (const [key, name] of Object.entries({ pathways: '升学路径', majors: '专业探索', careers: '职业探索' })) {
      const section = current.sections?.[key];
      const rendered = section ? sectionsMarkdown(section, guidanceFields, 3) : '';
      if (rendered) blocks.push('## ' + name + '\n\n' + rendered);
    }
  } else {
    for (const item of current.candidates || []) {
      blocks.push('## ' + (item.title || item.name || '推荐项目') + '\n\n'
        + sectionsMarkdown(item, kind === 'topics' ? topicFields : competitionFields, 3));
    }
  }
  const sources = (current.sources || []).map(source => webLink(source.url || '', source.title)).filter(Boolean);
  if (sources.length) blocks.push('## 参考来源\n\n' + sources.map(source => '- ' + source).join('\n'));
  const markdown = blocks.filter(Boolean).join('\n\n');
  return { meta, markdown, ...(!markdown ? { message: '当前版本暂无可查看的内容。' } : {}) };
}

export function GrowthOverview({ growth }: { growth: Growth }) {
  const summary = growth.summary || {};
  const hasContent = [growth.abilities, growth.projects, growth.recentEvidence].some(items => items?.length);
  const totals = [
    ['成长证据', summary.evidenceCount], ['已确认', summary.confirmedCount], ['观察中', summary.watchingCount],
    ['能力项', summary.abilityCount], ['关联项目', summary.projectCount],
  ] as const;
  return <div className="growth-overview">
    {growth.updatedAt && <p className="meta">{ht("更新于")}{displayDate(growth.updatedAt)}</p>}
    <dl className="growth-metrics">{totals.map(([label, value]) => <div key={ht(label)}><dt>{ht(label)}</dt><dd>{value ?? 0}</dd></div>)}</dl>
    {!hasContent && <p className="meta">{ht("主机还没有可查看的成长记录。")}</p>}
    {Boolean(growth.abilities?.length) && <section><h2>{ht("能力画像")}</h2><ul className="reader-cards">
      {growth.abilities?.map((item, index) => <li key={index}><strong>{item.name}</strong><span>{ht(item.maturityLabel)} · {ht(item.trendLabel)}</span>
        <small>{item.evidenceCount} {ht("条证据")}{item.projectNames?.length ? ' · ' + item.projectNames.join('、') : ''}</small></li>)}
    </ul></section>}
    {Boolean(growth.projects?.length) && <section><h2>{ht("项目贡献")}</h2><ul className="reader-cards">
      {growth.projects?.map((item, index) => <li key={index}><strong>{item.projectName}</strong><span>{ht(item.reviewStatusLabel)} · {item.confirmedEvidenceCount} {ht("条已确认")}</span>
        {Boolean(item.abilityNames?.length) && <small>{item.abilityNames?.join('、')}</small>}</li>)}
    </ul></section>}
    {Boolean(growth.recentEvidence?.length) && <section><h2>{ht("近期成长证据")}</h2><ul className="reader-cards">
      {growth.recentEvidence?.map((item, index) => <li key={item.evidenceId || index}><strong>{item.title}</strong>
        <span>{ht(item.statusLabel)} · {item.ability}</span><small>{[item.projectName, displayDate(item.updatedAt)].filter(Boolean).join(' · ')}</small></li>)}
    </ul></section>}
  </div>;
}

export function TeacherReader({ model, busy, onClose, onMore, onLink }: {
  model: TeacherDocument; busy: boolean; onClose: () => void; onMore?: () => void; onLink: (url: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const current = dialog.current;
    if (!current) return;
    current.showModal();
    return () => { if (current.open) current.close(); };
  }, []);

  function handleLink(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest?.('a');
    if (!link) return;
    event.preventDefault();
    onLink(link.href);
  }

  return <dialog ref={dialog} className="teacher-reader" aria-labelledby="teacher-document-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="reader-heading">
      <div><p className="eyebrow">{model.student}</p><h2 id="teacher-document-title">{model.title}</h2>
        {model.meta && <span className="meta">{model.meta}</span>}</div>
      <button type="button" onClick={onClose} autoFocus aria-label={ht("关闭详情")}>{ht("关闭")}</button>
    </header>
    <div className="reader-scroll" onClick={handleLink}>
      {model.message && <p className="reader-notice" role="status">{model.message}</p>}
      {model.markdown && <MarkdownView content={model.markdown} />}
      {model.imageBase64 && <figure className="weekly-image"><img src={'data:image/png;base64,' + model.imageBase64} alt={model.title} /></figure>}
    </div>
    {onMore && <footer className="reader-footer"><button disabled={busy} onClick={onMore}>{busy ? ht('正在读取…') : ht('继续读取报告')}</button></footer>}
  </dialog>;
}
