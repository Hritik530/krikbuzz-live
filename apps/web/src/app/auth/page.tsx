"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { api, ApiClientError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";

export default function AuthPage() {
  const router = useRouter();
  const { setSession } = useAuthStore();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "signup"
          ? await api.signup({ name: name.trim(), email: email.trim(), password })
          : await api.login({ email: email.trim(), password });
      setSession(res.token, res.user);
      router.push("/");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Authentication failed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6 sm:py-10">
      <div className="rounded-lg border border-line bg-white p-6 sm:p-8 shadow-card">
        <div className="flex flex-col items-center text-center mb-6">
          <svg
            width="40"
            height="40"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="mb-3"
          >
            <rect width="32" height="32" rx="8" fill="#009879" />
            <circle cx="16" cy="16" r="9" fill="#FFFFFF" />
            <path
              d="M11 10.5C13.8 13.5 13.8 18.5 11 21.5M21 10.5C18.2 13.5 18.2 18.5 21 21.5"
              stroke="#009879"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <circle cx="16" cy="16" r="2" fill="#009879" />
          </svg>
          <h1 className="text-xl font-bold text-ink-primary">
            {mode === "login" ? "Login to Krikbuzz Live" : "Create your Fan Account"}
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Submit over predictions, climb the leaderboard, and join live fan chat.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-md border border-line bg-surface-subtle p-1 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={cn(
              "rounded py-1.5 text-xs font-bold transition",
              mode === "login"
                ? "bg-brand text-white shadow-sm"
                : "text-ink-secondary hover:text-ink-primary",
            )}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={cn(
              "rounded py-1.5 text-xs font-bold transition",
              mode === "signup"
                ? "bg-brand text-white shadow-sm"
                : "text-ink-secondary hover:text-ink-primary",
            )}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-ink-primary mb-1">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-md border border-line bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-ink-primary mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-md border border-line bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-ink-primary mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "Minimum 8 characters" : "Your password"}
              className="w-full rounded-md border border-line bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-50 transition"
          >
            {loading ? "Please wait..." : mode === "login" ? "Login" : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
