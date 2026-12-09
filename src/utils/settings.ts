export const FLOATING_BUBBLE_ENABLED_KEY = 'floatingBubbleEnabled'
export const FLOATING_BUBBLE_POSITION_KEY = 'floatingBubblePosition'

export function isFloatingBubbleEnabled(value: unknown): boolean {
  return value !== false
}
