import { Route, Routes } from 'react-router'
import { RegisterPage } from '../features/auth/RegisterPage'
import { SignInPage } from '../features/auth/SignInPage'
import { ChallengePage } from '../features/challenge/ChallengePage'
import { ResultPage } from '../features/challenge/ResultPage'
import { EnrollmentPage } from '../features/enrollment/EnrollmentPage'
import { LandingPage } from '../features/landing/LandingPage'
import { ProfilePage } from '../features/profile/ProfilePage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/enroll" element={<EnrollmentPage />} />
      <Route path="/challenge" element={<ChallengePage />} />
      <Route path="/result/:attemptId" element={<ResultPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Routes>
  )
}
