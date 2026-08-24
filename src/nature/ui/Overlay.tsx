import { Link } from 'react-router-dom'
import type { TierName } from '../lib/quality'

const TIERS: { id: TierName; label: string }[] = [
  { id: 'low', label: '가볍게' },
  { id: 'medium', label: '보통' },
  { id: 'high', label: '최상' },
]

interface OverlayProps {
  ready: boolean
  tier: TierName
  onTierChange: (tier: TierName) => void
}

/**
 * Everything on top of the canvas. Kept to a caption, a way back, and the quality
 * switch — the scene is the point, and chrome competing with it defeats the purpose.
 */
export function Overlay({ ready, tier, onTierChange }: OverlayProps) {
  return (
    <>
      <div className={`curtain${ready ? ' curtain--lifted' : ''}`} aria-hidden={ready}>
        <p className="curtain__text">풀밭을 심는 중…</p>
      </div>

      <div className={`chrome${ready ? ' chrome--in' : ''}`}>
        <Link to="/" className="chrome__back">
          ← 돌아가기
        </Link>

        <div className="chrome__caption">
          <h1>바람이 지나가는 자리</h1>
          <p>햇살 아래 풀밭과 나무 한 그루. 드래그해서 둘러보고, 위를 올려다보면 나무 전체가 보여요.</p>
        </div>

        <div className="chrome__quality" role="group" aria-label="화질 설정">
          {TIERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={`chrome__tier${tier === id ? ' chrome__tier--on' : ''}`}
              aria-pressed={tier === id}
              onClick={() => onTierChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
