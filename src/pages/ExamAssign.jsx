import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../lib/store'
import { displayName, normalize, shortName, userRoles } from '../lib/utils'
import { exportXlsx } from '../lib/excel'
import { SESSIONS, autoAssign, busyMap, callNames, fmtD, sessionOrder, weekday } from '../lib/examAssign'
import { Empty } from '../components/ui'
import { parseDispatch, readExamRows } from '../lib/exam'
import { extractDocMeta, extractDocxMeta, extractPdfRows } from '../lib/pdfmeta'

const todayISO = () => new Date().toISOString().slice(0, 10)

export default function ExamAssign() {
  const { me, activeProfiles, byId, leaves, notify, reload } = useApp()
  const canEdit = !!(me.is_academic_affairs || me.is_dean || me.is_admin)
  const [sp, setSp] = useSearchParams()
  const [rounds, setRounds] = useState([])
  const [sessions, setSessions] = useState([])
  const [proc, setProc] = useState({}) // session_id -> [user_id]
  const [busyMsg, setBusyMsg] = useState('')
  const [onlyMine, setOnlyMine] = useState(!canEdit)
  const [editMode, setEditMode] = useState(false)
  const [others, setOthers] = useState([]) // lịch của các đợt khác (môn chung / môn riêng) để chống trùng giám thị
  const rid = sp.get('dot') || rounds[0]?.id
  const round = rounds.find((r) => r.id === rid)

  const loadRounds = async () => {
    const { data } = await supabase.from('exam_rounds').select('*').order('created_at', { ascending: false })
    setRounds(data || [])
  }
  const loadRound = async (id) => {
    if (!id) { setSessions([]); setProc({}); return }
    const { data: ss } = await supabase.from('exam_sessions').select('*').eq('round_id', id)
    const ids = (ss || []).map((s) => s.id)
    const { data: ps } = ids.length ? await supabase.from('exam_proctors').select('*').in('session_id', ids) : { data: [] }
    const m = {}; (ps || []).forEach((p) => { (m[p.session_id] ||= []).push(p.user_id) })
    setSessions(ss || []); setProc(m)
  }
  const loadOthers = async (id) => {
    const from = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    const { data: ss } = await supabase.from('exam_sessions').select('id, round_id, exam_date, session, kind, subject, room').gte('exam_date', from)
    const list = (ss || []).filter((x) => x.round_id !== id)
    const ids = list.map((x) => x.id)
    const { data: ps } = ids.length ? await supabase.from('exam_proctors').select('*').in('session_id', ids) : { data: [] }
    const byS = Object.fromEntries(list.map((x) => [x.id, x]))
    setOthers((ps || []).filter((p) => byS[p.session_id]).map((p) => ({ ...byS[p.session_id], user_id: p.user_id })))
  }
  useEffect(() => { loadRounds() }, [])
  useEffect(() => { loadRound(rid); loadOthers(rid) }, [rid])

  const lecturers = useMemo(() => activeProfiles.filter((p) => !p.is_external), [activeProfiles])
  const pool = useMemo(() => (round?.pool?.length ? round.pool.filter((id) => byId[id]) : lecturers.map((p) => p.id)), [round, lecturers, byId])
  const names = useMemo(() => callNames(lecturers), [lecturers])
  const busyLeave = useMemo(() => busyMap(leaves), [leaves])
  const otherIdx = useMemo(() => { const m = {}; others.forEach((o) => { (m[`${o.user_id}|${o.exam_date}|${o.session}`] ||= []).push(o) }); return m }, [others])
  // bận = nghỉ dạy / dạy bù trùng buổi, hoặc đã coi thi môn chung / môn riêng ở đợt khác cùng buổi
  const busy = useMemo(() => (u, d, ses) => [...busyLeave(u, d, ses), ...(otherIdx[`${u}|${d}|${ses}`] || []).map((o) => `trùng lịch ${o.kind === 'chung' ? 'môn chung' : 'môn riêng'}${o.subject ? ' (' + o.subject + ')' : ''}`)], [busyLeave, otherIdx])
  const conflicts = useMemo(() => sessions.flatMap((s) => (proc[s.id] || []).filter((u) => otherIdx[`${u}|${s.exam_date}|${s.session}`]).map((u) => ({ u, s, o: otherIdx[`${u}|${s.exam_date}|${s.session}`][0] }))), [sessions, proc, otherIdx])
  const sorted = useMemo(() => [...sessions].sort((a, b) => a.exam_date.localeCompare(b.exam_date) || sessionOrder(a.session) - sessionOrder(b.session) || (a.room || '').localeCompare(b.room || '')), [sessions])
  const byDate = useMemo(() => { const g = {}; sorted.forEach((s) => { (g[s.exam_date] ||= []).push(s) }); return Object.entries(g) }, [sorted])
  const stats = useMemo(() => {
    const st = Object.fromEntries(pool.map((id) => [id, { total: 0, 'sáng': 0, 'chiều': 0, 'tối': 0 }]))
    sessions.forEach((s) => (proc[s.id] || []).forEach((u) => { (st[u] ||= { total: 0, 'sáng': 0, 'chiều': 0, 'tối': 0 }).total++; st[u][s.session]++ }))
    return st
  }, [sessions, proc, pool])
  const need = sessions.reduce((n, s) => n + s.need, 0)
  const filled = sessions.reduce((n, s) => n + Math.min(s.need, (proc[s.id] || []).length), 0)

  // ---- thao tác ----
  const newRound = async () => {
    const title = prompt('Tên đợt thi', `Coi thi học kỳ ${new Date().getMonth() < 6 ? 'II' : 'I'} năm học ${new Date().getFullYear()}-${new Date().getFullYear() + 1}`)
    if (!title) return
    const { data, error } = await supabase.from('exam_rounds').insert({ title, place: 'Khoa CNTT' }).select().single()
    if (error) return notify(error.message, 'err')
    await loadRounds(); setSp({ dot: data.id })
    setTimeout(() => { const d = document.querySelector('details.ea-info'); if (d) d.open = true }, 400)
  }
  const updRound = async (f) => {
    setRounds((rs) => rs.map((r) => (r.id === rid ? { ...r, ...f } : r)))
    const { error } = await supabase.from('exam_rounds').update(f).eq('id', rid)
    if (error) notify(error.message, 'err')
  }
  const delRound = async () => {
    if (!confirm(`Xoá đợt "${round.title}" cùng toàn bộ buổi thi? (Các việc "Coi thi" đã gửi vẫn giữ.)`)) return
    await supabase.from('exam_rounds').delete().eq('id', rid)
    setSp({}); loadRounds()
  }
  const addSessions = async (list) => {
    const { error } = await supabase.from('exam_sessions').insert(list.map((x) => ({ ...x, round_id: rid })))
    if (error) return notify(error.message, 'err')
    loadRound(rid)
  }
  const updSession = async (id, f) => {
    setSessions((ss) => ss.map((s) => (s.id === id ? { ...s, ...f } : s)))
    const { error } = await supabase.from('exam_sessions').update(f).eq('id', id)
    if (error) notify(error.message, 'err')
  }
  const delSession = async (id) => {
    await supabase.from('exam_sessions').delete().eq('id', id)
    setSessions((ss) => ss.filter((s) => s.id !== id))
  }
  // Thả file lịch thi → tự tạo đợt (nếu chưa có), thêm phòng thi, lấy sẵn cán bộ trong file, tự phân chỗ còn trống
  const importFile = async (file) => {
    if (/\.(docx?|pdf)$/i.test(file.name)) return importDispatch(file)
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return notify('Chọn file lịch thi (Excel) hoặc phiếu điều động coi thi (Word/PDF)', 'err')
    setBusyMsg('Đang đọc lịch thi…')
    let res
    try { res = await readExamRows(file, lecturers) } catch (e) { setBusyMsg(''); return notify('Không đọc được file: ' + e.message, 'err') }
    const { sessions: rows, info } = res
    if (!rows.length) { setBusyMsg(''); return notify(`Không có môn thi nào cần khoa phân coi thi${info.past ? ` (${info.past} môn đã qua)` : ''}${info.khaothi ? `, ${info.khaothi} môn do Phòng Khảo thí tổ chức` : ''}.`, 'err') }
    let target = round
    if (!target || sessions.length) {
      const t = info.title ? info.title.charAt(0) + info.title.slice(1).toLocaleLowerCase('vi').replace(/kỳ i\b/, 'kỳ I').replace(/kỳ ii\b/, 'kỳ II') : file.name.replace(/\.[^.]+$/, '')
      const { data, error } = await supabase.from('exam_rounds').insert({ title: 'Môn riêng – ' + t, kind: 'rieng', place: 'Khoa CNTT', source_name: file.name,
        ...(info.t_sang ? { t_sang: info.t_sang } : {}), ...(info.t_chieu ? { t_chieu: info.t_chieu } : {}) }).select().single()
      if (error) { setBusyMsg(''); return notify(error.message, 'err') }
      target = data
    }
    const { data: ins, error } = await supabase.from('exam_sessions').insert(rows.map((x) => ({ round_id: target.id, exam_date: x.exam_date, session: x.session, need: x.need,
      subject: x.subject, room: x.room, cls: x.cls, form: x.form, duration: x.duration, students: x.students, unmatched: x.unmatched }))).select()
    if (error) { setBusyMsg(''); return notify(error.message, 'err') }
    const pre = []
    ins.forEach((s0, i) => rows[i].people.forEach((u) => pre.push({ session_id: s0.id, user_id: u })))
    if (pre.length) await supabase.from('exam_proctors').insert(pre)
    // tự phân các chỗ còn trống
    const base = {}; pre.forEach((x) => { (base[x.session_id] ||= []).push(x.user_id) })
    const auto = autoAssign(ins, base, pool, busy)
    const add = []
    ins.forEach((s0) => (auto[s0.id] || []).forEach((u) => { if (!(base[s0.id] || []).includes(u)) add.push({ session_id: s0.id, user_id: u }) }))
    if (add.length) await supabase.from('exam_proctors').insert(add)
    await loadRounds(); setSp({ dot: target.id }); await loadRound(target.id); setBusyMsg('')
    const miss = rows.reduce((n, x) => n + x.unmatched.length, 0)
    notify(`Đã nhập ${rows.length} dòng lịch thi: ${pre.length} lượt lấy từ file, tự phân thêm ${add.length} lượt.` + (info.machine ? ` ${info.machine} môn trắc nghiệm (máy chấm) — không phân.` : '')
      + (info.khaothi ? ` Bỏ ${info.khaothi} môn Phòng Khảo thí tổ chức.` : '') + (info.past ? ` Bỏ ${info.past} môn đã thi.` : '') + (miss ? ` ${miss} tên chưa nhận ra — xem ô có dấu ⚠.` : ''))
  }

  // Phiếu điều động của Phòng Khảo thí (môn chung): lấy phần gửi Khoa CNTT → mỗi buổi một dòng, giữ đúng người được điều động
  const importDispatch = async (file) => {
    setBusyMsg('Đang đọc phiếu điều động…')
    let text = ''
    try {
      if (/\.pdf$/i.test(file.name)) text = (await extractPdfRows(file)).map((r) => r.join('\t')).join('\n')
      else if (/\.docx$/i.test(file.name)) text = (await extractDocxMeta(file)).text || ''
      else { const { data } = await supabase.auth.getSession(); text = (await extractDocMeta(file, data.session?.access_token || '')).text || '' }
    } catch { text = '' }
    const dp = text ? parseDispatch(text, lecturers) : null
    if (!dp) { setBusyMsg(''); return notify('Không nhận ra phiếu điều động cán bộ coi thi trong tệp này.', 'err') }
    if (!dp.slots.length) { setBusyMsg(''); return notify(dp.info.noUnit ? 'Phiếu không có phần gửi Khoa CNTT.' : 'Không có buổi coi thi nào sắp tới trong phiếu.', 'err') }
    const place = dp.slots[0].room || ''
    const { data: r, error } = await supabase.from('exam_rounds').insert({ title: 'Môn chung – ' + (dp.info.title || file.name.replace(/\.[^.]+$/, '')), kind: 'chung', place, source_name: file.name }).select().single()
    if (error) { setBusyMsg(''); return notify(error.message, 'err') }
    const { data: ins, error: e2 } = await supabase.from('exam_sessions').insert(dp.slots.map((x) => ({ round_id: r.id, kind: 'chung', exam_date: x.date, session: x.session || 'sáng',
      need: Math.max(1, x.need || 0, x.people.length + x.unmatched.length), subject: 'Môn chung (Phòng Khảo thí điều động)', room: place, unmatched: x.unmatched }))).select()
    if (e2) { setBusyMsg(''); return notify(e2.message, 'err') }
    const pre = []; ins.forEach((s0, i) => dp.slots[i].people.forEach((u) => pre.push({ session_id: s0.id, user_id: u })))
    if (pre.length) await supabase.from('exam_proctors').insert(pre)
    // Phiếu chỉ ghi số lượt → tự cử đủ người, tránh người đã coi môn riêng cùng buổi
    const base = {}; pre.forEach((x) => { (base[x.session_id] ||= []).push(x.user_id) })
    const auto = autoAssign(ins, base, pool, busy)
    const add = []
    ins.forEach((s0) => (auto[s0.id] || []).forEach((u) => { if (!(base[s0.id] || []).includes(u)) add.push({ session_id: s0.id, user_id: u }) }))
    if (add.length) await supabase.from('exam_proctors').insert(add)
    await loadRounds(); setSp({ dot: r.id }); setBusyMsg('')
    const miss = dp.slots.reduce((n, x) => n + x.unmatched.length, 0)
    notify(`Đã nhập lịch môn chung: ${ins.length} buổi · ${pre.length} lượt có sẵn tên · tự cử thêm ${add.length} lượt (không trùng môn riêng).${miss ? ` ${miss} tên chưa nhận ra.` : ''} Xuất "Danh sách coi thi (Word)" để gửi Phòng Khảo thí.`)
  }

  const setPeople = async (sid, ids) => {
    const old = proc[sid] || []
    setProc((m) => ({ ...m, [sid]: ids }))
    const add = ids.filter((u) => !old.includes(u)), rm = old.filter((u) => !ids.includes(u))
    if (rm.length) await supabase.from('exam_proctors').delete().eq('session_id', sid).in('user_id', rm)
    if (add.length) { const { error } = await supabase.from('exam_proctors').insert(add.map((u) => ({ session_id: sid, user_id: u }))); if (error) notify(error.message, 'err') }
  }
  const runAuto = async (reset) => {
    if (reset && !confirm('Phân lại toàn bộ từ đầu? Các phân công hiện tại sẽ bị thay.')) return
    setBusyMsg('Đang phân…')
    const base = reset ? {} : proc
    const res = autoAssign(sessions, base, pool, busy)
    for (const s of sessions) {
      const a = res[s.id] || [], o = proc[s.id] || []
      if (a.join() !== o.join()) await setPeople(s.id, a)
    }
    const left = sessions.reduce((n, s) => n + Math.max(0, s.need - (res[s.id] || []).length), 0)
    setBusyMsg('')
    notify(left ? `Đã phân. Còn ${left} lượt chưa đủ người (do trùng buổi / người bận).` : 'Đã phân đủ tất cả các buổi.')
  }
  const publish = async () => {
    const ready = sorted.filter((s) => s.need > 0 && (proc[s.id] || []).length)
    if (!ready.length) return notify('Chưa có buổi nào có người coi thi.', 'err')
    if (!confirm(`Gửi lịch coi thi ${ready.length} buổi tới các cán bộ? Mỗi người nhận việc "Coi thi" và được nhắc theo ngày, theo tuần.`)) return
    const roles = userRoles(me)
    const role = roles.includes('academic') ? 'academic' : roles.includes('dean') ? 'dean' : roles[0]
    const hm = (t) => String(t || '').slice(0, 5)
    let n = 0
    for (const s of ready) {
      setBusyMsg(`Đang gửi ${++n}/${ready.length}…`)
      const t = hm(round[{ 'sáng': 't_sang', 'chiều': 't_chieu', 'tối': 't_toi' }[s.session]])
      const start = new Date(`${s.exam_date}T${t}:00`)
      const oral = /v[aấ]n đ[aá]p|th[uự]c h[aà]nh/i.test(s.form || '')
      const due = new Date(start.getTime() + (s.duration ? (s.duration + 30) * 60000 : (s.session === 'tối' ? 3 : 4) * 3600000))
      const where = s.room || round.place
      const ppl = proc[s.id]
      const title = s.kind === 'chung' ? `Coi thi: Môn chung – ${where || 'Phòng Khảo thí điều động'} – buổi ${s.session} ${fmtD(s.exam_date)} ${t}` : `${oral ? 'Chấm thi' : 'Coi thi'}: ${s.subject || 'Buổi ' + s.session}${s.cls ? ' – ' + s.cls : ''}${where ? ' – ' + (s.room ? 'P.' : '') + where : ''} – buổi ${s.session} ${fmtD(s.exam_date)} ${t}`
      const desc = `${round.title}. ${s.subject ? `Học phần ${s.subject}${s.cls ? ', lớp ' + s.cls : ''}${s.form ? ', hình thức ' + s.form.toLowerCase() : ''}${s.duration ? ' (' + s.duration + ' phút)' : ''}. ` : ''}${oral ? 'Cán bộ chấm thi đồng thời coi thi (tính 1 lượt). ' : ''}${oral ? 'Chấm thi' : 'Coi thi'} buổi ${s.session} ${weekday(s.exam_date)} ${fmtD(s.exam_date)}, có mặt lúc ${t}${where ? ' tại ' + where : ''}.`
        + (ppl.length > 1 ? ` Cùng coi: ${ppl.map((u) => displayName(byId[u])).join(', ')}.` : '') + (round.note ? ` Ghi chú: ${round.note}` : '')
      const args = { p_title: title, p_description: desc, p_deadline: due.toISOString(), p_requires_evidence: false, p_assigned_as: role, p_assignees: ppl }
      if (s.task_id) {
        const { error } = await supabase.rpc('update_task', { p_id: s.task_id, ...args })
        if (error) { notify(error.message, 'err'); continue }
      } else {
        const { data, error } = await supabase.rpc('create_task', args)
        if (error) { notify(error.message, 'err'); continue }
        await supabase.from('exam_sessions').update({ task_id: data }).eq('id', s.id)
      }
    }
    await updRound({ published_at: new Date().toISOString() })
    setBusyMsg(''); loadRound(rid); reload?.()
    notify(`Đã gửi lịch coi thi ${ready.length} buổi.`)
  }
  const exportDispatch = async () => {
    const X = await import('docx')
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType } = X
    const F = 'Times New Roman'
    const R = (text, o = {}) => new TextRun({ text, font: F, size: (o.pt || 13) * 2, bold: o.b, italics: o.i })
    const P = (runs, o = {}) => new Paragraph({ children: Array.isArray(runs) ? runs : [runs], alignment: o.c ? AlignmentType.CENTER : undefined, spacing: { after: o.after ?? 60 } })
    const cell = (t, w, o = {}) => new TableCell({ width: { size: w, type: WidthType.DXA }, children: [P(R(t, o), { c: o.c, after: 0 })] })
    const rows = [new TableRow({ tableHeader: true, children: [cell('Ngày', 1500, { b: true, c: true }), cell('Buổi', 1000, { b: true, c: true }), cell('Số lượt CBCT', 1300, { b: true, c: true }), cell('Họ, tên cán bộ coi thi', 5600, { b: true, c: true })] })]
    for (const [d, list] of byDate) {
      for (const ses of SESSIONS) {
        const ss = list.filter((s) => s.session === ses)
        if (!ss.length) continue
        const ppl = [...new Set(ss.flatMap((s) => proc[s.id] || []))]
        rows.push(new TableRow({ children: [cell(fmtD(d), 1500, { c: true }), cell(ses[0].toUpperCase() + ses.slice(1), 1000, { c: true }), cell(String(ss.reduce((n, s) => n + s.need, 0)), 1300, { c: true }), cell(ppl.map((u) => names[u] || displayName(byId[u])).join(', '), 5600)] }))
      }
    }
    const t = (x) => String(x || '').slice(0, 5).replace(':', 'g')
    const doc = new Document({ sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1701, right: 1134 } } }, children: [
      P(R('TRƯỜNG ĐẠI HỌC PHẠM VĂN ĐỒNG', { b: true, pt: 12 }), { c: true, after: 0 }),
      P(R('KHOA CÔNG NGHỆ THÔNG TIN', { b: true, pt: 12 }), { c: true, after: 240 }),
      P(R('DANH SÁCH CÁN BỘ COI THI', { b: true, pt: 14 }), { c: true, after: 0 }),
      P(R(round.title, { b: true, pt: 13 }), { c: true, after: 200 }),
      new Table({ width: { size: 9400, type: WidthType.DXA }, rows }),
      P(R(''), { after: 120 }),
      P([R('Ghi chú: ', { b: true, i: true }), R(`Buổi sáng có mặt lúc ${t(round.t_sang)}; buổi chiều lúc ${t(round.t_chieu)}.${round.place ? ' Địa điểm tập trung: ' + round.place + '.' : ''}${round.note ? ' ' + round.note : ''}`, { i: true })]),
    ] }] })
    const blob = await Packer.toBlob(doc)
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Danh-sach-coi-thi_${round.title.replace(/[^\p{L}\p{N}]+/gu, '-')}.docx`; a.click()
  }
  const exportStats = () => exportXlsx(`Thong-ke-coi-thi_${round.title.replace(/[^\p{L}\p{N}]+/gu, '-')}`, [
    { name: 'PHAN CONG COI THI', rows: [['STT', 'Ngày thi', 'Buổi thi', 'Phòng thi', 'Cán bộ coi thi', 'Ghi chú'], ...sorted.map((s, i) => [i + 1, fmtD(s.exam_date), s.session[0].toUpperCase() + s.session.slice(1), s.room, (proc[s.id] || []).map((u) => names[u] || displayName(byId[u])).join(', '), /v[aấ]n đ[aá]p|th[uự]c h[aà]nh/i.test(s.form || '') ? 'Chấm thi' : ''])] },
    { name: 'LICH THI THEO LOP', rows: [['STT', 'Ngày thi', 'Buổi thi', 'Lớp', 'Môn thi', 'Hình thức', 'Phòng thi', 'Cán bộ coi thi (họ tên)'], ...sorted.map((s, i) => [i + 1, fmtD(s.exam_date), s.session, s.cls, s.subject, s.form, s.room, (proc[s.id] || []).map((u) => displayName(byId[u])).join(', ')])] },
    { name: 'Số buổi mỗi người', rows: [['Cán bộ', 'Bộ môn', 'Tổng', 'Sáng', 'Chiều', 'Tối'], ...pool.map((u) => [displayName(byId[u]), byId[u]?.department || '', stats[u]?.total || 0, stats[u]?.['sáng'] || 0, stats[u]?.['chiều'] || 0, stats[u]?.['tối'] || 0]).sort((a, b) => b[2] - a[2])] },
  ])

  const mine = (s) => (proc[s.id] || []).includes(me.id)
  const cellProps = (s) => ({ people: proc[s.id] || [], canEdit, pool, lecturers, names, byId, me, stats,
    clash: (u) => sessions.some((x) => x.id !== s.id && x.exam_date === s.exam_date && x.session === s.session && (proc[x.id] || []).includes(u)),
    busy: (u) => busy(u, s.exam_date, s.session), onPeople: (ids) => setPeople(s.id, ids) })
  const shown = onlyMine ? byDate.map(([d, l]) => [d, l.filter(mine)]).filter(([, l]) => l.length) : byDate

  return (
    <div className="ea">
      <div className="page-head">
        <h2 className="page-title">{canEdit ? 'Phân lịch coi thi' : 'Lịch coi thi toàn khoa'}</h2>
        <span className="spacer" />
        {rounds.length > 0 && (
          <select className="input input-sm" style={{ maxWidth: 340 }} value={rid || ''} onChange={(e) => setSp({ dot: e.target.value })}>
            {rounds.map((r) => <option key={r.id} value={r.id}>{r.title}{r.published_at ? ' · đã gửi' : ''}</option>)}
          </select>
        )}
        {canEdit && <button className="btn btn-xs" onClick={newRound} title="Tạo đợt không cần file, rồi thêm buổi thi thủ công">＋ Đợt trống</button>}
      </div>

      {canEdit && <ExamDrop busy={busyMsg} onFile={importFile} hasRound={!!round} />}

      {!round ? <Empty>{canEdit ? 'Thả file lịch thi vào khung trên — hệ thống tự tạo đợt, lấy sẵn cán bộ trong file và tự chia đều phần còn trống.' : 'Chưa có lịch coi thi nào.'}</Empty> : (
        <>
          {canEdit ? (
            <details className="ea-info">
              <summary><b>{round.title}</b><span className="muted small"> · tập trung {round.place || '—'} · sáng {String(round.t_sang).slice(0, 5)}, chiều {String(round.t_chieu).slice(0, 5)}{round.source_name ? ` · từ file ${round.source_name}` : ''}</span><span className="ea-edit">✎ sửa</span></summary>
              <div className="ea-info-body">
                <label className="ea-f ea-title"><span>Tên đợt</span><input className="input input-sm" defaultValue={round.title} key={'t' + rid} onBlur={(e) => updRound({ title: e.target.value })} /></label>
                <label className="ea-f"><span>Địa điểm tập trung</span><input className="input input-sm" defaultValue={round.place} key={'p' + rid} onBlur={(e) => updRound({ place: e.target.value })} /></label>
                <label className="ea-f ea-t"><span>Sáng</span><input className="input input-sm" type="time" defaultValue={String(round.t_sang).slice(0, 5)} key={'s' + rid} onBlur={(e) => updRound({ t_sang: e.target.value })} /></label>
                <label className="ea-f ea-t"><span>Chiều</span><input className="input input-sm" type="time" defaultValue={String(round.t_chieu).slice(0, 5)} key={'c' + rid} onBlur={(e) => updRound({ t_chieu: e.target.value })} /></label>
                <label className="ea-f ea-note"><span>Ghi chú gửi kèm</span><input className="input input-sm" defaultValue={round.note} key={'n' + rid} placeholder="Ví dụ: Coi thi 2 ca, mang theo thẻ CBCT" onBlur={(e) => updRound({ note: e.target.value })} /></label>
                <button className="link small text-red" onClick={delRound}>Xoá đợt</button>
                <AddSessions onAdd={addSessions} />
              </div>
            </details>
          ) : (
            <div className="muted small" style={{ marginBottom: 8 }}><b>{round.title}</b>{round.place && <> · tập trung {round.place}</>} · sáng {String(round.t_sang).slice(0, 5)} · chiều {String(round.t_chieu).slice(0, 5)}{round.note && <> · {round.note}</>}</div>
          )}

          <div className="ea-layout">
            <div className="ea-main">
              {conflicts.length > 0 && (
                <div className="ea-conf">⚠ <b>{conflicts.length}</b> lượt trùng giám thị giữa lịch môn chung và môn riêng:{' '}
                  {conflicts.slice(0, 6).map(({ u, s: x, o }, i) => <span key={i}>{i ? ', ' : ''}<b>{names[u] || displayName(byId[u])}</b> ({x.session} {fmtD(x.exam_date)} – đã có {o.kind === 'chung' ? 'môn chung' : 'môn riêng'})</span>)}
                  {conflicts.length > 6 && ` và ${conflicts.length - 6} lượt khác`}. Bấm × để bỏ rồi “Tự phân chỗ trống”.</div>
              )}
              <div className="row-gap ea-bar">
                <b>{sessions.length} buổi · đã phân {filled}/{need} lượt</b>
                <div className="ea-prog"><i style={{ width: `${need ? (filled / need) * 100 : 0}%` }} /></div>
                <label className="check small"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Chỉ lịch của tôi</label>
                <span className="spacer" />
                {canEdit && sessions.length > 0 && <>
                  <button className="btn btn-sm btn-auto" disabled={!!busyMsg} onClick={() => runAuto(false)} title="Lấp các chỗ còn trống, chia đều số buổi, tránh trùng buổi và người đang bận">✨ Tự phân chỗ trống</button>
                  <button className="btn btn-xs" disabled={!!busyMsg} onClick={() => runAuto(true)}>↻ Phân lại</button>
                  <button className={`btn btn-xs ${editMode ? 'on' : ''}`} onClick={() => setEditMode(!editMode)} title="Sửa buổi, phòng, số lượt">{editMode ? '✓ Xong' : '✎ Sửa buổi'}</button>
                </>}
              </div>
              {busyMsg && <div className="muted small"><span className="spinner" /> {busyMsg}</div>}
              {shown.length === 0 && <Empty>{onlyMine ? 'Bạn chưa có buổi coi thi nào trong đợt này.' : 'Chưa có buổi thi — thêm buổi ở khung phía trên.'}</Empty>}
              {shown.length > 0 && (
                <div className="xl-wrap">
                  {round.kind === 'chung' ? (
                    <table className="xl">
                      <thead><tr><th style={{ width: 110 }}>Ngày</th><th style={{ width: 70 }}>Buổi</th><th style={{ width: 90 }}>Số lượt CBCT</th><th>Họ, tên cán bộ coi thi</th></tr></thead>
                      <tbody>
                        {shown.flatMap(([d, list]) => list.map((s, i) => (
                          <tr key={s.id} className={`${d < todayISO() ? 'past' : ''} ${(proc[s.id] || []).includes(me.id) ? 'mine' : ''}`}>
                            {i === 0 && <td rowSpan={list.length} className="c">{fmtD(d)}<div className="xl-wd">{weekday(d)}</div></td>}
                            <td className="c">{s.session[0].toUpperCase() + s.session.slice(1)}</td>
                            <td className="c">{canEdit && editMode ? <input className="input input-xs xl-num" type="number" min="1" value={s.need} onChange={(e) => updSession(s.id, { need: Math.max(1, +e.target.value || 1) })} /> : s.need}
                              <Cnt n={(proc[s.id] || []).length} need={s.need} /></td>
                            <td><People s={s} {...cellProps(s)} /></td>
                          </tr>
                        )))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="xl">
                      <thead>
                        <tr><th rowSpan={2} style={{ width: 36 }}>TT</th><th rowSpan={2}>Môn thi</th><th colSpan={2}>Ngày thi</th><th rowSpan={2}>Lớp</th><th rowSpan={2}>Hình thức thi</th><th rowSpan={2} style={{ width: 62 }}>Thời gian</th><th rowSpan={2} style={{ width: 62 }}>Số SV</th><th rowSpan={2} style={{ minWidth: 200 }}>Coi thi / Chấm thi</th><th rowSpan={2} style={{ width: 72 }}>Phòng thi</th></tr>
                        <tr><th style={{ width: 86 }}>Sáng</th><th style={{ width: 86 }}>Chiều</th></tr>
                      </thead>
                      <tbody>
                        {shown.flatMap(([, list]) => list).map((s, i) => {
                          const edit = canEdit && editMode
                          return (
                            <tr key={s.id} className={`${s.exam_date < todayISO() ? 'past' : ''} ${(proc[s.id] || []).includes(me.id) ? 'mine' : ''} ${(proc[s.id] || []).length < s.need ? 'lack' : ''} ${s.need === 0 ? 'machine' : ''}`}>
                              <td className="c">{i + 1}</td>
                              <td className="xl-subj">{s.subject}{edit && <button className="link small text-red" style={{ marginLeft: 6 }} onClick={() => confirm('Xoá dòng này?') && delSession(s.id)}>xoá</button>}</td>
                              {['sáng', 'chiều'].map((x) => (
                                <td key={x} className="c xl-date">
                                  {edit ? (s.session === x
                                    ? <input className="input input-xs" type="date" value={s.exam_date} onChange={(e) => e.target.value && updSession(s.id, { exam_date: e.target.value })} />
                                    : <button className="link small" onClick={() => updSession(s.id, { session: x })} title={`Chuyển sang buổi ${x}`}>↔</button>)
                                    : s.session === x ? fmtD(s.exam_date) : ''}
                                </td>
                              ))}
                              <td>{s.cls}</td>
                              <td>{s.form}</td>
                              <td className="c">{s.duration || ''}</td>
                              <td className="c">{s.students}</td>
                              <td>{s.need === 0
                                ? <span className="xl-machine">Trắc nghiệm, máy chấm — không phân{edit && <button className="link small" style={{ marginLeft: 6 }} onClick={() => updSession(s.id, { need: 2 })}>cần phân</button>}</span>
                                : <People s={s} {...cellProps(s)} />}</td>
                              <td className="c">{edit ? <input className="input input-xs xl-room" defaultValue={s.room} key={s.id + s.room} onBlur={(e) => e.target.value !== s.room && updSession(s.id, { room: e.target.value.trim() })} /> : s.room}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            <aside className="ea-side">
              {canEdit && (
                <div className="panel ea-actions">
                  <button className="btn btn-primary" disabled={!!busyMsg || !filled} onClick={publish}>{round.published_at ? '↻ Cập nhật & gửi lại lịch' : '✓ Chốt & gửi lịch coi thi'}</button>
                  <div className="small muted">{round.published_at ? `Đã gửi lúc ${new Date(round.published_at).toLocaleString('vi-VN')}. Sửa xong bấm cập nhật để người được phân nhận lịch mới.` : 'Mỗi cán bộ nhận việc "Coi thi" đúng buổi, được nhắc chiều hôm trước và tối Chủ nhật.'}</div>
                  <div className="row-gap">
                    <button className="btn btn-sm" disabled={!sessions.length} onClick={exportDispatch}>⬇ {round.kind === 'chung' ? 'Phiếu cử CBCT gửi Phòng Khảo thí (Word)' : 'Danh sách coi thi (Word)'}</button>
                    <button className="btn btn-sm" disabled={!sessions.length} onClick={exportStats}>⬇ Phân công (Excel)</button>
                  </div>
                </div>
              )}
              <div className="panel ea-stats">
                <div className="ea-sh"><b>Số buổi mỗi người</b>{canEdit && <span className="small muted"> · bỏ tick = không phân đợt này</span>}</div>
                {[...(canEdit ? lecturers.map((p) => p.id) : pool)].sort((a, b) => (stats[b]?.total || 0) - (stats[a]?.total || 0) || normalize(byId[a]?.full_name || '').localeCompare(normalize(byId[b]?.full_name || ''))).map((u) => {
                  const inPool = pool.includes(u)
                  const st = stats[u] || { total: 0 }
                  const max = Math.max(1, ...Object.values(stats).map((x) => x.total))
                  return (
                    <div key={u} className={`ea-srow ${inPool ? '' : 'off'} ${u === me.id ? 'me' : ''}`}>
                      {canEdit && <input type="checkbox" checked={inPool} onChange={() => updRound({ pool: inPool ? pool.filter((x) => x !== u) : [...pool, u] })} />}
                      <span className="ea-sn" title={displayName(byId[u])}>{shortName(byId[u])}</span>
                      <span className="ea-sbar"><i style={{ width: `${(st.total / max) * 100}%` }} /></span>
                      <b className="ea-sc">{st.total}</b>
                      <span className="ea-ss">{st['sáng'] ? `S${st['sáng']}` : ''} {st['chiều'] ? `C${st['chiều']}` : ''}</span>
                    </div>
                  )
                })}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

function SessionCard({ s, people, canEdit, edit, pool, lecturers, names, byId, me, clash, busy, stats, onUpd, onDel, onPeople }) {
  const [adding, setAdding] = useState(false)
  const lack = s.need - people.length
  const oral = /v[aấ]n đ[aá]p|th[uự]c h[aà]nh/i.test(s.form || '')
  const opts = lecturers.filter((p) => !people.includes(p.id))
    .map((p) => ({ p, b: busy(p.id), c: clash(p.id), inPool: pool.includes(p.id) }))
    .sort((a, b) => Number(!!(a.b.length || a.c)) - Number(!!(b.b.length || b.c)) || Number(!a.inPool) - Number(!b.inPool) || (stats[a.p.id]?.total || 0) - (stats[b.p.id]?.total || 0))
  return (
    <div className={`ea-row ${lack > 0 ? 'lack' : ''} ${people.includes(me.id) ? 'mine' : ''}`}>
      <div className="ea-room-c">
        {edit ? <input className="input input-xs" placeholder="Phòng" defaultValue={s.room} key={s.id + s.room} onBlur={(e) => e.target.value !== s.room && onUpd({ room: e.target.value.trim() })} />
          : <span className="ea-roomb">{s.room || '—'}</span>}
      </div>
      <div className="ea-what">
        <div className="ea-subj2">{s.kind === 'chung' ? <span className="ea-tag-chung">Môn chung</span> : null}{s.kind === 'chung' ? 'Phòng Khảo thí điều động' : (s.subject || 'Coi thi')}{oral && <span className="ea-tag-cham">coi + chấm</span>}</div>
        {(s.cls || s.form) && <div className="ea-meta">{[s.cls, s.form, s.duration && s.duration + "'"].filter(Boolean).join(' · ')}</div>}
        {edit && (
          <div className="ea-editrow">
            <select className="input input-xs" value={s.session} onChange={(e) => onUpd({ session: e.target.value })}>{SESSIONS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select>
            <input className="input input-xs" type="date" value={s.exam_date} onChange={(e) => e.target.value && onUpd({ exam_date: e.target.value })} />
            <label className="ea-need"><input className="input input-xs" type="number" min="1" max="60" value={s.need} onChange={(e) => onUpd({ need: Math.max(1, +e.target.value || 1) })} /> người</label>
            <button className="link small text-red" onClick={() => confirm('Xoá phòng thi này?') && onDel()}>Xoá</button>
          </div>
        )}
      </div>
      <div className="ea-people">
        {people.map((u) => {
          const b = busy(u), c = clash(u)
          return (
            <span key={u} className={`ea-p ${u === me.id ? 'me' : ''} ${b.length || c ? 'warn' : ''}`} title={`${displayName(byId[u])}${b.length ? ' — bận: ' + b.join(', ') : ''}${c ? ' — trùng buổi' : ''}`}>
              {names[u] || displayName(byId[u])}
              {canEdit && <button type="button" onClick={() => onPeople(people.filter((x) => x !== u))} aria-label="Bỏ">×</button>}
            </span>
          )
        })}
        {canEdit && s.unmatched?.length > 0 && <span className="ea-unm" title="Tên trong file chưa khớp ai trong khoa">⚠ {s.unmatched.join(', ')}</span>}
        {canEdit && (adding
          ? <select className="input input-xs ea-add" autoFocus value="" onBlur={() => setAdding(false)} onChange={(e) => { if (e.target.value) onPeople([...people, e.target.value]); setAdding(false) }}>
              <option value="">Chọn cán bộ…</option>
              {opts.map(({ p, b, c, inPool }) => <option key={p.id} value={p.id}>{displayName(p)} · {stats[p.id]?.total || 0} buổi{c ? ' · trùng buổi' : b.length ? ' · bận' : !inPool ? ' · ngoài DS' : ''}</option>)}
            </select>
          : lack > 0 && <button type="button" className="ea-plus" onClick={() => setAdding(true)} title="Thêm cán bộ">＋</button>)}
      </div>
      <span className={`ea-cnt ${lack > 0 ? 'lack' : lack < 0 ? 'over' : 'ok'}`}>{people.length}/{s.need}</span>
    </div>
  )
}

function AddSessions({ onAdd }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button type="button" className="link small" onClick={() => setOpen(true)}>＋ Thêm buổi thi thủ công</button>
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [ses, setSes] = useState(['sáng', 'chiều'])
  const [need, setNeed] = useState(5)
  const [skipSun, setSkipSun] = useState(true)
  const add = () => {
    if (!from) return
    const end = to && to >= from ? to : from
    const list = []
    for (let d = new Date(from + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
      if (skipSun && d.getDay() === 0) continue
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      ses.forEach((x) => list.push({ exam_date: iso, session: x, need }))
    }
    if (list.length > 120 && !confirm(`Tạo ${list.length} buổi?`)) return
    onAdd(list)
  }
  return (
    <div className="panel ea-add-box">
      <b className="small">＋ Thêm buổi thi</b>
      <label className="ea-f"><span>Từ ngày</span><input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="ea-f"><span>Đến ngày <i className="muted">(tuỳ chọn)</i></span><input className="input input-sm" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      <div className="ea-f"><span>Buổi</span><div className="seg-sm">{SESSIONS.map((x) => <button type="button" key={x} className={ses.includes(x) ? 'on' : ''} onClick={() => setSes(ses.includes(x) ? ses.filter((y) => y !== x) : [...ses, x])}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div></div>
      <label className="ea-f ea-t"><span>Số lượt CBCT</span><input className="input input-sm" type="number" min="1" max="60" value={need} onChange={(e) => setNeed(Math.max(1, +e.target.value || 1))} /></label>
      <label className="check small"><input type="checkbox" checked={skipSun} onChange={(e) => setSkipSun(e.target.checked)} /> Bỏ Chủ nhật</label>
      <button className="btn btn-primary btn-sm" disabled={!from || !ses.length} onClick={add}>Thêm</button>
    </div>
  )
}

function ExamDrop({ busy, onFile, hasRound }) {
  const [over, setOver] = useState(false)
  return (
    <label className={`ea-drop ${over ? 'over' : ''} ${hasRound ? 'slim' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
      <input type="file" accept=".xlsx,.xls,.csv,.doc,.docx,.pdf" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onFile(f) }} />
      {busy ? <><span className="spinner" /> {busy}</> : <>
        <b>⬆ Thả file vào đây: lịch thi môn riêng (Excel) hoặc phiếu điều động môn chung (Word/PDF)</b>
        <span className="muted small">Tự lấy môn, lớp, ngày, buổi, phòng, cán bộ · tự chia đều chỗ trống · không để một người coi 2 nơi cùng buổi</span>
      </>}
    </label>
  )
}

