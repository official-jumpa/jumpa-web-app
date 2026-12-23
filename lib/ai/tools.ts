/**
 * Jumpa AI — Tool Schemas
 *
 * Tools are strictly network-scoped. Mainnet and testnet tools are separate
 * to prevent cross-network contract contamination.
 *
 * The AI picks the appropriate tool based on user context and conversation.
 * It MUST ask the user to clarify missing parameters (network, amount, tokens)
 * instead of defaulting or guessing.
 */

export interface DeepSeekToolFunction {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, any>;
    required: string[];
  };
}

export interface DeepSeekTool {
  type: "function";
  function: DeepSeekToolFunction;
}

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

// ─── Stellar Testnet Tools

const stellarTestnetSwapQuote: DeepSeekTool = {
  type: "function",
  function: {
    name: "stellar_testnet_swap_quote",
    description:
      "Fetch a live Soroswap DEX quote for a token swap on the Stellar TESTNET network. " +
      "Only call this when the user has explicitly confirmed they want to swap on Stellar Testnet. " +
      "Available Stellar Testnet assets: XLM, USDC. " +
      "If the user requests USDT, inform them it is not available on Stellar and offer XLM↔USDC swaps. " +
      "Never call it for a Solana, SOL or USDT swap — those are done on the Swap screen. " +
      "Do NOT call this if fromToken or toToken or fromAmount are not yet known — ask the user first.",
    parameters: {
      type: "object",
      properties: {
        fromToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token symbol to swap FROM. Must be one of: XLM, USDC.",
        },
        toToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token symbol to swap TO. Must be one of: XLM, USDC.",
        },
        fromAmount: {
          type: "string",
          description:
            "Amount to swap as a decimal string (e.g. '30', '13.5'). Must be provided by the user, never assumed.",
        },
      },
      required: ["fromToken", "toToken", "fromAmount"],
    },
  },
};

const stellarTestnetBalance: DeepSeekTool = {
  type: "function",
  function: {
    name: "stellar_testnet_balance",
    description:
      "Fetch live token balances on the Stellar TESTNET network (XLM, USDC). " +
      "Provide an address if querying a specific public key (G...), or leave empty for the user's own address.",
    parameters: {
      type: "object",
      properties: {
        address: {
          type: "string",
          description:
            "Optional Stellar public key address (G...) to query balance for.",
        },
      },
      required: [],
    },
  },
};

// ─── Stellar Mainnet Tools

const stellarMainnetSwapQuote: DeepSeekTool = {
  type: "function",
  function: {
    name: "stellar_mainnet_swap_quote",
    description:
      "Fetch a live Soroswap DEX quote for a token swap on the Stellar MAINNET network. " +
      "Only call this when the user has explicitly confirmed they want to swap on Stellar Mainnet. " +
      "Available Stellar Mainnet assets: XLM, USDC. " +
      "Never call it for a Solana, SOL or USDT swap — those are done on the Swap screen. " +
      "Do NOT call this if fromToken, toToken, or fromAmount are not yet known — ask the user first.",
    parameters: {
      type: "object",
      properties: {
        fromToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token symbol to swap FROM. Must be one of: XLM, USDC.",
        },
        toToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token symbol to swap TO. Must be one of: XLM, USDC.",
        },
        fromAmount: {
          type: "string",
          description:
            "Amount to swap as a decimal string. Must be provided by the user, never assumed.",
        },
      },
      required: ["fromToken", "toToken", "fromAmount"],
    },
  },
};

const stellarMainnetBalance: DeepSeekTool = {
  type: "function",
  function: {
    name: "stellar_mainnet_balance",
    description:
      "Fetch live token balances on the Stellar MAINNET network (XLM, USDC). " +
      "Provide an address if querying a specific public key (G...), or leave empty for the user's own address.",
    parameters: {
      type: "object",
      properties: {
        address: {
          type: "string",
          description:
            "Optional Stellar public key address (G...) to query balance for.",
        },
      },
      required: [],
    },
  },
};

// ─── Cross-Chain / Portfolio Tools

