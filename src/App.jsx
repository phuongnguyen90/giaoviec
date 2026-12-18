import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from './lib/store'
import { canAssign } from './lib/utils'
import Layout from './components/Layout'
import Login from './pages/Login'
import Pending from './pages/Pending'
import MyTasks from './pages/MyTasks'
import Board from './pages/Board'
import TaskForm from './pages/TaskForm'
import Deploy from './pages/Deploy'
import ExamAssign from './pages/ExamAssign'
import MyExams from './pages/MyExams'
import Stats from './pages/Stats'
import Admin from './pages/Admin'
import Profile from './pages/Profile'
import ForcePassword from './pages/ForcePassword'
import Leave from './pages/Leave'
import Documents from './pages/Documents'
import Minutes from './pages/Minutes'
import MinuteEditor from './pages/MinuteEditor'
import MinuteView from './pages/MinuteView'
import Conferences from './pages/Conferences'
import ConfForm from './pages/ConfForm'
import ConfDetail from './pages/ConfDetail'
import PaperDetail from './pages/PaperDetail'
import ReviewTask from './pages/ReviewTask'
import PublicConf from './pages/PublicConf'
import AuditLog from './pages/AuditLog'
import ReviewResults from './pages/ReviewResults'
import { canOrganize } from './lib/conf'

const confRoutes = (me) => [
  <Route key="c1" path="hoi-thao" element={<Conferences />} />,
  canOrganize(me) && <Route key="c2" path="hoi-thao/moi" element={<ConfForm />} />,
  <Route key="c3" path="hoi-thao/:id" element={<ConfDetail />} />,
  !me.is_external && <Route key="c4" path="hoi-thao/:id/sua" element={<ConfForm />} />,
  <Route key="c5" path="hoi-thao/bai/:id" element={<PaperDetail />} />,
  <Route key="c6" path="hoi-thao/phan-bien/:rid" element={<ReviewTask />} />,
]

export default function App() {
  const { session, me } = useApp()
  const loc = useLocation()
  const nav = useNavigate()
  // Sau khi đăng nhập từ trang công bố hội thảo: quay lại đúng hội thảo
  useEffect(() => {
    if (!session || !me) return
    try {
      const to = sessionStorage.getItem('after_login')
      if (to) { sessionStorage.removeItem('after_login'); nav(to, { replace: true }) }
    } catch { /* bỏ qua */ }
  }, [session, me, nav])
  if (loc.pathname.startsWith('/cong-bo/') || loc.pathname.startsWith('/ht/')) {
    return <Routes><Route path="/ht/:slug" element={<PublicConf />} /><Route path="/cong-bo/hoi-thao/:id" element={<PublicConf />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
  }
  if (session === undefined || (session && me === null)) return <div className="splash"><span className="spinner" /></div>
  if (!session) return <Login />
  // Tài khoản ngoài khoa: chỉ phần hội thảo và hồ sơ
  if (me?.is_external) {
    return (
      <Routes>
        <Route element={<Layout />}>
          {confRoutes(me)}
          <Route path="ho-so" element={<Profile />} />
          <Route path="*" element={<Navigate to="/hoi-thao" replace />} />
        </Route>
      </Routes>
    )
  }
  if (!me?.active) return <Pending />
  if (me.must_change_password) return <ForcePassword />
  const manager = canAssign(me)
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<MyTasks />} />
        <Route path="bang-viec" element={<Board />} />
        {manager && <Route path="giao-viec" element={<Deploy />} />}
        {manager && <Route path="giao-viec/:id" element={<TaskForm />} />}
        <Route path="thong-ke" element={<Stats />} />
        {manager && <Route path="duyet-ket-qua" element={<ReviewResults />} />}
        {me.is_admin && <Route path="quan-tri" element={<Admin />} />}
        <Route path="nghi-day" element={<Leave />} />
        <Route path="coi-thi" element={<ExamAssign />} />
        <Route path="cong-tac-thi" element={<MyExams />} />
        <Route path="van-ban" element={<Documents />} />
        <Route path="bien-ban" element={<Minutes />} />
        <Route path="bien-ban/moi" element={<MinuteEditor />} />
        <Route path="bien-ban/:id" element={<MinuteView />} />
        <Route path="bien-ban/:id/sua" element={<MinuteEditor />} />
        {confRoutes(me)}
        {(me.is_admin || me.is_dean) && <Route path="nhat-ky" element={<AuditLog />} />}
        <Route path="ho-so" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
