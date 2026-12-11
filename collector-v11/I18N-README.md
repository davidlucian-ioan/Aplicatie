# Collector internationalization (i18n)

## Shipped in this change

- Romanian (ro-RO) is the default language.
- English (en-GB) is available from the language selector in the application header.
- The preference is stored independently from the Collector event journal and local user data.
- The same locale is used for document language, localized number/date helpers, browser speech recognition, AI interpretation and AI photo analysis/comparison.
- Audio transcription currently relies on provider language detection; the application does not force a transcription language.
- The structured Core schema, event types, IDs and stored user data remain language-neutral. Changing the UI language does not rewrite user data.

## Adding another language

1. Add the BCP-47 locale to SUPPORTED in i18n.js.
2. Add a complete message dictionary for the new language. Keep source keys stable; do not translate event types, enum values, operation names, database keys or IDs.
3. Add the locale to the allowlist in ai/context-sanitizer.js and cloud-api/server.js.
4. Add the locale and translation coverage to test-i18n.js, AI provider tests and Vision tests.
5. Verify all three HTML entry points and the generated Capacitor bundle.
6. Review dates, numbers, plural forms, right-to-left layout (if applicable), speech-recognition availability and platform fallbacks before enabling the language for users.

## Scope and limitation

This is the first production-oriented localization layer, not a claim that every dynamic message or every language is already translated. Romanian and English are the only shipped interface languages in this change. The message catalog is extensible; adding a language requires a reviewed translation catalog and corresponding tests. User-generated names, notes, facts and values are intentionally not translated.