export default function PrivacyPolicy() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "60px 24px", fontFamily: "system-ui", color: "#ccc", background: "#030303", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, color: "#fff", marginBottom: 8 }}>Privacy Policy</h1>
      <p style={{ color: "#555", fontSize: 14, marginBottom: 40 }}>Last updated: May 2026</p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Overview</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          creAIve Labs Business ("the App") is operated by creAIve Labs. This policy explains how we collect, use, and protect your information when you use our business management platform.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Information We Collect</h2>
        <ul style={{ lineHeight: 2, fontSize: 15, paddingLeft: 20 }}>
          <li>Email address and account credentials</li>
          <li>Business data you enter (jobs, clients, projects, invoices)</li>
          <li>GPS location (crew members only, while app is in use)</li>
          <li>Photos uploaded for job documentation</li>
          <li>Time and attendance records</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>How We Use Your Information</h2>
        <ul style={{ lineHeight: 2, fontSize: 15, paddingLeft: 20 }}>
          <li>To provide and operate the app's features</li>
          <li>To display crew locations to authorized business owners</li>
          <li>To process and store business records</li>
          <li>To authenticate users and maintain security</li>
        </ul>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Data Storage</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          All data is stored securely using Supabase (PostgreSQL) with encrypted connections. Job photos are automatically deleted after 48 hours. GPS location data is only retained while crew members are actively using the app.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Location Data</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          GPS location is collected only from crew members while they are actively using the Crew App feature. Location data is shared with the business owner and is used solely for fleet management purposes. Location tracking stops when the crew member signs out.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Facebook / Meta Integration</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15, marginBottom: 12 }}>
          creAIve Labs allows business owners to optionally connect their Facebook Ad Account to manage advertising campaigns from within the platform. When you connect your Facebook account, we request the following permissions:
        </p>
        <ul style={{ lineHeight: 2, fontSize: 15, paddingLeft: 20, marginBottom: 12 }}>
          <li><strong style={{ color: "#fff" }}>ads_management</strong> — to create and manage ad campaigns on your behalf</li>
          <li><strong style={{ color: "#fff" }}>ads_read</strong> — to read campaign performance data (spend, reach, impressions)</li>
          <li><strong style={{ color: "#fff" }}>business_management</strong> — to access your Business Manager account</li>
          <li><strong style={{ color: "#fff" }}>pages_read_engagement</strong> — to read your Facebook Page information</li>
        </ul>
        <p style={{ lineHeight: 1.7, fontSize: 15, marginBottom: 12 }}>
          We use this access solely to create and display ad campaigns within the creAIve Labs dashboard on your behalf. We do not share your Facebook data with any third parties, and we do not use it for any purpose other than operating the advertising management features you have requested.
        </p>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          Your Facebook access token is stored securely and encrypted. You can disconnect your Facebook account at any time from the Marketing section of your dashboard, or by revoking access directly from your <a href="https://www.facebook.com/settings?tab=applications" target="_blank" rel="noreferrer" style={{ color: "#50c8a0" }}>Facebook App Settings</a>. Upon disconnection, your token is immediately deleted from our systems.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Data Deletion</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          You can request deletion of all your data, including any connected Facebook tokens and ad account information, at any time by contacting us at <a href="mailto:hello@creaivelabs.com" style={{ color: "#50c8a0" }}>hello@creaivelabs.com</a> or by visiting <a href="https://app.creaivelabs.com/delete-account" style={{ color: "#50c8a0" }}>app.creaivelabs.com/delete-account</a>. We will process all deletion requests within 30 days.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Data Sharing</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          We do not sell or share your data with third parties. Data is only shared between authorized users within the same business account.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Your Rights</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          You may request deletion of your account and all associated data at any time by contacting us at <a href="mailto:hello@creaivelabs.com" style={{ color: "#50c8a0" }}>hello@creaivelabs.com</a>.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>Contact</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          For privacy questions, contact us at:<br />
          <a href="mailto:hello@creaivelabs.com" style={{ color: "#50c8a0" }}>hello@creaivelabs.com</a><br />
          <a href="https://app.creaivelabs.com" style={{ color: "#50c8a0" }}>app.creaivelabs.com</a><br /><br />
          <strong style={{ color: "#fff" }}>creAIve Labs</strong><br />
          13503 Copper Bed Rd<br />
          Herndon, VA 20171<br />
          United States
        </p>
      </section>
    </div>
  )
}