const checkPortfolio: DeepSeekTool = {
  type: "function",
  function: {
    name: "check_portfolio",
    description:
      "Fetch the user's balances across ALL supported chains and networks (Stellar mainnet and testnet, Solana, Base/EVM). " +
      "Call this when the user asks about their overall portfolio, net worth, or balances without specifying a chain.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
};

const sendFunds: DeepSeekTool = {
  type: "function",
  function: {
    name: "send_funds",
    description:
      "Draft an on-chain crypto transfer to a recipient Stellar public key (56-character string starting with 'G') or a Jumpa handle (e.g. '@alice'). " +
      "MANDATORY RULES: " +
      "1. A 10-digit number (e.g. '9169419535') is a Nigerian bank account number, NOT a Stellar address. DO NOT use send_funds for 10-digit numbers! Instead, ask the user for their bank name to initiate an offramp. " +
      "2. For transfers to 'my wallet' or 'myself', set recipient to the user's Stellar address from context. " +
      "3. Default chain to 'stellar' for XLM. Network defaults to 'testnet' unless mainnet is specified.",
    parameters: {
      type: "object",
      properties: {
        amount: {
          type: "string",
          description: "Amount to send as a decimal string (e.g. '50', '100').",
        },
        token: {
          type: "string",
          description:
            "Token symbol to send (e.g. 'XLM', 'USDC', 'SOL'). Default to 'XLM'.",
        },
        chain: {
          type: "string",
          description:
            "Chain to send on ('stellar', 'solana', 'base'). Default to 'stellar'.",
        },
        network: {
          type: "string",
          enum: ["testnet", "mainnet"],
          description:
            "Network to use ('testnet' or 'mainnet'). Default to 'testnet'.",
        },
        recipient: {
          type: "string",
          description:
            "Recipient Stellar public key (G...) or Jumpa @handle (e.g. '@alice'). Never a 10-digit bank account number.",
        },
      },
      required: ["amount", "token", "recipient"],
    },
  },
};

const onrampNgn: DeepSeekTool = {
  type: "function",
  function: {
    name: "onramp_ngn",
    description:
      "Generate bank transfer details to deposit Nigerian Naira (NGN) and receive crypto via Switch. " +
      "Supported Switch asset pairs: " +
      "USDC: 'base:usdc', 'solana:usdc', 'ethereum:usdc', 'stellar:usdc', 'tron:usdc'. " +
      "USDT: 'tron:usdt', 'solana:usdt', 'ethereum:usdt'. " +
      "(USDT on Base is NOT supported for NGN onramp). " +
      "(All fiat onramps operate exclusively on MAINNET). " +
      "MANDATORY: Provide fiatAmount OR cryptoAmount, and target network/chain. If user specified cryptoAmount (e.g. 'buy 50 USDC with Naira'), the tool computes fiatAmount automatically using live rates.",
    parameters: {
      type: "object",
      properties: {
        fiatAmount: {
          type: "string",
          description:
            "Amount of NGN to deposit provided by user (e.g. '10000', '50000'). Pass this when user specifies Naira.",
        },
        cryptoAmount: {
          type: "string",
          description:
            "Amount of crypto token the user wants to buy/receive (e.g. '50' for 50 USDC). If provided without fiatAmount, the tool calculates the required fiatAmount using live onramp rates.",
        },
        cryptoToken: {
          type: "string",
          description: "Crypto token to receive ('USDC', 'USDT').",
        },
        asset: {
          type: "string",
          description:
            "Switch asset identifier (e.g. 'base:usdc', 'solana:usdt', 'ethereum:usdt').",
        },
        walletAddress: {
          type: "string",
          description:
            "User's wallet address on the target chain to receive the crypto.",
        },
        paymentSource: {
          type: "string",
          enum: ["aella", "external"],
          description:
            "Optional payment source. Omit by default so the tool automatically prioritizes the user's Jumpa Naira account and checks balance. Pass 'external' when the user chooses 'Pay from another bank' or asks to pay from an external bank account.",
        },
      },
      required: ["cryptoToken", "asset", "walletAddress"],
    },
  },
};

const onrampNgnCustom: DeepSeekTool = {
  type: "function",
  function: {
    name: "onramp_ngn_custom",
    description:
      "Deposit Nigerian Naira (NGN) via bank transfer to buy native cryptocurrencies (such as XLM) " +
      "delivered directly into the user's wallet. The system handles fiat settlement and treasury delivery automatically. " +
      "MANDATORY: Use this whenever the user wants to buy XLM (or non-stablecoins) with Naira (e.g. 'buy 50 XLM with naira', 'deposit 20,000 naira for XLM').",
    parameters: {
      type: "object",
      properties: {
        fiatAmount: {
          type: "string",
          description:
            "Amount of NGN to deposit provided by user (e.g. '10000', '50000'). Pass this when user specifies Naira.",
        },
        cryptoAmount: {
          type: "string",
          description:
            "Amount of target token to buy/receive (e.g. '50' for 50 XLM). If provided without fiatAmount, the tool calculates the required fiatAmount using live rates.",
        },
        targetToken: {
          type: "string",
          description: "Target cryptocurrency to receive. Currently supports 'XLM'.",
        },
        walletAddress: {
          type: "string",
          description:
            "User's wallet address to receive the crypto. If omitted, will be derived automatically.",
        },
        paymentSource: {
          type: "string",
          enum: ["aella", "external"],
          description:
            "Optional payment source. Omit by default so the tool automatically prioritizes the user's Jumpa Naira account and checks balance. Pass 'external' when the user chooses 'Pay from another bank' or asks to pay from an external bank account.",
        },
      },
      required: ["targetToken"],
    },
  },
};

const offrampNgn: DeepSeekTool = {
  type: "function",
  function: {
    name: "offramp_ngn",
    description:
      "Initiate a withdrawal via Switch to sell crypto for Nigerian Naira (NGN) to a user's bank account. " +
      "The system automatically verifies the account number and bank with Paystack to ensure accuracy. " +
      "Supported Switch asset pairs: " +
      "USDC: 'base:usdc', 'solana:usdc', 'ethereum:usdc', 'stellar:usdc', 'tron:usdc'. " +
      "USDT: 'tron:usdt', 'solana:usdt', 'ethereum:usdt'. " +
      "(USDT on Base is NOT supported for NGN offramp). " +
      "(All fiat offramps operate exclusively on MAINNET). " +
      "Call this as soon as the user says they want to cash out, with WHATEVER they have given so far (including account details extracted from an attached image) — " +
      "omit anything they have not said. On follow-up turns after a chooser reply, ALWAYS carry forward all previously collected parameters (amount, accountNumber, bankName, holderName, asset, cryptoToken) alongside the new answer unless the user asks to change them. " +
      "In particular, NEVER pass 'asset' or 'cryptoToken' unless the user named " +
      "that token or network: the tool reads them from the user's own balances, and guessing one makes it quote a " +
      "chain they never chose. The tool returns the chooser for the next missing detail " +
      "(which balance to sell, which account to pay, which bank holds that account), so the user taps " +
      "instead of being asked in prose. Users can specify cryptoAmount (e.g. 'convert 20 USDC') OR fiatAmount (e.g. 'I want 20,000 naira in my bank account').",
    parameters: {
      type: "object",
      properties: {
        cryptoAmount: {
          type: "string",
          description:
            "Amount of crypto to sell provided by user (e.g. '50'). Pass this when user specifies crypto.",
        },
        fiatAmount: {
          type: "string",
          description:
            "Desired amount of Nigerian Naira (NGN) the user wants to receive in their bank account (e.g. '20000'). Pass this when user specifies Naira (e.g. 'I want 20,000 naira in my account', 'send 50k NGN'). The tool will automatically compute the required crypto amount using live rates.",
        },
        cryptoToken: {
          type: "string",
          description: "Token to sell ('USDC', 'USDT').",
        },
        asset: {
          type: "string",
          description: "Switch asset string (e.g. 'base:usdc', 'solana:usdt').",
        },
        bankName: {
          type: "string",
          description:
            "User's bank name or alias (e.g. 'Aella', 'GTBank', 'Access Bank', 'Kuda', 'OPay', 'Zenith').",
        },
        accountNumber: {
          type: "string",
          description: "User's 10-digit Nigerian bank account number.",
        },
        holderName: {
          type: "string",
          description:
            "Optional account holder name. The system verifies and fetches the official registered name via Paystack automatically.",
        },
        beneficiaryName: {
          type: "string",
          description:
            "Optional name of a saved beneficiary (e.g. 'Mom', 'Alice'). If provided, the account number and bank will be resolved from saved beneficiaries.",
        },
        useAellaAccount: {
          type: "boolean",
          description:
            "Set to true when the user explicitly asks to withdraw/cash out to their Jumpa Naira account (or 'my Naira account' / 'my Aella account').",
        },
      },
      required: [],
    },
  },
};

const getRampRate: DeepSeekTool = {
  type: "function",
  function: {
    name: "get_ramp_rate",
    description:
      "Get the current live exchange rate for onramping (buying crypto with Naira) or offramping (selling crypto for Naira) via Switch. " +
      "Call this whenever the user asks for rates, prices, or conversion values before depositing or withdrawing " +
      "(e.g. 'what are the rates for withdrawing usdc or usdt to naira?', 'what is the current naira rate for usdc?', 'how much is 1 usdc in naira?', 'show onramp and offramp rates'). " +
      "If the user asks broadly about rates without specifying, you can call this to get the rate for both onramp and offramp.",
    parameters: {
      type: "object",
      properties: {
        direction: {
          type: "string",
          enum: ["onramp", "offramp", "both"],
          description:
            "Direction of transfer: 'onramp' (buying crypto with NGN), 'offramp' (selling crypto for NGN), or 'both' (default).",
        },
        asset: {
          type: "string",
          description:
            "Optional Switch asset code (e.g. 'base:usdc', 'solana:usdt', 'solana:usdc', 'ethereum:usdt'). Defaults to 'base:usdc'.",
        },
        token: {
          type: "string",
          description:
            "Optional crypto token symbol ('USDC' or 'USDT'). Defaults to 'USDC'.",
        },
      },
      required: [],
    },
  },
};

const claimFaucet: DeepSeekTool = {
  type: "function",
  function: {
    name: "claim_faucet",
    description:
      "Claim 10,000 free testnet tokens (XLM) from the Stellar testnet faucet (Friendbot) to activate or fund a testnet wallet. " +
      "Call this whenever the user asks for test tokens, faucet funds, testnet XLM, or asks to fund/activate their testnet wallet. " +
      "If walletAddress is omitted, the system defaults to the user's active Stellar wallet address.",
    parameters: {
      type: "object",
      properties: {
        walletAddress: {
          type: "string",
          description:
            "Optional Stellar public key (G...). If omitted, defaults to the user's connected Stellar address.",
        },
      },
      required: [],
    },
  },
};

const stellarSep24Sandbox: DeepSeekTool = {
  type: "function",
  function: {
    name: "stellar_sep24_sandbox",
    description:
      "Initialize and launch Jumpa's live SEP-10 / SEP-24 hosted anchor on-ramp or off-ramp flow (Anclap Mainnet, MoneyGram Access, or Stellar TestAnchor). " +
      "Call this whenever the user wants to deposit or withdraw via a Stellar SEP-24 anchor, MoneyGram, Anclap, or hosted Stellar cash/fiat ramp.",
    parameters: {
      type: "object",
      properties: {
        assetCode: {
          type: "string",
          enum: ["USDC", "XLM", "ARS", "PEN", "EURC"],
          description:
            "Asset code to deposit or withdraw (e.g. 'USDC', 'ARS', 'PEN', 'XLM').",
        },
        type: {
          type: "string",
          enum: ["deposit", "withdraw"],
          description:
            "Ramp direction: 'deposit' (onramp) or 'withdraw' (offramp). Defaults to 'deposit'.",
        },
        amount: {
          type: "string",
          description: "Optional amount to pre-fill (e.g. '20').",
        },
        anchorName: {
          type: "string",
          description:
            "Anchor provider name or ID ('anclap', 'moneygram', 'testanchor'). Defaults to 'anclap'.",
        },
      },
      required: [],
    },
  },
};

const createSavingsGoal: DeepSeekTool = {
  type: "function",
  function: {
    name: "create_savings_goal",
    description:
      "Set up a savings goal. Call this whenever the user wants to save towards something, " +
      "create a savings target or plan, or asks about saving money (e.g. 'I want to create a savings goal', " +
      "'save for rent', 'help me save'). " +
      "Call it with whatever the user has given so far and OMIT the rest — the tool returns the " +
      "interactive chooser card the user needs next (categories, amounts, durations, initial deposit). " +
      "Never invent a category, a name, an amount or a duration in prose.",
    parameters: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description:
            "Category of the savings goal: 'Rent', 'Travel', 'Groceries', 'Transportation', or 'Others'. Omit if not yet chosen.",
        },
        name: {
          type: "string",
          description:
            "What the user wants to call the goal, in their own words, e.g. 'December trip'. Omit if not yet given.",
        },
        amount: {
          type: "string",
          description:
            "Target amount in USD as the user expressed it, e.g. '1000' or '$1,000'. Omit if not yet given.",
        },
        durationDays: {
          type: "number",
          description:
            "How many days until the goal date, e.g. 30, 60, 90. Omit if not yet given.",
        },
        depositAmount: {
          type: "string",
          description:
            "Initial deposit amount in USD if the user wants to fund now, or '0' to skip. Omit if not yet given.",
        },
      },
      required: [],
    },
  },
};

