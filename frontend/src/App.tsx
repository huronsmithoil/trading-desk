import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";
import { NotificationsProvider } from "./context/NotificationsContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ProtectedRoute, PublicAuthRoute } from "./routes/Guards";
import GlobalFloatButtons from "./components/GlobalFloatButtons";
import PublicPreviewPage from "./pages/PublicPreviewPage";
import DashboardHomePage from "./pages/DashboardHomePage";
import LoginPage from "./features/auth/LoginPage";
import ActivatePage from "./features/auth/ActivatePage";
import ResetPasswordPage from "./features/auth/ResetPasswordPage";

export function App() {
  const routerBase = (import.meta.env.BASE_URL || "/desk").replace(/\/$/, "") || "/desk";
  return (
    <BrowserRouter basename={routerBase}>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <NotificationsProvider>
              <Routes>
              <Route path="/" element={<PublicPreviewPage />} />
              <Route
                path="/login"
                element={
                  <PublicAuthRoute>
                    <LoginPage initialForm="login" />
                  </PublicAuthRoute>
                }
              />
              <Route path="/auth/login" element={<Navigate to="/login" replace />} />
              <Route
                path="/register"
                element={
                  <PublicAuthRoute>
                    <LoginPage initialForm="register" />
                  </PublicAuthRoute>
                }
              />
              <Route path="/activate" element={<ActivatePage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route
                path="/home"
                element={
                  <ProtectedRoute>
                    <DashboardHomePage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <GlobalFloatButtons />
            <Toaster position="top-right" />
            </NotificationsProvider>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
