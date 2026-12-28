import { handleForgotPassword } from "../../lib/passwordReset.js";

export async function onRequestPost(context) {
  return handleForgotPassword(context);
}
