import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { SmartInboxApi } from './SmartInboxPanel';
type Policy = { automaticRecycle: boolean; expirationCleanup: boolean; technicalRecovery: boolean; retentionDays: number };
type Entry = { id: string; revision: number; name: string; reason: string; stage: string; expiresAt: string; lastError?: string; releasedBytes?: number };
type Preview = { total: number; page: number; policy: Policy; releasedBytes: number; entries: Entry[] };
const reasons: Record<string, string> = { internal_task: '纯系统内部任务', capture_probe: '会话采集测试', empty_content: '确认无正文内容' };
export default function SmartInboxCleanupPanel({ api, studentId }: { api: SmartInboxApi; studentId: string }) {
  useHostUiLocale();
  const [data, setData] = useState<Preview | null>(null), [page, setPage] = useState(1), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const generation = useRef(0), working = useRef(false);
  const call = useCallback(async <T,>(action: string, input: unknown = {}): Promise<T> => {
    if (!api.smartInboxAction) throw Error('请更新Windows主机');
    const result = JSON.parse(await api.smartInboxAction(action, input));
    if (!result.ok) throw Error(result.message || '操作未完成'); return result.data;
  }, [api]);
  const refresh = useCallback(async () => {
    const token = generation.current;
    const result = await call<Preview>('previewCleanup', { studentId, page });
    if (token === generation.current) setData(result);
  }, [call, studentId, page]);
  useEffect(() => { generation.current++; void refresh().catch(e => setError(e.message));
    const off = api.onSmartInboxChanged?.(() => { void refresh().catch(e => setError(e.message)); });
    return () => { generation.current++; off?.(); };
  }, [api, refresh]);
  async function run(action: string, input: unknown) {
    if (working.current) return; working.current = true; setBusy(true); setError('');
    try { await call(action, input); await refresh(); } catch (e) { setError((e as Error).message); }
    finally { working.current = false; setBusy(false); }
  }
  return <section aria-label={ht("自动回收")}>
    <h3>{hs("自动回收", false, false)}</h3><p>{hs("确定无业务内容的系统任务和真实空资料自动退出待办。保留30天后，仅清理管家缓存及内部快照；用户原件、正式报告和证据关联继续保留。", false, false)}</p>
    {error ? <p role="alert">{ht(error)}</p> : null}
    {data ? <>
      <div className="form-grid">{([['automaticRecycle', '确定性自动回收'], ['expirationCleanup', '到期副本清理'], ['technicalRecovery', '技术异常自动恢复']] as const).map(([key, label]) =>
        <label key={key}><input type="checkbox" disabled={busy} checked={data.policy[key]} onChange={e => void run('updateCleanupPolicy', { [key]: e.target.checked })} />{ht(label)}</label>)}</div>
      <p>{hs("共", false, true)}{data.total} {hs("条回收记录，已释放", true, true)}{(data.releasedBytes / 1024 / 1024).toFixed(2)} {hs("MiB。保留期限", true, true)}{data.policy.retentionDays} {hs("天。", true, false)}</p>
      {data.entries.map(entry => <article className="material-source-panel" key={entry.id}><strong>{entry.name}</strong>
        <p>{ht(reasons[entry.reason]) || entry.reason} · {entry.stage === 'purged' ? ht("副本已清理，原件保留") : entry.stage === 'restored' ? ht("已恢复并保留") : ht("可恢复回收")} {hs("· 到期", true, true)}{new Date(entry.expiresAt).toLocaleString()}</p>
        {entry.lastError ? <p>{hs("保留副本等待复核：", false, true)}{ht(entry.lastError)}</p> : null}
        <button disabled={busy || entry.stage === 'restored'} onClick={() => void run('restoreCleanup', { id: entry.id, revision: entry.revision })}>{hs("恢复并保留", false, false)}</button>
      </article>)}
      <div className="actions"><button disabled={busy || page <= 1} onClick={() => setPage(p => p - 1)}>{hs("上一页", false, false)}</button><span>{hs("第", false, true)}{page} {hs("页", true, false)}</span>
        <button disabled={busy || page * 25 >= data.total} onClick={() => setPage(p => p + 1)}>{hs("下一页", false, false)}</button><button disabled={busy} onClick={() => void refresh().catch(e => setError(e.message))}>{hs("刷新回收状态", false, false)}</button></div>
    </> : <p>{hs("正在读取回收状态…", false, false)}</p>}
  </section>;
}
