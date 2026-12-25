"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Activity, AlertCircle } from "lucide-react";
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
      setError(err instanceof ApiClientError ? err.message : "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="rounded-3xl border border-pitch-800 bg-pitch-900 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-turf-500/15 border border-turf-500/40 text-turf-400 mb-3">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white">
            {mode === "login" ? "Sign in to Krikbuzz Live" : "Create your Fan Account"}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Submit over predictions, climb the leaderboard, and join live fan chat.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-pitch-700 bg-pitch-950 p-1 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={cn(
              "rounded-lg py-1.5 text-xs font-semibold transition",
              mode === "login" ? "bg-turf-600 text-white" : "text-slate-400 hover:text-white",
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
              "rounded-lg py-1.5 text-xs font-semibold transition",
              mode === "signup" ? "bg-turf-600 text-white" : "text-slate-400 hover:text-white",
            )}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1">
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
                className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-turf-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-turf-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1">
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
              className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-turf-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-turf-600 py-2.5 text-sm font-semibold text-white hover:bg-turf-500 disabled:opacity-50 transition"
          >
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
