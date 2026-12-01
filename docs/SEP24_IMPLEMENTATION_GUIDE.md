# Jumpa Stellar SEP-10 & SEP-24 Hosted Ramps — Step-by-Step Implementation Guide

This document records the complete implementation and verification of Jumpa's **SEP-1 / SEP-10 / SEP-24 Hosted Anchor** integration on Stellar (Tranche 3 completion).

---

## 1. Architecture Overview

```mermaid
flowchart TD
    User(["User in Jumpa Chat"]) -->|"Launch SEP-24 Anchor"| Sheet["Sep24Sheet (components/ramps/sep24-sheet.tsx)"]
    Sheet -->|"1. GET /api/v1/stellar/sep24/info"| Info["SEP-1 stellar.toml + SEP-24 /info"]
    Sheet -->|"2. Enter 4-digit PIN"| Pin["TransferPinSheet"]
    Pin -->|"3. POST /api/v1/stellar/sep24/initiate"| Init["SEP-10 Challenge-Response + SEP-24 Interactive"]
    Init -->|"Verify via WebAuth.readChallengeTx & Sign"| Anchor["Stellar SEP-24 Anchor (Anclap / MoneyGram / TestAnchor)"]
    Init -->|"Create PENDING ONRAMP/OFFRAMP"| Mongo[("MongoDB Transaction Ledger")]
    Anchor -->|"4. Return interactive_customer_info_needed URL"| Iframe["Embedded Anchor Portal (iframe + new-tab fallback)"]
    Iframe -->|"5. Poll /status + postMessage"| Status["GET /api/v1/stellar/sep24/status"]
    Anchor -->|"5b. Signed Webhook (X-Stellar-Signature)"| Webhook["POST /api/v1/stellar/sep24/callback"]
    Status -->|"6. If withdrawal pending_user_transfer_start"| Withdraw["POST /api/v1/stellar/sep24/withdraw-submit (Fee Bump)"]
    Withdraw -->|"Submit XDR via sponsoredSubmit"| Horizon["Stellar Horizon Mainnet / Testnet"]
    Webhook --> Mongo
    Status --> Mongo
    Horizon -->|"Stellar Expert Receipt Link"| User
```

---

## 2. Step-by-Step Implementation Record

### Step 1: SEP-1 Client Domain Discovery (`/.well-known/stellar.toml`)
* **File:** [`app/.well-known/stellar.toml/route.ts`](../app/.well-known/stellar.toml/route.ts)
* Serves Jumpa's `stellar.toml` with `Content-Type: text/plain; charset=utf-8` and `Access-Control-Allow-Origin: *`.
* Publishes Jumpa's `SIGNING_KEY` (derived from `STELLAR_CLIENT_DOMAIN_SIGNING_KEY` or `STELLAR_CLIENT_DOMAIN_PUBLIC_KEY`), fee account (`ACCOUNTS`), and `[DOCUMENTATION]` metadata.
* Makes `usejumpa.com` compliant with SEP-10 `client_domain` attribution required by institutional anchors such as MoneyGram Access.

### Step 2: Environment Configuration & Unified Transaction Ledger
* **Files:** [`lib/environment.ts`](../lib/environment.ts), [`models/Transaction.ts`](../models/Transaction.ts)
* Added SEP-10/SEP-24 environment variables:
  * `STELLAR_CLIENT_DOMAIN` (default: `usejumpa.com`)
  * `STELLAR_CLIENT_DOMAIN_SIGNING_KEY` (optional Ed25519 secret for `client_domain` co-signing)
  * `STELLAR_CLIENT_DOMAIN_PUBLIC_KEY` (optional explicit public key for `stellar.toml`)
  * `SEP24_ANCLAP_DOMAIN` (default: `api.anclap.com` — live Mainnet open SEP-24 anchor)
  * `SEP24_MONEYGRAM_DOMAIN` (default: `stellar.moneygram.com` — Mainnet USDC, plug-and-play once allowlisted)
  * `SEP24_TESTANCHOR_DOMAIN` (default: `testanchor.stellar.org` — SDF Testnet reference anchor)
  * `SEP24_CUSTOM_ANCHOR_DOMAIN` (optional override for any additional Mainnet SEP-24 anchor)
* Extended `Transaction.rampDetails` in `models/Transaction.ts` with `sep24TransactionId`, `sep24InteractiveUrl`, `anchorDomain`, `anchorStatus`, `withdrawAnchorAccount`, `withdrawMemo`, `withdrawMemoType`, and `moreInfoUrl`, plus a sparse index on `rampDetails.sep24TransactionId`.

