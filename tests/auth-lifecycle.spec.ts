import { test, expect } from "@playwright/test";
import { Database } from "../server/database/database";
import { Accounts } from "../server/auth/accounts";
import { digest } from "../server/auth/email";

test("confirma el correo, restaura sesiones de la base de datos y revoca al recuperar la contraseña", async () => {
  const db = new Database();
  try {
    await db.initialize();
    const accounts = new Accounts(db, []);
    const session = await accounts.register("accounts-test", {
      name: "Prueba de cuenta",
      role: "owner",
      email: "recovery@example.test",
      password: "Inicial12345",
    });
    const inbox = () =>
      accounts.email.localInbox("accounts-test", session.user.id);
    const tokenFrom = (message: { text: string }) =>
      message.text.match(/token=([a-f0-9]{64})/)![1];
    expect((await inbox())[0].text).toContain("Confirmar correo");
    await accounts.verify(tokenFrom((await inbox())[0]));
    expect(accounts.user("accounts-test", session.token)?.emailVerified).toBe(
      true,
    );
    const databaseSession = await db.sql.query<{ token_hash: string }>(
      "SELECT token_hash FROM auth_session",
    );
    expect(databaseSession.rows[0].token_hash).toBe(digest(session.token));
    const restarted = new Accounts(db, await db.loadAccounts());
    await restarted.loadSessions();
    expect(restarted.user("accounts-test", session.token)?.id).toBe(
      session.user.id,
    );
    expect(restarted.user("another-namespace", session.token)).toBeNull();
    await restarted.forgot("accounts-test", session.user.email, "web");
    const reset = (await inbox()).find((mail) =>
      mail.subject.startsWith("Restablece"),
    );
    expect(reset.text).toContain("30 minutos");
    const token = tokenFrom(reset);
    await restarted.reset(token, "Nueva12345");
    await expect(restarted.reset(token, "Otra12345")).rejects.toThrow(
      /ya se utilizó/,
    );
    expect(restarted.user("accounts-test", session.token)).toBeNull();
    await expect(
      restarted.login(
        "accounts-test",
        session.user.email,
        "Inicial12345",
        "web",
      ),
    ).rejects.toThrow();
    const current = await restarted.login(
      "accounts-test",
      session.user.email,
      "Nueva12345",
      "web",
    );
    await restarted.logout("accounts-test", current.token);
    const afterLogout = new Accounts(db, await db.loadAccounts());
    await afterLogout.loadSessions();
    expect(afterLogout.user("accounts-test", current.token)).toBeNull();
  } finally {
    await db.close();
  }
});
