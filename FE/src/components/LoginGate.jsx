"use client";

// auth.user: undefined = sesi masih diperiksa, null = belum login.
export function LoginGate({ user, signIn, message = "Masuk dulu untuk melanjutkan." }) {
  if (user !== null) return null;

  return (
    <div className="login-gate">
      <p>{message}</p>
      <button type="button" className="button button--primary button--small" onClick={signIn}>
        Masuk dengan Google
      </button>
    </div>
  );
}
