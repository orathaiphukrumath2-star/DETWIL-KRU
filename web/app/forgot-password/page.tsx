import { redirect } from "next/navigation";

// Members sign in with Google now; old password links lead to the sign-in page.
export default function RetiredPasswordPage() {
  redirect("/studio");
}