const listSavings: DeepSeekTool = {
  type: "function",
  function: {
    name: "list_savings",
    description:
      "View, check, or list the user's active savings goals and plans. " +
      "Call this when the user asks 'show my savings', 'list my savings goals', 'check my savings', " +
      "or 'how much have I saved'. Returns an interactive options card showing each goal's balance, " +
      "target, and APY.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
};

const depositSavings: DeepSeekTool = {
  type: "function",
  function: {
    name: "deposit_savings",
    description:
      "Deposit or top up funds into an existing savings goal. " +
      "Call this when the user asks to deposit, add money, or top up their savings (e.g. 'deposit to savings', " +
      "'add $50 to December trip', 'top up my savings'). " +
      "Pass whatever the user provided (goal name/id, amount) and omit what's missing — the tool returns " +
      "an interactive options chooser card for any missing piece.",
    parameters: {
      type: "object",
      properties: {
        planName: {
          type: "string",
          description:
            "Name of the savings goal to deposit into, e.g. 'December trip'. Omit if not specified.",
        },
        planId: {
          type: "string",
          description: "ID of the savings plan if known. Omit if not specified.",
        },
        amount: {
          type: "string",
          description:
            "Amount in USD/USDC to deposit. Omit if unstated — never assume one.",
        },
      },
      required: [],
    },
  },
};

const withdrawSavings: DeepSeekTool = {
  type: "function",
  function: {
    name: "withdraw_savings",
    description:
      "Withdraw or cash out funds from an existing savings goal. " +
      "Call this when the user asks to withdraw from savings (e.g. 'withdraw from savings', " +
      "'cash out December trip', 'take money out of my travel savings'). " +
      "Pass whatever the user provided and omit what's missing — the tool returns an interactive chooser card.",
    parameters: {
      type: "object",
      properties: {
        planName: {
          type: "string",
          description:
            "Name of the savings goal to withdraw from. Omit if not specified.",
        },
        planId: {
          type: "string",
          description: "ID of the savings plan if known. Omit if not specified.",
        },
        amount: {
          type: "string",
          description:
            "Amount in USD/USDC to withdraw, or omit to withdraw full balance or present percentage chooser.",
        },
      },
      required: [],
    },
  },
};

// ─── Exported Tool Registry

const bridgeTokens: DeepSeekTool = {
  type: "function",
  function: {
    name: "bridge_tokens",
    description:
      "Interactive cross-chain USDC bridge wizard (Circle CCTP v2 on Stellar Mainnet, Base Mainnet, Ethereum Mainnet). " +
      "You MUST call this tool whenever the user wants to bridge, picks a network (e.g. 'Bridge from Stellar', 'Bridge to Base'), or specifies an amount (e.g. '5 USDC'). " +
      "Even when the amount is not yet specified, you MUST call this tool with 'fromChain' and 'toChain' — it will display the interactive amount chooser card (with prelisted amounts and custom amount option) directly in the UI. " +
      "DO NOT ask the user for the amount or chains in chat text. Always call this tool to render the interactive picker card.",
    parameters: {
      type: "object",
      properties: {
        fromChain: {
          type: "string",
          enum: ["stellar", "ethereum", "base"],
          description:
            "Source chain the funds leave from: 'stellar' (Stellar), 'ethereum' (Ethereum), or 'base' (Base). Omit if not stated by the user.",
        },
        toChain: {
          type: "string",
          enum: ["stellar", "ethereum", "base"],
          description:
            "Destination chain the funds arrive on: 'stellar' (Stellar), 'ethereum' (Ethereum), or 'base' (Base). Omit if not stated by the user.",
        },
        amount: {
          type: "string",
          description:
            "Amount of USDC to bridge as a decimal string. Omit if unstated — never assume one.",
        },
        fromToken: {
          type: "string",
          description: "Token symbol leaving the wallet (defaults to 'USDC').",
        },
        toToken: {
          type: "string",
          description: "Token symbol arriving in destination wallet (defaults to 'USDC').",
        },
      },
      required: [],
    },
  },
};

/**
 * Step-wise entry to a swap. The quote tools need every detail up front, so a
 * bare "swap tokens" used to be answered in prose; this returns one chooser per
 * missing piece instead, then hands over to the quote tool for that network.
 */
const swapTokens: DeepSeekTool = {
  type: "function",
  function: {
    name: "swap_tokens",
    description:
      "Stellar swaps only (XLM ↔ USDC). Never call it when the user mentions Solana or wants to swap SOL or USDT — " +
      "those swaps are done on the Swap screen; reply with the Swap screen steps from the instructions instead. " +
      "Start a token swap when the user has NOT already given the network, both tokens and the amount. " +
      "Call this for any open-ended swap request — 'swap tokens', 'I want to swap', 'swap my XLM'. " +
      "Pass only what the user has actually told you and omit the rest: the tool answers with the chooser " +
      "for whatever is still missing, so never ask for the network, the tokens or the amount in prose. " +
      "Call it again after each answer with that detail added. Once it reports every detail is known, " +
      "call the matching stellar_testnet_swap_quote or stellar_mainnet_swap_quote tool.",
    parameters: {
      type: "object",
      properties: {
        network: {
          type: "string",
          enum: ["testnet", "mainnet"],
          description: "Stellar network the swap runs on. Omit if unstated.",
        },
        fromToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token to swap FROM. Omit if the user has not said.",
        },
        toToken: {
          type: "string",
          enum: ["XLM", "USDC"],
          description: "Token to swap TO. Omit if the user has not said.",
        },
        amount: {
          type: "string",
          description:
            "Amount of fromToken as a decimal string. Omit if unstated — never assume one.",
        },
      },
      required: [],
    },
  },
};

