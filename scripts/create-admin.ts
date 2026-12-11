import { closeAuthClient, makeAuth } from "../lib/auth";
async function provision() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_INITIAL_PASSWORD;
  if (!email || !password || password.length < 12)
    throw new Error(
      "Set ADMIN_EMAIL and a unique ADMIN_INITIAL_PASSWORD of at least 12 characters.",
    );
  await makeAuth(true).api.signUpEmail({
    body: { email, password, name: "Studio administrator" },
  });
  console.log(
    "Studio administrator created. Remove ADMIN_INITIAL_PASSWORD from your environment.",
  );
}
provision()
  .catch(() => {
    console.error(
      "Could not create the studio administrator. Check configuration, database access, and whether the account exists.",
    );
    process.exitCode = 1;
  })
  .finally(closeAuthClient);
