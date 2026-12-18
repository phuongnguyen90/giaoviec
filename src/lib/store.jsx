import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase, BUCKET } from './supabase'
import { safeFileName } from './utils'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

export function AppProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = đang tải
  const [me, setMe] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [tasks, setTasks] = useState([])
  const [leaves, setLeaves] = useState([])
  const [minutes, setMinutes] = useState([])
  const [extensions, setExtensions] = useState([])
  const [docUnread, setDocUnread] = useState(0)
  const [confBadge, setConfBadge] = useState(0)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const notify = useCallback((msg, type = 'ok') => {
    const id = Date.now() + Math.random()
    setToast({ msg, type, id })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 3800)
  }, [])

  // Số việc hội thảo cần xử lý: lời mời/phản biện chưa nộp, bài cần sửa/nộp bản cuối, bài chờ Ban tổ chức xử lý
  const loadConfBadge = useCallback(async (uid) => {
    const [r, p] = await Promise.all([
      supabase.rpc('my_reviews'),
      supabase.from('papers').select('author_id, status, conferences(chair_id, secretary_id, created_by)'),
    ])
    const rv = (r.data || []).filter((x) => x.review_status === 'assigned' || x.review_status === 'accepted').length
    const pp = (p.data || []).filter((x) => (x.author_id === uid && ['revision', 'accepted'].includes(x.status))
      || (x.author_id !== uid && ['submitted', 'revised', 'reviewed'].includes(x.status)
          && [x.conferences?.chair_id, x.conferences?.secretary_id, x.conferences?.created_by].includes(uid))).length
    setConfBadge(rv + pp)
  }, [])

  const loadAll = useCallback(async () => {
    if (!session) {
      setMe(null); setProfiles([]); setTasks([]); setLeaves([]); setMinutes([]); setExtensions([])
      return
    }
    setLoading(true)
    const uid = session.user.id
    const { data: mine } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    setMe(mine || { id: uid, email: session.user.email, full_name: '', active: false })
    if (mine?.active || mine?.is_external) loadConfBadge(uid)
    if (mine?.active) {
      const [p, t, l, m, x] = await Promise.all([
        supabase.from('profiles').select('*').order('full_name'),
        supabase.from('tasks').select('*, task_assignees(*), evidences(*), task_files(*), review_feedback(*)').order('created_at', { ascending: false }),
        supabase.from('leave_requests').select('*').order('leave_date', { ascending: false }),
        supabase.from('minutes').select('*').order('meeting_at', { ascending: false }),
        supabase.from('extension_requests').select('*').order('created_at', { ascending: false }),
      ])
      setExtensions(x.data || [])
      supabase.rpc('doc_unread_count').then(({ data }) => setDocUnread(data || 0))
      setLeaves(l.data || [])
      setMinutes(m.data || [])
      if (p.error) notify(p.error.message, 'err')
      if (t.error) notify(t.error.message, 'err')
      setProfiles((p.data || []).filter((x) => !x.is_external))
      setTasks(t.data || [])
    }
    setLoading(false)
  }, [session, notify, loadConfBadge])

  useEffect(() => { loadAll() }, [loadAll])

  // Tự làm mới khi quay lại tab và mỗi 2 phút
  useEffect(() => {
    if (!session) return
    const onFocus = () => document.visibilityState === 'visible' && loadAll()
    document.addEventListener('visibilitychange', onFocus)
    const iv = setInterval(loadAll, 120000)
    return () => { document.removeEventListener('visibilitychange', onFocus); clearInterval(iv) }
  }, [session, loadAll])

  const byId = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, p])), [profiles])
  const activeProfiles = useMemo(() => profiles.filter((p) => p.active && !p.is_service), [profiles])

  // ---- Thao tác ----
  // Gửi email báo cáo cho người giao việc (máy chủ tự kiểm tra điều kiện, chỉ gửi một lần)
  const reportDone = useCallback((taskId) => {
    if (!session?.access_token) return
    fetch('/api/report-done', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ task_id: taskId }),
    }).then((r) => r.json()).then((j) => { if (j?.sent) notify('Đã gửi email báo cáo cho người giao việc') }).catch(() => {})
  }, [session, notify])

  const setDone = useCallback(async (taskId, done) => {
    const { error } = await supabase.from('task_assignees')
      .update({ done_at: done ? new Date().toISOString() : null })
      .eq('task_id', taskId).eq('user_id', session.user.id)
    if (error) return notify(error.message, 'err')
    notify(done ? 'Đã đánh dấu hoàn thành' : 'Đã bỏ đánh dấu hoàn thành')
    if (done) reportDone(taskId)
    loadAll()
  }, [session, loadAll, notify, reportDone])

  const saveNote = useCallback(async (taskId, note) => {
    const { error } = await supabase.from('task_assignees').update({ note })
      .eq('task_id', taskId).eq('user_id', session.user.id)
    if (error) return notify(error.message, 'err')
    notify('Đã lưu ghi chú')
    loadAll()
  }, [session, loadAll, notify])

  const uploadEvidence = useCallback(async (taskId, files) => {
    const uid = session.user.id
    for (const f of files) {
      if (f.size > 20 * 1048576) { notify(`Tệp "${f.name}" vượt quá 20 MB`, 'err'); continue }
      const path = `${taskId}/${uid}/${Date.now()}_${safeFileName(f.name)}`
      const up = await supabase.storage.from(BUCKET).upload(path, f, { upsert: false })
      if (up.error) { notify(up.error.message, 'err'); continue }
      const { error } = await supabase.from('evidences')
        .insert({ task_id: taskId, user_id: uid, path, name: f.name, size: f.size })
      if (error) {
        await supabase.storage.from(BUCKET).remove([path])
        notify(error.message, 'err')
      }
    }
    notify('Đã tải minh chứng — việc được tự động đánh dấu hoàn thành')
    reportDone(taskId)
    loadAll()
  }, [session, loadAll, notify, reportDone])

  const deleteEvidence = useCallback(async (ev) => {
    const { error } = await supabase.from('evidences').delete().eq('id', ev.id)
    if (error) return notify(error.message, 'err')
    await supabase.storage.from(BUCKET).remove([ev.path])
    notify('Đã xóa minh chứng')
    loadAll()
  }, [loadAll, notify])

  const openEvidence = useCallback(async (ev) => {
    if (ev.archived_at) return notify('Tệp đã được chuyển sang bản lưu trữ năm (liên hệ Quản trị)', 'err')
    if (ev.path?.startsWith('demo/')) return window.open('/' + ev.path, '_blank', 'noopener')   // tệp của dữ liệu mẫu
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ev.path, 300, { download: ev.name })
    if (error) return notify(error.message, 'err')
    window.open(data.signedUrl, '_blank', 'noopener')
  }, [notify])

  const deleteTask = useCallback(async (task) => {
    const paths = (task.evidences || []).map((e) => e.path)
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
    const { error } = await supabase.from('tasks').delete().eq('id', task.id)
    if (error) return notify(error.message, 'err')
    notify('Đã xóa việc')
    loadAll()
  }, [loadAll, notify])

  const value = {
    session, me, profiles, activeProfiles, byId, tasks, leaves, minutes, extensions, docUnread, setDocUnread, confBadge, loading, toast,
    reload: loadAll, notify, setDone, saveNote, uploadEvidence, deleteEvidence, openEvidence, deleteTask,
    signOut: () => supabase.auth.signOut(),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
