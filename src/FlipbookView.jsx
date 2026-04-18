import React, { useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';

// A single page component for the flipbook
const Page = React.forwardRef(({ children, className }, ref) => (
  <div className={`flip-page ${className || ''}`} ref={ref}>
    {children}
  </div>
));
Page.displayName = 'Page';

export default function FlipbookView({ pages, imageStates, onSpeak, readingIndex, title }) {
  const bookRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(0);

  const totalPages = pages.length * 2 + 2; // cover + 2 pages per story page + back cover
  const totalSpreads = Math.ceil(totalPages / 2);

  const goNext = () => bookRef.current?.pageFlip()?.flipNext();
  const goPrev = () => bookRef.current?.pageFlip()?.flipPrev();

  const onFlip = (e) => {
    setCurrentPage(e.data);
  };

  // Compute which story page we're on to enable TTS
  // Pages: 0=cover, 1=blank, 2=story0-image, 3=story0-text, 4=story1-image, ...
  const storyPageIndex = currentPage >= 2 ? Math.floor((currentPage - 2) / 2) : -1;

  return (
    <div className="flipbook-wrapper">
      <div className="flipbook-stage">
        <HTMLFlipBook
          ref={bookRef}
          width={380}
          height={520}
          size="fixed"
          minWidth={280}
          maxWidth={420}
          minHeight={400}
          maxHeight={580}
          showCover={true}
          mobileScrollSupport={true}
          onFlip={onFlip}
          className="book-shadow"
          startPage={0}
          drawShadow={true}
          flippingTime={700}
          usePortrait={false}
          startZIndex={1}
          autoSize={true}
          clickEventForward={true}
          useMouseEvents={true}
          swipeDistance={30}
          showPageCorners={true}
          disableFlipByClick={false}
        >
          {/* PAGE 0: COVER PAGE (Right) */}
          <Page className="page-cover page-cover-front">
            <div className="cover-inner">
              <div className="cover-stars">✨</div>
              <h2 className="cover-title">{title || 'AI Storybook'}</h2>
              <div className="cover-divider"></div>
              <p className="cover-subtitle">A magical story</p>
              <div className="cover-decoration">📖</div>
            </div>
          </Page>

          {/* PAGE 1: BLANK INSIDE COVER (Left) */}
          <Page className="page-blank">
            <div className="blank-inner">
            </div>
          </Page>

          {/* PAGE 2: TITLE PAGE (Right) */}
          <Page className="page-title">
            <div className="title-page-inner" style={{display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%', padding: '2rem', textAlign: 'center'}}>
              <h1 style={{fontSize: '2rem', marginBottom: '1rem', color: 'var(--primary)'}}>{title || 'AI Storybook'}</h1>
              <p className="blank-quote" style={{fontStyle: 'italic', color: 'var(--text-muted)'}}>"Every story is a journey..."</p>
            </div>
          </Page>

          {/* PAGES 3 to 12: STORY PAGES - image on left (Odd), text on right (Even) */}
          {pages.map((page, index) => {
            const imgState = imageStates[index] || { status: 'loading', src: null };
            return [
              // Left page: IMAGE (Odd Index: 3, 5, 7, 9, 11)
              <Page key={`img-${index}`} className="page-image-side">
                <div className="flip-page-number">Page {index + 1}</div>
                <div className="flip-image-container">
                  {imgState.status === 'loading' && (
                    <div className="flip-skeleton">
                      <div className="skeleton-shimmer"></div>
                      <span>🎨 Đang vẽ...</span>
                    </div>
                  )}
                  {imgState.status === 'done' && (
                    <img src={imgState.src} alt={`Page ${index + 1}`} className="flip-image" />
                  )}
                  {imgState.status === 'error' && (
                    <div className="flip-img-error">
                      <span>🖼️</span>
                      <p>Ảnh không tải được</p>
                    </div>
                  )}
                </div>
              </Page>,

              // Right page: TEXT (Even Index: 4, 6, 8, 10, 12)
              <Page key={`text-${index}`} className="page-text-side">
                <div className="flip-page-content">
                  <div className="flip-page-number right-num">Page {index + 1}</div>
                  <p className="flip-story-text">{page.content}</p>
                  <button
                    className={`flip-tts-btn ${readingIndex === index ? 'playing' : ''}`}
                    onClick={() => onSpeak(page.content, index)}
                  >
                    {readingIndex === index ? '🔊 Đang đọc...' : '▶ Nghe đọc'}
                  </button>
                </div>
              </Page>
            ];
          })}

          {/* PAGE 13: BACK COVER (Left) */}
          <Page className="page-cover page-cover-back">
            <div className="cover-inner">
              <div className="cover-decoration">🌟</div>
              <p className="cover-subtitle">The End</p>
              <div className="cover-divider"></div>
              <p className="cover-made-with">Made with ✨ AI Storybook</p>
              <p className="cover-made-with" style={{ fontSize: '0.75rem', marginTop: '0.5rem', opacity: 0.6 }}>
                💡 Generated with DALL-E 3 & Gemini
              </p>
            </div>
          </Page>
        </HTMLFlipBook>
      </div>

      {/* Navigation Controls */}
      <div className="flipbook-controls">
        <button className="flip-nav-btn" onClick={goPrev} aria-label="Previous page">
          ← Trang trước
        </button>
        <span className="flip-progress">
          {currentPage === 0 ? 'Bìa' : currentPage >= pages.length * 2 + 1 ? 'Kết thúc' : `Trang ${Math.floor((currentPage) / 2)}`}
          <span className="flip-progress-dots">
            {Array.from({ length: pages.length + 1 }).map((_, i) => (
              <span
                key={i}
                className={`flip-dot ${Math.floor(currentPage / 2) === i ? 'active' : ''}`}
              />
            ))}
          </span>
        </span>
        <button className="flip-nav-btn" onClick={goNext} aria-label="Next page">
          Trang tiếp →
        </button>
      </div>

      <p className="flipbook-hint">💡 Click góc trang hoặc kéo sang để lật sách</p>
    </div>
  );
}
