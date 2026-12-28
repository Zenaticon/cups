import { createAuthClient } from "better-auth/react";
import { usernameClient, twoFactorClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
export const auth = createAuthClient({
  plugins: [usernameClient(), twoFactorClient(), passkeyClient()],
});
