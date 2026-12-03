// Shown under "Sign Out" in every business dashboard: notification settings
// (promotion opt-in, Apple guideline 4.5.4) and account deletion (5.1.1(v)).
export default function DeleteAccountLink({ style }: { style?: React.CSSProperties }) {
  const link: React.CSSProperties = { fontSize: 11, color: "#666", textDecoration: "underline" }
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 12, padding: "8px 0 0", ...style }}>
      <a href="/settings/notifications" style={link}>Notifications</a>
      <a href="/delete-account" style={link}>Delete account</a>
    </div>
  )
}
