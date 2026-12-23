import type { NextRequest } from "next/server";
import { z } from "zod";
import { logUserActivity } from "@/lib/functions/userFunctions";
import {
  addressField,
  guardRequest,
  handleError,
  ok,
  parse,
  readJson,
  usdtAmountField,
} from "@/lib/nimiq/api";
import { createSendOrder } from "@/lib/nimiq/orders";

const schema = z.object({
  address: addressField,
  to: addressField,
  amount: usdtAmountField,
});

/** Opens a USDT transfer to another Polygon wallet and returns the permit for Nimiq Pay to sign. */
export async function POST(req: NextRequest) {
  const stop = await guardRequest(req, { action: "send", perMinute: 6 });
  if (stop) return stop;

  const input = parse(schema, await readJson(req));
  if (input.response) return input.response;

  try {
    const result = await createSendOrder(input.data);
    logUserActivity({
      userId: `nimiq:${input.data.address.toLowerCase()}`,
      action: "TRANSFER_SENT",
      details: {
        channel: "nimiq",
        stage: "order_created",
        orderId: result.order.id,
        to: input.data.to,
        amount: input.data.amount,
      },
      req,
    }).catch(() => {});
    return ok(result);
  } catch (error) {
    return handleError(error, "send create");
  }
}
