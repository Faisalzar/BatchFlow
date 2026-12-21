# BatchFlow — Unverified Information & Client Confirmation Log

Per V3.0 Strict Accuracy Rules, **none** of the following missing items were guessed, fabricated, or inserted into public metadata or legal pages. Owner confirmation is required before publishing them:

---

## 1. Business & Legal Entity Details (`REQUIRES CLIENT CONFIRMATION`)

1. **Legal Entity / Proprietor Name:** Confirmed brand is `BatchFlow` (`batchflowofficial@gmail.com` / `zariwalafaisal@gmail.com`), but registered sole proprietorship / LLP / Pvt Ltd legal name is **not** stored in the codebase.
2. **Physical Office / Registered Address:** Not present in the repository (hence `LocalBusiness` / `PostalAddress` JSON-LD was omitted).
3. **GSTIN Status:** Unknown whether BatchFlow has a GST registration or operates below threshold (`₹0`/`₹399`/`₹999` prices are shown; tax treatment and invoice GSTIN await confirmation—especially before integrating Cashfree).
4. **Designated DPDP Grievance Officer & Response SLA:** No named Grievance Officer or SLA (e.g., 24h / 72h / 15-day resolution timeline) is defined in the codebase, so `/privacy` lists only the verified support email (`zariwalafaisal@gmail.com`) and phone (`+91 88796 06491`) without inventing a fake SLA.
5. **Formal Data Retention Periods:** Exact retention durations in days/years for closed coaching workspaces, contact inquiries, and admin audit logs are not coded into DB cleanup jobs yet (only cron `/api/cron/auto-absent` is present).

---

## 2. Social & Commercial Proof (`REQUIRES CLIENT CONFIRMATION`)

- **Custom Production Domain:** Currently live at temporary Vercel host `https://batchflow-app.vercel.app`; update `NEXT_PUBLIC_SITE_URL` when migrating to the permanent domain.
- **Official Social Profiles (`sameAs`):** No Instagram, LinkedIn, YouTube, or X URLs are present in the codebase.
- **Verified Customer Testimonials / Logos:** Homepage uses authentic product metrics and UI showcases without fake Google reviews or `AggregateRating` markup.

---

## 3. Pending User Approval Item

- **4-Tier Pricing + 14-Day Trial + Cashfree Payment Gateway:** Held per user instruction (`"once its done, then ask me or confirm with me to build the payment one"`). Ready to start immediately upon user confirmation!
