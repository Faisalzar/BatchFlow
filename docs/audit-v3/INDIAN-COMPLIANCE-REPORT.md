# BatchFlow — Indian Compliance & Legal Readiness Report

**Jurisdiction Focus:** India (`IN`)  
**Note:** Operational engineering documentation based on verified codebase behavior; not a formal legal opinion or audit certification.

---

## 1. Applicable Indian Frameworks Checked

| Framework | Context & Verified State | Status |
| :--- | :--- | :--- |
| **DPDP Act, 2023 & DPDP Rules, 2025** | MeitY notified the DPDP Rules, 2025 on **Nov 13, 2025** under a staggered timeline (DPBI operational Nov 2025; Consent Managers Nov 2026; fiduciary notice, security safeguards, breach reporting & erasure obligations May 2027). BatchFlow now publishes a plain-language [`/privacy`](/privacy) notice detailing collected Tutor, Parent, Student, and Contact data, multi-tenant RLS isolation, children/student non-self-registration safeguards, zero ad-retargeting, and deletion/correction contact channels. | **PARTIAL** (technical notice & contact channel live; formal entity name, address, Grievance Officer SLA & retention schedule await owner confirmation in `UNVERIFIED-INFORMATION.md`) |
| **Cookies & Consent Banner Check** | Codebase contains zero third-party ad pixels, GA4, Meta Pixel, or Clarity trackers. Only strictly necessary cookies/storage (auth sessions, student portal HMAC cookies, theme preference, registration OTP lock state) are used. Per V3.0 guidance, **no unnecessary cookie banner** was added. | **PASS** |
| **IT Act, 2000 & Intermediary Rules** | [`/terms`](/terms) defines tutor OTP verification, parent/student credential provisioning, anti-corruption write-once audit locks, and prohibited abuse (scraping, proxy QR bypass). | **PARTIAL** (formal Grievance Officer details pending owner confirmation) |
| **Consumer Protection / Payment Transparency** | [`/refund-policy`](/refund-policy) clearly distinguishes direct student tuition fees (paid directly to coaching tutors via UPI QR / cash at ₹0 BatchFlow cut) from BatchFlow SaaS subscriptions & duplicate-charge reversals. | **PASS** (will expand once 4-tier Cashfree billing is approved & built) |
| **GST / Invoice Display Readiness** | Current pricing on `/` displays `₹0`, `₹399`, `₹999` without claiming fake GSTIN or tax registration numbers. | **REQUIRES CLIENT CONFIRMATION** (confirm GST registration status before adding billing invoices) |
