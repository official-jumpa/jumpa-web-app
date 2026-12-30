export type PinReply<T> =
  | { kind: "ok"; data: T }
  | { kind: "wrong-pin" }
  | { kind: "refused"; message?: string }
  /** No reply we could read, so the money may still have moved. */
  | { kind: "unread"; cause?: unknown };

/** POSTs a transfer the PIN authorises, telling a wrong PIN from a refusal and from no answer at all. */
export async function postWithPin<T>(
  url: string,
  body: Record<string, unknown>,
): Promise<PinReply<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data) return { kind: "unread" };
    if (res.ok && data.success) return { kind: "ok", data };
    return res.status === 401 && data.error?.toLowerCase().includes("pin")
      ? { kind: "wrong-pin" }
      : { kind: "refused", message: data.error };
  } catch (cause) {
    return { kind: "unread", cause };
  }
}
