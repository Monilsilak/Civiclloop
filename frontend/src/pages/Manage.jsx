import { useState } from 'react';
import { ComplaintRow, Pager, label } from '../components/complaints';
import { Button, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';

const TABS = [
  ['To review', { status: 'REPORTED' }], ['Under review', { status: 'UNDER_REVIEW' }],
  ['Ready to assign', { status: 'APPROVED' }], ['Evidence to check', { status: 'RESOLUTION_SUBMITTED' }],
  ['Verification', { status: 'COMMUNITY_VERIFICATION' }], [label('REOPENED'), { status: 'REOPENED' }],
  [label('ESCALATED'), { status: 'ESCALATED' }], ['Overdue', { overdue: 'true' }], ['All', {}],
];

export default function Manage() {
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(1);
  const { data, meta, error, reload } = useApi('/manage/queue', { ...TABS[tab][1], page });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Complaint queue</h1>
      <div className="flex flex-wrap gap-2">
        {TABS.map(([name], i) => (
          <Button key={name} variant={i === tab ? 'primary' : 'secondary'} aria-pressed={i === tab} onClick={() => { setTab(i); setPage(1); }}>{name}</Button>
        ))}
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton /> : data.length === 0 ? (
        <EmptyState title="Queue is clear">No complaints match “{TABS[tab][0]}” right now.</EmptyState>
      ) : (
        <div className="space-y-3">{data.map((c) => <ComplaintRow key={c.id} c={c} />)}</div>
      )}
      <Pager meta={meta} onChange={setPage} />
    </div>
  );
}
