export const listeningInsights = {
  habits: "Habits",
  taste: "Taste",
  discoveries: "Discoveries",
  recap: "Recap",
} as const;

export type ListeningInsight = keyof typeof listeningInsights;

export function isListeningInsight(
  value: string | undefined,
): value is ListeningInsight {
  return Boolean(value && Object.hasOwn(listeningInsights, value));
}