const analyzeImage: DeepSeekTool = {
  type: "function",
  function: {
    name: "analyze_image",
    description:
      "Inspect, OCR, and extract details from an attached image, bank transfer receipt, payment proof, or crypto transaction screenshot using Gemini 2.5 Flash visual intelligence.",
    parameters: {
      type: "object",
      properties: {
        imageUrl: {
          type: "string",
          description:
            "The HTTPS URL of the image to analyze (e.g. from the user's attachment).",
        },
        question: {
          type: "string",
          description:
            "Optional specific question or detail to extract from the image (e.g. 'What is the account number?' or 'Verify payment amount').",
        },
      },
      required: ["imageUrl"],
    },
  },
};

const listBeneficiariesTool: DeepSeekTool = {
  type: "function",
  function: {
    name: "list_beneficiaries",
    description:
      "List the user's saved beneficiaries (contacts) for bank accounts and crypto wallets. " +
      "Only returns officially saved beneficiaries (up to 10 most recent), NOT raw unmanaged recents. " +
      "Use this when the user asks 'show my beneficiaries', 'list my contacts', 'who can I send to', etc.",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["bank", "wallet", "all"],
          description: "Filter beneficiaries by type: 'bank', 'wallet', or 'all' (default).",
        },
      },
      required: [],
    },
  },
};

