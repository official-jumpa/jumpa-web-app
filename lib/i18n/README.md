# i18n

The chat speaks the language the user picks in its header (saved as the
`language` preference). The rest of the app stays English for now: the
`LocaleProvider` is mounted around the chat only, so moving it up to the app
layout is all it takes to widen it.

## Layout

- `locales.ts`: the languages the app speaks. The single list everything reads:
  the selector, the preference enum, request validation.
- `<namespace>/en.ts`: English text for one area. Its shape is the contract.
- `<namespace>/fr.ts`: the same keys in French, typed `: <Namespace>Text`, so a
  missing or extra key fails the type check.
- `<namespace>/index.ts`: the `Translations<T>` record, one entry per language.
- `intents/`: how each language says "send", "balance", "yes"... for the chat
  route's checks. Every language is matched, whatever the chat is set to.
- `format.ts`: dates in a language's conventions. Figures keep the app's
  English format for now: some card values are read back by the server.

Text that takes values is a function: `sentTo: (name: string) => \`Sent to ${name}\``.

## Reading text

- Client: `const t = useTranslations(CHAT_TEXT)` (from `components/i18n/locale-provider`).
- Server: `CHAT_TEXT[locale]`, with the locale from the request.

## Adding a language

1. Add it to `LOCALES` in `locales.ts`.
2. Add `<code>.ts` to every namespace folder and register it in that folder's
   `index.ts`. The type checker lists each one still missing.
3. Add its patterns to `intents/` and register them there.

Cards stored before a language switch keep the language they were written in.
