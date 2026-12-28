import { handleResetPassword } from "../../lib/passwordReset.js";

export async function onRequestPost(context) {
  return handleResetPassword(context);
}
