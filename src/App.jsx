import React, { useState, useEffect, useRef } from 'react';
import { callGeminiStorybook, generateImageWithGemini, clearOldImages } from './api';
import FlipbookView from './FlipbookView';

function App() {
  const [topic, setTopic] = useState('');
  const [customStory, setCustomStory] = useState('');
  const [loading, setLoading] = useState(false);
  const [storyPages, setStoryPages] = useState([]);
  const [error, setError] = useState(null);
  const [readingIndex, setReadingIndex] = useState(null);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'flipbook'
  const [exportingPdf, setExportingPdf] = useState(false);
  const [storyId, setStoryId] = useState(() => Date.now().toString(36));

  // Per-page image state: { status: 'loading'|'done'|'error', src: string }
  const [imageStates, setImageStates] = useState([]);
  const storyRef = useRef(null);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  // When storyPages change, generate images SEQUENTIALLY to avoid rate limits
  useEffect(() => {
    if (storyPages.length === 0) return;
    const initial = storyPages.map(() => ({ status: 'loading', src: null }));
    setImageStates(initial);

    const generateSequentially = async () => {
      for (let index = 0; index < storyPages.length; index++) {
        try {
          const src = await generateImageWithGemini(storyPages[index].image_prompt, index, storyId);
          setImageStates(prev => {
            const updated = [...prev];
            updated[index] = { status: 'done', src };
            return updated;
          });
        } catch {
          setImageStates(prev => {
            const updated = [...prev];
            updated[index] = { status: 'error', src: null };
            return updated;
          });
        }
        // 6s delay giữa các ảnh để tránh rate limit từ Pollinations
        if (index < storyPages.length - 1) {
          await new Promise(r => setTimeout(r, 6000));
        }
      }
    };

    generateSequentially();
  }, [storyPages]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!topic.trim() && !customStory.trim()) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setReadingIndex(null);
    setLoading(true);
    setError(null);
    setStoryPages([]);
    setImageStates([]);
    setViewMode('grid');
    const newStoryId = Date.now().toString(36);
    setStoryId(newStoryId);
    await clearOldImages();

    try {
      const result = await callGeminiStorybook(topic, customStory);
      if (result && Array.isArray(result)) {
        setStoryPages(result);
      } else {
        throw new Error("Dữ liệu trả về bị lỗi...");
      }
    } catch (err) {
      setError(err.message || "Đã xảy ra lỗi không lường trước.");
    } finally {
      setLoading(false);
    }
  };

  const speakText = (text, index) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.9;
      utterance.onstart = () => setReadingIndex(index);
      utterance.onend = () => setReadingIndex(null);
      utterance.onerror = () => setReadingIndex(null);
      window.speechSynthesis.speak(utterance);
    } else {
      alert("Trình duyệt không hỗ trợ trình đọc âm thanh.");
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    // Scroll to top prevent clipping bugs in html2canvas
    window.scrollTo(0, 0);

    try {
      // Tạm thời biến đổi toàn bộ trang web thành giao diện PDF chuẩn
      document.body.classList.add('is-exporting-pdf');

      // Cho trình duyệt 100ms để áp dụng CSS và render lại layout
      await new Promise(r => setTimeout(r, 100));

      const element = pdfRef.current;
      const html2pdf = (await import('html2pdf.js')).default;
      const opt = {
        margin: 0,
        filename: `AIStorybook-${topic.slice(0, 30).replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          width: 794,
          windowWidth: 794
        },
        jsPDF: { unit: 'px', format: [794, 1122], orientation: 'portrait', hotfixes: ["px_scaling"] },
        pagebreak: { mode: 'avoid-all', before: '.pdf-page-break' }
      };
      await html2pdf().set(opt).from(element).save();
    } catch (err) {
      console.error('PDF export failed:', err);
      alert('Xuất PDF thất bại: ' + err.message);
    } finally {
      document.body.classList.remove('is-exporting-pdf');
      setExportingPdf(false);
    }
  };

  const hasStory = !loading && storyPages.length > 0;
  const pdfRef = useRef(null);

  return (
    <div className="app-container">
      <header>
        <h1>Storybook</h1>
        <p className="subtitle">Enter a topic </p>
      </header>

      <form onSubmit={handleGenerate} className="input-form">
        <div className="input-section">
          <input
            type="text"
            className="topic-input"
            placeholder="VD: Chú ếch xanh mơ làm phi hành gia..."
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            disabled={loading}
          />
          <button type="submit" className="generate-btn" disabled={loading || (!topic.trim() && !customStory.trim())}>
            {loading ? 'Đang tạo...' : 'Tạo Truyện Mới'}
          </button>
        </div>
        <textarea
          className="story-textarea"
          placeholder="[Tùy chọn] Hoặc dán cốt truyện bạn tự viết vào đây để AI chia trang và vẽ hình minh họa..."
          value={customStory}
          onChange={(e) => setCustomStory(e.target.value)}
          disabled={loading}
        />
      </form>

      {error && (
        <div style={{ color: '#ef4444', textAlign: 'center', background: 'rgba(239,68,68,0.1)', padding: '1rem', borderRadius: '10px' }}>
          <strong>Lỗi:</strong> {error}
        </div>
      )}

      {loading && (
        <div className="loader-container">
          <div className="spinner"></div>
          <p>Đang dệt câu chuyện... <br /><small style={{ color: '#a5b4fc' }}>Nếu model bận sẽ tự thử model khác 🔄</small></p>
        </div>
      )}

      {hasStory && (
        <div className="action-bar">
          <div className="view-toggle">
            <button
              className={`toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
            >
              📋 Dạng Lưới
            </button>
            <button
              className={`toggle-btn ${viewMode === 'flipbook' ? 'active' : ''}`}
              onClick={() => setViewMode('flipbook')}
            >
              📖 Sách Lật
            </button>
          </div>
          <button
            className="export-btn"
            onClick={handleExportPdf}
            disabled={exportingPdf}
          >
            {exportingPdf ? '⏳ Đang xuất...' : '📄 Xuất PDF'}
          </button>
        </div>
      )}

      {hasStory && viewMode === 'flipbook' && (
        <FlipbookView
          pages={storyPages}
          imageStates={imageStates}
          onSpeak={speakText}
          readingIndex={readingIndex}
          title={topic}
        />
      )}

      {hasStory && viewMode === 'grid' && (
        <div className="results-grid" ref={storyRef}>
          {storyPages.map((page, index) => {
            const imgState = imageStates[index] || { status: 'loading', src: null };
            return (
              <div key={index} className="story-card">
                <div className="story-image-container">
                  {imgState.status === 'loading' && (
                    <div className="image-skeleton">
                      <div className="skeleton-shimmer"></div>
                      <span className="skeleton-label">Đợi xí  {index + 1}...</span>
                    </div>
                  )}
                  {imgState.status === 'done' && (
                    <img
                      src={imgState.src}
                      alt={`Minh họa trang ${index + 1}`}
                      className="story-image"
                    />
                  )}
                  {imgState.status === 'error' && (
                    <div className="image-error">
                      <span>🖼️</span>
                      <p>Không tải được ảnh</p>
                    </div>
                  )}
                </div>

                <div className="story-content-container">
                  <div className="page-header">
                    <span className="page-indicator">Page {index + 1}</span>
                    <button
                      className={`tts-btn ${readingIndex === index ? 'playing' : ''}`}
                      onClick={() => speakText(page.content, index)}
                    >
                      {readingIndex === index ? '🔊 Đang đọc...' : '▶ Nghe đọc'}
                    </button>
                  </div>
                  <p className="story-content">{page.content}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Hidden PDF layout — only rendered for export, contains just image + text */}
      {hasStory && (
        <div ref={pdfRef} className="pdf-export-container" aria-hidden="true">
          <div className="pdf-cover">
            <h1 className="pdf-main-title">{topic || 'Storybook'}</h1>
            <p className="pdf-topic">A magical story ✨</p>
          </div>
          {storyPages.map((page, index) => {
            const imgState = imageStates[index] || { status: 'loading', src: null };
            return (
              <div key={index} className="pdf-page pdf-page-break">
                <div className="pdf-page-header">Page {index + 1}</div>
                {imgState.status === 'done' && (
                  <div className="pdf-image-wrap">
                    <img
                      src={imgState.src}
                      alt={`Page ${index + 1}`}
                      className="pdf-image"
                    />
                  </div>
                )}
                <p className="pdf-story-text">{page.content}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default App;
