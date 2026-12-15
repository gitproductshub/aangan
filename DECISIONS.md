# DECISIONS (approved after the PDF; these win over the PDF)

Format: date, decision, who approved.

## Approved before development (all are also inside docs/Aangan-Panels-aur-Functionality-v5.pdf)
- 2026-12-11 Agreement system everywhere members share property/project/customer/work (V4 points 1-7). Owner.
- 2026-12-12 Owner gets rotating broker list (V4 point 8). Owner.
- 2026-12-12 Super Admin "Aangan ki apni property" with saved/draft and 3 publish options (V4 point 9). Owner.
- 2026-12-12 No password: Google + Email OTP; 2FA for admin/staff; speed targets; scalable architecture;
  knip dead-code cleanup; free hosting in development, Hostinger KVM 2 Mumbai after (V4 point 10). Owner.
- 2026-12-12 Push notifications for all roles (V4 point 11). Owner.
- 2026-12-12 API versioning /api/v1 (V4 point 12). Frontend easy to replace: tokens/components/screens (V4 point 13). Owner.
- 2026-12-12 Development method: design-reference, CLAUDE.md, PROGRESS.md, small phases, 2-try rule (V4 point 14). Owner.
- 2026-12-15 PROGRESS.md with overall % and fixed weights (V5 point 15). Owner.
- 2026-12-15 Testing PDF after every phase (V5 point 16). Owner.
- 2026-12-15 Payment Service with adapters UPI (QR) / Razorpay / Cashfree, switch from Super Admin (V5 point 17). Owner.
- 2026-12-15 UPI QR startup mode, UTR + 24-hour provisional plan, locked (V5 point 18). Owner.
- 2026-12-15 PWA silent auto-update, min-version check, zero-downtime deploy (V5 point 19). Owner.
- 2026-12-15 Messaging/OTP Service with adapters; phone OTP later (V5 point 20). Owner.
- 2026-12-15 One person, one demo rules (V5 point 21). Owner.
- 2026-12-15 Everything real from day one (real Google login, email OTP, database, storage, push); no mock/demo shortcuts; ask owner for IDs/keys with exact steps, paste only in hosting Environment Variables (CLAUDE.md section 11). Owner.
- 2026-12-15 Demo expired: login -> plan + payment screen, data kept (V5 point 22). Owner.
- 2026-12-15 Device lock: 1 phone + 1 computer for business roles, auto logout old device, 2FA ON/OFF per role by Super Admin, always ON for admin/staff (V5 point 23). Owner.
- 2026-12-15 Advance security table, applied in every phase (V5 point 24). Owner.
- 2026-12-15 Super Admin Payment Settings screen approved: design-reference/SuperAdmin-Payment-Settings.html. Owner.

## Not now (Phase 2 / later, do not build)
- WhatsApp-bot property listing.
- Connecting MSG91 or any SMS/WhatsApp OTP provider (only the adapter architecture now).
- Demo invite-code-only mode as default (owner said no).

## Technical decisions (Claude Code writes here, with reason)

## Suggestions (not approved, do not build)
