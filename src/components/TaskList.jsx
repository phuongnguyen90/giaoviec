import { useRef, useState } from 'react'
import { useApp } from '../lib/store'
import { Progress } from './ui'
import { displayName, effDeadline, fmtDateTime, progress, relativeDeadline, roleName, shortName } from '../lib/utils'

const PAGE = 30

// Danh sách việc dạng hàng gọn, chia nhóm theo trạng thái, tải dần
export function TaskGroups({ groups, mode, onOpen }) {
  return groups.filter((g) => g.items.length).map((g) => (
    <TaskGroup key={g.key} group={g} mode={mode} onOpen={onOpen} />
  ))
}

function TaskGroup({ group, mode, onOpen }) {
  const [n, setN] = useState(group.collapsed ? 0 : PAGE)
  const shown = group.items.slice(0, n)
  return (
    <div className="tlist">
      <div className={`tgroup-h g-${group.key}`}>
        <span>{group.label}</span>
        <span className="count" style={{ background: 'rgba(255,255,255,.6)', color: 'inherit' }}>{group.items.length}</span>
        <span className="spacer" />
        {group.collapsed && (
          <button className="link small" style={{ color: 'inherit' }} onClick={() => setN(n ? 0 : PAGE)}>{n ? 'Thu gọn' : 'Hiện'}</button>
        )}
      </div>
      {shown.map(({ t, st }) => <TaskRow key={t.id} t={t} st={st} mode={mode} onOpen={onOpen} />)}
      {n > 0 && group.items.length > n && (
        <div className="load-more"><button className="btn btn-sm" onClick={() => setN(n + PAGE)}>Xem thêm {Math.min(PAGE, group.items.length - n)} / còn {group.items.length - n}</button></div>
      )}
    </div>
  )
}

function TaskRow({ t, st, mode, onOpen }) {
  const { me, byId, extensions, setDone, uploadEvidence } = useApp()
  const fileRef = useRef()
  const [busy, setBusy] = useState(false)
  const pr = progress(t)
  const mine = t.task_assignees.find((a) => a.user_id === me.id)
  const finished = st === 'done' || st === 'late_done'
  const due = mode === 'mine' && mine ? effDeadline(t, mine) : t.deadline
  const rel = relativeDeadline(due)
  const extReq = mode === 'board' && (t.created_by === me.id || me.is_admin)
    ? extensions.filter((x) => x.task_id === t.id && x.status === 'pending').length : 0

  const stop = (e) => e.stopPropagation()
  const tick = async (e) => {
    stop(e)
    setBusy(true); await setDone(t.id, !mine.done_at); setBusy(false)
  }
  const pick = async (e) => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setBusy(true); await uploadEvidence(t.id, files); setBusy(false)
  }

  const pendingNames = mode === 'board'
    ? t.task_assignees.filter((a) => !a.done_at).slice(0, 3).map((a) => shortName(byId[a.user_id])).join(', ')
    : ''

  return (
    <div className={`trow s-${st}`} onClick={() => onOpen(t.id)} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(t.id)}>
      <div className="trow-bar" />
      <div className="trow-main">
        <div className="trow-title" title={t.title}>{t.title}</div>
        <div className="trow-meta">
          <span>{roleName(t.assigned_as)}<span className="tm-hide"> · {shortName(byId[t.created_by])}</span></span>
          {mode === 'mine' && mine?.is_lead && <span className="lead-tag">★ Phụ trách chính</span>}
          {mode !== 'mine' && t.task_assignees.some((a) => a.is_lead) && <span className="tm-hide">★ {t.task_assignees.filter((a) => a.is_lead).map((a) => shortName(byId[a.user_id])).join(', ')}</span>}
          {t.requires_evidence && <span className="tag">Minh chứng</span>}
          {t.requires_approval && <span className="tag tag-review">Cần duyệt</span>}
          {t.task_files?.length > 0 && <span className="tag" title="Có ảnh/tệp đính kèm">🖼 {t.task_files.length}</span>}
          {mode === 'mine' && mine?.extended_deadline && <span className="tag tag-role">Đã gia hạn</span>}
          {extReq > 0 && <span className="tag tag-role blink">{extReq} xin gia hạn</span>}
          {mode === 'board' && pendingNames && <span className="tm-hide">Chưa xong: {pendingNames}{pr.total - pr.done > 3 ? ` +${pr.total - pr.done - 3}` : ''}</span>}
          {mode === 'mine' && mine?.done_at && <span>Xong {fmtDateTime(mine.done_at)}</span>}
        </div>
      </div>
      <div className="trow-due">
        <span>{fmtDateTime(due)}</span>
        {!finished && <span className={`due-rel ${st === 'overdue' ? 'red blink' : st === 'soon' ? 'amber' : ''}`}>{rel}</span>}
      </div>
      <div className="trow-prog"><Progress done={pr.done} total={pr.total} /></div>
      <div className="trow-act" onClick={stop}>
        {mode === 'mine' && mine && (
          <>
            <input ref={fileRef} type="file" multiple hidden onChange={pick} />
            {t.requires_evidence && !mine.done_at ? (
              <button className="up-btn" disabled={busy} onClick={() => fileRef.current.click()} title="Tải minh chứng để hoàn thành">
                {busy ? '…' : 'Nộp MC'}
              </button>
            ) : (
              <button className={`tick ${mine.done_at ? 'on' : ''} ${t.requires_approval && mine.done_at && mine.review_status !== 'approved' ? 'tick-wait' : ''}`} disabled={busy || (t.requires_approval && mine.review_status === 'approved')} onClick={tick}
                title={mine.done_at ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}>✓</button>
            )}
          </>
        )}
        {mode === 'board' && <span className="progress-txt nowrap">{pr.done}/{pr.total}</span>}
      </div>
    </div>
  )
}

export function displayCreator(t, byId) {
  return displayName(byId[t.created_by])
}
