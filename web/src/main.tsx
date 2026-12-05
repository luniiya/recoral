import "./startupBegin";
import React, { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router";
import { attachRouter, updateRouterUrl } from "./lib/router";
import { startupMark } from "./lib/startupMark";
import RootLayout from "./routes/Layout";
import AppLayout from "./routes/(app)/Layout";
import BareLayout from "./routes/(app)/(bare)/Layout";
import AdminLayout from "./routes/(app)/(bare)/admin/Layout";
import AdminPage from "./routes/(app)/(bare)/admin/Page";
import AdminLoginPage from "./routes/(app)/(bare)/admin/login/Page";
import AdminTranscriptionPage from "./routes/(app)/(bare)/admin/transcription/Page";
import AdminUsersPage from "./routes/(app)/(bare)/admin/users/Page";
import SettingsLayout from "./routes/(app)/(bare)/settings/Layout";
import SettingsPage from "./routes/(app)/(bare)/settings/Page";
import AppearancePage from "./routes/(app)/(bare)/settings/appearance/Page";
import FeaturesPage from "./routes/(app)/(bare)/settings/features/Page";
import ExportPage from "./routes/(app)/(bare)/settings/export/Page";
import ImportPage from "./routes/(app)/(bare)/settings/import/Page";
import ConfettiTestPage from "./routes/(app)/(bare)/settings/import/confetti-test/Page";
import SessionsPage from "./routes/(app)/(bare)/settings/sessions/Page";
import MainLayout from "./routes/(app)/(main)/Layout";
import RecordingsPage from "./routes/(app)/(main)/Page";
import AccountPage from "./routes/(app)/(main)/account/Page";
import ArchivePage from "./routes/(app)/(main)/archive/Page";
import BinPage from "./routes/(app)/(main)/bin/Page";
import FavouritesPage from "./routes/(app)/(main)/favourites/Page";
import LibraryPage from "./routes/(app)/(main)/library/Page";
import TagsPage from "./routes/(app)/(main)/tags/Page";
import LoginPage from "./routes/login/Page";
import SetupPage from "./routes/setup/Page";
import WelcomePage from "./routes/welcome/Page";
function Application() {
  const location = useLocation();
  const navigate = useNavigate();
  attachRouter(navigate);
  useLayoutEffect(
    () =>
      updateRouterUrl(
        new URL(
          location.pathname + location.search + location.hash,
          window.location.origin,
        ),
      ),
    [location.pathname, location.search, location.hash],
  );
  return (
    <Routes>
      <Route element={<RootLayout children={() => <Outlet />} />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/welcome" element={<WelcomePage />} />
        <Route
          path="*"
          element={
            <>
              <h1>404</h1>
              <p>Not Found</p>
            </>
          }
        />
        <Route element={<AppLayout children={() => <Outlet />} />}>
          <Route element={<MainLayout children={() => <Outlet />} />}>
            <Route path="/" element={<RecordingsPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/archive" element={<ArchivePage />} />
            <Route path="/bin" element={<BinPage />} />
            <Route path="/favourites" element={<FavouritesPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/tags" element={<TagsPage />} />
          </Route>
          <Route element={<BareLayout children={() => <Outlet />} />}>
            <Route element={<SettingsLayout children={() => <Outlet />} />}>
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/appearance" element={<AppearancePage />} />
              <Route path="/settings/features" element={<FeaturesPage />} />
              <Route path="/settings/export" element={<ExportPage />} />
              <Route path="/settings/import" element={<ImportPage />} />
              <Route
                path="/settings/import/confetti-test"
                element={<ConfettiTestPage />}
              />
              <Route path="/settings/sessions" element={<SessionsPage />} />
            </Route>
            <Route element={<AdminLayout children={() => <Outlet />} />}>
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route
                path="/admin/transcription"
                element={<AdminTranscriptionPage />}
              />
              <Route path="/admin/users" element={<AdminUsersPage />} />
            </Route>
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
startupMark("modules-evaluated");
// No browser-style dragging of links and images (on the phone a long press
// shows a grey URL ghost, which makes the app feel like a web page).
document.addEventListener("dragstart", (e) => {
  if ((e.target as Element | null)?.closest?.("a, img")) e.preventDefault();
});

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Application />
    </BrowserRouter>
  </React.StrictMode>,
);
