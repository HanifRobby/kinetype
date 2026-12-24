import { Route, Routes } from 'react-router'
import { ChangePasswordPage } from '../features/account/ChangePasswordPage'
import { DeleteAccountPage } from '../features/account/DeleteAccountPage'
import { RebuildProfilePage } from '../features/account/RebuildProfilePage'
import { ConsentPage } from '../features/auth/ConsentPage'
import { PrivacyPage } from '../features/auth/PrivacyPage'
import { RegisterPage } from '../features/auth/RegisterPage'
import { SignInPage } from '../features/auth/SignInPage'
import { ChallengePage } from '../features/challenge/ChallengePage'
import { ResultPage } from '../features/challenge/ResultPage'
import { SomeoneElsePage } from '../features/challenge/SomeoneElsePage'
import { EnrollmentPage } from '../features/enrollment/EnrollmentPage'
import { InspectPage } from '../features/inspect/InspectPage'
import { LandingPage } from '../features/landing/LandingPage'
import { LabPage } from '../features/lab/LabPage'
import { ProfilePage } from '../features/profile/ProfilePage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { NotFoundPage } from './NotFoundPage'
import { PageTitle } from './PageTitle'
import { RedirectSignedIn } from './RedirectSignedIn'
import { RequireStage } from './RequireStage'
import { SkipLink } from './SkipLink'

export function AppRoutes() {
  return (
    <>
      <SkipLink />
      <PageTitle />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route element={<RedirectSignedIn />}>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route element={<RequireStage stage="password_ok" />}>
          <Route path="/consent" element={<ConsentPage />} />
          <Route path="/enroll" element={<EnrollmentPage />} />
          <Route path="/challenge" element={<ChallengePage />} />
          <Route path="/result/:attemptId" element={<ResultPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/delete-account" element={<DeleteAccountPage />} />
        </Route>

        <Route element={<RequireStage stage="verified" />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/rebuild-profile" element={<RebuildProfilePage />} />
          <Route path="/lab" element={<LabPage />} />
          <Route path="/inspect/:source/:id" element={<InspectPage />} />
          <Route path="/someone-else" element={<SomeoneElsePage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}
