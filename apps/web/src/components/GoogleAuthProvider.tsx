'use client';
import { GoogleOAuthProvider } from '@react-oauth/google';

// Set NEXT_PUBLIC_GOOGLE_CLIENT_ID in your .env.local to enable real Google OAuth
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

export default function GoogleAuthProvider({ children }: { children: React.ReactNode }) {
  if (!CLIENT_ID) {
    // No client ID configured — render children without Google provider
    return <>{children}</>;
  }
  return (
    <GoogleOAuthProvider clientId={CLIENT_ID}>
      {children}
    </GoogleOAuthProvider>
  );
}
