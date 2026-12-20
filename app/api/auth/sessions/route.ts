import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import {
  getUserActiveSessions,
  deleteUserActiveSession,
  deleteOtherUserSessions,
  logUserActivity,
} from "@/lib/functions/userFunctions";
import { resolveIpLocation } from "@/lib/location";
import { parseUserAgent } from "@/lib/user-agent";
import { deleteSessionQuerySchema } from "@/lib/validations/user.validation";
import { formatZodError } from "@/lib/validations/validation-helper";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

export async function GET() {
  try {
    const auth = await requireActiveUser({
      rateLimit: { tier: "low", action: "auth_sessions_get" },
    });
    if (!auth.ok) return auth.response;

    const session = auth.session;
    const rawSessions = await getUserActiveSessions(session.user.id);

    const currentToken = session.session?.token;
    const currentId = session.session?.id;

    // Lazily resolve & persist location for any active session still missing it
    const missingIpSet = new Set<string>();
    for (const s of rawSessions as any[]) {
      if (!s.location && typeof s.ipAddress === "string" && s.ipAddress.trim()) {
        missingIpSet.add(s.ipAddress.trim());
      }
    }

    const resolvedByIp = new Map<string, string | null>();
    if (missingIpSet.size > 0) {
      await Promise.all(
        [...missingIpSet].map(async (ip) => {
          resolvedByIp.set(ip, await resolveIpLocation(ip));
        }),
      );

      // Persist resolved locations back onto those session docs (non-blocking)
      const ops: any[] = [];
      for (const s of rawSessions as any[]) {
        if (!s.location && s.ipAddress) {
          const loc = resolvedByIp.get(String(s.ipAddress).trim());
          if (loc) {
            s.location = loc;
            ops.push({
              updateOne: {
                filter: { _id: s._id },
                update: { $set: { location: loc } },
              },
            });
          }
        }
      }
      if (ops.length > 0) {
        getDb()
          .collection("session")
          .bulkWrite(ops, { ordered: false })
          .catch(() => {});
      }
    }

    const sessions = rawSessions.map((s: any) => {
      const isCurrent =
        (currentId && s._id === currentId) ||
        (currentToken && s.token === currentToken);

      const parsed = parseUserAgent(s.userAgent);

      return {
        id: s._id,
        isCurrent: Boolean(isCurrent),
        ipAddress: s.ipAddress || "Unknown IP",
        location: s.location || null,
        userAgent: s.userAgent || "",
        os: parsed.os,
        browser: parsed.browser,
        deviceType: parsed.deviceType,
        deviceLabel: parsed.deviceLabel,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        expiresAt: s.expiresAt,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        sessions,
        total: sessions.length,
      },
    });
  } catch (err: any) {
    console.error(`[sessions] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch active sessions",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireActiveUser({
      rateLimit: { tier: "medium", action: "auth_session_delete" },
    });
    if (!auth.ok) return auth.response;

    const session = auth.session;
    const searchParams = req.nextUrl.searchParams;
    const validation = deleteSessionQuerySchema.safeParse({
      target: searchParams.get("target") || undefined,
      id: searchParams.get("id") || undefined,
    });

    if (!validation.success) {
      return NextResponse.json(formatZodError(validation.error), {
        status: 400,
      });
    }

    const { target, id: targetId } = validation.data;
    const currentToken = session.session?.token;
    const currentId = session.session?.id;

    if (target === "others") {
      const deletedCount = await deleteOtherUserSessions(
        session.user.id,
        currentId,
        currentToken,
      );

      await logUserActivity({
        userId: session.user.id,
        action: "ALL_OTHER_SESSIONS_REVOKED",
        details: { count: deletedCount },
        req,
      });

      return NextResponse.json({
        success: true,
        data: {
          revokedCount: deletedCount,
        },
      });
    }

    if (targetId) {
      if (targetId === currentId) {
        return NextResponse.json(
          {
            success: false,
            error: "Cannot revoke current session. Please use logout instead.",
          },
          { status: 400 },
        );
      }

      const deleted = await deleteUserActiveSession(session.user.id, targetId);

      await logUserActivity({
        userId: session.user.id,
        action: "SESSION_REVOKED",
        details: { sessionId: targetId },
        req,
      });

      return NextResponse.json({
        success: true,
        data: {
          deleted: Boolean(deleted),
        },
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: "Provide correct parameters",
      },
      { status: 400 },
    );
  } catch (err: any) {
    console.error(`[sessions] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to revoke session(s)",
      },
      { status: 500 },
    );
  }
}
