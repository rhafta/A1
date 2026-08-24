import { Link } from 'react-router-dom'

export default function Home() {
  return (
    <main className="home">
      <div className="home__inner">
        <p className="home__eyebrow">A1</p>
        <h1 className="home__title">조용한 풍경 하나</h1>
        <p className="home__body">
          햇살이 잘 드는 오후, 풀밭 위에 나무 한 그루가 서 있습니다.
          <br />
          실시간으로 자라고 바람에 흔들립니다.
        </p>
        <Link to="/nature" className="home__cta">
          풍경 보러 가기
        </Link>
      </div>
    </main>
  )
}
