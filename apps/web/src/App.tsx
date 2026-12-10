import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import Layout from './components/Layout';
import AuditProfile from './pages/AuditProfile';
import AuditTransactions from './pages/AuditTransactions';
import Login from './pages/Login';
import Overview from './pages/Overview';
import Refuels from './pages/Refuels';
import Settings from './pages/Settings';
import Users from './pages/Users';
import Vehicles from './pages/Vehicles';

// Guard: token ada → lanjut ke layout; tidak → /login.
function RequireAuth() {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return <Layout />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<Overview />} />
            <Route path="/vehicles" element={<Vehicles />} />
            <Route path="/users" element={<Users />} />
            <Route path="/refuels" element={<Refuels />} />
            <Route path="/audit/profile" element={<AuditProfile />} />
            <Route path="/audit/transactions" element={<AuditTransactions />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
