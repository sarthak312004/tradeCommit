# Guided onboarding

The main guide introduces the trading workflow in this order:

1. **Plan:** plans live in a journal's calendar, alongside its trades.
2. **Journal:** create a journal and log trades; adding context is optional and helps make later feedback more specific.
3. **AI feedback:** receive a weekly or date-range mentor review.

The first plan step is explanatory because a journal calendar is available only after a journal exists. The later steps
use real `data-tour` anchors in the journal sidebar, context form, trade form, and mentor interface.

Guide state is initialized after onboarding completes and saved by `/auth/onboarding/guide`. Browser state is kept
under `tradecommit:onboarding-guide:v1:<username lowercased>` as a fallback and for username-rename compatibility.

The header workflow indicator is separate from the modal's navigation. It tracks saved plans, journals, journal context,
trades, and mentor reviews; it no longer requires a planner-to-journal connection.