function Cnt({ n, need }) {
  if (n === need) return null
  return <span className={`xl-cnt ${n < need ? 'lack' : 'over'}`}>{n}/{need}</span>
}

// Ô "Coi thi / Chấm thi": tên gọi như trong file Excel, bấm × để bỏ, ＋ để thêm
function People({ s, people, canEdit, pool, lecturers, names, byId, me, stats, clash, busy, onPeople }) {
  const [adding, setAdding] = useState(false)
  const lack = s.need - people.length
  const oral = /v[aấ]n đ[aá]p|th[uự]c h[aà]nh/i.test(s.form || '')
  const opts = lecturers.filter((p) => !people.includes(p.id))
    .map((p) => ({ p, b: busy(p.id), c: clash(p.id), inPool: pool.includes(p.id) }))
    .sort((a, b) => Number(!!(a.b.length || a.c)) - Number(!!(b.b.length || b.c)) || Number(!a.inPool) - Number(!b.inPool) || (stats[a.p.id]?.total || 0) - (stats[b.p.id]?.total || 0))
  return (
    <span className="xl-people">
      {people.map((u, i) => {
        const b = busy(u), c = clash(u)
        return (
          <span key={u} className={`xl-p ${u === me.id ? 'me' : ''} ${b.length || c ? 'warn' : ''}`} title={`${displayName(byId[u])}${b.length ? ' — ' + b.join(', ') : ''}${c ? ' — trùng buổi' : ''}`}>
            {names[u] || displayName(byId[u])}{(b.length > 0 || c) && ' ⚠'}{i < people.length - 1 ? ',' : ''}
            {canEdit && <button type="button" onClick={() => onPeople(people.filter((x) => x !== u))} aria-label="Bỏ">×</button>}
          </span>
        )
      })}
      {s.unmatched?.length > 0 && <span className="ea-unm" title="Tên trong file chưa khớp ai trong khoa">⚠ {s.unmatched.join(', ')}</span>}
      {canEdit && (adding
        ? <select className="input input-xs ea-add" autoFocus value="" onBlur={() => setAdding(false)} onChange={(e) => { if (e.target.value) onPeople([...people, e.target.value]); setAdding(false) }}>
            <option value="">Chọn cán bộ…</option>
            {opts.map(({ p, b, c, inPool }) => <option key={p.id} value={p.id}>{displayName(p)} · {stats[p.id]?.total || 0} buổi{c ? ' · trùng buổi' : b.length ? ' · bận' : !inPool ? ' · ngoài DS' : ''}</option>)}
          </select>
        : lack > 0 && <button type="button" className="ea-plus" onClick={() => setAdding(true)} title={`Thiếu ${lack} người`}>＋{lack > 1 ? lack : ''}</button>)}
      {oral && <span className="ea-tag-cham">chấm thi</span>}
    </span>
  )
}