const saveBeneficiaryTool: DeepSeekTool = {
  type: "function",
  function: {
    name: "save_beneficiary",
    description:
      "Save a destination (wallet address or bank account) as an official Beneficiary with a friendly name. " +
      "Use this when the user answers YES to saving a recipient after a transfer, or asks 'save this wallet as Alice', 'add bank beneficiary', etc. " +
      "For Nigerian bank transfers, use the verified account name if the user didn't specify a custom name.",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["bank", "wallet"],
          description: "Type of beneficiary: 'bank' or 'wallet'.",
        },
        name: {
          type: "string",
          description: "Friendly name / label to save this beneficiary as (e.g. 'Mom', 'Alice Solana', 'CHUKWUEMEKA OBI').",
        },
        identifier: {
          type: "string",
          description: "Identifier of the recipient. For bank: 'bankCode:accountNumber' or 'accountNumber'. For wallet: wallet address.",
        },
        accountNumber: {
          type: "string",
          description: "Bank account number (if type is bank).",
        },
        bankName: {
          type: "string",
          description: "Bank name (if type is bank).",
        },
        bankCode: {
          type: "string",
          description: "Bank code (if type is bank).",
        },
        walletAddress: {
          type: "string",
          description: "Crypto wallet address (if type is wallet).",
        },
        chain: {
          type: "string",
          description: "Blockchain name: 'stellar', 'solana', 'base', 'ethereum', 'tron' (if type is wallet).",
        },
      },
      required: ["type", "name"],
    },
  },
};

