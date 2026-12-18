import { Navigate, Route, Routes } from 'react-router-dom'
import { useApp } from './lib/store'
import { canAssign } from './lib/utils'
import Layout from './components/Layout'
import Login from './pages/Login'
import Pending from './pages/Pending'
import MyTasks from './pages/MyTasks'
import Board from './pages/Board'
import TaskForm from './pages/TaskForm'
import Stats from './pages/Stats'
import Admin from './pages/Admin'
import Profile from './pages/Profile'
import ForcePassword from './pages/ForcePassword'
import Leave from './pages/Leave'
import Documents from './pages/Documents'
import Minutes from './pages/Minutes'
import MinuteEditor from './pages/MinuteEditor'
import MinuteView from './pages/MinuteView'

export default function App() {
  const { session, me } = useApp()
  if (session === undefined || (session && me === null)) return <div className="splash"><span className="spinner" /></div>
  if (!session) return <Login />
  if (!me?.active) return <Pending />
  if (me.must_change_password) return <ForcePassword />
  const manager = canAssign(me)
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<MyTasks />} />
        {manager && <Route path="bang-viec" element={<Board />} />}
        {manager && <Route path="giao-viec" element={<TaskForm />} />}
        {manager && <Route path="giao-viec/:id" element={<TaskForm />} />}
        {manager && <Route path="thong-ke" element={<Stats />} />}
        {me.is_admin && <Route path="quan-tri" element={<Admin />} />}
        <Route path="nghi-day" element={<Leave />} />
        <Route path="van-ban" element={<Documents />} />
        <Route path="bien-ban" element={<Minutes />} />
        <Route path="bien-ban/moi" element={<MinuteEditor />} />
        <Route path="bien-ban/:id" element={<MinuteView />} />
        <Route path="bien-ban/:id/sua" element={<MinuteEditor />} />
        <Route path="ho-so" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
