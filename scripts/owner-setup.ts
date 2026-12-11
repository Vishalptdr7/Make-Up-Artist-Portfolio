import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { z } from "zod";
import { closeAuthClient, makeAuth } from "../lib/auth";

async function setup() {
  const email = z.email().parse(process.env.ADMIN_EMAIL?.trim().toLowerCase());
  const url = new URL("/admin/setup", process.env.BETTER_AUTH_URL);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("Use HTTPS or a local loopback URL for owner setup.");
  }
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--out")) {
    throw new Error("Use npm run owner:setup or add -- --out <private-file.md>.");
  }
  let token: string | undefined;
  const auth = makeAuth(true, (value) => { token = value; });
  const context = await auth.$context;
  if (!(await context.internalAdapter.findUserByEmail(email))) {
    await auth.api.signUpEmail({ body: { email, password: randomBytes(48).toString("base64url"), name: "Portfolio owner" } });
  }
  await auth.api.requestPasswordReset({ body: { email } });
  if (!token) throw new Error("The configured owner account could not be prepared.");
  url.hash = new URLSearchParams({ token }).toString();
  const text = "# Private owner access\n\n[Choose your owner password](" + url.href + ")\n\n" +
    "Owner login: " + email + "\n\nThis private link works once and expires in one hour. " +
    "After choosing your password, sign in at " + url.origin + "/admin. " +
    "A trusted person with server access can issue a fresh link with `npm run owner:setup`.\n";
  if (args.length) {
    await writeFile(args[1], text, { flag: "wx", mode: 0o600 });
    console.log("Private owner setup link written to the selected file. It expires in one hour.");
  } else {
    process.stdout.write(text);
  }
}
setup().catch(() => {
  console.error("Could not issue the owner setup link. Check the owner email, local or HTTPS origin, auth secret, MongoDB connection and output filename.");
  process.exitCode = 1;
}).finally(closeAuthClient);
