/**
 * Routine copy. Shared by /routine and the kit product pages.
 * The reference text is placeholder-quality and will be replaced by the brand team: edit here only.
 */
export type Step = { h: string; p: string }

export const KIT_ROUTINE = {
  title: 'Your weekly routine',
  needs: ['Hair mask powder', 'Curd, flaxseed gel or water', 'Hair oil', 'Mild shampoo'],
  steps: [
    { h: 'Start with a clean scalp, then mix the mask (once a week)', p: 'Mix the powder with lukewarm water into a paste. Add curd if you have it, otherwise flaxseed gel or plain water. Apply to scalp and hair.' },
    { h: 'Leave it on for 1 to 2 hours', p: 'Rinse with plain water only. Do not use shampoo at this step.' },
    { h: 'Oil the same evening', p: 'Apply the hair oil to your scalp. Use less if your scalp is oily.' },
    { h: 'Shampoo the next day', p: 'Wash with the mild herbal shampoo. Repeat once a week for 12 weeks.' },
  ] as Step[],
  tip: 'Stop if your scalp itches, reddens or flakes more. If you have fungal dandruff or scalp psoriasis, check with a dermatologist first.',
}

export const WEEKS = [
  { h: 'Weeks 1 to 4', p: 'Settle in. Your scalp gets used to the routine. Less breakage on the comb is the first thing most people notice.' },
  { h: 'Weeks 5 to 8', p: 'Keep going. Hair fall usually slows and the scalp feels calmer and cleaner.' },
  { h: 'Weeks 9 to 12', p: 'New baby hairs and better density can start to show. Photograph your parting at week 0 and week 12 to compare.' },
]

/** Families that get the kit routine block on their PDP. */
export const KIT_FAMILIES = ['hair-care-kit', 'scalp-care-kit', 'hair-growth-kit', 'all-in-one-kit', 'healthy-hair-kit']
