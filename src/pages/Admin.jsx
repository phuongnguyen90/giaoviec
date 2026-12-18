import { useState } from 'react'
import { useApp } from '../lib/store'
import { supabase } from '../lib/supabase'
import { DEPARTMENTS } from '../lib/constants'
import { normalize } from '../lib/utils'

const FLAGS = [
  ['is_dean', 'LĐ khoa', 'Lãnh đạo khoa'],
  ['is_head', 'Trưởng BM', 'Trưởng bộ môn (của bộ môn đã chọn)'],
  ['is_youth_secretary', 'Bí thư LCĐ', 'Bí thư Liên chi đoàn'],
  ['is_union_chair', 'CT CĐ', 'Chủ tịch Công đoàn'],
  ['is_academic_affairs', 'Giáo vụ', 'Giáo vụ khoa'],
  ['is_office_assistant', 'Trợ lý VP', 'Trợ lý văn phòng khoa'],
  ['in_youth_union', 'Thuộc LCĐ', 'Thành viên Liên chi đoàn (nhận việc khi gắn thẻ nhóm Liên chi đoàn)'],
  ['in_trade_union', 'CĐ viên', 'Công đoàn viên (nhận việc khi gắn thẻ nhóm Công đoàn)'],
  ['is_admin', 'Quản trị', 'Quản trị hệ thống: duyệt tài khoản, phân chức danh'],
]

export default function Admin() {
  const { profiles, me, reload, notify } = useApp()
  const [q, setQ] = useState('')
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)

  const val = (p, k) => (edits[p.id] && k in edits[p.id] ? edits[p.id][k] : p[k])
  const set = (p, k, v) => setEdits({ ...edits, [p.id]: { ...edits[p.id], [k]: v } })
  const dirty = Object.keys(edits).length

  const pending = profiles.filter((p) => !p.active).length
  const list = profiles
    .filter((p) => !q || normalize(`${p.full_name} ${p.email}`).includes(normalize(q)))
    .sort((a, b) => Number(a.active) - Number(b.active) || (a.full_name || '').localeCompare(b.full_name || '', 'vi'))

  const saveAll = async () => {
    setSaving(true)
    for (const id of Object.keys(edits)) {
      const p = { ...profiles.find((x) => x.id === id), ...edits[id] }
      const { error } = await supabase.rpc('admin_update_profile', {
        p_id: id, p_full_name: p.full_name, p_title: p.title, p_department: p.department || '',
        p_is_dean: p.is_dean, p_is_head: p.is_head, p_is_youth_secretary: p.is_youth_secretary,
        p_is_union_chair: p.is_union_chair, p_is_academic_affairs: p.is_academic_affairs,
        p_is_office_assistant: p.is_office_assistant, p_in_youth_union: p.in_youth_union, p_in_trade_union: p.in_trade_union,
        p_is_admin: p.is_admin, p_active: p.active,
      })
      if (error) { notify(`${p.full_name || p.email}: ${error.message}`, 'err'); setSaving(false); return }
    }
    setEdits({})
    setSaving(false)
    notify('Đã lưu thay đổi')
    reload()
  }

  return (
    <div>
      <h2 className="page-title">Quản trị người dùng</h2>
      <p className="muted">Mọi người dùng đều là Giảng viên; các chức danh bên dưới là quyền bổ sung. Người có một trong các chức danh Lãnh đạo khoa, Trưởng BM, Bí thư LCĐ, CT Công đoàn, Giáo vụ khoa, Trợ lý VP khoa được giao việc và xem bảng việc toàn khoa.
        {pending > 0 && <b className="text-red"> Có {pending} tài khoản chờ duyệt.</b>}</p>
      <div className="filters">
        <input className="input" placeholder="Tìm theo tên hoặc email" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="spacer" />
        {dirty > 0 && <button className="btn btn-ghost" onClick={() => setEdits({})}>Hủy thay đổi</button>}
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={saveAll}>{saving ? 'Đang lưu…' : `Lưu thay đổi${dirty ? ` (${dirty})` : ''}`}</button>
      </div>
      <div className="table-wrap">
        <table className="table admin">
          <thead>
            <tr>
              <th>Kích hoạt</th><th>Học vị</th><th>Họ tên / email</th><th>Bộ môn</th>
              {FLAGS.map(([k, l, t]) => <th key={k} className="center" title={t}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className={`${!val(p, 'active') ? 'row-inactive' : ''} ${edits[p.id] ? 'row-dirty' : ''}`}>
                <td className="center"><input type="checkbox" checked={val(p, 'active')} disabled={p.id === me.id}
                  onChange={(e) => set(p, 'active', e.target.checked)} /></td>
                <td><input className="input input-sm w-70" value={val(p, 'title')} onChange={(e) => set(p, 'title', e.target.value)} /></td>
                <td>
                  <input className="input input-sm w-name" value={val(p, 'full_name')} onChange={(e) => set(p, 'full_name', e.target.value)} />
                  <div className="muted small">{p.email}</div>
                </td>
                <td>
                  <select className="input input-sm w-dept" value={val(p, 'department') || ''} onChange={(e) => set(p, 'department', e.target.value || null)}>
                    <option value="">—</option>
                    {Object.entries(DEPARTMENTS).map(([k, v]) => <option key={k} value={k} title={v}>{k}</option>)}
                  </select>
                </td>
                {FLAGS.map(([k]) => (
                  <td key={k} className="center">
                    <input type="checkbox" checked={!!val(p, k)} disabled={k === 'is_admin' && p.id === me.id}
                      onChange={(e) => set(p, k, e.target.checked)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