### Step 3: Standards-Compliant SEP-10 & SEP-24 Clients
* **Files:** [`lib/chains/stellar/sep10.ts`](../lib/chains/stellar/sep10.ts), [`lib/chains/stellar/sep24.ts`](../lib/chains/stellar/sep24.ts)
* **`resolveAnchorConfig(domain)`**: Resolves and caches (5-minute TTL) `WEB_AUTH_ENDPOINT`, `TRANSFER_SERVER_SEP0024`, `SIGNING_KEY`, and `NETWORK_PASSPHRASE` via `StellarSdk.StellarToml.Resolver.resolve`.
* **`authenticateSep10(...)`**:
  1. Requests a SEP-10 challenge XDR from `WEB_AUTH_ENDPOINT`.
  2. Cryptographically verifies the challenge using `StellarSdk.WebAuth.readChallengeTx` against the anchor's `SIGNING_KEY`, network passphrase, and domain.
  3. Signs with the user's Stellar keypair (and co-signs with Jumpa's `client_domain` keypair when required).
  4. Exchanges the signed XDR for a SEP-10 JWT bearer token.
* **`verifyAnchorWebhookSignature(...)`**: Verifies Ed25519 webhook signatures (`X-Stellar-Signature: t=<ts>, s=<sig>` and raw base64 `X-Anchor-Signature`) against the anchor's `SIGNING_KEY` with a strict 5-minute replay protection window.
* **`sep24.ts`**: Implements `getSep24Info`, `initiateSep24Interactive`, `getSep24Transaction`, and `mapSep24StatusToLedgerStatus`.

### Step 4: Backend API Routes
Under `app/api/v1/stellar/sep24/`:
1. **`GET /api/v1/stellar/sep24/info`** — Returns anchor presets and live SEP-24 `/info` assets & limits.
2. **`POST /api/v1/stellar/sep24/initiate`** — Verifies active session + 4-digit PIN (`verifyWalletPin`), executes SEP-10 auth + SEP-24 interactive session request, writes a `PENDING` `ONRAMP`/`OFFRAMP` record to MongoDB, and returns the live `interactiveUrl` + `sep10Token`.
3. **`GET /api/v1/stellar/sep24/status`** — Polls the anchor's `/transaction?id=...` endpoint, syncs `anchorStatus`, withdrawal memo/destination, `txHash`, and Stellar Expert `explorerUrl` to MongoDB, invalidates balance cache, and triggers notifications + referral checks upon settlement.
4. **`POST /api/v1/stellar/sep24/withdraw-submit`** — For withdrawals in `pending_user_transfer_start`, signs the user's Stellar payment with the anchor's exact `withdraw_memo` (`text`/`id`/`hash`) and broadcasts via `sponsoredSubmit` (Jumpa Fee Bump) so the user pays zero XLM gas.
5. **`POST /api/v1/stellar/sep24/callback`** — Webhook listener verifying anchor Ed25519 signatures + 5-minute replay window before updating MongoDB and notifying the user.

### Step 5: Live UI & AI Tool Integration
* **Files:** [`components/ramps/sep24-sheet.tsx`](../components/ramps/sep24-sheet.tsx), [`components/chat/sep24-card.tsx`](../components/chat/sep24-card.tsx), [`lib/ai/tools.ts`](../lib/ai/tools.ts), [`lib/ai/tool-executor.ts`](../lib/ai/tool-executor.ts), [`lib/ai/jumpaAgent.ts`](../lib/ai/jumpaAgent.ts)
* Replaced the previous `setTimeout` testnet mock with a real PIN-gated SEP-10 → SEP-24 interactive flow.
* Renders the anchor's live `interactiveUrl` inside an `<iframe>` with an **"Open in new tab"** fallback for anchors that send `X-Frame-Options: DENY`.
* Listens for SEP-24 `postMessage` events, polls `/status` every 5 seconds, exposes the gasless **"Send to Anchor"** withdrawal CTA when `pending_user_transfer_start` is reached, and links settled hashes to Stellar Expert.

---

## 3. Verification & Test Results

Verified passing on **1 December 2026**:
* **Unit suite (4/4 passed):** Anchor preset/domain resolution, `X-Stellar-Signature` verification + tampered body rejection + wrong key rejection + 5-minute replay rejection, raw base64 `X-Anchor-Signature` verification, and SEP-24 → ledger status mapping.
* **Live Mainnet verification (passed):** `api.anclap.com` — resolved Mainnet `stellar.toml`, fetched `/info`, completed SEP-10 challenge validation (`WebAuth.readChallengeTx`) & JWT exchange, created a real Mainnet SEP-24 interactive deposit session, and verified live status via `/transaction?id=...`.
* **Live Testnet verification (passed):** `testanchor.stellar.org` — resolved Testnet `stellar.toml`, completed SEP-10 auth, created a live USDC SEP-24 interactive session, and verified `status: "incomplete"` via `/transaction?id=...`.
* **TypeScript check (`npx tsc --noEmit`):** 0 errors.

---

## 4. Enabling MoneyGram Access Mainnet (Zero Code Changes)

Once MoneyGram approves `usejumpa.com` on their allowlist:
1. Set `STELLAR_CLIENT_DOMAIN_SIGNING_KEY` in production env vars (a dedicated Stellar Ed25519 secret key).
2. Confirm `https://usejumpa.com/.well-known/stellar.toml` displays the matching `SIGNING_KEY`.
3. Select **MoneyGram Access** in the SEP-24 sheet — `authenticateSep10` automatically includes `client_domain=usejumpa.com` and co-signs the challenge transaction.
