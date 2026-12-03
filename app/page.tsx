import { redirect } from "next/navigation"

// app.creaivelabs.com is the product, not a marketing page (that lives on
// www.creaivelabs.com). The installed web app and the iOS/Android shells open
// "/", so send everyone to sign in; /login forwards signed-in users to their
// dashboard, and links to /signup for new businesses.
export default function Home() {
  redirect("/login")
}