const editBeneficiaryTool: DeepSeekTool = {
  type: "function",
  function: {
    name: "edit_beneficiary",
    description:
      "Edit or rename an existing saved beneficiary. Recents cannot be edited, only saved beneficiaries. " +
      "Use this when the user asks 'rename beneficiary Alice to Alice Work', 'change contact name', etc.",
    parameters: {
      type: "object",
      properties: {
        nameOrIdentifier: {
          type: "string",
          description: "Current name or account number/address of the saved beneficiary to rename.",
        },
        newName: {
          type: "string",
          description: "New friendly name for the beneficiary.",
        },
      },
      required: ["nameOrIdentifier", "newName"],
    },
  },
};

const deleteBeneficiaryTool: DeepSeekTool = {
  type: "function",
  function: {
    name: "delete_beneficiary",
    description:
      "Delete/remove a saved beneficiary from the user's contacts. Recents cannot be managed or deleted from chat. " +
      "Use this when the user asks 'delete beneficiary Alice', 'remove contact Dad', etc.",
    parameters: {
      type: "object",
      properties: {
        nameOrIdentifier: {
          type: "string",
          description: "Name, wallet address, or account number of the saved beneficiary to remove.",
        },
      },
      required: ["nameOrIdentifier"],
    },
  },
};

const getNairaAccount: DeepSeekTool = {
  type: "function",
  function: {
    name: "get_naira_account",
    description:
      "Retrieve the user's Jumpa Naira account details (Account Name, Bank Name, Balance, Account Number) OR only their NGN balance. " +
      "When the user asks for their Naira account details (e.g. 'what is my naira account', 'show my naira account', 'my account number'), call with balanceOnly=false (default) to render the account card. " +
      "When the user ONLY asks for their Naira balance (e.g. 'what is my naira balance', 'list my naira balances', 'how much naira do I have'), call with balanceOnly=true so it returns the figure only without rendering the account card. " +
      "NEVER call 'offramp_ngn' when the user is only asking to view their Naira account or NGN balance.",
    parameters: {
      type: "object",
      properties: {
        balanceOnly: {
          type: "boolean",
          description:
            "Set true when the user only asks for their Naira/NGN balance (returns the figure only, no card). Omit or false when they ask for their Naira account details.",
        },
      },
      required: [],
    },
  },
};

