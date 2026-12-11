import React, { useEffect, useState } from 'react';
import type { AgentControlApi } from './AgentControlCenter';
import { ht, hf, hostProviderDisplayName, useHostUiLocale } from './host-ui-locale';

export type AiRouting = { mode: 'follow_center' } | { mode: 'fixed'; providerId: string };
type Provider = { id: string; label: string; profiles: { id: string; label: string }[] };
export function AiTaskRoutingSelector({ value, onChange, api, disabled = false }: {
  value?: AiRouting; onChange: (value: AiRouting) => void; api: AgentControlApi; disabled?: boolean;
}) {
  useHostUiLocale();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [error, setError] = useState('');
  const [migrationWaiting, setMigrationWaiting] = useState(false);
  useEffect(() => {
    let active = true;
    if (api.agentControlAction) void api.agentControlAction('routingOptions', {}).then(raw => {
      const result = JSON.parse(raw);
      if (!result.ok) throw Error(result.message);
      if (active) { setProviders(result.data.providers); setMigrationWaiting(result.data.migration?.status === 'waiting'); }
    }).catch(() => { if (active) setError('执行器列表暂不可用，请稍后重试。'); });
    return () => { active = false; };
  }, [api.agentControlAction]);
  const fixed = value?.mode === 'fixed' ? value.providerId : '';
  const selected = providers.find(provider => provider.id === fixed);
  return <div className="ai-task-routing-selector">
    <label>{ht('任务执行方式')}<select value={fixed || 'follow_center'} disabled={disabled} onChange={event => onChange(event.target.value === 'follow_center' ? { mode: 'follow_center' } : { mode: 'fixed', providerId: event.target.value })}>
      <option value="follow_center">{ht('自动跟随调度中心')}</option>
      {fixed && !selected && <option value={fixed}>{hf('固定执行器：{0}', [fixed])}</option>}
      {providers.map(provider => <option key={provider.id} value={provider.id}>{hf('固定执行器：{0}', [hostProviderDisplayName(provider)])}</option>)}
    </select></label>
    <small className="inline-hint">{fixed ? ht('固定执行器覆盖调度顺序；不支持的任务或不可用时等待处理。') : ht('按调度中心优先顺序，选择已授权且通过对应任务合同的 AI。')}</small>
    {selected && <small className="inline-hint">{hf('支持任务：{0}', [selected.profiles.map(profile => ht(profile.label)).join(' / ')])}</small>}
    {migrationWaiting && <small role="status">{ht("历史路由迁移尚未完成，相关 AI 任务暂停派发。")}</small>}
    {error && <small role="status">{ht(error)}</small>}
  </div>;
}
