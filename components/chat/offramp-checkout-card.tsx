import { DetailPanel } from "@/components/chat/card-rows";
import {
  CardAmount,
  CardRule,
  CardStatusPill,
  CardTitle,
  ChatCard,
  ReferenceLine,
} from "@/components/chat/chat-card";
import { RampNotice } from "@/components/chat/ramp-parts";
import { useTranslations } from "@/components/i18n/locale-provider";
import type { OfframpCard } from "@/lib/chat";
import { CARDS_TEXT, type CardsText } from "@/lib/i18n/cards";
import { tokenFigure } from "@/lib/offramp-quote";

interface OfframpCheckoutCardProps {
  card: OfframpCard;
  onReply?: (reply: string) => void;
}

/** The fees as panel lines; the total only when a network fee makes it differ from "You pay". */
function feeLines(card: OfframpCard, t: CardsText["offramp"]) {
  const fees = card.fees;
  if (!fees) return [];
  const token = card.cryptoToken || "USDC";
  return [
    ...(fees.service > 0
      ? [{ label: t.serviceFee, value: tokenFigure(fees.service, token) }]
      : []),
    ...(fees.network > 0
      ? [
          { label: t.networkFee, value: tokenFigure(fees.network, token) },
          { label: t.totalFromBalance, value: tokenFigure(fees.total, token) },
        ]
      : []),
    ...(fees.fromAmount ? [{ label: t.fees, value: t.feesFromAmount }] : []),
  ];
}

/** Cash-out quote: what leaves the wallet, what lands in the bank. */
export function OfframpCheckoutCard({
  card,
  onReply,
}: OfframpCheckoutCardProps) {
  const t = useTranslations(CARDS_TEXT);
  const isDone = card.status === "confirmed";
  const isError = card.status === "error";
  const isCancelled = card.status === "cancelled";
  // The design's quote state carries no pill, so only a settled or failed
  // withdrawal shows one.
  const settled = isDone || isError || isCancelled;

  return (
    <ChatCard>
      <CardTitle title={card.title || t.offramp.title}>
        {settled ? (
          <CardStatusPill
            status={{
              label: isDone
                ? t.status.completed
                : isCancelled
                  ? t.status.cancelled
                  : t.status.error,
              tone: isDone ? "done" : "pending",
            }}
          />
        ) : null}
      </CardTitle>

      <CardRule />

      <CardAmount
        row={{
          caption: t.common.youPay,
          value: card.cryptoAmount,
          badge: card.cryptoToken || "USDC",
        }}
      />
      <CardAmount
        row={{
          caption: t.common.youReceive,
          value:
            card.fiatAmount === "—" ? t.common.calculating : card.fiatAmount,
          badge: card.fiatCurrency || "NGN",
        }}
      />

      {isError || isCancelled ? (
        <RampNotice tone="error">
          {isCancelled ? t.offramp.cancelled : t.offramp.failed}
        </RampNotice>
      ) : (
        <DetailPanel
          onReply={onReply}
          details={{
            lines: [
              { label: t.bank.bankName, value: card.bankName },
              { label: t.bank.accountName, value: card.accountName },
              ...(card.asset
                ? [
                    {
                      label: t.common.network,
                      value: (() => {
                        const net = card.asset.split(":")[0] ?? "";
                        return net ? net.charAt(0).toUpperCase() + net.slice(1) : "";
                      })(),
                    },
                  ]
                : []),
              ...feeLines(card, t.offramp),
            ],
            field: {
              caption: t.bank.accountNumber,
              value: card.accountNumber,
            },
            action: settled
              ? undefined
              : {
                  label: t.offramp.change,
                  kind: "reply",
                  reply: t.offramp.changeReply,
                },
          }}
        />
      )}

      {card.reference ? (
        <>
          <CardRule />
          <ReferenceLine reference={card.reference} />
        </>
      ) : null}
    </ChatCard>
  );
}
