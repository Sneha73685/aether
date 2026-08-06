interface HomeButtonProps {
  onClick: () => void
}

/**
 * The persistent way back to Studio from inside any simulation — a plain
 * HTML `<button>` overlaid on the canvas, the same "sibling of `<Canvas>`,
 * not inside it" positioning `DebugOverlay` already uses. Sits at
 * `top-right` specifically to avoid `DebugOverlay`'s `top-left` HUD.
 */
export function HomeButton({ onClick }: HomeButtonProps) {
  return (
    <button type="button" className="home-button" onClick={onClick} aria-label="Back to Studio">
      ← Studio
    </button>
  )
}
