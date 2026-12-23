"use client";

import React, { Component, type ReactNode } from "react";
import { useTranslations } from "@/components/i18n/locale-provider";
import { CHAT_TEXT } from "@/lib/i18n/chat";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  errorMessage?: string;
}

export class ChatErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.warn("[ChatErrorBoundary] ERROR MESSAGE:", error?.message);
    console.warn("[ChatErrorBoundary caught component error]", error, info);
  }

  render() {
    if (this.state.hasError) {
      return <CardFallback title={this.props.fallbackTitle} />;
    }
    return this.props.children;
  }
}

/** A function component, so the fallback copy can read the chat's language. */
function CardFallback({ title }: { title?: string }) {
  const t = useTranslations(CHAT_TEXT).cardFallback;

  return (
    <div className="flex w-full flex-col gap-1 rounded-surface border border-jumpa-neutral-100 bg-jumpa-neutral-95 p-3.5 text-xs text-jumpa-black/70">
      <p className="font-semibold text-jumpa-black">{title || t.title}</p>
      <p className="text-[11px] leading-4 text-jumpa-black/50">{t.body}</p>
    </div>
  );
}
