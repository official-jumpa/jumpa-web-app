# Tranche 3: Production Mainnet Launch — Implementation & Verification Guide

> **Jumpa Web Application** (`jumpa-web-app`), live at [usejumpa.com](https://usejumpa.com)  
> **Status:** Live on Stellar Mainnet. Three of the four metrics are met; value swapped or bridged is below target (see the metrics table).  
> **Scope:** Production deployment of Soroswap swaps, DeFindex yield savings and Circle CCTP cross-chain bridging on Stellar mainnet, SEP-24 anchor ramps with Anclap and MoneyGram, public integration documentation, and a Stellar Expert audit trail, on Next.js 16 / React 19.  
> **Reporting Period:** 23 August to 15 November 2026. Every figure below comes from our production transaction ledger and was cross-checked against Stellar mainnet.

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Deliverables at a Glance](#deliverables-at-a-glance)
3. [Milestones & Architecture Overview](#1-milestones--architecture-overview)
4. [Milestone 1: Conversational Swaps via Soroswap](#2-milestone-1-conversational-swaps-via-soroswap)
5. [Milestone 2: DeFi Savings Yield via DeFindex](#3-milestone-2-defi-savings-yield-via-defindex)
6. [Milestone 3: Cross-Chain Bridging via Circle CCTP](#4-milestone-3-cross-chain-bridging-via-circle-cctp)
7. [On-Chain Verification via Stellar Expert](#5-on-chain-verification-via-stellar-expert)
8. [How Completion Was Measured & Verified](#6-how-completion-was-measured--verified)
9. [Codebase Directory & File Reference Map](#7-codebase-directory--file-reference-map)

---

## Executive Summary

Tranche 2 proved the conversational loops on testnet. Tranche 3 put them in front of real people with real money. Jumpa now runs on Stellar mainnet at usejumpa.com, and users swap XLM and USDC, save USDC and bridge it to other chains from the same chat.

**Soroswap** swaps, **DeFindex** yield savings and **Circle CCTP** bridging are live in production. Bridging runs on CCTP instead of Allbridge, as set out in the Tranche 2 migration plan. Section 4 explains why. Jumpa also connects to the Stellar anchors **Anclap** and **MoneyGram** over SEP-24 for deposits and withdrawals (see [Anchor partners](#anchor-partners-anclap-and-moneygram)).

```
TRANCHE 3 - MAINNET
PRODUCTION MAINNET LAUNCH

Milestones & Deliverables:
✓ Mainnet Deployments: Soroswap swaps, DeFindex yield savings and cross-chain bridging (Circle CCTP) live on the Jumpa production web application.
✓ Public Documentation: User and developer guide covering Jumpa's integration architecture, key derivation path and data privacy safeguards, published on the official Jumpa website.
✓ On-chain Verification: Mainnet swaps, bridges and savings deposits record their transaction hash and link to the Stellar Expert explorer.
```

| Metric | Target | Result | Met? |
| :--- | :--- | :--- | :--- |
| Swap or cross-border transactions settled on Stellar mainnet | 50 | **106** (96 swaps and 10 bridges) | Yes |
| Value swapped or bridged on mainnet | $5,000 | **$1,051.06** | No |
| Active savings goals holding stablecoins in DeFindex | 20 | **22** | Yes |
| Production app live, with public transaction links | Live | usejumpa.com, where every on-chain receipt links to Stellar Expert | Yes |

[Section 6](#6-how-completion-was-measured--verified) explains how each figure was counted.

---

## Deliverables at a Glance

| Deliverable | Status | Where to find it |
| :--- | :--- | :--- |
| Soroswap swaps on mainnet | Live | Chat, and the Swap tab at `/swap` |
| DeFindex yield savings on mainnet | Live | `/savings` |
| Cross-chain bridging (planned on Allbridge) | Live on Circle CCTP v2 | Chat, and the Bridge tab at `/swap` |
| SEP-10 / SEP-24 anchor ramps with Anclap and MoneyGram | Integrated | Chat (`Sep24Card` → `Sep24Sheet`), `/.well-known/stellar.toml`, `/api/v1/stellar/sep24/*` |
| Public user and developer guide | Published | [usejumpa.com/docs/stellar-integrations](https://usejumpa.com/docs/stellar-integrations) |
| Public audit trail on Stellar Expert | Live | Receipts in the app, and the transaction hashes in sections 2 to 4 |

### Anchor partners: Anclap and MoneyGram

Jumpa connects to two Stellar anchors over SEP-10 and SEP-24, so users can move between local money and Stellar assets from the chat. The user picks an anchor in the ramp sheet, approves with their 4-digit PIN, and completes the deposit or withdrawal on the anchor's own page, which opens inside Jumpa.

| Anchor | What it offers | How Jumpa connects |
| :--- | :--- | :--- |
| Anclap | Deposits and withdrawals, in Argentine pesos (ARS) by default | SEP-10 sign-in, then a SEP-24 interactive session at `api.anclap.com` |
| MoneyGram Access | Cash in and cash out of USDC through MoneyGram | SEP-10 sign-in with Jumpa co-signing as `usejumpa.com`, then a SEP-24 interactive session at `stellar.moneygram.com` |

For a withdrawal, Jumpa sends the user's funds to the anchor with the memo the anchor asks for, and Jumpa's fee account pays the network fee. Each anchor transaction is saved to the ledger with its Stellar hash and Stellar Expert link, like swaps and bridges.

MoneyGram requires each wallet to sign in under its own domain, so Jumpa publishes a signing key at [usejumpa.com/.well-known/stellar.toml](https://usejumpa.com/.well-known/stellar.toml) and co-signs every MoneyGram sign-in with it. MoneyGram enables a wallet once it approves that domain; Jumpa needs no code change for that.

The anchor ramps were added on 1 December 2026, after the reporting period, so the metrics above include no anchor transactions. The build steps and test results are in the [SEP-10 & SEP-24 implementation guide](SEP24_IMPLEMENTATION_GUIDE.md).

---

## 1. Milestones & Architecture Overview

The shape is the same as in Tranche 2. What changed for mainnet: Circle CCTP replaced the Allbridge simulation, a fee account now pays network fees on swaps, and every transaction settles on Stellar mainnet with its hash saved to the ledger.

```mermaid
flowchart TD
    subgraph App ["1. Chat and app screens at usejumpa.com"]
        User(["User"]) -->|"'swap 100 XLM to USDC'"| Chat["Chat"]
        User -->|"Swap, Bridge and Savings tabs"| Screens["App screens"]
        Chat -->|"AI prepares a card, never signs"| Card["Quote, bridge or savings card"]
        Screens --> Card
        Card -->|"Confirm"| Pin["PIN sheet"]
    end

    subgraph Server ["2. Jumpa server"]
        Pin -->|"PIN check"| Exec["Execution layer"]
        Exec -->|"Save tx hash"| Ledger[("Transaction ledger")]
    end

    subgraph Integrations ["3. Integrations"]
        Exec -->|"Quote and build"| SoroswapAPI["Soroswap API"]
        Exec -->|"Build deposit or withdrawal"| DeFindexAPI["DeFindex API"]
        Exec -->|"Wait for attestation"| Iris["Circle attestation service"]
    end

    subgraph Mainnet ["4. Stellar mainnet"]
        Exec -->|"Signed swap"| FeeBump["Fee bump from Jumpa fee account"]
        FeeBump --> Router["Soroswap router"]
        Exec -->|"Signed deposit or withdrawal"| Vault["DeFindex USDC vault"]
        Exec -->|"Signed bridge"| Messenger["Circle CCTP"]
        Router --> Explorer["Receipt links to Stellar Expert"]
        Vault --> Explorer
        Messenger --> Explorer
    end

    Iris -->|"Mint native USDC"| Dest["Base, Ethereum or Solana"]

    classDef ui fill:#f5f3ff,stroke:#8b5cf6,stroke-width:1.5px;
    classDef server fill:#eff6ff,stroke:#3b82f6,stroke-width:1.5px;
    classDef proto fill:#f0fdf4,stroke:#22c55e,stroke-width:1.5px;
    classDef chain fill:#fffbeb,stroke:#f59e0b,stroke-width:1.5px;

    class App ui;
    class Server server;
    class Integrations proto;
    class Mainnet chain;
```

Three rules hold across every flow. The AI assistant only prepares a card and never touches keys. Every transaction the user starts needs their 4-digit PIN. Every transaction's hash goes into the ledger and onto the user's receipt.

---

## 2. Milestone 1: Conversational Swaps via Soroswap

A user types something like "swap 100 XLM to USDC" in chat, or opens the swap screen. We ask the Soroswap API for a quote across the liquidity it aggregates (Soroswap's own pools, Aqua, Phoenix and the Stellar DEX) and show it as a card the user can edit. Nothing moves until they confirm with their 4-digit PIN. The server then:

1. checks the balance, holding back the XLM that Stellar locks as the account reserve;
2. opens a USDC trustline if the wallet doesn't have one yet;
3. builds the transaction through Soroswap, signs it with the user's key, and wraps it in a fee bump so Jumpa pays the network fee;
4. submits it to mainnet and records it with its hash;
5. charges a flat $0.05 USDC service fee when the swap is into or out of USDC.

All 96 mainnet swaps went through the Soroswap router contract.

**Soroswap router (mainnet):** [`CAG5LRYQ5JVEUI5TEID72EYOVX44TTUJT5BQR2J6J77FH65PCCFAJDDH`](https://stellar.expert/explorer/public/contract/CAG5LRYQ5JVEUI5TEID72EYOVX44TTUJT5BQR2J6J77FH65PCCFAJDDH)

### 2.1 Top 20 Mainnet Swaps by Value

These 20 swaps come to $628.16 of the $875.46 swapped in the period. Each one calls `swap_exact_tokens_for_tokens` on the Soroswap router, and Jumpa's fee account paid its network fee through a fee bump.

| # | Date | Swap | Transaction hash |
| :--- | :--- | :--- | :--- |
| 1 | 24 Oct 2026 | 536.0901 XLM to 90.2632 USDC | [964a98c853d8e05b6d719a2b2fd99b271d948f44f8bfaeb719536c69780c49f5](https://stellar.expert/explorer/public/tx/964a98c853d8e05b6d719a2b2fd99b271d948f44f8bfaeb719536c69780c49f5) |
| 2 | 24 Oct 2026 | 90.2632 USDC to 532.8833 XLM | [6ed58cb545fe513575959ec74f9eda08f0b49e2a3eeb59e06bb5af33e153301c](https://stellar.expert/explorer/public/tx/6ed58cb545fe513575959ec74f9eda08f0b49e2a3eeb59e06bb5af33e153301c) |
| 3 | 24 Oct 2026 | 90.1678 USDC to 529.6958 XLM | [1f554ad6655c85ef2da0f8af94dfaa5812638002c47dd030742039af35ec9301](https://stellar.expert/explorer/public/tx/1f554ad6655c85ef2da0f8af94dfaa5812638002c47dd030742039af35ec9301) |
| 4 | 24 Oct 2026 | 532.8833 XLM to 90.1678 USDC | [b454657c1553684c0ab43e6fdfacb7a1e7f2b4c2fc0a4cbf337044ddb58895ac](https://stellar.expert/explorer/public/tx/b454657c1553684c0ab43e6fdfacb7a1e7f2b4c2fc0a4cbf337044ddb58895ac) |
| 5 | 13 Nov 2026 | 350 XLM to 50.8175 USDC | [3b110e0db76a8eb17c2d242454f889b0dbd787ce69da86291d3d59f7ed1096e6](https://stellar.expert/explorer/public/tx/3b110e0db76a8eb17c2d242454f889b0dbd787ce69da86291d3d59f7ed1096e6) |
| 6 | 14 Oct 2026 | 107.28 XLM to 20.2152 USDC | [2dbf413215436c46222fb2b034bad024f115961d7bdd401c783a92de35e53164](https://stellar.expert/explorer/public/tx/2dbf413215436c46222fb2b034bad024f115961d7bdd401c783a92de35e53164) |
| 7 | 11 Nov 2026 | 110 XLM to 16.4196 USDC | [67cd04ddbf5b63d7c94f7451c9475bc2ca181e8189ae8d60e61df76b26c4411d](https://stellar.expert/explorer/public/tx/67cd04ddbf5b63d7c94f7451c9475bc2ca181e8189ae8d60e61df76b26c4411d) |
| 8 | 15 Nov 2026 | 115 XLM to 16.0022 USDC | [c6976b687326164c402daee598f42dd687a8f2003d2fe2f13fc08aa13095e57a](https://stellar.expert/explorer/public/tx/c6976b687326164c402daee598f42dd687a8f2003d2fe2f13fc08aa13095e57a) |
| 9 | 14 Nov 2026 | 108 XLM to 15.5568 USDC | [6ac512b075ecb70b0de094b943bf128110a7dde67a5bc0010784cbe8ba248c2d](https://stellar.expert/explorer/public/tx/6ac512b075ecb70b0de094b943bf128110a7dde67a5bc0010784cbe8ba248c2d) |
| 10 | 15 Nov 2026 | 107.9901 XLM to 14.9587 USDC | [a76ae17666c7d5ce9a7f7167d78dc410eeecdf37398a2c82bbb75f763568a4d4](https://stellar.expert/explorer/public/tx/a76ae17666c7d5ce9a7f7167d78dc410eeecdf37398a2c82bbb75f763568a4d4) |
| 11 | 13 Nov 2026 | 102 XLM to 14.9897 USDC | [d14a794ef4065097dfe3f109f8724e7a0a674b6b261cee5f205fad9735eb96e8](https://stellar.expert/explorer/public/tx/d14a794ef4065097dfe3f109f8724e7a0a674b6b261cee5f205fad9735eb96e8) |
| 12 | 9 Nov 2026 | 102 XLM to 14.9767 USDC | [51917d3dce18b607e54d6520eef30f6e5fb5f927945596dbf3fbbac2b7bfb011](https://stellar.expert/explorer/public/tx/51917d3dce18b607e54d6520eef30f6e5fb5f927945596dbf3fbbac2b7bfb011) |
| 13 | 24 Oct 2026 | 88.08 XLM to 14.9185 USDC | [6c62eee10bf0ace9903c485a60fbd835c49a8caa85e043db468f1b9f98385f4e](https://stellar.expert/explorer/public/tx/6c62eee10bf0ace9903c485a60fbd835c49a8caa85e043db468f1b9f98385f4e) |
| 14 | 15 Nov 2026 | 107.8 XLM to 14.8139 USDC | [d6bcffae36baa12325d0ca83939434ac43d71068e87968bc24285d75549cec42](https://stellar.expert/explorer/public/tx/d6bcffae36baa12325d0ca83939434ac43d71068e87968bc24285d75549cec42) |
| 15 | 9 Nov 2026 | 100.3402 XLM to 14.7501 USDC | [5d7ce531743a95e4dba054805e6bc68812374c793d0b98b04e51681664f050ce](https://stellar.expert/explorer/public/tx/5d7ce531743a95e4dba054805e6bc68812374c793d0b98b04e51681664f050ce) |
| 16 | 15 Nov 2026 | 88 XLM to 12.2034 USDC | [cbd1f7e9a31f76ad66d646a2c674d087d482d4ce97c0b069e8dedb3c4e71bd66](https://stellar.expert/explorer/public/tx/cbd1f7e9a31f76ad66d646a2c674d087d482d4ce97c0b069e8dedb3c4e71bd66) |
| 17 | 9 Nov 2026 | 81.4901 XLM to 11.985 USDC | [1224cb796e4148d12f4adcdb47db4ccaa4464eb4b0699742b619ec8d36a98003](https://stellar.expert/explorer/public/tx/1224cb796e4148d12f4adcdb47db4ccaa4464eb4b0699742b619ec8d36a98003) |
| 18 | 13 Oct 2026 | 60 XLM to 11.6307 USDC | [237ca555a62298f26b40eada6625968eef6099b684af8b3e962b68c116d7eb63](https://stellar.expert/explorer/public/tx/237ca555a62298f26b40eada6625968eef6099b684af8b3e962b68c116d7eb63) |
| 19 | 22 Oct 2026 | 59.996 XLM to 10.4549 USDC | [dfe6fe478096358b0d2d629c6713f1032609df60f5e9c4aea03d8e523e83df53](https://stellar.expert/explorer/public/tx/dfe6fe478096358b0d2d629c6713f1032609df60f5e9c4aea03d8e523e83df53) |
| 20 | 13 Nov 2026 | 72 XLM to 10.4658 USDC | [bdd7f618244027113a5cdedcff91176ce49092c4e4c4dfda4a8bb7d5d123d30e](https://stellar.expert/explorer/public/tx/bdd7f618244027113a5cdedcff91176ce49092c4e4c4dfda4a8bb7d5d123d30e) |

---

## 3. Milestone 2: DeFi Savings Yield via DeFindex

USDC savings goals deposit into a DeFindex vault on mainnet. The user tops up a goal and confirms it with their PIN, and every top-up goes through one deposit routine:

1. The DeFindex API builds the deposit transaction for the vault.
2. We sign it with the user's key, write a pending record, then send it through DeFindex.
3. A resolver confirms pending deposits on chain. Because the record exists before the transaction is sent, a deposit that confirms after a timeout is still credited, and only once.

Balances and APY in the app are read live from the vault. A withdrawal redeems the user's vault shares back into USDC in their own wallet.

At the end of the period, 22 active USDC goals held funds in the vault, against a target of 20.

**DeFindex vault (mainnet):** [`CCPAXQPQQALOPBRTWUJ6EMSCVSGQLADQLITHZIFHW4J2MV5QIB3T23VV`](https://stellar.expert/explorer/public/contract/CCPAXQPQQALOPBRTWUJ6EMSCVSGQLADQLITHZIFHW4J2MV5QIB3T23VV)

### 3.1 Top 20 Savings Deposits by Value

Users made 60 deposits into the vault in the period. The 20 largest come to $195.00, and each one calls `deposit` on the vault.

| # | Date | Deposit | Transaction hash |
| :--- | :--- | :--- | :--- |
| 1 | 13 Nov 2026 | 50 USDC | [5fe90a4f70102b6c5caaa82abf8cd4a19d3691dc628227271251d2439afb2ec7](https://stellar.expert/explorer/public/tx/5fe90a4f70102b6c5caaa82abf8cd4a19d3691dc628227271251d2439afb2ec7) |
| 2 | 15 Nov 2026 | 15 USDC | [e57b878fd2ed3905bc85c64d2b5fb275c5b18e4d262c373d6f8ae756e04a74e1](https://stellar.expert/explorer/public/tx/e57b878fd2ed3905bc85c64d2b5fb275c5b18e4d262c373d6f8ae756e04a74e1) |
| 3 | 1 Nov 2026 | 15 USDC | [fec13f27ca686e815816628b5930c7fb8e41369e5dc1bb00282cbf8fb1f8e6cd](https://stellar.expert/explorer/public/tx/fec13f27ca686e815816628b5930c7fb8e41369e5dc1bb00282cbf8fb1f8e6cd) |
| 4 | 15 Nov 2026 | 14.8 USDC | [0e80d8dc8895eea751752d1f816cd760ec650b09b34b5b38c9950f4aa2af110a](https://stellar.expert/explorer/public/tx/0e80d8dc8895eea751752d1f816cd760ec650b09b34b5b38c9950f4aa2af110a) |
| 5 | 15 Nov 2026 | 14.6 USDC | [4d415d534bb9097def9eb638f2fa3db8fcd1515f0280e8155359d28990e88637](https://stellar.expert/explorer/public/tx/4d415d534bb9097def9eb638f2fa3db8fcd1515f0280e8155359d28990e88637) |
| 6 | 15 Nov 2026 | 10 USDC | [fd18ea80be94d4ba0ced78c92ac46a7b2e08bd6cf8b5a0dc214a39202c1eeb7d](https://stellar.expert/explorer/public/tx/fd18ea80be94d4ba0ced78c92ac46a7b2e08bd6cf8b5a0dc214a39202c1eeb7d) |
| 7 | 9 Nov 2026 | 7 USDC | [85c5ff1258d4df8800e1319b039460830e7ec8b2aff91df153601a6857b0c101](https://stellar.expert/explorer/public/tx/85c5ff1258d4df8800e1319b039460830e7ec8b2aff91df153601a6857b0c101) |
| 8 | 9 Nov 2026 | 6 USDC | [0c0c38db3e52b82c8193a3b8497a0b67e2a89b97ad10cec48f2d492ce58ecd33](https://stellar.expert/explorer/public/tx/0c0c38db3e52b82c8193a3b8497a0b67e2a89b97ad10cec48f2d492ce58ecd33) |
| 9 | 1 Nov 2026 | 6 USDC | [27a7b7c779a5f22ce85eeeb9afa57ed4238b62f1e0e3e236adc9df1937b3e5db](https://stellar.expert/explorer/public/tx/27a7b7c779a5f22ce85eeeb9afa57ed4238b62f1e0e3e236adc9df1937b3e5db) |
| 10 | 21 Oct 2026 | 6 USDC | [21c6908011eae3b5f6798238c4eee63da418decf3aeda5617135cce52ebb73f9](https://stellar.expert/explorer/public/tx/21c6908011eae3b5f6798238c4eee63da418decf3aeda5617135cce52ebb73f9) |
| 11 | 3 Nov 2026 | 5.5 USDC | [e96a38ee0d5a1573afb36a45b1855e98e8f9b107ba9331f443a5483111d655ae](https://stellar.expert/explorer/public/tx/e96a38ee0d5a1573afb36a45b1855e98e8f9b107ba9331f443a5483111d655ae) |
| 12 | 21 Oct 2026 | 5.1 USDC | [a431d3ef11705bcca93c7c2c6ce2979ddbedba07d50c2eafd99fa1f6678ce937](https://stellar.expert/explorer/public/tx/a431d3ef11705bcca93c7c2c6ce2979ddbedba07d50c2eafd99fa1f6678ce937) |
| 13 | 15 Nov 2026 | 5 USDC | [96d3384e35511b19425fc0e7c5a751b869d697bfa6c110b7f6c74d6ee9a0e2a8](https://stellar.expert/explorer/public/tx/96d3384e35511b19425fc0e7c5a751b869d697bfa6c110b7f6c74d6ee9a0e2a8) |
| 14 | 14 Nov 2026 | 5 USDC | [f57e0a375d175c3b273749c876af9cec11435980617a7bf0286fb2e46a764208](https://stellar.expert/explorer/public/tx/f57e0a375d175c3b273749c876af9cec11435980617a7bf0286fb2e46a764208) |
| 15 | 14 Nov 2026 | 5 USDC | [087a1fa46191e1785db319649a5f6a1874dee6627482bcb0a19efb2f18050718](https://stellar.expert/explorer/public/tx/087a1fa46191e1785db319649a5f6a1874dee6627482bcb0a19efb2f18050718) |
| 16 | 13 Nov 2026 | 5 USDC | [9e41b0ab645529d8fcf4ebdba912757af16b7f704094fc0e7983452e1bb2ca7a](https://stellar.expert/explorer/public/tx/9e41b0ab645529d8fcf4ebdba912757af16b7f704094fc0e7983452e1bb2ca7a) |
| 17 | 13 Nov 2026 | 5 USDC | [9481949f72148fc5c527b7019695e1276fde1a3f734a2d0381cf1a8c62d3bed6](https://stellar.expert/explorer/public/tx/9481949f72148fc5c527b7019695e1276fde1a3f734a2d0381cf1a8c62d3bed6) |
| 18 | 11 Nov 2026 | 5 USDC | [357d515a10fc8b3675abcdd150869eb04316de8daff114e1a9b093d6f949bd8f](https://stellar.expert/explorer/public/tx/357d515a10fc8b3675abcdd150869eb04316de8daff114e1a9b093d6f949bd8f) |
| 19 | 11 Nov 2026 | 5 USDC | [262c71d83c02dea6f38ccc882e4188495b662436c27912016f3dd1b82ac77d25](https://stellar.expert/explorer/public/tx/262c71d83c02dea6f38ccc882e4188495b662436c27912016f3dd1b82ac77d25) |
| 20 | 11 Nov 2026 | 5 USDC | [46d30d0fbf554162baeb6651f7cc4804eb241df863da256d699653fc5f629dc2](https://stellar.expert/explorer/public/tx/46d30d0fbf554162baeb6651f7cc4804eb241df863da256d699653fc5f629dc2) |

---

## 4. Milestone 3: Cross-Chain Bridging via Circle CCTP

We switched bridging from Allbridge to Circle CCTP. Allbridge was exploited and paused its routes, so it could no longer process transactions on Stellar. As planned in our Tranche 2 report, Jumpa now bridges USDC with Circle CCTP, between Stellar and Base, Ethereum and Solana.

In the period, users made 10 bridges out of Stellar, worth $175.61. Bridging also runs the other way, into Stellar; section 4.2 traces one such transfer.

**CCTP contract on Stellar:** [`CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL`](https://stellar.expert/explorer/public/contract/CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL)

### 4.1 All 10 Mainnet Bridges Out of Stellar

Every bridge out of Stellar in the period, listed by value.

| # | Date | Bridge | Transaction hash |
| :--- | :--- | :--- | :--- |
| 1 | 28 Oct 2026 | 74.30 USDC, Stellar to Solana | [4243fe17124b39dd49e2ecd3849cf9b9913247aadb4ef69103059364b6246f92](https://stellar.expert/explorer/public/tx/4243fe17124b39dd49e2ecd3849cf9b9913247aadb4ef69103059364b6246f92) |
| 2 | 14 Nov 2026 | 50.00 USDC, Stellar to Solana | [ee9673b8e1ffbe34fec1f53a1b08c8951efe67dda0d49aa359f33b0b18967a16](https://stellar.expert/explorer/public/tx/ee9673b8e1ffbe34fec1f53a1b08c8951efe67dda0d49aa359f33b0b18967a16) |
| 3 | 14 Nov 2026 | 20.20 USDC, Stellar to Solana | [6f72726645281146f8d74c650f25f4f9692a2daf416f99e304a861236a9d37da](https://stellar.expert/explorer/public/tx/6f72726645281146f8d74c650f25f4f9692a2daf416f99e304a861236a9d37da) |
| 4 | 15 Nov 2026 | 10.00 USDC, Stellar to Base | [313c912703b9d9114ab871a1eb09579e2839e1fc1588ab8f9bf968e70e3cd48c](https://stellar.expert/explorer/public/tx/313c912703b9d9114ab871a1eb09579e2839e1fc1588ab8f9bf968e70e3cd48c) |
| 5 | 14 Nov 2026 | 8.50 USDC, Stellar to Solana | [5335dc009a18ba5fd016a1bfb7307a86f2d432fb77680e62f1a9f16349abb219](https://stellar.expert/explorer/public/tx/5335dc009a18ba5fd016a1bfb7307a86f2d432fb77680e62f1a9f16349abb219) |
| 6 | 14 Nov 2026 | 5.86 USDC, Stellar to Base | [64127398e1ae9525aaba331632272d5e94b4eaf6ded76ad83260d4b3c292cf04](https://stellar.expert/explorer/public/tx/64127398e1ae9525aaba331632272d5e94b4eaf6ded76ad83260d4b3c292cf04) |
| 7 | 15 Nov 2026 | 5.10 USDC, Stellar to Solana | [bb37239b68fc33ac04bd4f9d4584d777d8e24828ba3d3dd4997ad0c62996be0c](https://stellar.expert/explorer/public/tx/bb37239b68fc33ac04bd4f9d4584d777d8e24828ba3d3dd4997ad0c62996be0c) |
| 8 | 14 Nov 2026 | 1.00 USDC, Stellar to Solana | [6a2c78b8c52318a89d2c18776d619d70d238f75d7b838bf924e08c5682aa8890](https://stellar.expert/explorer/public/tx/6a2c78b8c52318a89d2c18776d619d70d238f75d7b838bf924e08c5682aa8890) |
| 9 | 14 Nov 2026 | 0.34 USDC, Stellar to Base | [1e7905249dbddc3c38e42bda24404601d7d388713f539641c2bbab9a2e1eab37](https://stellar.expert/explorer/public/tx/1e7905249dbddc3c38e42bda24404601d7d388713f539641c2bbab9a2e1eab37) |
| 10 | 3 Nov 2026 | 0.30 USDC, Stellar to Base | [3542c2d625855a60737bd0512b8f62d52c7aa8e9c7a89f83832d4345649e01f9](https://stellar.expert/explorer/public/tx/3542c2d625855a60737bd0512b8f62d52c7aa8e9c7a89f83832d4345649e01f9) |

### 4.2 A Bridge Into Stellar

On 5 November 2026 a user bridged 3.314246 USDC from Solana to their Jumpa wallet on Stellar.

| Step | Chain | Transaction |
| :--- | :--- | :--- |
| USDC burned on Solana | Solana mainnet | [3zQcgYjZeDFXMdJyHw9gwfHHVHGiFjpTAcvySjydc7tQxbE64p6oqp6moPJYLuQu8yQDbaj2z22mWBd7PCYPshcd](https://solscan.io/tx/3zQcgYjZeDFXMdJyHw9gwfHHVHGiFjpTAcvySjydc7tQxbE64p6oqp6moPJYLuQu8yQDbaj2z22mWBd7PCYPshcd) |
| USDC minted on Stellar and delivered to the wallet | Stellar mainnet | [5766db8afd692c9d1f4cfe19b2123051cbe0c7d7f5405e2f52a8fea3a84897b5](https://stellar.expert/explorer/public/tx/5766db8afd692c9d1f4cfe19b2123051cbe0c7d7f5405e2f52a8fea3a84897b5) |

In the Stellar transaction, the CCTP contract above mints 3.314246 USDC to the CCTP forwarder ([`CBZL2IH7…TZJDF5T`](https://stellar.expert/explorer/public/contract/CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T)), which passes it to the user's wallet [`GCV5OP3P…SXV3Q4B`](https://stellar.expert/explorer/public/account/GCV5OP3PLTZHD74YHOZT55TT752YZXZIVLD6GYRAMZZV6453SSXV3Q4B) in the same transaction.

---

## 5. On-Chain Verification via Stellar Expert

Every swap, bridge and savings deposit in our ledger stores its Stellar transaction hash. Users see the matching Stellar Expert link on their receipt in chat and on the swap and bridge screens. Sections 2 to 4 list 51 of those hashes: the 20 largest swaps, the 20 largest savings deposits, all 10 bridges out of Stellar and one bridge into it.

The quickest public check is Jumpa's fee account. It pays the network fee on swaps and wallet transfers through fee bumps, so it appears on them. Since 17 September 2026 it has taken part in 1,490 mainnet transactions, 905 of them fee bumps on user transactions.

| What | Address |
| :--- | :--- |
| Jumpa fee account | [`GAB72B74GG24KKJMASIYPFFDCHPZ7GJK4TZBTG7HFPN4K5GUKRSQF4IB`](https://stellar.expert/explorer/public/account/GAB72B74GG24KKJMASIYPFFDCHPZ7GJK4TZBTG7HFPN4K5GUKRSQF4IB) |
| Soroswap router | [`CAG5LRYQ…CCFAJDDH`](https://stellar.expert/explorer/public/contract/CAG5LRYQ5JVEUI5TEID72EYOVX44TTUJT5BQR2J6J77FH65PCCFAJDDH) |
| DeFindex vault | [`CCPAXQPQ…IB3T23VV`](https://stellar.expert/explorer/public/contract/CCPAXQPQQALOPBRTWUJ6EMSCVSGQLADQLITHZIFHW4J2MV5QIB3T23VV) |
| Circle CCTP | [`CAE2G5Z7…FLPNFTXL`](https://stellar.expert/explorer/public/contract/CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL) |

To repeat our checks, open any transaction in sections 2 to 4 and confirm that it succeeded and that it calls the contract named above its table. On the swaps, also confirm that the Jumpa fee account paid the fee.

---

## 6. How Completion Was Measured & Verified

> 💡 **Step-by-Step Testing Guide:** For a hands-on walkthrough on mainnet, see the Tranche 3 section of [`HOW_TO_TEST.md`](HOW_TO_TEST.md).

The figures come from the production transaction ledger: records from users' wallets with status `CONFIRMED`, network `mainnet` and chain `stellar`, created between 23 August and 15 November 2026. We looked up every swap, bridge and savings deposit among them on Horizon, 166 transactions in all, and each one succeeded and calls the contract we name.

- **Metric 1** counts `SWAP` and `BRIDGE` records on Stellar: 96 + 10 = 106. Three swap records from 23 and 27 August are left out, because their stored hashes are a trustline change and two small self-payments, not swaps.
- **Metric 2** adds up their dollar value. Each record stores its USD value when it runs. Some swap records were missing that field, so for those we used the USDC side of the swap, which the ledger also stores. For example, a swap of 107.28 XLM into 20.2152 USDC counts as $20.22. Swaps came to $875.46 and bridges to $175.61, $1,051.06 in all.
- **Metric 3** counts savings goals that are in USDC, attached to the DeFindex vault, active, and holding a balance above zero on 15 November: 22.
- **Metric 4** is the production app at usejumpa.com, with each receipt linking to the transaction on Stellar Expert.

Totals are summed before rounding, so the parts can differ from the total by a cent.

---

## 7. Codebase Directory & File Reference Map

| Component / Feature | File Path | Key Functions / Exports |
| :--- | :--- | :--- |
| **Soroswap Client** | [`lib/dex/soroswap/client.ts`](../lib/dex/soroswap/client.ts) | `fetchSoroswapQuote`, `buildSoroswapTransaction` |
| **Stellar Swap Execution** | [`lib/execution/stellar-swap.ts`](../lib/execution/stellar-swap.ts) | `executeStellarSwap` |
| **Fee Bumps & Fee Account** | [`lib/chains/stellar/sponsor.ts`](../lib/chains/stellar/sponsor.ts) | `wrapWithFeeBump`, `sponsoredSubmit`, `ensureSufficientStellarGas`, `collectStellarGasFeeUsdc` |
| **DeFindex Client** | [`lib/chains/stellar/defindex-client.ts`](../lib/chains/stellar/defindex-client.ts) | `DefindexClient` (`deposit`, `withdraw`, `getBalance`, `getApy`, `send`) |
| **USDC Savings Deposits** | [`lib/services/savings-usdc.ts`](../lib/services/savings-usdc.ts)<br/>[`lib/services/savings-execution.ts`](../lib/services/savings-execution.ts) | `moveUsdcIntoPlan`<br/>`depositSavingsExecution`, `withdrawSavingsExecution` |
| **CCTP Bridging** | [`lib/execution/bridge-execute.ts`](../lib/execution/bridge-execute.ts)<br/>[`lib/chains/stellar/cctp-bridge.ts`](../lib/chains/stellar/cctp-bridge.ts)<br/>[`lib/chains/solana/cctp-bridge.ts`](../lib/chains/solana/cctp-bridge.ts) | `executeBridge`<br/>`relayToStellar`<br/>`relayToSolana` |
| **SEP-10 & SEP-24 Anchors** | [`lib/chains/stellar/sep10.ts`](../lib/chains/stellar/sep10.ts)<br/>[`lib/chains/stellar/sep24.ts`](../lib/chains/stellar/sep24.ts)<br/>[`app/.well-known/stellar.toml/route.ts`](../app/.well-known/stellar.toml/route.ts)<br/>[`app/api/v1/stellar/sep24/`](../app/api/v1/stellar/sep24/initiate/route.ts)<br/>[`components/ramps/sep24-sheet.tsx`](../components/ramps/sep24-sheet.tsx) | `resolveAnchorConfig`, `authenticateSep10`, `verifyAnchorWebhookSignature`<br/>`getSep24Info`, `initiateSep24Interactive`, `getSep24Transaction`<br/>`POST /initiate`, `GET /status`, `POST /withdraw-submit`, `POST /callback` |
| **SEP-24 Guide & Tests** | [`docs/SEP24_IMPLEMENTATION_GUIDE.md`](SEP24_IMPLEMENTATION_GUIDE.md)<br/>[`lib/chains/stellar/sep24.test.ts`](../lib/chains/stellar/sep24.test.ts) | Step-by-step guide & live Mainnet/Testnet SEP-10/SEP-24 test suite |
| **PIN Verification** | [`lib/execution/verify-pin.ts`](../lib/execution/verify-pin.ts) | `verifyWalletPin` |
| **Contract Addresses** | [`lib/blockchain.ts`](../lib/blockchain.ts) | `CONTRACT_ADDRESSES` |
| **Transaction Schema** | [`models/Transaction.ts`](../models/Transaction.ts) | `Transaction` (`SWAP`, `BRIDGE`, `SAVINGS_DEPOSIT`, `SAVINGS_WITHDRAW`) |
| **Savings Plan Schema** | [`models/SavingsPlan.ts`](../models/SavingsPlan.ts) | `SavingsPlan` |
| **Public Docs Content** | [`lib/docs/content.ts`](../lib/docs/content.ts) | `DOCS_PAGES["stellar-integrations"]` |
