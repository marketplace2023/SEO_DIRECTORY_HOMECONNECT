import { apiEndpoint } from "@/lib/api";
import type { AuthResult, AuthSession, AuthUser, RegisterInput } from "./types";
export function authKey(): string {
  return `servinexo.auth.${localStorage.getItem("servinexo.demo-session") || "default"}`;
}
export function readToken(): string {
  try {
    return localStorage.getItem(authKey()) || "";
  } catch {
    return "";
  }
}
export function saveToken(token: string) {
  try {
    if (token) localStorage.setItem(authKey(), token);
    else localStorage.removeItem(authKey());
  } catch {
    /* The current session remains in memory. */
  }
}
export async function authRequest<T>(path: string, body?: unknown): Promise<T> {
  const unavailable = "No pudimos conectar con el servicio de cuentas. Inténtalo de nuevo.";
  const token = readToken();
  const response = await fetch(apiEndpoint("/api/auth/" + path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  }).catch(() => { throw Error(unavailable); });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(new Error(
      data?.error || unavailable,
    ), { status: response.status, secondFactor: data?.secondFactor === true });
  if (!data) throw Error(unavailable);
  return data;
}
export const loginAccount = (
  email: string,
  password: string,
  application: string,
  code?: string,
) => authRequest<AuthResult>("login", { email, password, application, code });
export const registerAccount = (input: RegisterInput, marketplace = false) =>
  authRequest<AuthResult>("register", { ...input, marketplace });
export const redeemContractorHandoff = (handoff: string) =>
  authRequest<AuthSession>("contractor-handoff", { handoff });
export const loadAccount = () => authRequest<{ user: AuthUser }>("me");