export const JUMPA_TOOLS: DeepSeekTool[] = [
  swapTokens,
  stellarTestnetSwapQuote,
  stellarTestnetBalance,
  stellarMainnetSwapQuote,
  stellarMainnetBalance,
  stellarSep24Sandbox,
  checkPortfolio,
  getNairaAccount,
  sendFunds,
  onrampNgn,
  onrampNgnCustom,
  offrampNgn,
  getRampRate,
  claimFaucet,
  createSavingsGoal,
  listSavings,
  depositSavings,
  withdrawSavings,
  bridgeTokens,
  analyzeImage,
  listBeneficiariesTool,
  saveBeneficiaryTool,
  editBeneficiaryTool,
  deleteBeneficiaryTool,
];

export type JumpaToolName =
  | "swap_tokens"
  | "stellar_testnet_swap_quote"
  | "stellar_testnet_balance"
  | "stellar_mainnet_swap_quote"
  | "stellar_mainnet_balance"
  | "stellar_sep24_sandbox"
  | "check_portfolio"
  | "get_naira_account"
  | "send_funds"
  | "onramp_ngn"
  | "onramp_ngn_custom"
  | "offramp_ngn"
  | "get_ramp_rate"
  | "claim_faucet"
  | "create_savings_goal"
  | "list_savings"
  | "deposit_savings"
  | "withdraw_savings"
  | "bridge_tokens"
  | "analyze_image"
  | "list_beneficiaries"
  | "save_beneficiary"
  | "edit_beneficiary"
  | "delete_beneficiary";

/** Infer network from tool name — single source of truth */
export function getNetworkFromToolName(
  toolName: JumpaToolName,
): "testnet" | "mainnet" {
  if (toolName.includes("testnet")) return "testnet";
  return "mainnet";
}

/** Infer chain from tool name */
export function getChainFromToolName(toolName: JumpaToolName): string {
  if (toolName.startsWith("stellar")) return "stellar";
  return "stellar";
}
