import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export interface User {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  district?: string;
  state?: string;
  village?: string;
  farm_size?: number;
  green_certified?: boolean;
  green_credits?: number;
  crops?: string[];
  role: 'farmer' | 'admin' | 'manager';
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (phone: string, pin: string) => Promise<{ success: boolean; error?: string }>;
  register: (data: RegisterData) => Promise<{ success: boolean; error?: string; isNewUser?: boolean }>;
  googleSignIn: (profile: GoogleProfile) => Promise<{ success: boolean; error?: string; isNewUser?: boolean }>;
  logout: () => void;
  isAuthenticated: boolean;
}

interface RegisterData {
  name: string; phone: string; pin: string;
  village?: string; district?: string; state?: string; farm_size?: number;
}

interface GoogleProfile {
  googleId: string; email: string; name: string; picture?: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Load saved auth on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('krishihub_token');
    const savedUser = localStorage.getItem('krishihub_user');

    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser));
    }
    setLoading(false);
  }, []);

  const saveAuth = (token: string, user: User) => {
    setToken(token);
    setUser(user);
    localStorage.setItem('krishihub_token', token);
    localStorage.setItem('krishihub_user', JSON.stringify(user));
  };

  const login = async (phone: string, pin: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const response = await fetch(`${API_URL}/api/v1/auth/farmer/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin }),
      });
      const data = await response.json();
      if (!response.ok) return { success: false, error: data.error || 'Login failed' };
      saveAuth(data.token, data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: 'Network error. Please try again.' };
    }
  };

  const register = async (d: RegisterData): Promise<{ success: boolean; error?: string }> => {
    try {
      const response = await fetch(`${API_URL}/api/v1/auth/farmer/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d),
      });
      const data = await response.json();
      if (!response.ok) return { success: false, error: data.error || 'Registration failed' };
      saveAuth(data.token, data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: 'Network error. Please try again.' };
    }
  };

  const googleSignIn = async (profile: GoogleProfile): Promise<{ success: boolean; error?: string; isNewUser?: boolean }> => {
    // If Supabase is configured, use real OAuth
    const { supabase: sb, isSupabaseConfigured } = await import('../lib/supabase');
    if (isSupabaseConfigured() && sb) {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) return { success: false, error: error.message };
      return { success: true }; // browser will redirect
    }
    // Fallback: demo/mock via API
    try {
      const response = await fetch(`${API_URL}/api/v1/auth/google`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      const data = await response.json();
      if (!response.ok) return { success: false, error: data.error || 'Google sign-in failed' };
      saveAuth(data.token, data.user);
      return { success: true, isNewUser: data.isNewUser };
    } catch (error) {
      return { success: false, error: 'Network error. Please try again.' };
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('krishihub_token');
    localStorage.removeItem('krishihub_user');
  };

  return (
    <AuthContext.Provider
      value={{
        user, token, loading,
        login, register, googleSignIn, logout,
        isAuthenticated: !!token && !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
