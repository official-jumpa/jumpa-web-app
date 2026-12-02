/**
 * Centralized Environment Configuration Manager.
 * All env access across the application should be routed through this module.
 */

export const environment = {
  // Environment Mode
  NODE_ENV: process.env.NODE_ENV || "development",
  IS_PRODUCTION: process.env.NODE_ENV === "production",

  // Database
  MONGO_URI: process.env.MONGO_URI || "",

  // BetterAuth Config
  AUTH_SECRET: process.env.AUTH_SECRET || "",
  AUTH_URL: process.env.AUTH_URL,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  WALLET_PEPPER_SECRET:
    process.env.WALLET_PEPPER_SECRET ||
    "default_jumpa_secure_wallet_pepper_secret_2026_key",

  // Google OAuth Credentials
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "",
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || "",

  // SendByte Email Transport
  SENDBYTE_API_KEY: process.env.SENDBYTE_API_KEY || "",
  SENDBYTE_FROM_EMAIL:
    process.env.SENDBYTE_FROM_EMAIL || "Jumpa <onboarding@mail.usejumpa.com>",

  // Solana Network RPCs
  NEXT_PUBLIC_SOLANA_RPC:
    process.env.NEXT_PUBLIC_SOLANA_RPC ||
    process.env.ALCHEMY_SOLANA_MAINNET_RPC ||
    (process.env.ALCHEMY_MAINNET_RPC?.includes("solana")
      ? process.env.ALCHEMY_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://api.mainnet-beta.solana.com"),
  SOL_MAINNET:
    process.env.ALCHEMY_SOLANA_MAINNET_RPC ||
    (process.env.ALCHEMY_MAINNET_RPC?.includes("solana")
      ? process.env.ALCHEMY_MAINNET_RPC
      : "") ||
    (process.env.SOL_MAINNET &&
      !process.env.SOL_MAINNET.includes("api.mainnet-beta.solana.com")
      ? process.env.SOL_MAINNET
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://api.mainnet-beta.solana.com"),
  SOL_DEVNET:
    process.env.ALCHEMY_SOLANA_DEVNET_RPC ||
    (process.env.ALCHEMY_DEVNET_RPC?.includes("solana")
      ? process.env.ALCHEMY_DEVNET_RPC
      : "") ||
    process.env.SOL_DEVNET ||
    "https://api.devnet.solana.com",

  // EVM & Alchemy Config
  FEE_WALLET_EVM: process.env.FEE_WALLET_EVM || "",
  FEE_USD_AMOUNT_EVM: process.env.FEE_USD_AMOUNT_EVM
    ? Number(process.env.FEE_USD_AMOUNT_EVM)
    : 0.1,
  FEE_USD_AMOUNT_BASE: process.env.FEE_USD_AMOUNT_BASE
    ? Number(process.env.FEE_USD_AMOUNT_BASE)
    : 0.05,
  SPONSORED_FEE_EVM_KEY: process.env.SPONSORED_FEE_EVM_KEY || "",
  EVM_RPC_URL:
    (process.env.EVM_RPC_URL && !process.env.EVM_RPC_URL.includes("solana")
      ? process.env.EVM_RPC_URL
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://eth.drpc.org"),
  ALCHEMY_API_KEY: process.env.ALCHEMY_API_KEY || "",
  ALCHEMY_ETH_MAINNET_RPC:
    (process.env.ALCHEMY_ETH_MAINNET_RPC &&
      !process.env.ALCHEMY_ETH_MAINNET_RPC.includes("solana")
      ? process.env.ALCHEMY_ETH_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_MAINNET_RPC &&
      !process.env.ALCHEMY_MAINNET_RPC.includes("solana")
      ? process.env.ALCHEMY_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://eth.drpc.org"),
  ALCHEMY_MAINNET_RPC:
    (process.env.ALCHEMY_ETH_MAINNET_RPC &&
      !process.env.ALCHEMY_ETH_MAINNET_RPC.includes("solana")
      ? process.env.ALCHEMY_ETH_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_MAINNET_RPC &&
      !process.env.ALCHEMY_MAINNET_RPC.includes("solana")
      ? process.env.ALCHEMY_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://eth.drpc.org"),
  ALCHEMY_BASE_MAINNET_RPC:
    (process.env.ALCHEMY_BASE_MAINNET_RPC &&
      !process.env.ALCHEMY_BASE_MAINNET_RPC.includes("solana")
      ? process.env.ALCHEMY_BASE_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://mainnet.base.org"),
  ALCHEMY_BASE_SEPOLIA_RPC:
    process.env.ALCHEMY_BASE_SEPOLIA_RPC ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-sepolia.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://sepolia.base.org"),
  ALCHEMY_SEPOLIA_RPC:
    process.env.ALCHEMY_SEPOLIA_RPC ||
    process.env.ALCHEMY_ETH_SEPOLIA_RPC ||
    (process.env.ALCHEMY_API_KEY
      ? `https://eth-sepolia.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://ethereum-sepolia-rpc.publicnode.com"),
  ALCHEMY_SOLANA_MAINNET_RPC:
    process.env.ALCHEMY_SOLANA_MAINNET_RPC ||
    (process.env.ALCHEMY_MAINNET_RPC?.includes("solana")
      ? process.env.ALCHEMY_MAINNET_RPC
      : "") ||
    (process.env.ALCHEMY_API_KEY
      ? `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : ""),
  ALCHEMY_DEVNET_RPC:
    process.env.ALCHEMY_DEVNET_RPC ||
    (process.env.ALCHEMY_API_KEY
      ? `https://solana-devnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : ""),

  // Stellar Gas Sponsorship & Abstraction
  STELLAR_MAINNET: process.env.STELLAR_MAINNET || "https://horizon.stellar.org",
  STELLAR_TESTNET:
    process.env.STELLAR_TESTNET || "https://horizon-testnet.stellar.org",
  SPONSORED_FEE_STELLAR_KEY: process.env.SPONSORED_FEE_STELLAR_KEY || "",
  FEE_WALLET_STELLAR: process.env.FEE_WALLET_STELLAR || "",
  FEE_USD_AMOUNT_STELLAR: process.env.FEE_USD_AMOUNT_STELLAR
    ? Number(process.env.FEE_USD_AMOUNT_STELLAR)
    : 0.05,

  // Stellar SEP-10 / SEP-24 Anchors & Client Domain
  STELLAR_CLIENT_DOMAIN:
    process.env.STELLAR_CLIENT_DOMAIN || "usejumpa.com",
  STELLAR_CLIENT_DOMAIN_SIGNING_KEY:
    process.env.STELLAR_CLIENT_DOMAIN_SIGNING_KEY || "",
  STELLAR_CLIENT_DOMAIN_PUBLIC_KEY:
    process.env.STELLAR_CLIENT_DOMAIN_PUBLIC_KEY || "",
  SEP24_MONEYGRAM_DOMAIN:
    process.env.SEP24_MONEYGRAM_DOMAIN || "stellar.moneygram.com",
  SEP24_ANCLAP_DOMAIN:
    process.env.SEP24_ANCLAP_DOMAIN || "api.anclap.com",
  SEP24_TESTANCHOR_DOMAIN:
    process.env.SEP24_TESTANCHOR_DOMAIN || "testanchor.stellar.org",
  SEP24_CUSTOM_ANCHOR_DOMAIN:
    process.env.SEP24_CUSTOM_ANCHOR_DOMAIN || "",

  // Solana Gas Sponsorship & Abstraction
  SPONSORED_FEE_SOLANA_KEY: process.env.SPONSORED_FEE_SOLANA_KEY || "",
  FEE_WALLET_SOLANA: process.env.FEE_WALLET_SOLANA || "",
  FEE_USD_AMOUNT_SOLANA: process.env.FEE_USD_AMOUNT_SOLANA
    ? Number(process.env.FEE_USD_AMOUNT_SOLANA)
    : 0.05,

  // Tron Gas Sponsorship & Fee Treasury
  TRON_API_HOST: process.env.TRON_API_HOST || "https://api.trongrid.io",
  // Optional; TronGrid rate-limits keyless calls hard.
  TRONGRID_API_KEY: process.env.TRONGRID_API_KEY || "",
  SPONSORED_FEE_TRON_KEY: process.env.SPONSORED_FEE_TRON_KEY || "",
  FEE_WALLET_TRON: process.env.FEE_WALLET_TRON || "",
  FEE_USD_AMOUNT_TRON: process.env.FEE_USD_AMOUNT_TRON
    ? Number(process.env.FEE_USD_AMOUNT_TRON)
    : 0.05,

  // Switch
  SWITCH_LIVE_KEY: process.env.SWITCH_LIVE_KEY || "",
  SWITCH_SANDBOX_KEY: process.env.SWITCH_SANDBOX_KEY || "",
  SWITCH_SANDBOX_URL: process.env.SWITCH_SANDBOX_URL || "https://switch-3.gitbook.io/api",

  // Soroswap DEX
  SOROSWAP_API_KEY: process.env.SOROSWAP_API_KEY || "",
  SOROSWAP_API_URL: process.env.SOROSWAP_API_URL || "https://api.soroswap.finance",

  // DeFindex Yield Protocol
  //Currently both use the same address. Might change later
  DEFINDEX_API_KEY: process.env.DEFINDEX_API_KEY || "",
  DEFINDEX_BASE_URL: process.env.DEFINDEX_BASE_URL || "https://api.defindex.io",
  DEFINDEX_INDIVIDUAL_VAULT_ADDRESS:
    process.env.DEFINDEX_INDIVIDUAL_VAULT_ADDRESS ||
    "CCPAXQPQQALOPBRTWUJ6EMSCVSGQLADQLITHZIFHW4J2MV5QIB3T23VV",
  DEFINDEX_LOCK_VAULT_ADDRESS:
    process.env.DEFINDEX_LOCK_VAULT_ADDRESS ||
    "CCPAXQPQQALOPBRTWUJ6EMSCVSGQLADQLITHZIFHW4J2MV5QIB3T23VV",

  // Paystack & Encryption Keys
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || "",
  PAYSTACK_BEARER_KEY: process.env.PAYSTACK_BEARER_KEY || "",

  // FEES
  SWITCH_JUMPA_FEE: process.env.SWITCH_JUMPA_FEE ? Number(process.env.SWITCH_JUMPA_FEE) : 1,

  // NIMIQ PAY MINI APP — /nimiq stays a 404 unless NIMIQ_MINIAPP_ENABLED is exactly "true".
  NIMIQ_MINIAPP_ENABLED: process.env.NIMIQ_MINIAPP_ENABLED || "",
  /** Hot wallet that pays POL gas for gasless cash-outs; keep only a few dollars of POL on it. */
  NIMIQ_RELAYER_KEY: process.env.NIMIQ_RELAYER_KEY || "",
  POLYGON_RPC_URL:
    process.env.POLYGON_RPC_URL || "https://polygon.drpc.org",
  /** USD limits per Nimiq Pay wallet; parsed and defaulted in lib/nimiq/config.ts. */
  NIMIQ_DAILY_LIMIT_USD: process.env.NIMIQ_DAILY_LIMIT_USD || "",
  NIMIQ_TX_LIMIT_USD: process.env.NIMIQ_TX_LIMIT_USD || "",
  NIMIQ_MIN_USD: process.env.NIMIQ_MIN_USD || "",

  // (Airtime & Data)
  SMART_SMS_API: process.env.SMART_SMS_API || "",
  SMART_SMS_BASE_URL: process.env.SMART_SMS_BASE_URL,

  // OpenRouter (Vision & LLM)
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || "",
  // Images and voice notes; the account enforces zero data retention, so the model needs a ZDR endpoint.
  OPENROUTER_VISION_MODEL:
    process.env.OPENROUTER_VISION_MODEL || "google/gemini-3.5-flash-lite",
  OPENROUTER_CHAT_MODEL:
    process.env.OPENROUTER_CHAT_MODEL || "deepseek/deepseek-chat",

  // FossaPay NGN Provider
  FOSSAPAY_API_KEY: process.env.FOSSAPAY_API_KEY || "",
  FOSSAPAY_BASE_URL: process.env.FOSSAPAY_BASE_URL || "",
  JUMPA_ACCOUNT_NAME: process.env.JUMPA_ACCOUNT_NAME || "",
  JUMPA_ACCOUNT_NUMBER: process.env.JUMPA_ACCOUNT_NUMBER || "",
  JUMPA_BANK_NAME: process.env.JUMPA_BANK_NAME || "",
  // JUMPA_BANK_CODE: process.env.JUMPA_BANK_CODE || "",

  // ImportaPay NGN Provider (retiring)
  IMPORTAPAY_API_KEY: process.env.IMPORTAPAY_API_KEY || "",
  IMPORTAPAY_BASE_URL:
    process.env.IMPORTAPAY_BASE_URL ||
    "https://importa-pay-payments-x72y4.ondigitalocean.app",


  // CENTIIV
  CENTIIV_API_KEY: process.env.CENTIIV_API_KEY || "",
  CENTIIV_BASE_URL: process.env.CENTIIV_BASE_URL || "",
  CENTIIV_PUBLIC_KEY: process.env.CENTIIV_PUBLIC_KEY || "",
  CENTIIV_SECRET_KEY: process.env.CENTIIV_SECRET_KEY || "",

  // JUPITER
  JUPITER_API_KEY: process.env.JUPITER_API_KEY || "",
  JUPITER_BASE_URL: process.env.JUPITER_BASE_URL || "https://api.jup.ag/swap/v2",

  // LIVE SUPPORT — all optional; an empty value only switches that alert off.
  /** Slack or Discord incoming webhook pinged on every handoff. */
  SUPPORT_WEBHOOK_URL: process.env.SUPPORT_WEBHOOK_URL || "",
  /** The dashboard's ticket page; the ticket id is appended. */
  SUPPORT_DASHBOARD_URL: process.env.SUPPORT_DASHBOARD_URL || "",
  /** Comma-separated; the dashboard's admin list, emailed unclaimed-ticket and SLA alerts. Grants nothing here. */
  ADMIN_EMAILS: process.env.ADMIN_EMAILS || "",

  // TODEN / MYAZA KYC TRUST
  MYAZA_TRUST_SECRET_KEY: process.env.MYAZA_TRUST_SECRET_KEY || process.env.TODEN_SECRET_KEY || "",
  MYAZA_TRUST_SANDBOX_KEY: process.env.MYAZA_TRUST_SANDBOX_KEY || process.env.TODEN_SANDBOX_KEY || "",
  MYAZA_TRUST_BASE_URL:
    process.env.MYAZA_TRUST_BASE_URL ||
    process.env.TODEN_BASE_URL ||
    (process.env.NODE_ENV === "production"
      ? "https://api.toden.co/api/kyc"
      : "https://sandbox-api.toden.co/api/kyc"),
  /** Enforces AI multi-frame liveness & anti-spoofing review before calling Toden (default true). */
  KYC_AI_LIVENESS_ENABLED: process.env.KYC_AI_LIVENESS_ENABLED !== "false",
  /** Minimum AI liveness confidence score (0..1) required to accept a capture. */
  KYC_LIVENESS_MIN_CONFIDENCE: process.env.KYC_LIVENESS_MIN_CONFIDENCE
    ? Number(process.env.KYC_LIVENESS_MIN_CONFIDENCE)
    : 0.8,
  /** Minimum Gemini facial match score (0..100) between ID photo and liveness selfie. */
  KYC_GEMINI_MIN_FACE_MATCH: process.env.KYC_GEMINI_MIN_FACE_MATCH
    ? Number(process.env.KYC_GEMINI_MIN_FACE_MATCH)
    : 80,
  /** Cooldown before pending KYC resolves to approved/failed (ms; default 0 = immediate). */
  KYC_COOLDOWN_MS: process.env.KYC_COOLDOWN_MS
    ? Number(process.env.KYC_COOLDOWN_MS)
    : 0,

  // AELLA MFB (Banking & Wallets)
  AELLA_API_KEY: process.env.AELLA_API_KEY || "",
  AELLA_SANDBOX_KEY: process.env.AELLA_SANDBOX_KEY || "",
  AELLA_BASE_URL: process.env.AELLA_BASE_URL || "https://api.aellaapp.com",
  /** Pauses Naira-balance withdrawals while Aella payouts are down; on only when exactly "true". */
  NGN_WITHDRAWALS_PAUSED: process.env.NGN_WITHDRAWALS_PAUSED === "true",

  // REFERRAL CAMPAIGN — rewards stay off until a start date is set (ISO 8601, e.g. 2026-12-01T00:00:00+01:00).
  REFERRAL_REWARDS_START: process.env.REFERRAL_REWARDS_START || "",
  /** Optional; no new rewards from this moment. */
  REFERRAL_REWARDS_END: process.env.REFERRAL_REWARDS_END || "",
  /** Shows the public leaderboard (landing section and page); on only when exactly "true". */
  REFERRAL_LEADERBOARD_PUBLIC:
    process.env.REFERRAL_LEADERBOARD_PUBLIC === "true",
};

export default environment;
