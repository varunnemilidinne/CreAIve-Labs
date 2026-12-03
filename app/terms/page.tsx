export default function TermsOfService() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "60px 24px", fontFamily: "system-ui", color: "#ccc", background: "#030303", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, color: "#fff", marginBottom: 8 }}>Terms of Service</h1>
      <p style={{ color: "#555", fontSize: 14, marginBottom: 40 }}>Last updated: May 2026</p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>1. Acceptance of Terms</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          By accessing or using creAIve Labs ("the Service"), you agree to be bound by these Terms of Service. The Service is operated by creAIve Labs / Index Systems. If you do not agree to these terms, do not use the Service.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>2. Description of Service</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          creAIve Labs is an AI-powered marketing and business management platform for local businesses including restaurants, salons, contractors, and landscapers. The Service includes social media automation, customer review management, SMS marketing, and business analytics tools.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>3. Account Registration</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          You must provide accurate and complete information when creating an account. You are responsible for maintaining the security of your account credentials. You must notify us immediately of any unauthorized use of your account.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>4. Subscription and Billing</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          The Service is offered on a subscription basis. Subscriptions include a 14-day free trial. After the trial period, you will be charged the applicable subscription fee. You may cancel at any time through the billing portal. Refunds are not provided for partial billing periods.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>5. Social Media Integrations</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          The Service integrates with third-party platforms including TikTok, Instagram, Facebook, and Google. By connecting these accounts, you authorize creAIve Labs to publish content on your behalf. You remain responsible for all content published through the Service. You must comply with each platform's terms of service.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>6. Acceptable Use</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          You agree not to use the Service to publish illegal, harmful, or deceptive content. You agree not to attempt to reverse engineer, scrape, or misuse the platform. We reserve the right to suspend accounts that violate these terms.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>7. Data and Privacy</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          Your use of the Service is also governed by our <a href="/privacy" style={{ color: "#e05555" }}>Privacy Policy</a>. We collect and process business data, customer contact information, and platform credentials solely to provide the Service.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>8. Limitation of Liability</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          creAIve Labs is provided "as is" without warranties of any kind. We are not liable for any indirect, incidental, or consequential damages arising from your use of the Service, including losses from third-party platform API changes or downtime.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>9. Termination</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          We may terminate or suspend your account at any time for violation of these terms. You may cancel your subscription at any time. Upon termination, your access to the Service will cease and your data may be deleted after 30 days.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>10. Changes to Terms</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          We may update these Terms at any time. Continued use of the Service after changes constitutes acceptance of the new Terms. We will notify users of material changes via email.
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 12 }}>11. Contact</h2>
        <p style={{ lineHeight: 1.7, fontSize: 15 }}>
          For questions about these Terms, contact us at <a href="mailto:hello@creaivelabs.com" style={{ color: "#e05555" }}>hello@creaivelabs.com</a>.
        </p>
      </section>

      <div style={{ marginTop: 60, paddingTop: 24, borderTop: "1px solid #111", display: "flex", gap: 24 }}>
        <a href="/privacy" style={{ color: "#555", fontSize: 13, textDecoration: "none" }}>Privacy Policy</a>
        <a href="/" style={{ color: "#555", fontSize: 13, textDecoration: "none" }}>Home</a>
      </div>
    </div>
  )
}
