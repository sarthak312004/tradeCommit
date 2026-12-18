// Copy, anchors and behaviour of every step of the guided onboarding. Step ids live in utils/onboardingGuide.js.
//
//   target       CSS selector of the element the card is connected to (null = a centred card)
//   placement    preferred side of the target for the card: 'right' | 'left' | 'bottom' | 'top'
//   sidebar      true = the step points into the sidebar (opened first when collapsed; on phones every other step puts it away)
//   interactive  true = the highlighted element stays clickable (the user has to use it); false = look, don't touch
//   primary      'next' | 'create-journal' | 'finish' (what the main button does)
//
// The anchors are existing `data-tour` attributes / `data-tour-section` on the real UI, so the guide points at the
// Journals section, journal Context and Guardrails controls, Add-trade button, and AI Mentor orb.

import { GUIDE_STEP } from '../../utils/onboardingGuide'

const at = (id) => `[data-tour="${id}"]`

export const GUIDE_STAGES = [
  { id: 'plan', label: 'Plan' },
  { id: 'journal', label: 'Journal' },
  { id: 'feedback', label: 'AI feedback' },
]

export const GUIDE_STEPS = {
  [GUIDE_STEP.PLANNER]: {
    target: null,
    interactive: false,
    title: 'Plan inside your journal',
    body: 'Pre-trade plans live in each journal’s calendar, alongside the trades you log. Once your journal is ready, use Plan today or select a date to create a daily or weekly plan.',
    note: 'Start by creating a journal; you can add a plan from its calendar whenever you’re ready.',
    primary: 'next',
    primaryLabel: 'Continue',
  },
  [GUIDE_STEP.CREATE_JOURNAL]: {
    target: '[data-tour-section="sidebar-journals"]',
    placement: 'right',
    sidebar: true,
    interactive: true,
    keepFocus: true, // the journal form lives behind this step: never pull focus away from it
    title: 'Create your first journal',
    body: 'A journal is the home for one account or one strategy. Give it a name and a base currency, and every trade you log rolls up into one honest set of stats.',
    note: 'The currency can’t be changed later, so pick the one your account trades in.',
    waiting: 'Waiting for your journal…',
    primary: 'create-journal',
    primaryLabel: 'Create journal',
  },
  [GUIDE_STEP.JOURNAL_CONTEXT]: {
    target: at('journal-context'),
    placement: 'bottom',
    interactive: true,
    title: 'Give your journal context',
    body: 'Journal context is optional. Describe your strategy and rules whenever you’re ready; it helps your AI mentor compare trades with what you intended, not just what happened.',
    note: 'You can get AI feedback once five trades are in a review period, then add context later for a more specific evaluation.',
    primary: 'next',
    primaryLabel: 'Next',
  },
  [GUIDE_STEP.GUARDRAILS]: {
    target: at('sidebar-guardrails'),
    placement: 'right',
    sidebar: true,
    interactive: true,
    title: 'Keep your risk rules visible',
    body: 'Set the guardrails you want to follow: require a stop-loss, cap daily loss, limit trades per day, or set maximum risk per trade. The heatmap shows which logged days stayed within those rules.',
    note: 'Guardrails are optional. Days without trades, or before setup, stay muted; select a day in the heatmap to review its trades.',
    primary: 'next',
    primaryLabel: 'Next',
  },
  [GUIDE_STEP.JOURNAL_EXECUTION]: {
    target: at('add-trade'),
    placement: 'bottom',
    interactive: true,
    title: 'Record what actually happened',
    body: 'Log each trade with its entry, exit and stop, and why you took it. Execution tracking is only as useful as it is accurate: small gaps in your records turn into wrong conclusions later.',
    note: 'Log it right after the trade, while your reasoning is still fresh.',
    primary: 'next',
    primaryLabel: 'Next',
  },
  [GUIDE_STEP.AI_MENTOR]: {
    target: at('mentor-orb'),
    placement: 'left',
    interactive: false,
    title: 'Feedback that reads your journal',
    body: 'Your AI mentor reads your strategy, your plans and your logged trades, then points out patterns and gives you specific next actions. It unlocks once you’ve logged your first few trades.',
    note: 'Plan, journal, learn. Each loop makes the next one sharper.',
    primary: 'finish',
    primaryLabel: 'Start journaling',
  },
}
