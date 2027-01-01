var __EMBY_LIB_FEATURES__ = (function () {
  'use strict';

  function createLiquidGlass(ctx) {
    return (function () {
      const TARGETS = [
        '#emby-topbar',
        '#emby-compact-bar',
        '#emby-rec-bar',
        '.jhs-ltx-rail-header',
        '.jhs-ltx-rail-more',
        '.jhs-ltx-ext-btn',
        '.emby-home-tabs .emby-home-tab',
        '.lucky-shuffle-btn',
        'a.button[data-controller="lucky-shuffle"]',
        '#emby-backtop',
        '#javdb-emby-toggle',
        '#emby-drawer',
        '.jhs-qs-popover',
        '.jhs-settings-dialog',
        '#emby-settings-panel',
        '.search-panel',
        '#top250-login-modal > div',
        '.efav-modal',
        '.efav-panel',
        '.efav-scope-menu',
        '.efav-presets-menu',
        '.efav-lists-menu',
        '.emby-trophy-card',
        '.emby-play-split-btn',
        '.emby-play-btn',
        '.emby-circle-btn',
        '.emby-play-menu',
        '.em-meta-chip',
        '.em-cat',
        '.emby-toast',
        '.emby-hd-trailer-card',
        '#emby-detail-video-pop',
        '.jhs-whatslink-modal',
        '#jdbe-preview-modal .pm-top-bar',
        '#jdbe-preview-modal .pm-sites-bar',
        '#emby-note-tip'
      ].join(', ');

      const registry = []; // {el, svg, filter, feImage, feDisp, canvas, filterId, W, H}
      let resizeTimer = null;
      // 液态折射强度（基准系数）；由设置面板实时调节，默认 0.22
      let liquidAmp = 0.22;

      // SDF 2D 真实物理有向距离场与表面法线计算 (Childrentime Liquid Glass 算法)
      function roundedBoxSDF(x, y, hw, hh, r) {
        const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hh + r;
        return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
      }
      function getNormal(x, y, hw, hh, r) {
        const eps = 0.5;
        const nx = roundedBoxSDF(x + eps, y, hw, hh, r) - roundedBoxSDF(x - eps, y, hw, hh, r);
        const ny = roundedBoxSDF(x, y + eps, hw, hh, r) - roundedBoxSDF(x, y - eps, hw, hh, r);
        const len = Math.hypot(nx, ny) || 1;
        return { nx: nx / len, ny: ny / len };
      }

      // 独立缩放计算器：滑块移动时即时调节硬件 displacement scale，并确保 Chromium 刷新合成器重绘
      function updateScale(entry) {
        if (!entry || !entry.W || !entry.H || !entry.feDisp || !entry.el) return;
        const hw = entry.W / 2;
        const hh = entry.H / 2;
        const minDim = Math.min(hw, hh);
        const isLargePanel = entry.W > 180 && entry.H > 100;
        let finalScale;
        if (isLargePanel) {
          // 大面板/大抽屉/弹窗：折射范围更广，提供充足晶体厚度感
          const panelBaseScale = Math.round(12 + liquidAmp * 65);
          finalScale = Math.min(panelBaseScale, Math.max(12, minDim * 0.65));
        } else {
          // 胶囊按钮/小按钮/顶部栏：水滴透镜尺度，随折射滑块平滑响应
          const btnBaseScale = Math.round(6 + liquidAmp * 35);
          finalScale = Math.min(btnBaseScale, Math.max(6, minDim * 0.95));
        }
        entry.feDisp.setAttribute('scale', finalScale.toFixed(1));

        // 触发 Chromium backdrop-filter GPU 缓存更新：通过滑块连续微幅饱和度参数强制刷新重绘
        const sat = (1.08 + (liquidAmp * 0.005) + (Math.round(finalScale) % 2) * 0.0005).toFixed(4);
        // 模糊服务于信息层级，而非统一强度：普通按钮保留背景，抽屉轻度降噪，
        // 承载大量表单文字的面板提高模糊以保持文字可读。
        const isHeavyPanel = entry.el && entry.el.matches && entry.el.matches(
          '.emby-play-menu, .jhs-settings-dialog, #emby-settings-panel, #top250-login-modal > div, .efav-modal, .efav-panel, .efav-scope-menu, .efav-presets-menu, .efav-lists-menu, .emby-hd-trailer-card, .jhs-whatslink-modal, #emby-note-tip'
        );
        const isTranslucentPanel = entry.el && entry.el.matches && entry.el.matches(
          '#emby-drawer, .jhs-qs-popover, #emby-detail-video-pop, #jdbe-preview-modal .pm-top-bar, #jdbe-preview-modal .pm-sites-bar'
        );
        const blurVal = isHeavyPanel ? 'blur(14px)' : (isTranslucentPanel ? 'blur(1.6px)' : 'blur(0.25px)');
        const newBp = 'url(#' + entry.filterId + ') ' + blurVal + ' brightness(1.04) saturate(' + sat + ')';
        entry.el.style.setProperty('backdrop-filter', newBp, 'important');
        entry.el.style.setProperty('-webkit-backdrop-filter', newBp, 'important');
      }

      function setAmp(v) {
        if (v === null || v === undefined || v === '') return;
        const s = String(v).trim();
        const n = parseFloat(s);
        if (isNaN(n)) return;
        if (s.includes('.') && n <= 0.6) {
          liquidAmp = Math.max(0, Math.min(0.44, n));
        } else if (n > 0) {
          liquidAmp = Math.max(0, Math.min(0.44, (n / 100) * 0.44));
        } else {
          liquidAmp = 0;
        }
        pruneDisconnected();
        registry.forEach(updateScale);
      }

      function isNestedGlassTarget(el) {
        if (!el || !el.closest) return false;
        if (el.closest('.emby-topnav')) return true;
        const parent = el.parentElement;
        return !!(parent && parent.closest && parent.closest(TARGETS));
      }

      function destroyEntry(e) {
        if (!e) return;
        if (targetResizeObserver && e.el) {
          try { targetResizeObserver.unobserve(e.el); } catch (_) {}
        }
        if (e.svg && e.svg.parentNode) e.svg.parentNode.removeChild(e.svg);
        if (e.canvas && e.canvas.parentNode) e.canvas.parentNode.removeChild(e.canvas);
        if (e.el) {
          e.el.style.removeProperty('backdrop-filter');
          e.el.style.removeProperty('-webkit-backdrop-filter');
        }
      }

      function removeEntryForEl(el) {
        if (!el) return;
        for (let i = registry.length - 1; i >= 0; i--) {
          if (registry[i] && registry[i].el === el) {
            destroyEntry(registry[i]);
            registry.splice(i, 1);
          }
        }
      }

      function pruneDisconnected() {
        for (let i = registry.length - 1; i >= 0; i--) {
          const e = registry[i];
          if (!e || !e.el || !e.el.isConnected || !document.body.contains(e.el)) {
            destroyEntry(e);
            registry.splice(i, 1);
          }
        }
      }

      // 核心渲染：基于真实物理尺寸生成二维凸透镜微折射位移贴图
      function buildMap(entry) {
        const el = entry.el;
        if (!el || !document.body.contains(el)) return false;
        const rect = el.getBoundingClientRect();
        const W = Math.max(0, Math.round(el.offsetWidth || rect.width));
        const H = Math.max(0, Math.round(el.offsetHeight || rect.height));
        if (W <= 10 || H <= 10) return false;

        entry.W = W;
        entry.H = H;
        const hw = W / 2;
        const hh = H / 2;

        // 读取真实圆角并限制上限
        const cs = getComputedStyle(el);
        let rPx = parseFloat(cs.borderTopLeftRadius) || 0;
        const r = Math.min(rPx, Math.min(hw, hh));

        const isLarge = W > 180 || H > 180;
        // 光学倒角边缘宽度：小按钮为 6px~14px；大面板为 16px~28px
        const bevel = isLarge
          ? Math.min(28, Math.max(16, Math.min(hw, hh) * 0.12))
          : Math.min(14, Math.max(6, Math.min(hw, hh) * 0.35));

        // 适度降采样画布尺寸，既保证边缘折射曲率极致丝滑，又保证单次构建耗时 < 1ms
        const maxW = W > 400 ? 512 : 240;
        const w = Math.max(16, Math.min(maxW, Math.round(W * 0.5)));
        const h = Math.max(16, Math.min(240, Math.round(H * 0.5)));
        const cv = entry.canvas;
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        if (!ctx) return false;
        const img = ctx.createImageData(w, h);
        const data = img.data;

        // 默认中位中性无位移基底 (R=128, G=128, B=0, A=255)
        data.fill(128);
        for (let i = 2; i < data.length; i += 4) {
          data[i] = 0;
          data[i + 1] = 255;
        }

        // 遍历采样网格，仅在边缘倒角带 [-bevel, 0] 计算物理凸透镜向心折射
        for (let py = 0; py < h; py++) {
          const y = (py / (h - 1) - 0.5) * H;
          for (let px = 0; px < w; px++) {
            const x = (px / (w - 1) - 0.5) * W;
            const d = roundedBoxSDF(x, y, hw, hh, r);
            if (d >= -bevel && d <= 0) {
              const t = (d + bevel) / bevel;
              // smoothStep 三次非线性平滑过渡 (childrentime/liquid-glass)
              const sc = t * t * (3 - 2 * t);
              const norm = getNormal(x, y, hw, hh, r);
              const idx = (py * w + px) * 4;
              // 光线穿过凸透镜边缘时向内折射（方向为 -norm）
              data[idx]     = Math.max(0, Math.min(255, Math.round((-norm.nx * sc * 0.5 + 0.5) * 255)));
              data[idx + 1] = Math.max(0, Math.min(255, Math.round((-norm.ny * sc * 0.5 + 0.5) * 255)));
            }
          }
        }

        ctx.putImageData(img, 0, 0);
        const dataUri = cv.toDataURL();
        entry.feImage.setAttributeNS('http://www.w3.org/1999/xlink', 'href', dataUri);
        entry.feImage.setAttribute('href', dataUri);
        entry.feImage.setAttribute('preserveAspectRatio', 'none');
        entry.feImage.setAttribute('x', '0');
        entry.feImage.setAttribute('y', '0');
        entry.feImage.setAttribute('width', W);
        entry.feImage.setAttribute('height', H);
        entry.filter.setAttribute('width', W);
        entry.filter.setAttribute('height', H);
        entry.filter.setAttribute('x', '0');
        entry.filter.setAttribute('y', '0');
        if (entry.feDisp) {
          entry.feDisp.setAttribute('x', '0');
          entry.feDisp.setAttribute('y', '0');
          entry.feDisp.setAttribute('width', W);
          entry.feDisp.setAttribute('height', H);
        }

        updateScale(entry);
        return true;
      }

      function makeEntry(el) {
        if (!el || !document.documentElement.classList.contains('emby-style-liquid')) return null;
        if (isNestedGlassTarget(el)) {
          removeEntryForEl(el);
          el.style.removeProperty('backdrop-filter');
          el.style.removeProperty('-webkit-backdrop-filter');
          return null;
        }
        const dup = registry.find(function (e) { return e.el === el; });
        if (dup) return dup;
        const id = 'lg-' + Math.random().toString(36).slice(2, 9);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        filter.setAttribute('id', id);
        filter.setAttribute('filterUnits', 'userSpaceOnUse');
        filter.setAttribute('colorInterpolationFilters', 'sRGB');
        filter.setAttribute('x', '0'); filter.setAttribute('y', '0');
        const mapName = id + '_map';
        const feImage = document.createElementNS('http://www.w3.org/2000/svg', 'feImage');
        feImage.setAttribute('id', mapName);
        feImage.setAttribute('result', mapName);
        feImage.setAttribute('preserveAspectRatio', 'none');
        feImage.setAttribute('x', '0');
        feImage.setAttribute('y', '0');
        const feDisp = document.createElementNS('http://www.w3.org/2000/svg', 'feDisplacementMap');
        feDisp.setAttribute('in', 'SourceGraphic');
        feDisp.setAttribute('in2', mapName);
        feDisp.setAttribute('xChannelSelector', 'R');
        feDisp.setAttribute('yChannelSelector', 'G');
        feDisp.setAttribute('x', '0');
        feDisp.setAttribute('y', '0');
        filter.appendChild(feImage); filter.appendChild(feDisp);
        defs.appendChild(filter); svg.appendChild(defs);
        const canvas = document.createElement('canvas');
        const entry = {
          el: el, svg: svg, filter: filter, feImage: feImage, feDisp: feDisp, canvas: canvas, filterId: id,
          W: 0, H: 0
        };

        svg.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:-1;';
        document.body.appendChild(svg);
        registry.push(entry);
        if (targetResizeObserver && el) {
          try { targetResizeObserver.observe(el); } catch (_) {}
        }
        if (!buildMap(entry)) {
          requestAnimationFrame(function () {
            if (!entry.el || !entry.el.isConnected || registry.indexOf(entry) === -1) return;
            if (!entry.W || !entry.H) buildMap(entry);
          });
        }
        return entry;
      }

      let observer = null;
      let targetResizeObserver = null;
      const roPendingEls = new Set();
      let roRaf = null;
      let active = false;

      function ensureTargetResizeObserver() {
        if (targetResizeObserver || typeof ResizeObserver !== 'function') return targetResizeObserver;
        targetResizeObserver = new ResizeObserver(function (entries) {
          if (!document.documentElement.classList.contains('emby-style-liquid')) return;
          entries.forEach(function (re) {
            if (re && re.target) roPendingEls.add(re.target);
          });
          if (!roRaf && roPendingEls.size) {
            roRaf = requestAnimationFrame(function () {
              roRaf = null;
              if (!document.documentElement.classList.contains('emby-style-liquid')) {
                roPendingEls.clear();
                return;
              }
              const batch = Array.from(roPendingEls);
              roPendingEls.clear();
              batch.forEach(function (el) {
                if (el && el.isConnected) ensureApplied(el);
              });
            });
          }
        });
        return targetResizeObserver;
      }

      function ensureApplied(el) {
        if (!el || !document.documentElement.classList.contains('emby-style-liquid')) return null;
        if (isNestedGlassTarget(el)) {
          removeEntryForEl(el);
          el.style.removeProperty('backdrop-filter');
          el.style.removeProperty('-webkit-backdrop-filter');
          return null;
        }
        const existing = registry.find(function (e) { return e.el === el; });
        if (existing) {
          if (!el.isConnected || !document.body.contains(el)) {
            removeEntryForEl(el);
            return null;
          }
          const W = Math.max(0, Math.round(el.offsetWidth || el.getBoundingClientRect().width));
          const H = Math.max(0, Math.round(el.offsetHeight || el.getBoundingClientRect().height));
          if (W > 10 && H > 10 && (existing.W !== W || existing.H !== H)) {
            buildMap(existing);
          }
          return existing;
        }
        return makeEntry(el);
      }

      function apply() {
        if (!document.documentElement.classList.contains('emby-style-liquid')) return;
        clear();
        active = true;
        ensureTargetResizeObserver();
        document.querySelectorAll(TARGETS).forEach(function (el) {
          if (el && document.body.contains(el)) makeEntry(el);
        });
        if (!observer) {
          observer = new MutationObserver(function (muts) {
            if (!document.documentElement.classList.contains('emby-style-liquid')) return;
            let needPrune = false;
            muts.forEach(function (m) {
              if (m.type === 'attributes' && m.attributeName === 'class') {
                const t = m.target;
                if (t.matches && t.matches(TARGETS)) ensureApplied(t);
              } else if (m.type === 'childList') {
                if (m.removedNodes && m.removedNodes.length) needPrune = true;
                m.addedNodes.forEach(function (n) {
                  if (n.nodeType === 1) {
                    if (n.matches && n.matches(TARGETS)) ensureApplied(n);
                    if (n.querySelectorAll) n.querySelectorAll(TARGETS).forEach(ensureApplied);
                  }
                });
              }
            });
            if (needPrune) pruneDisconnected();
          });
          observer.observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
        }
      }

      let scrollRaf = null;
      let lastScrollTick = 0;
      let scrollEndTimer = null;

      function onScrollInvalidate() {
        if (!document.documentElement.classList.contains('emby-style-liquid')) return;
        clearTimeout(scrollEndTimer);
        scrollEndTimer = setTimeout(function () {
          const topbarEntry = registry.find(function (e) { return e.el && e.el.id === 'emby-topbar' && e.el.isConnected; });
          if (topbarEntry && topbarEntry.el && topbarEntry.filterId) {
            const bp = 'url(#' + topbarEntry.filterId + ') blur(0.25px) brightness(1.04) saturate(1.08)';
            topbarEntry.el.style.setProperty('backdrop-filter', bp, 'important');
            topbarEntry.el.style.setProperty('-webkit-backdrop-filter', bp, 'important');
          }
        }, 120);

        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(function () {
          scrollRaf = null;
          const now = Date.now();
          if (now - lastScrollTick < 50) return;
          lastScrollTick = now;
          pruneDisconnected();
          const tick = (now % 2) * 0.0005;
          registry.forEach(function (entry) {
            if (!entry || !entry.el || !entry.filterId) return;
            if (entry.el.id === 'emby-topbar' || (entry.el.id === 'emby-compact-bar' && entry.el.classList.contains('show'))) {
              if (!entry.W || !entry.H) { buildMap(entry); return; }
              const sat = (1.08 + tick).toFixed(4);
              const bp = 'url(#' + entry.filterId + ') blur(0.25px) brightness(1.04) saturate(' + sat + ')';
              entry.el.style.setProperty('backdrop-filter', bp, 'important');
              entry.el.style.setProperty('-webkit-backdrop-filter', bp, 'important');
            }
          });
        });
      }

      window.addEventListener('scroll', onScrollInvalidate, { passive: true, capture: true });

      function clear() {
        active = false;
        if (observer) { observer.disconnect(); observer = null; }
        if (targetResizeObserver) { targetResizeObserver.disconnect(); targetResizeObserver = null; }
        if (roRaf) { cancelAnimationFrame(roRaf); roRaf = null; }
        roPendingEls.clear();
        clearTimeout(scrollEndTimer);
        if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = null; }
        registry.forEach(destroyEntry);
        registry.length = 0;
        try {
          document.querySelectorAll(TARGETS).forEach(function (el) {
            el.style.removeProperty('backdrop-filter');
            el.style.removeProperty('-webkit-backdrop-filter');
          });
        } catch (err) {}
      }

      window.addEventListener('resize', function () {
        if (!document.documentElement.classList.contains('emby-style-liquid')) return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          pruneDisconnected();
          registry.forEach(function (e) {
            const W = Math.max(0, Math.round(e.el.offsetWidth || e.el.getBoundingClientRect().width));
            const H = Math.max(0, Math.round(e.el.offsetHeight || e.el.getBoundingClientRect().height));
            if (W > 10 && H > 10 && (e.W !== W || e.H !== H)) {
              buildMap(e);
            }
          });
        }, 150);
      });

      return {
        apply: apply,
        clear: clear,
        isActive: function () { return active; },
        makeEntry: makeEntry,
        ensureApplied: ensureApplied,
        setAmp: setAmp,
        pruneDisconnected: pruneDisconnected,
        refresh: function () {
          if (document.documentElement.classList.contains('emby-style-liquid')) {
            pruneDisconnected();
            registry.forEach(function (e) {
              buildMap(e);
            });
          }
        }
      };
    })();
  }

  function createReviewListInfiniteManager(ctx) {
    const {
      escapeHtml,
      escapeAttr,
      coreMd5,
      isJavdbVipUser,
      isPluginEnabled,
      isDetailPage,
      GM_xmlhttpRequest
    } = ctx;
    return (function () {
      const API_BASE = 'https://jdforrepam.com/api';
      const SALT = '71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb73ba3b3c83bcd69c17ccf174081e3d8aa';
      const PAGE_SIZE = 20;

      // 复用全局 coreMd5 纯 JS 算法（零外部 CDN 依赖）

      function getSignature() {
        const curr = Math.floor(Date.now() / 1000);
        const stored = localStorage.getItem('jb_jdsignature');
        if (stored) {
          const parts = stored.split('.');
          if (parts.length === 3 && (curr - parseInt(parts[0], 10)) <= 300) return stored;
        }
        const hash = coreMd5(curr + SALT);
        const sign = curr + '.lpw6vgqzsp.' + hash;
        try { localStorage.setItem('jb_jdsignature', sign); } catch (e) {}
        return sign;
      }

      function fetchData(url) {
        return new Promise(function (resolve, reject) {
          const headers = {
            'jdSignature': getSignature(),
            'user-agent': 'Dart/3.5 (dart:io)',
            'accept-language': 'zh-TW'
          };
          if (typeof GM_xmlhttpRequest !== 'undefined') {
            GM_xmlhttpRequest({
              method: 'GET',
              url: url,
              headers: headers,
              timeout: 15000,
              onload: function (resp) {
                if (resp.status >= 200 && resp.status < 300) {
                  try { resolve(JSON.parse(resp.responseText)); }
                  catch (e) { reject(new Error('JSON 解析失败')); }
                } else {
                  reject(new Error('API 错误: ' + resp.status));
                }
              },
              onerror: function () { reject(new Error('网络请求失败')); },
              ontimeout: function () { reject(new Error('请求超时')); }
            });
          } else {
            fetch(url, { headers: headers })
              .then(function (r) {
                if (!r.ok) throw new Error('API 错误: ' + r.status);
                return r.json();
              })
              .then(resolve)
              .catch(reject);
          }
        });
      }

      function getDetailSlug() {
        const m = window.location.pathname.match(/\/v\/([a-zA-Z0-9]+)/);
        return m ? m[1] : null;
      }

      function ensureReviewInfiniteStyle() {
        if (document.getElementById('javdb-review-infinite-style')) return;
        const s = document.createElement('style');
        s.id = 'javdb-review-infinite-style';
        s.textContent = `
  .review-item.more, .review-item.list-more {
    cursor: pointer; text-align: center; font-weight: bold;
    padding: 12px; border-radius: 6px; margin: 16px 0;
    transition: all .2s ease; display: block; background: #f5f5f5; color: #888;
  }
  .review-item.more:hover, .review-item.list-more:hover { background: #e8e8e8; }
  `;
        document.head.appendChild(s);
      }

      function renderReviews(reviews, moreNode) {
        let html = '';
        reviews.forEach(function (r) {
          const id = escapeAttr(String(r.id || Math.random().toString(36).substr(2, 9)));
          const userName = escapeHtml(r.user_name || (r.user && (r.user.name || r.user.username)) || '用户');
          let time = '';
          try {
            if (r.created_at) {
              const d = new Date(typeof r.created_at === 'number' ? r.created_at * 1000 : r.created_at);
              if (!isNaN(d.getTime())) time = d.toISOString().slice(0, 10);
            }
          } catch (e) {}
          let stars = '';
          if (r.score != null) {
            const score = Math.min(5, Math.max(0, Math.round(parseFloat(r.score) || 0)));
            stars = '<i class="icon-star" style="color:#ffb000;font-size:14.4px;margin-right:2px;"></i>'.repeat(score) +
                    '<i class="icon-star gray" style="color:#999;font-size:14.4px;margin-right:2px;"></i>'.repeat(5 - score);
          }
          html += '<dt class="review-item" id="review-item-' + id + '" style="width:100%;line-height:24px;margin:0;padding:15px 0;display:block;">' +
              '<div class="review-title" style="font-size:14.4px;line-height:21.6px;display:flex;align-items:center;margin-bottom:8px;">' +
                '<span style="font-weight:600;">' + userName + '</span>' +
                (stars ? '<span style="margin:0 8px;display:inline-flex;align-items:center;">' + stars + '</span>' : '') +
                '<span style="opacity:.6;font-size:13px;margin-left:auto;">' + time + '</span>' +
              '</div>' +
              '<div class="content" style="width:100%;line-height:24px;">' +
                '<p style="margin:0;white-space:pre-wrap;word-break:break-word;">' + escapeHtml(r.content || '') + '</p>' +
              '</div>' +
            '</dt>';
        });
        moreNode.insertAdjacentHTML('beforebegin', html);
      }

      function setupReviewUnlocker(node) {
        const slug = getDetailSlug();
        if (!slug) return;

        if (typeof node.dataset.origHtml === 'undefined') {
          node.dataset.origHtml = node.innerHTML;
        }
        node.innerHTML = '▼ 加载完整评论';
        node.className = 'review-item more';
        node.style.cursor = 'pointer';
        node.style.display = 'block';

        // 绑定当前车牌标识，防 SPA 切换状态错乱
        node.dataset.currentSlug = slug;
        node.dataset.page = '1';
        node.dataset.hasSkipped = 'false';

        node.onclick = async function (e) {
          if (!ctx.enabled) return;
          e.preventDefault();
          e.stopPropagation();
          if (node.dataset.loading === 'true') return;

          node.dataset.loading = 'true';
          let currentPage = parseInt(node.dataset.page, 10) || 1;
          let hasSkippedNative = node.dataset.hasSkipped === 'true';

          node.innerHTML = '正在获取第 ' + currentPage + ' 页...';
          node.style.opacity = '.7';

          try {
            const url = API_BASE + '/v1/movies/' + slug + '/reviews?page=' + currentPage + '&sort_by=hotly&limit=' + PAGE_SIZE;
            const res = await fetchData(url);

            if (res.success === 1 && res.data && res.data.reviews) {
              let reviews = res.data.reviews;
              if (!hasSkippedNative) {
                const nativeCount = node.parentElement.querySelectorAll('dt.review-item:not(.more)').length;
                if (nativeCount > 0) reviews = reviews.slice(nativeCount);
                node.dataset.hasSkipped = 'true';
              }
              if (reviews.length > 0) renderReviews(reviews, node);

              currentPage++;
              node.dataset.page = String(currentPage);

              if (res.data.reviews.length < PAGE_SIZE) {
                node.innerHTML = '√ 已加载所有评论';
                node.style.color = '#4CAF50';
                node.style.cursor = 'default';
                node.style.opacity = '1';
                node.onclick = null;
              } else {
                node.innerHTML = '▶ 继续加载 (第 ' + currentPage + ' 页)';
                node.style.color = '#f5c518';
                node.style.opacity = '1';
              }
            } else {
              throw new Error((res && res.message) || '无数据');
            }
          } catch (err) {
            node.innerHTML = '╳ 加载失败: ' + escapeHtml(err.message || '未知错误') + ' (点击重试)';
            node.style.color = '#ff4444';
            node.style.opacity = '1';
          } finally {
            node.dataset.loading = 'false';
          }
        };
      }

      function checkReviewButton() {
        if (!ctx.enabled) return;
        if (isJavdbVipUser()) return; // VIP 账号拥有官方全量权限，无需使用脚本绕过限制
        if (!isPluginEnabled('reviewListInfinite')) return;
        if (!isDetailPage()) return;

        const slug = getDetailSlug();
        let targetNode = document.querySelector('.review-item.more');
        let parentList = document.querySelector('dl.review-items') || document.querySelector('dl.movie-review-list') || document.querySelector('.review-list');
        if (!parentList) {
          const reviewTabPanel = document.querySelector('[data-movie-tab-target="reviews"]');
          if (reviewTabPanel) {
            parentList = document.createElement('dl');
            parentList.className = 'review-items movie-review-list';
            reviewTabPanel.appendChild(parentList);
          }
        }
        if (!targetNode && parentList) {
          targetNode = document.createElement('dt');
          targetNode.className = 'review-item more';
          targetNode.dataset.jhsReviewCreated = '1';
          parentList.appendChild(targetNode);
        }
        if (targetNode && (!targetNode.dataset.hacked || targetNode.dataset.currentSlug !== slug)) {
          targetNode.dataset.hacked = 'true';
          setupReviewUnlocker(targetNode);
        }
      }

      function renderLists(lists, moreNode) {
        let html = '';
        lists.forEach(function (item) {
          const id = escapeAttr(String(item.id || Math.random().toString(36).substr(2, 9)));
          const name = escapeHtml(item.name || '未命名清单');
          const url = '/lists/' + encodeURIComponent(String(item.id || ''));
          const stats = '视频: ' + (item.movies_count || 0) + ' | 收藏: ' + (item.collections_count || 0) + ' | 查看: ' + (item.views_count || 0);
          const time = item.created_at ? new Date(typeof item.created_at === 'number' ? item.created_at * 1000 : item.created_at).toISOString().slice(0, 10) : '';
          html += '<dt class="review-item list-item" id="list-item-' + id + '" style="width:100%;line-height:24px;margin:0;padding:15px 0;display:block;">' +
              '<div class="review-title" style="font-size:14.4px;line-height:21.6px;display:flex;align-items:center;margin-bottom:8px;justify-content:space-between;">' +
                '<a href="' + escapeAttr(url) + '" target="_self" style="font-weight:bold;text-decoration:none;">' + name + '</a>' +
                '<span style="opacity:.6;font-size:12px;">' + time + '</span>' +
              '</div>' +
              '<div class="content" style="width:100%;line-height:24px;font-size:13px;">' +
                '<p style="margin:0;opacity:.8;">' + escapeHtml(stats) + '</p>' +
              '</div>' +
            '</dt>';
        });
        moreNode.insertAdjacentHTML('beforebegin', html);
      }

      function loadRelatedLists(container, slug) {
        if (typeof container.dataset.embyOrigHtml === 'undefined') {
          container.dataset.embyOrigHtml = container.innerHTML;
        }
        container.innerHTML = '';
        const listWrapper = document.createElement('dl');
        listWrapper.className = 'review-items movie-review-list';
        listWrapper.style.cssText = 'margin: 0; padding: 15px;';
        container.appendChild(listWrapper);

        const loadMoreNode = document.createElement('dt');
        loadMoreNode.className = 'review-item more list-more';
        loadMoreNode.style.cursor = 'pointer';
        loadMoreNode.style.display = 'block';
        loadMoreNode.style.listStyle = 'none';
        loadMoreNode.innerHTML = '▼ 加载相关清单';
        listWrapper.appendChild(loadMoreNode);

        loadMoreNode.dataset.page = '1';

        const triggerFetch = async function () {
          if (loadMoreNode.dataset.loading === 'true') return;
          loadMoreNode.dataset.loading = 'true';

          let listCurrentPage = parseInt(loadMoreNode.dataset.page, 10) || 1;
          loadMoreNode.innerHTML = '正在获取第 ' + listCurrentPage + ' 页...';
          loadMoreNode.style.opacity = '.7';

          try {
            const url = API_BASE + '/v1/lists/related?movie_id=' + slug + '&page=' + listCurrentPage + '&limit=' + PAGE_SIZE;
            const res = await fetchData(url);
            if (!ctx.enabled || !loadMoreNode.isConnected) return;
            let lists = (res.data && res.data.lists) ? res.data.lists : [];

            if (lists.length > 0) {
              renderLists(lists, loadMoreNode);
            } else if (listCurrentPage === 1) {
              loadMoreNode.innerHTML = '√ 暂无相关清单';
              loadMoreNode.style.color = '#4CAF50';
              loadMoreNode.style.cursor = 'default';
              loadMoreNode.style.opacity = '1';
              loadMoreNode.onclick = null;
              return;
            }

            listCurrentPage++;
            loadMoreNode.dataset.page = String(listCurrentPage);

            if (lists.length < PAGE_SIZE) {
              loadMoreNode.innerHTML = '√ 已加载所有清单';
              loadMoreNode.style.color = '#4CAF50';
              loadMoreNode.style.cursor = 'default';
              loadMoreNode.style.opacity = '1';
              loadMoreNode.onclick = null;
            } else {
              loadMoreNode.innerHTML = '▶ 继续加载 (第 ' + listCurrentPage + ' 页)';
              loadMoreNode.style.color = '#f5c518';
              loadMoreNode.style.opacity = '1';
            }
          } catch (err) {
            if (!loadMoreNode.isConnected) return;
            loadMoreNode.innerHTML = '╳ 加载失败: ' + escapeHtml(err.message || '未知错误') + ' (点击重试)';
            loadMoreNode.style.color = '#ff4444';
            loadMoreNode.style.opacity = '1';
          } finally {
            loadMoreNode.dataset.loading = 'false';
          }
        };

        loadMoreNode.onclick = function (e) {
          if (!ctx.enabled) return;
          e.preventDefault();
          e.stopPropagation();
          triggerFetch();
        };

        triggerFetch();
      }

      let activeTabLink = null;
      let activeTabHandler = null;
      let activeRestoreHandlers = [];

      function interceptListTab() {
        if (!ctx.enabled) return;
        if (isJavdbVipUser()) return; // VIP 账号官方已支持相关清单展开，无需劫持
        if (!isPluginEnabled('reviewListInfinite')) return;
        if (!isDetailPage()) return;

        const listTabLink = document.querySelector('a.list-tab[data-action*="relatedLists"], a.list-tab');
        if (!listTabLink || listTabLink.dataset.myIntercepted === 'true') return;
        if (activeTabLink && activeTabHandler) {
          activeTabLink.removeEventListener('click', activeTabHandler, true);
        }
        listTabLink.dataset.myIntercepted = 'true';

        const onTabClick = function (e) {
          if (!ctx.enabled || !isPluginEnabled('reviewListInfinite')) return;

          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();

          const tabList = listTabLink.closest('ul');
          if (tabList) {
            if (!tabList.querySelector('li[data-emby-orig-tab-active="1"]')) {
              const origActiveLi = tabList.querySelector('li.is-active');
              if (origActiveLi) origActiveLi.dataset.embyOrigTabActive = '1';
            }
            tabList.querySelectorAll('li').forEach(function (li) { li.classList.remove('is-active'); });
            const parentLi = listTabLink.closest('li');
            if (parentLi) parentLi.classList.add('is-active');

            const otherTabs = tabList.querySelectorAll('a:not(.list-tab)');
            otherTabs.forEach(function (tab) {
              if (tab.dataset.restoreBound) return;
              tab.dataset.restoreBound = 'true';
              const restoreFn = function () {
                const c = document.querySelector('#tabs-container');
                if (c) {
                  const lp = c.querySelector('[data-movie-tab-target="lists"]');
                  if (lp) {
                    if (typeof lp.dataset.embyOrigDisplay === 'undefined') lp.dataset.embyOrigDisplay = lp.style.display || '';
                    lp.style.display = 'none';
                  }
                  const action = tab.dataset.action || '';
                  const target = action.includes('#') ? action.split('#')[1] : '';
                  if (target) {
                    const tp = c.querySelector('[data-movie-tab-target="' + target + '"]');
                    if (tp) {
                      if (typeof tp.dataset.embyOrigDisplay === 'undefined') tp.dataset.embyOrigDisplay = tp.style.display || '';
                      tp.style.display = 'block';
                    }
                  }
                }
              };
              tab.addEventListener('click', restoreFn);
              activeRestoreHandlers.push({ el: tab, fn: restoreFn });
            });
          }

          const container = document.querySelector('#tabs-container');
          if (container) {
            const panels = container.querySelectorAll('[data-movie-tab-target]');
            panels.forEach(function (panel) {
              if (panel.dataset.movieTabTarget !== 'lists') {
                if (typeof panel.dataset.embyOrigDisplay === 'undefined') panel.dataset.embyOrigDisplay = panel.style.display || '';
                panel.style.display = 'none';
              }
            });

            const listPanel = container.querySelector('[data-movie-tab-target="lists"]');
            if (listPanel) {
              if (typeof listPanel.dataset.embyOrigDisplay === 'undefined') listPanel.dataset.embyOrigDisplay = listPanel.style.display || '';
              listPanel.style.display = 'block';
              const slug = getDetailSlug();
              if (slug && (!listPanel.dataset.myLoaded || listPanel.dataset.myLoadedSlug !== slug)) {
                listPanel.dataset.myLoaded = 'true';
                listPanel.dataset.myLoadedSlug = slug;
                loadRelatedLists(listPanel, slug);
              }
            }
          }
        };
        activeTabLink = listTabLink;
        activeTabHandler = onTabClick;
        listTabLink.addEventListener('click', onTabClick, true);
      }

      function teardown() {
        if (activeTabLink && activeTabHandler) {
          activeTabLink.removeEventListener('click', activeTabHandler, true);
        }
        activeTabLink = null;
        activeTabHandler = null;
        activeRestoreHandlers.forEach(function (item) {
          if (item && item.el && item.fn) item.el.removeEventListener('click', item.fn);
        });
        activeRestoreHandlers = [];
        const style = document.getElementById('javdb-review-infinite-style');
        if (style) style.remove();
        document.querySelectorAll('.review-item.more[data-jhs-review-created="1"], .review-item.list-more').forEach(function (el) {
          el.remove();
        });
        document.querySelectorAll('.review-item.more[data-hacked]').forEach(function (node) {
          if (typeof node.dataset.origHtml === 'string') {
            node.innerHTML = node.dataset.origHtml;
            delete node.dataset.origHtml;
          }
          node.onclick = null;
          node.style.cursor = '';
          node.style.color = '';
          node.style.opacity = '';
          delete node.dataset.hacked;
          delete node.dataset.currentSlug;
          delete node.dataset.page;
          delete node.dataset.hasSkipped;
          delete node.dataset.loading;
        });
        document.querySelectorAll('[data-emby-orig-html]').forEach(function (lp) {
          lp.innerHTML = lp.dataset.embyOrigHtml;
          delete lp.dataset.embyOrigHtml;
          delete lp.dataset.myLoaded;
          delete lp.dataset.myLoadedSlug;
        });
        document.querySelectorAll('[data-emby-orig-display]').forEach(function (panel) {
          panel.style.display = panel.dataset.embyOrigDisplay;
          delete panel.dataset.embyOrigDisplay;
        });
        document.querySelectorAll('[data-emby-orig-tab-active="1"]').forEach(function (origLi) {
          const ul = origLi.closest('ul');
          if (ul) ul.querySelectorAll('li').forEach(function (li) { li.classList.remove('is-active'); });
          origLi.classList.add('is-active');
          delete origLi.dataset.embyOrigTabActive;
        });
        document.querySelectorAll('[data-my-intercepted]').forEach(function (el) {
          delete el.dataset.myIntercepted;
        });
        document.querySelectorAll('[data-restore-bound]').forEach(function (el) {
          delete el.dataset.restoreBound;
        });
      }

      function init() {
        if (!ctx.enabled) return;
        if (isJavdbVipUser()) return; // VIP 账号拥有官方全量权限，无需使用脚本绕过限制
        if (!isPluginEnabled('reviewListInfinite')) return;
        if (!isDetailPage()) return;
        ensureReviewInfiniteStyle();
        checkReviewButton();
        interceptListTab();
      }

      return {
        init: init,
        teardown: teardown,
        checkReviewButton: checkReviewButton,
        interceptListTab: interceptListTab,
        getSignature: getSignature,
        fetchData: fetchData
      };
    })();
  }

  function createLtxIndexManager(ctx) {
    const {
      isPluginEnabled,
      gmHttp
    } = ctx;
    return (function () {
      const TAG_PATH = '/tags?c7=390';
      const INDEX_KEY = 'jhs_ltx_index_v1';
      const FAIL_COOLDOWN_KEY = 'jhs_ltx_last_fail_at';
      const RATE_LIMIT_KEY = 'jhs_ltx_rate_limit_at';
      const INDEX_TTL = 6 * 60 * 60 * 1000; // 6 小时自动增量巡检周期
      const FULL_INDEX_TTL = 7 * 24 * 60 * 60 * 1000; // 7 天周期全量校准（兜底第 16~60 页新标作品）
      const RECENT_SCAN_MIN_PAGES = 6; // 常规巡检最少覆盖前 6 页近期发行窗，越过第 1 页预售片
      const FAIL_COOLDOWN = 15 * 60 * 1000; // 异常或未登录拦截 15 分钟冷却
      const LTX_TOKEN_RE = /(?:^|[^a-z0-9])ltx(?:$|[^a-z0-9])/i;
      let cacheMem = null;
      let syncPromise = null;
      let idleTimer = 0;
      let lastFailAt = 0;
      try { lastFailAt = parseInt(localStorage.getItem(FAIL_COOLDOWN_KEY) || '0', 10) || 0; } catch (e) {}

      function getFailAt() {
        let stored = 0;
        try { stored = parseInt(localStorage.getItem(FAIL_COOLDOWN_KEY) || '0', 10) || 0; } catch (e) {}
        return Math.max(lastFailAt, stored);
      }

      function getRateLimitRemainMs() {
        let rlAt = 0;
        try { rlAt = parseInt(localStorage.getItem(RATE_LIMIT_KEY) || '0', 10) || 0; } catch (e) {}
        if (!rlAt) return 0;
        const remain = FAIL_COOLDOWN - (Date.now() - rlAt);
        return remain > 0 ? remain : 0;
      }

      function setFailCooldown(isRateLimit) {
        lastFailAt = Date.now();
        try { localStorage.setItem(FAIL_COOLDOWN_KEY, String(lastFailAt)); } catch (e) {}
        if (isRateLimit) {
          try { localStorage.setItem(RATE_LIMIT_KEY, String(lastFailAt)); } catch (e) {}
        }
      }

      function clearFailCooldown() {
        lastFailAt = 0;
        try { localStorage.removeItem(FAIL_COOLDOWN_KEY); } catch (e) {}
        try { localStorage.removeItem(RATE_LIMIT_KEY); } catch (e) {}
      }

      function normalizeCode(v) {
        return String(v || '').replace(/\s+/g, '').toUpperCase();
      }

      function extractSlug(href) {
        const m = String(href || '').match(/\/v\/([^\/?#]+)/);
        return m ? m[1] : '';
      }

      function isExplicitLtxText(txt) {
        return LTX_TOKEN_RE.test(String(txt || ''));
      }

      function isLtxCategoryItem(cat) {
        if (!cat) return false;
        if (typeof cat === 'string') return isExplicitLtxText(cat) || /ltx破解/i.test(cat);
        const href = String(cat.href || '');
        const text = String(cat.text || '');
        return /[?&]c7=390(?:&|$)/.test(href) || isExplicitLtxText(text) || /ltx破解/i.test(text);
      }

      function hasLtxCategory(movie) {
        if (!movie || typeof movie !== 'object') return false;
        let target = movie;
        try {
          if (typeof ctx.FAV !== 'undefined' && ctx.FAV && typeof ctx.FAV.getEffectiveMovie === 'function') {
            target = ctx.FAV.getEffectiveMovie(movie) || movie;
          }
        } catch (e) {}
        const cats = Array.isArray(target.categories) ? target.categories : [];
        return cats.some(isLtxCategoryItem);
      }

      function getTagUrl() {
        return location.origin + TAG_PATH;
      }

      function hasGmStorage() {
        return typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
      }

      function readIndex() {
        if (cacheMem) return cacheMem;
        try {
          const gmAvail = hasGmStorage();
          let raw = '';
          if (gmAvail) {
            try { raw = GM_getValue(INDEX_KEY, '') || ''; } catch (e) {}
          }
          if (!raw) {
            let lsRaw = '';
            try { lsRaw = localStorage.getItem(INDEX_KEY) || ''; } catch (e) {}
            raw = lsRaw;
            if (lsRaw && gmAvail) {
              // 旧版本遗留在 localStorage 的副本迁入 GM 成功后清理，释放同源配额
              try {
                GM_setValue(INDEX_KEY, lsRaw);
                try { localStorage.removeItem(INDEX_KEY); } catch (e2) {}
              } catch (e) {}
            }
          } else if (gmAvail) {
            try {
              if (localStorage.getItem(INDEX_KEY) !== null) localStorage.removeItem(INDEX_KEY);
            } catch (e) {}
          }
          if (!raw) return null;
          const o = JSON.parse(raw);
          if (!o || !Array.isArray(o.ids)) return null;
          const ts = Number(o.ts) || 0;
          const needsFull = !!o.needsFull;
          const fullTs = (typeof o.fullTs === 'number' && o.fullTs >= 0) ? o.fullTs : (ts > 0 && !needsFull ? ts : 0);
          const tagCount = (typeof o.tagCount === 'number' && o.tagCount >= 0) ? o.tagCount : 0;
          cacheMem = {
            ts: ts,
            fullTs: fullTs,
            tagCount: tagCount,
            ids: new Set(o.ids),
            codes: new Set(o.codes || []),
            head: Array.isArray(o.head) ? o.head : [],
            recent: Array.isArray(o.recent) ? o.recent : [],
            needsFull: needsFull
          };
          return cacheMem;
        } catch (e) {
          return null;
        }
      }

      function writeIndex(ids, codes, head, recent, customTs, needsFull, extra) {
        const ts = (typeof customTs === 'number') ? customTs : Date.now();
        const prevFullTs = (cacheMem && typeof cacheMem.fullTs === 'number') ? cacheMem.fullTs : 0;
        const prevTagCount = (cacheMem && typeof cacheMem.tagCount === 'number') ? cacheMem.tagCount : 0;
        const fullTs = (extra && typeof extra.fullTs === 'number') ? extra.fullTs : (ts === 0 ? 0 : prevFullTs);
        const tagCount = (extra && typeof extra.tagCount === 'number') ? extra.tagCount : prevTagCount;
        const payload = {
          ts: ts,
          fullTs: fullTs,
          tagCount: tagCount,
          ids: Array.from(ids),
          codes: Array.from(codes),
          head: Array.isArray(head) ? head.slice(0, 30) : [],
          recent: Array.isArray(recent) ? recent.slice(0, 24) : [],
          needsFull: !!needsFull
        };
        const serialized = JSON.stringify(payload);
        let wroteGm = false;
        if (typeof GM_setValue === 'function') {
          try {
            GM_setValue(INDEX_KEY, serialized);
            wroteGm = true;
          } catch (e) {}
        }
        if (wroteGm) {
          try { localStorage.removeItem(INDEX_KEY); } catch (e) {}
        } else {
          try { localStorage.setItem(INDEX_KEY, serialized); } catch (e) {}
        }
        cacheMem = {
          ts: payload.ts,
          fullTs: payload.fullTs,
          tagCount: payload.tagCount,
          ids: new Set(payload.ids),
          codes: new Set(payload.codes),
          head: payload.head,
          recent: payload.recent,
          needsFull: !!payload.needsFull
        };
        return cacheMem;
      }

      function parseItemsFromDoc(doc) {
        const items = Array.prototype.slice.call(doc.querySelectorAll('.movie-list .item'));
        const out = { ids: [], codes: [], recent: [], maxPage: 1 };
        items.forEach(function (it) {
          if (it.closest && (it.closest('#emby-favorites-panel') || it.closest('#emby-top250-panel') || it.closest('#recommend-container'))) return;
          const a = it.querySelector('a.box[href*="/v/"], a[href*="/v/"]');
          const href = a ? (a.getAttribute('href') || '') : '';
          const m = href.match(/\/v\/([^\/?#]+)/);
          const slug = m ? m[1] : '';
          if (slug) out.ids.push(slug);
          const codeEl = it.querySelector('.video-title strong, .video-number');
          const code = normalizeCode(codeEl ? codeEl.textContent : '');
          if (code) out.codes.push(code);

          const img = it.querySelector('.cover img');
          const cover = img ? (img.getAttribute('data-javdb-app-cover-orig') || img.getAttribute('src') || '') : '';
          const titleEl = it.querySelector('.video-title');
          const title = titleEl ? titleEl.textContent.trim() : code;

          if (slug) {
            out.recent.push({
              id: slug,
              code: code,
              title: title,
              cover: cover
            });
          }
        });
        doc.querySelectorAll('nav.pagination a[href*="page="], .pagination a[href*="page="]').forEach(function (a) {
          const mm = (a.getAttribute('href') || '').match(/[?&]page=(\d+)/);
          if (mm) out.maxPage = Math.max(out.maxPage, parseInt(mm[1], 10) || 1);
        });
        return out;
      }

      async function fetchTagPage(page) {
        const url = getTagUrl() + '&page=' + page;
        let html = '';
        let redirectedToAuth = false;
        let fetchNetErr = null;
        try {
          const r = await fetch(url, { credentials: 'include', headers: { 'Accept': 'text/html' } });
          if (r && (r.status === 429 || r.status === 403)) {
            const err = new Error('触发站点频率限制或拒绝访问 (HTTP ' + r.status + ')');
            err.code = 'RATE_LIMIT';
            err.status = r.status;
            throw err;
          }
          if (r && r.redirected && /\/(?:login|plans|user_sessions|users\/sign_in)/i.test(r.url || '')) {
            redirectedToAuth = true;
          } else if (r && r.ok) {
            html = await r.text();
          } else if (r) {
            const err = new Error('HTTP ' + r.status + (r.statusText ? (': ' + r.statusText) : ''));
            err.status = r.status;
            throw err;
          }
        } catch (e) {
          if (e && (e.code === 'RATE_LIMIT' || e.status)) throw e;
          fetchNetErr = e || new Error('Network error');
        }
        if (!redirectedToAuth && !html && fetchNetErr) {
          if (typeof gmHttp !== 'undefined' && typeof gmHttp.rawRequest === 'function') {
            try {
              html = await gmHttp.rawRequest({ method: 'GET', url: url, headers: { 'Accept': 'text/html' } });
            } catch (gmErr) {
              const st = Number(gmErr && gmErr.status) || 0;
              if (st === 429 || st === 403) {
                const rlErr = new Error('触发站点频率限制或拒绝访问 (HTTP ' + st + ')');
                rlErr.code = 'RATE_LIMIT';
                rlErr.status = st;
                throw rlErr;
              }
              throw gmErr || fetchNetErr;
            }
          } else {
            throw fetchNetErr;
          }
        }

        const headHtml = String(html || '').slice(0, 4000);
        if (!redirectedToAuth && /cf-challenge|Checking your browser|Just a moment|__cf_chl/i.test(headHtml)) {
          const cfErr = new Error('遭遇 Cloudflare 人机验证，已暂停抓取');
          cfErr.code = 'RATE_LIMIT';
          throw cfErr;
        }

        if (redirectedToAuth || /openAuthModal|location\.href\s*=\s*["']\/(?:login|plans)|\/plans\/ypay|action=["']\/user_sessions/i.test(headHtml)) {
          const docCheck = html ? new DOMParser().parseFromString(html, 'text/html') : null;
          if (redirectedToAuth || !docCheck || !docCheck.querySelector('.movie-list .item')) {
            const err = new Error('需要登录或开启VIP权限以读取 LTX 专区');
            err.code = 'NEED_AUTH';
            throw err;
          }
        }

        const doc = new DOMParser().parseFromString(html || '', 'text/html');
        const out = parseItemsFromDoc(doc);
        out.maxPage = Math.max(page, out.maxPage || 1);
        return out;
      }

      let lastSyncError = null;

      function notifyIndexUpdated(res) {
        try {
          if (typeof ctx.LtxViewManager !== 'undefined') {
            ctx.LtxViewManager.applyToAllItems();
            ctx.LtxViewManager.renderHomeRail();
            if (typeof ctx.LtxViewManager.refreshHomeRailDom === 'function') {
              ctx.LtxViewManager.refreshHomeRailDom(res, false);
            }
          }
        } catch (e) {}
      }

      async function sync(force) {
        if (!ctx.enabled || !isPluginEnabled('ltxFeature')) return readIndex();
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = 0;
        }
        if (syncPromise) return syncPromise;
        const cached = readIndex();
        if (force && getRateLimitRemainMs() > 0) {
          const rlErr = new Error('触发站点限流保护冷却中，请稍后再试');
          rlErr.code = 'RATE_LIMIT';
          lastSyncError = rlErr;
          return cached || null;
        }
        const hasExistingCache = !!(cached && cached.ids && cached.ids.size > 0);
        const hasCompleteCache = !!(hasExistingCache && cached.ts > 0 && !cached.needsFull);
        const needFullRefresh = !!force || !hasCompleteCache || (cached.fullTs > 0 && (Date.now() - cached.fullTs) >= FULL_INDEX_TTL);
        const ids = (!needFullRefresh && hasCompleteCache) ? new Set(cached.ids) : new Set();
        const codes = (!needFullRefresh && hasCompleteCache) ? new Set(cached.codes) : new Set();

        syncPromise = (async function () {
          lastSyncError = null;
          try {
            const firstPart = await fetchTagPage(1);
            if (!firstPart.ids.length && !firstPart.codes.length) {
              setFailCooldown(false);
              lastSyncError = new Error('EMPTY_LTX_LIST');
              return cached || null;
            }

            const head = firstPart.ids.slice(0, 30);
            const recent = (firstPart.recent && firstPart.recent.length) ? firstPart.recent : ((cached && cached.recent) || []);

            // 分支 1：增量近期发行窗口追新（/tags?c7=390 按发行日期倒序，第 1 页常为预售片，至少扫前 RECENT_SCAN_MIN_PAGES 页）
            if (!needFullRefresh && hasCompleteCache) {
              let pageOverlap = 0;
              let newInFirst = 0;
              firstPart.ids.forEach(function (id) {
                if (cached.ids.has(id)) pageOverlap++;
                else newInFirst++;
                ids.add(id);
              });
              firstPart.codes.forEach(function (c) {
                if (!cached.codes.has(c)) newInFirst++;
                codes.add(c);
              });

              let page = 2;
              let seenMaxPage = firstPart.maxPage || 1;
              let incrError = null;
              let hitEmptyPage = false;
              let consecNoNewPages = (newInFirst === 0) ? 1 : 0;
              while (page <= Math.min(seenMaxPage, 15)) {
                if (page > RECENT_SCAN_MIN_PAGES && pageOverlap > 0 && consecNoNewPages >= 2) break;
                await new Promise(function (r) { setTimeout(r, 320); });
                if (!ctx.enabled || !isPluginEnabled('ltxFeature')) { incrError = new Error('SKIN_DISABLED'); break; }
                try {
                  const part = await fetchTagPage(page);
                  seenMaxPage = Math.max(seenMaxPage, part.maxPage || 1);
                  if (!part.ids.length && !part.codes.length) {
                    hitEmptyPage = true;
                    break;
                  }
                  let newOnThisPage = 0;
                  part.ids.forEach(function (id) {
                    if (cached.ids.has(id)) pageOverlap++;
                    else newOnThisPage++;
                    ids.add(id);
                  });
                  part.codes.forEach(function (c) {
                    if (!cached.codes.has(c)) newOnThisPage++;
                    codes.add(c);
                  });
                  consecNoNewPages = (newOnThisPage === 0) ? (consecNoNewPages + 1) : 0;
                } catch (err) {
                  if (err && (err.code === 'NEED_AUTH' || err.code === 'RATE_LIMIT')) throw err;
                  incrError = err || new Error('INCR_PAGE_ERROR');
                  break;
                }
                page++;
              }

              if (incrError && pageOverlap === 0) {
                setFailCooldown(false);
                lastSyncError = incrError;
                // 不推进 ts 并标记 needsFull：避免已写入的第 1 页导致下次增量巡检误判接上旧索引而漏掉中间缺口
                const preserved = writeIndex(ids, codes, head, recent, cached.ts, true, { fullTs: cached.fullTs, tagCount: cached.tagCount });
                notifyIndexUpdated(preserved);
                return preserved;
              }
              const capLimit = Math.min(seenMaxPage, 15);
              const hitCapWithoutOverlap = !incrError && !hitEmptyPage && pageOverlap === 0 && page > capLimit && capLimit < seenMaxPage;
              if (hitCapWithoutOverlap) {
                setFailCooldown(false);
                lastSyncError = new Error('INCR_CAP_GAP');
                // 翻满增量上限仍未接上旧索引且站点还有更多分页：不推进 ts 并标记 needsFull，冷却后走全量补齐中间缺口
                const gapped = writeIndex(ids, codes, head, recent, cached.ts, true, { fullTs: cached.fullTs, tagCount: cached.tagCount });
                notifyIndexUpdated(gapped);
                return gapped;
              }
              clearFailCooldown();
              const renewed = writeIndex(ids, codes, head, recent, Date.now(), false, { fullTs: cached.fullTs, tagCount: cached.tagCount });
              notifyIndexUpdated(renewed);
              return renewed;
            }

            // 分支 2：首次建库、7 天周期全量校准、缺口补齐全量拉取或手动强制全量拉取
            const fetchedIds = new Set();
            const fetchedCodes = new Set();
            firstPart.ids.forEach(function (id) { fetchedIds.add(id); });
            firstPart.codes.forEach(function (c) { fetchedCodes.add(c); });

            if (!hasExistingCache) {
              // 首次建库：先写入第 1 页种子数据供首屏滑轨与最新角标秒用（ts=0 标记全量未完）
              const seed = writeIndex(fetchedIds, fetchedCodes, head, recent, 0, false, { fullTs: 0, tagCount: 0 });
              notifyIndexUpdated(seed);
            } else {
              // 已有旧缓存（手动强制刷新或 needsFull 缺口补齐）：仅合并预览，不提前写库，避免拉取期间收录数跳回 40
              const previewIds = new Set(cached.ids);
              const previewCodes = new Set(cached.codes);
              fetchedIds.forEach(function (id) { previewIds.add(id); });
              fetchedCodes.forEach(function (c) { previewCodes.add(c); });
              notifyIndexUpdated({ ts: cached.ts, fullTs: cached.fullTs, tagCount: cached.tagCount, ids: previewIds, codes: previewCodes, head: head, recent: recent, needsFull: !!cached.needsFull });
            }

            let page = 2;
            let maxPage = firstPart.maxPage || 1;
            let emptyPages = 0;
            let hadPageError = false;

            while (page <= maxPage && emptyPages < 2) {
              await new Promise(function (r) { setTimeout(r, 350); });
              if (!ctx.enabled || !isPluginEnabled('ltxFeature')) { hadPageError = true; break; }
              try {
                const part = await fetchTagPage(page);
                maxPage = Math.max(maxPage, part.maxPage || 1);
                if (!part.ids.length && !part.codes.length) {
                  emptyPages++;
                } else {
                  emptyPages = 0;
                  part.ids.forEach(function (id) { fetchedIds.add(id); });
                  part.codes.forEach(function (c) { fetchedCodes.add(c); });
                }
              } catch (err) {
                if (err && (err.code === 'NEED_AUTH' || err.code === 'RATE_LIMIT')) throw err;
                hadPageError = true;
                emptyPages++;
              }
              page++;
            }

            // 若中途个别分页遇到网络波动，合并既有缓存防止丢失尾部历史记录，首次建库保留 ts=0 以便后续补全
            if (hadPageError) {
              setFailCooldown(false);
              lastSyncError = new Error('PARTIAL_PAGE_ERROR');
              if (hasExistingCache) {
                cached.ids.forEach(function (id) { fetchedIds.add(id); });
                cached.codes.forEach(function (c) { fetchedCodes.add(c); });
                const merged = writeIndex(fetchedIds, fetchedCodes, head, recent, cached.ts, !!(cached.needsFull || !hasCompleteCache), { fullTs: cached.fullTs, tagCount: cached.tagCount });
                notifyIndexUpdated(merged);
                return merged;
              }
              if (fetchedIds.size > 0 || fetchedCodes.size > 0) {
                const partialSeed = writeIndex(fetchedIds, fetchedCodes, head, recent, 0, false, { fullTs: 0, tagCount: 0 });
                notifyIndexUpdated(partialSeed);
                return partialSeed;
              }
              return cached || null;
            }

            // 已有缓存全量刷新时若结果异常骤缩超过 50%，拒绝缩水覆盖（以最近一次标签页全量基线为准）
            const prevBaseline = (cached && cached.tagCount) || (cached && cached.ids ? cached.ids.size : 0);
            if (hasExistingCache && prevBaseline >= 100 && fetchedIds.size < Math.floor(prevBaseline * 0.5)) {
              setFailCooldown(false);
              lastSyncError = new Error('INDEX_SHRINK_GUARD');
              cached.ids.forEach(function (id) { fetchedIds.add(id); });
              cached.codes.forEach(function (c) { fetchedCodes.add(c); });
              const guarded = writeIndex(fetchedIds, fetchedCodes, head, recent, cached.ts, !!(cached.needsFull || !hasCompleteCache), { fullTs: cached.fullTs, tagCount: cached.tagCount });
              notifyIndexUpdated(guarded);
              return guarded;
            }

            clearFailCooldown();
            if (fetchedIds.size > 0 || fetchedCodes.size > 0) {
              // 与既有索引并集合并，保留超出 /tags?c7=390 站点 60 页上限的历史老片及详情页/收藏库已收获条目
              const mergedIds = new Set(fetchedIds);
              const mergedCodes = new Set(fetchedCodes);
              if (hasExistingCache) {
                cached.ids.forEach(function (id) { mergedIds.add(id); });
                cached.codes.forEach(function (c) { mergedCodes.add(c); });
              }
              const nowTs = Date.now();
              const full = writeIndex(mergedIds, mergedCodes, head, recent, nowTs, false, { fullTs: nowTs, tagCount: fetchedIds.size });
              notifyIndexUpdated(full);
              return full;
            }
            return cached || null;
          } catch (err) {
            setFailCooldown(!!(err && err.code === 'RATE_LIMIT'));
            lastSyncError = err || new Error('SYNC_FAILED');
            return cached || null;
          } finally {
            syncPromise = null;
          }
        })();

        return syncPromise;
      }

      function addEntries(entries, opts) {
        if (!(opts && opts.allowDisabled) && (!ctx.enabled || !isPluginEnabled('ltxFeature'))) return false;
        if (!Array.isArray(entries) || !entries.length) return false;
        const cur = readIndex();
        const ids = cur ? new Set(cur.ids) : new Set();
        const codes = cur ? new Set(cur.codes) : new Set();
        let added = 0;
        entries.forEach(function (e) {
          if (!e) return;
          const slug = String(e.slug || '').trim();
          const code = normalizeCode(e.code || '');
          if (slug && !ids.has(slug)) { ids.add(slug); added++; }
          if (code && !codes.has(code)) { codes.add(code); added++; }
        });
        if (!added) return false;
        if (!cur) {
          // 无索引时保持 ts=0 种子状态（LTX-SEED-TS-ZERO），后续巡检仍会走首次全量建库
          writeIndex(ids, codes, [], [], 0, false, { fullTs: 0, tagCount: 0 });
        } else {
          writeIndex(ids, codes, cur.head, cur.recent, cur.ts, !!cur.needsFull, { fullTs: cur.fullTs, tagCount: cur.tagCount });
        }
        return true;
      }

      function harvestDetailDoc(doc, fallbackSlug, fallbackCode) {
        try {
          const rootDoc = doc || document;
          if (!rootDoc || typeof rootDoc.querySelectorAll !== 'function') return false;
          const links = rootDoc.querySelectorAll(
            '.video-meta-panel a[href*="/tags"], .video-detail .panel-block a[href*="/tags"], #emby-detail-root .em-cat[href*="/tags"], ' +
            '.video-meta-panel a[href*="c7=390"], .video-detail .panel-block a[href*="c7=390"], #emby-detail-root .em-cat[href*="c7=390"]'
          );
          let matched = false;
          for (let i = 0; i < links.length; i++) {
            const a = links[i];
            if (a.closest && a.closest('[data-controller="movie-tab"], .review-items, .review-item')) continue;
            if (isLtxCategoryItem({ text: a.textContent || '', href: a.getAttribute('href') || '' })) {
              matched = true;
              break;
            }
          }
          if (!matched) return false;
          const slug = extractSlug(location.pathname || '') || String(fallbackSlug || '').trim();
          const fbEl = rootDoc.querySelector('.video-detail .panel-block.first-block .value');
          const h2Strong = rootDoc.querySelector('h2.title strong');
          const rawCode = (fbEl ? fbEl.textContent : '') || (h2Strong ? h2Strong.textContent : '') || fallbackCode || '';
          const code = normalizeCode(rawCode);
          if (ctx.enabled && isPluginEnabled('ltxFeature') && (slug || code)) {
            addEntries([{ slug: slug, code: code }]);
          }
          return true;
        } catch (e) {
          return false;
        }
      }

      function harvestFromMovies(movies) {
        try {
          if (!ctx.enabled || !isPluginEnabled('ltxFeature') || !Array.isArray(movies) || !movies.length) return false;
          const matched = [];
          for (let i = 0; i < movies.length; i++) {
            const m = movies[i];
            if (!m || !hasLtxCategory(m)) continue;
            const slug = extractSlug(m.detailHref || '') || String(m.id || '').trim();
            const code = m.code || '';
            if (slug || code) matched.push({ slug: slug, code: code });
          }
          return matched.length ? addEntries(matched) : false;
        } catch (e) {
          return false;
        }
      }

      // 顺路白嫖：用户主动访问 /tags?c7=390 或带官方 LTX 标签的详情页时，零网络开销并入本地索引
      function harvestCurrentDoc() {
        try {
          if (/^\/v\/[^\/?#]+/.test(location.pathname || '')) {
            harvestDetailDoc(document);
            return;
          }
          if (!location.pathname.startsWith('/tags') || !/[?&]c7=390\b/.test(location.search)) return;
          const parsed = parseItemsFromDoc(document);
          if (!parsed.ids.length && !parsed.codes.length) return;
          const cur = readIndex();
          if (!cur) return; // 无基础索引时交由 ensureFresh 走完整同步
          let added = 0;
          parsed.ids.forEach(function (id) { if (!cur.ids.has(id)) { cur.ids.add(id); added++; } });
          parsed.codes.forEach(function (c) { if (!cur.codes.has(c)) { cur.codes.add(c); added++; } });
          const isFirstPage = !/[?&]page=(?:[2-9]|\d{2,})\b/.test(location.search);
          if (added > 0 || isFirstPage) {
            const nextHead = isFirstPage && parsed.ids.length ? parsed.ids.slice(0, 30) : cur.head;
            const nextRecent = isFirstPage && parsed.recent.length ? parsed.recent : cur.recent;
            writeIndex(cur.ids, cur.codes, nextHead, nextRecent, cur.ts, !!cur.needsFull, { fullTs: cur.fullTs, tagCount: cur.tagCount });
          }
        } catch (e) {}
      }

      // 空闲期静默自动巡检：首次安装建库 + 每 6 小时近期窗口巡检 + 每 7 天全量校准
      function ensureFresh(immediate) {
        if (!ctx.enabled || !isPluginEnabled('ltxFeature')) return Promise.resolve(null);
        harvestCurrentDoc();
        if (syncPromise) return syncPromise;
        const failAt = getFailAt();
        if (failAt && (Date.now() - failAt) < FAIL_COOLDOWN) return Promise.resolve(readIndex());
        const idx = readIndex();
        const now = Date.now();
        const isFullFresh = !idx || !idx.fullTs || (now - idx.fullTs) < FULL_INDEX_TTL;
        if (idx && idx.ts > 0 && !idx.needsFull && idx.ids.size > 0 && (now - idx.ts) < INDEX_TTL && isFullFresh) {
          return Promise.resolve(idx);
        }
        if (immediate) {
          if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = 0;
          }
          return sync(false);
        }
        if (idleTimer) return Promise.resolve(idx);
        const canRunScheduledSync = function () {
          if (!ctx.enabled || !isPluginEnabled('ltxFeature') || syncPromise) return false;
          const curFailAt = getFailAt();
          if (curFailAt && (Date.now() - curFailAt) < FAIL_COOLDOWN) return false;
          const curIdx = readIndex();
          const t = Date.now();
          const curFullFresh = !curIdx || !curIdx.fullTs || (t - curIdx.fullTs) < FULL_INDEX_TTL;
          if (curIdx && curIdx.ts > 0 && !curIdx.needsFull && curIdx.ids.size > 0 && (t - curIdx.ts) < INDEX_TTL && curFullFresh) return false;
          return true;
        };
        idleTimer = setTimeout(function () {
          idleTimer = 0;
          if (!canRunScheduledSync()) return;
          if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(function () {
              if (!canRunScheduledSync()) return;
              sync(false).catch(function () {});
            }, { timeout: 2000 });
          } else {
            sync(false).catch(function () {});
          }
        }, 1500);
        return Promise.resolve(idx);
      }

      function isLtx(slug, code) {
        const idx = readIndex();
        if (!idx) return false;
        if (slug && idx.ids.has(slug)) return true;
        if (code && idx.codes.has(normalizeCode(code))) return true;
        return false;
      }

      function isMovieLtx(movie) {
        if (!movie || typeof movie !== 'object') return false;
        if (hasLtxCategory(movie)) return true;
        const slug = String(movie.id || '').trim() || extractSlug(movie.detailHref || '');
        return isLtx(slug, movie.code || '');
      }

      return {
        readIndex: readIndex,
        sync: sync,
        ensureFresh: ensureFresh,
        harvestCurrentDoc: harvestCurrentDoc,
        harvestDetailDoc: harvestDetailDoc,
        harvestFromMovies: harvestFromMovies,
        addEntries: addEntries,
        isLtx: isLtx,
        isMovieLtx: isMovieLtx,
        hasLtxCategory: hasLtxCategory,
        isLtxCategoryItem: isLtxCategoryItem,
        isExplicitLtxText: isExplicitLtxText,
        extractSlug: extractSlug,
        normalizeCode: normalizeCode,
        getTagUrl: getTagUrl,
        fetchTagPage: fetchTagPage,
        getLastError: function () { return lastSyncError; }
      };
    })();
  }

  function createLtxViewManager(ctx) {
    const {
      escapeHtml,
      escapeAttr,
      isPluginEnabled,
      recordPlansRedirectIntent,
      clearPlansRedirectIntent,
      isDetailPage,
      WaterfallEngine,
      LiquidGlass,
      LtxIndexManager,
      dfPopupHide,
      dfHoverStart,
      showToast
    } = ctx;
    return (function () {
      let filterActive = false;
      let boundClickGuard = false;

      function isLtxPluginEnabled() {
        return isPluginEnabled('ltxFeature');
      }

      function isLtxRailEnabled() {
        return isPluginEnabled('ltxRail');
      }

      // 针对单个卡片注入 Cyber Violet 徽章并设置边缘高亮
      function applyToItem(item, movieRecord) {
        if (!ctx.enabled || !isLtxPluginEnabled() || !item || item.nodeType !== 1) return;
        const box = item.querySelector('.box') || item;
        const a = item.querySelector('a.box[href*="/v/"], a[href*="/v/"]') || (box.matches && box.matches('a[href*="/v/"]') ? box : null);
        const href = a ? (a.getAttribute('href') || '') : '';
        const m = href.match(/\/v\/([^\/?#]+)/);
        const slug = m ? m[1] : (item.dataset.movieId || item.dataset.videoId || '');
        const codeEl = item.querySelector('.video-title strong, .video-number') || item.querySelector('strong');
        const code = codeEl ? codeEl.textContent.trim() : (item.dataset.code || '');

        const isHit = (movieRecord && LtxIndexManager.hasLtxCategory(movieRecord)) || LtxIndexManager.isLtx(slug, code);
        item.classList.toggle('jhs-ltx-hit', isHit);

        if (isHit) {
          // 获取或构建左下角标签容器 .tags.has-addons
          let tagsWrap = box.querySelector('.tags.has-addons') || box.querySelector('.tags');
          if (!tagsWrap) {
            tagsWrap = document.createElement('div');
            tagsWrap.className = 'tags has-addons';
            tagsWrap.dataset.jhsLtxCreated = '1';
            box.appendChild(tagsWrap);
          }
          let tag = tagsWrap.querySelector('.jhs-ltx-tag');
          if (!tag) {
            tag = document.createElement('span');
            tag.className = 'tag jhs-ltx-tag';
            tag.textContent = '✦ LTX';
            tag.title = 'LTX 破解磁链专区收录作品';
          }
          // 核心要求：置于左下角第一位，排在「无码破解」「中文字幕」等标签前面
          if (tagsWrap.firstChild !== tag) {
            tagsWrap.insertBefore(tag, tagsWrap.firstChild);
          }
        } else {
          const oldTag = item.querySelector('.jhs-ltx-tag');
          if (oldTag) {
            const parentWrap = oldTag.parentElement;
            oldTag.remove();
            if (parentWrap && parentWrap.dataset.jhsLtxCreated === '1' && !parentWrap.children.length) {
              parentWrap.remove();
            }
          }
        }
      }

      // 批量扫描更新所有卡片
      function applyToAllItems(root) {
        if (!ctx.enabled || !isLtxPluginEnabled()) return;
        const scope = root || document;
        const items = scope.querySelectorAll('.movie-list .item, .emby-row .item, #recommend-container .item');
        items.forEach(function (it) { applyToItem(it); });
        updateNativeFilterButton();
      }

      // 切换「只看 LTX」过滤状态（仅作用于当前列表流，由原生筛选栏按钮控制）
      function toggleFilter(fromBtn) {
        if (!ctx.enabled || !isLtxPluginEnabled()) return;
        const idx = LtxIndexManager.readIndex();
        if (!idx) {
          if (typeof showToast === 'function') showToast('正在首次同步 LTX 专区索引，请稍候…');
          LtxIndexManager.sync().then(function (res) {
            if (!ctx.enabled || !isLtxPluginEnabled()) return;
            if (res && res.ids) {
              applyToAllItems();
              toggleFilter(fromBtn);
            } else {
              if (typeof showToast === 'function') showToast('LTX 索引同步失败，请检查网络');
            }
          });
          return;
        }

        filterActive = !filterActive;
        document.querySelectorAll('.movie-list').forEach(function (l) {
          // 排除收藏夹与TOP250面板内部生成的 .movie-list
          if (l.closest('#emby-favorites-panel') || l.closest('#emby-top250-panel') || l.id === 'recommend-container') return;
          l.classList.toggle('jhs-ltx-only', filterActive);
          if (typeof WaterfallEngine !== 'undefined' && l.classList.contains('emby-masonry')) {
            try { WaterfallEngine.register(l); } catch (e) {}
          }
        });

        if (filterActive) {
          const hits = document.querySelectorAll('.movie-list:not(#recommend-container) .item.jhs-ltx-hit').length;
          if (typeof showToast === 'function') {
            showToast(hits === 0 ? '当前列表暂无 LTX 破解影片' : ('已开启 LTX 筛选（当前页匹配 ' + hits + ' 部）· 再次点击恢复'));
          }
        } else {
          if (typeof showToast === 'function') {
            showToast('已取消 LTX 筛选，显示全部影片');
          }
        }

        updateNativeFilterButton();

        if (typeof WaterfallEngine !== 'undefined' && typeof WaterfallEngine.refresh === 'function') {
          WaterfallEngine.refresh();
        }
      }

      // 同步原生「LTX破解」按钮的激活与外观状态
      function updateNativeFilterButton() {
        if (!ctx.enabled || !isLtxPluginEnabled()) return;
        const isLtxTagPage = location.pathname.startsWith('/tags') && location.search.includes('c7=390');
        const active = filterActive || isLtxTagPage;
        const btns = document.querySelectorAll('a.button[href*="vft=6"]');
        btns.forEach(function (btn) {
          if (active) {
            if (!btn.classList.contains('is-selected')) {
              btn.dataset.jhsLtxSelected = '1';
              btn.classList.add('is-selected');
            }
          } else if (btn.dataset.jhsLtxSelected === '1') {
            btn.classList.remove('is-selected');
            delete btn.dataset.jhsLtxSelected;
          }
        });
      }

      function buildRailCardsHtml(items) {
        let cardsHtml = '';
        (items || []).slice(0, 16).forEach(function (m) {
          cardsHtml +=
            '<a class="jhs-ltx-rail-card" href="/v/' + escapeAttr(m.id) + '" title="' + escapeAttr(m.title) + '" data-code="' + escapeAttr(m.code) + '" data-video-id="' + escapeAttr(m.id) + '">' +
              '<div class="rail-cover">' +
                '<img loading="lazy" referrerpolicy="no-referrer" src="' + escapeAttr(m.cover) + '" alt="' + escapeAttr(m.code) + '">' +
                '<span class="tag jhs-ltx-tag" style="position:absolute;bottom:6px;left:6px;margin:0;">✦ LTX</span>' +
              '</div>' +
              '<div class="rail-info">' +
                '<div class="rail-code">' + escapeHtml(m.code) + '</div>' +
                '<div class="rail-title">' + escapeHtml(m.title) + '</div>' +
              '</div>' +
            '</a>';
        });
        return cardsHtml;
      }

      function refreshHomeRailDom(idxData, resetScroll) {
        if (!ctx.enabled) return;
        const section = document.getElementById('jhs-ltx-rail');
        if (!section) return;
        const data = idxData || LtxIndexManager.readIndex();
        if (!data) return;
        const cntEl = section.querySelector('.jhs-ltx-rail-count');
        const totalCount = (data.ids && typeof data.ids.size === 'number') ? data.ids.size : ((data.recent && data.recent.length) || 0);
        if (cntEl && totalCount > 0) {
          cntEl.textContent = '(' + totalCount + ' 部)';
        }
        if (data.recent && data.recent.length) {
          const container = section.querySelector('.jhs-ltx-rail-container');
          if (container) {
            const sig = data.recent.slice(0, 16).map(function (m) { return m.id; }).join(',');
            if (container.getAttribute('data-rail-sig') !== sig) {
              if (typeof ctx.dfPopup !== 'undefined' && ctx.dfPopup && ctx.dfPopup.item && container.contains(ctx.dfPopup.item)) {
                try { dfPopupHide(); } catch (e) {}
              }
              container.innerHTML = buildRailCardsHtml(data.recent);
              container.setAttribute('data-rail-sig', sig);
              try { if (typeof ctx.FavCardBadgeManager !== 'undefined') ctx.FavCardBadgeManager.applyToContainer(container); } catch (e) {}
              try { if (typeof ctx.ListCardNewTabManager !== 'undefined') ctx.ListCardNewTabManager.applyToContainer(container); } catch (e) {}
            }
            if (resetScroll) container.scrollLeft = 0;
          }
        }
      }

      // 渲染首页专属横向滑轨推荐频道 (置于每周推荐下方，支持展开与收起)
      async function renderHomeRail() {
        if (!ctx.enabled || !isLtxPluginEnabled() || !isLtxRailEnabled()) return;
        if (location.pathname !== '/' && location.pathname !== '') return;
        if (document.getElementById('jhs-ltx-rail')) return;

        // 核心定位：必须放置在每周推荐 (#recommend-container) 之后；若无推荐容器，则放在主列表之前
        const recCont = document.getElementById('recommend-container');
        const mainList = Array.from(document.querySelectorAll('.movie-list')).find(function (l) {
          return l.id !== 'recommend-container' && !l.closest('#emby-favorites-panel') && !l.closest('#emby-top250-panel');
        });

        if (!recCont && !mainList) return;

        let idx = LtxIndexManager.readIndex();
        let recent = (idx && idx.recent) ? idx.recent : [];
        if (!recent || !recent.length) {
          try {
            const synced = await LtxIndexManager.ensureFresh(true);
            if (!ctx.enabled || !isLtxPluginEnabled() || !isLtxRailEnabled()) return;
            if (synced && synced.recent && synced.recent.length) {
              idx = synced;
              recent = synced.recent;
            }
          } catch (e) {}
        }

        if (!ctx.enabled || !isLtxPluginEnabled() || !isLtxRailEnabled()) return;
        if (!recent || !recent.length) return;
        if (document.getElementById('jhs-ltx-rail')) return;

        // 读取用户保存的折叠/展开状态（默认展开）
        const storedCollapsed = localStorage.getItem('jhs_ltx_rail_collapsed');
        const isCollapsed = (storedCollapsed === '1');

        const section = document.createElement('div');
        section.id = 'jhs-ltx-rail';
        section.className = 'jhs-ltx-rail-section' + (isCollapsed ? ' collapsed' : '');

        const cardsHtml = buildRailCardsHtml(recent);
        const initSig = recent.slice(0, 16).map(function (m) { return m.id; }).join(',');

        const totalCount = (idx && idx.ids) ? idx.ids.size : (recent.length || 0);
        const countDisplay = totalCount > 0 ? ('(' + totalCount + ' 部)') : '';

        section.innerHTML =
          '<div class="jhs-ltx-rail-header">' +
            '<div class="jhs-ltx-rail-left">' +
              '<span class="material-symbols-outlined rail-icon">auto_awesome</span>' +
              '<span class="jhs-ltx-rail-title">LTX 破解精选</span>' +
              '<span class="jhs-ltx-rail-count">' + escapeHtml(countDisplay) + '</span>' +
              '<a class="jhs-ltx-ext-btn" href="https://ltxlib.dpdns.org/" target="_blank" rel="noopener noreferrer" title="访问外部LTX资源库（第三方收集站点，数据更全）">' +
                '<span class="material-symbols-outlined ext-icon">open_in_new</span> 外部LTX资源库' +
              '</a>' +
            '</div>' +
            '<div class="jhs-ltx-rail-actions">' +
              '<button type="button" class="jhs-ltx-refresh-btn" title="强制重新拉取最新 LTX 破解名单" aria-label="刷新 LTX 破解名单">' +
                '<span class="material-symbols-outlined">refresh</span>' +
              '</button>' +
              '<button type="button" class="jhs-ltx-arrow-btn" data-dir="-1" title="向左滚动" aria-label="向左滚动">' +
                '<span class="material-symbols-outlined">chevron_left</span>' +
              '</button>' +
              '<button type="button" class="jhs-ltx-arrow-btn" data-dir="1" title="向右滚动" aria-label="向右滚动">' +
                '<span class="material-symbols-outlined">chevron_right</span>' +
              '</button>' +
              '<a class="jhs-ltx-rail-more" href="/tags?c7=390">本站LTX专区 ➔</a>' +
              '<button type="button" class="jhs-ltx-toggle-btn">' +
                '<span class="material-symbols-outlined jhs-ltx-toggle-icon">' + (isCollapsed ? 'expand_more' : 'unfold_less') + '</span>' +
                '<span class="jhs-ltx-toggle-txt">' + (isCollapsed ? '展开专区' : '收起专区') + '</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div class="jhs-ltx-rail-container" data-rail-sig="' + escapeAttr(initSig) + '">' + cardsHtml + '</div>';

        // 绑定手动强制刷新按钮事件
        const refreshBtn = section.querySelector('.jhs-ltx-refresh-btn');
        if (refreshBtn) {
          const notifyLtx = function (msg) {
            if (typeof showToast === 'function') showToast(msg);
            else if (typeof toast === 'function') toast(msg);
          };
          refreshBtn.addEventListener('click', async function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (refreshBtn.classList.contains('is-syncing')) return;
            refreshBtn.classList.add('is-syncing');
            notifyLtx('正在重新拉取 LTX 破解名单…');
            try {
              const res = await LtxIndexManager.sync(true);
              const syncErr = (typeof LtxIndexManager.getLastError === 'function') ? LtxIndexManager.getLastError() : null;
              if (syncErr && syncErr.code === 'NEED_AUTH') {
                notifyLtx('请先登录 JAVDB 账号或开启 VIP 破解后再刷新 LTX 名单');
              } else if (syncErr && syncErr.code === 'RATE_LIMIT') {
                notifyLtx('触发站点限流或验证，已暂停刷新 LTX 名单，请稍后再试');
              } else if (syncErr && res && res.ids && res.ids.size > 0) {
                refreshHomeRailDom(res, true);
                applyToAllItems();
                notifyLtx('LTX 部分分页拉取异常，已保留原有索引（共 ' + res.ids.size + ' 部）');
              } else if (!syncErr && res && res.ids && res.ids.size > 0) {
                refreshHomeRailDom(res, true);
                applyToAllItems();
                notifyLtx('✦ LTX 破解名单已刷新（共收录 ' + res.ids.size + ' 部）');
              } else {
                notifyLtx('未能获取到最新 LTX 名单，请稍后重试');
              }
            } catch (err) {
              notifyLtx('刷新 LTX 名单失败，请稍后重试');
            } finally {
              refreshBtn.classList.remove('is-syncing');
            }
          });
        }

        // 绑定左右滚动箭头事件
        section.querySelectorAll('.jhs-ltx-arrow-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const c = section.querySelector('.jhs-ltx-rail-container');
            if (!c) return;
            const dir = parseInt(btn.dataset.dir, 10) || 1;
            const step = Math.max(300, Math.round((c.clientWidth || 700) * 0.7));
            if (typeof c.scrollBy === 'function') c.scrollBy({ left: dir * step, behavior: 'smooth' });
            else c.scrollLeft += dir * step;
          });
        });

        // 关联全局悬停封面大图与悬停预览视频（事件委托在滑轨容器上，刷新卡片无需重绑）
        const railContainer = section.querySelector('.jhs-ltx-rail-container');
        try { if (railContainer && typeof ctx.FavCardBadgeManager !== 'undefined') ctx.FavCardBadgeManager.applyToContainer(railContainer); } catch (e) {}
        try { if (railContainer && typeof ctx.ListCardNewTabManager !== 'undefined') ctx.ListCardNewTabManager.applyToContainer(railContainer); } catch (e) {}
        if (railContainer && !railContainer.dataset.dfHoverBound) {
          railContainer.dataset.dfHoverBound = '1';
          railContainer.addEventListener('mousemove', function (e) {
            if (!ctx.enabled) return;
            const cover = e.target && e.target.closest ? e.target.closest('.rail-cover') : null;
            const card = cover ? cover.closest('.jhs-ltx-rail-card') : null;
            if (card && railContainer.contains(card)) {
              if (typeof dfHoverStart === 'function') dfHoverStart(card, e.clientX, e.clientY);
            } else if (typeof ctx.dfPopup !== 'undefined' && ctx.dfPopup && ctx.dfPopup.item && railContainer.contains(ctx.dfPopup.item)) {
              if (typeof dfPopupHide === 'function') dfPopupHide();
            }
          });
          railContainer.addEventListener('mouseleave', function () {
            if (typeof ctx.dfPopup !== 'undefined' && ctx.dfPopup && ctx.dfPopup.item && railContainer.contains(ctx.dfPopup.item)) {
              if (typeof dfPopupHide === 'function') dfPopupHide();
            }
          });
        }

        // 绑定展开/收起按钮事件
        const toggleBtn = section.querySelector('.jhs-ltx-toggle-btn');
        if (toggleBtn) {
          toggleBtn.addEventListener('click', function () {
            const nowCollapsed = section.classList.contains('collapsed');
            const nextCollapsed = !nowCollapsed;
            section.classList.toggle('collapsed', nextCollapsed);
            localStorage.setItem('jhs_ltx_rail_collapsed', nextCollapsed ? '1' : '0');
            const txt = section.querySelector('.jhs-ltx-toggle-txt');
            const ico = section.querySelector('.jhs-ltx-toggle-icon');
            if (txt) txt.textContent = nextCollapsed ? '展开专区' : '收起专区';
            if (ico) ico.textContent = nextCollapsed ? 'expand_more' : 'unfold_less';
          });
        }

        // 插入 DOM：严格插入在每周推荐 (#recommend-container) 之后；若无推荐容器，则在 mainList 之前
        if (recCont && recCont.parentNode) {
          if (recCont.nextSibling) {
            recCont.parentNode.insertBefore(section, recCont.nextSibling);
          } else {
            recCont.parentNode.appendChild(section);
          }
        } else if (mainList && mainList.parentNode) {
          mainList.parentNode.insertBefore(section, mainList);
        }

        // 液态玻璃拟态增强（与每周推荐控制条享受同款毛玻璃折射与高光边缘）
        if (typeof LiquidGlass !== 'undefined' && document.documentElement.classList.contains('emby-style-liquid')) {
          try {
            const hdr = section.querySelector('.jhs-ltx-rail-header');
            if (hdr) LiquidGlass.ensureApplied(hdr);
            const extBtn = section.querySelector('.jhs-ltx-ext-btn');
            if (extBtn) LiquidGlass.ensureApplied(extBtn);
            const moreBtn = section.querySelector('.jhs-ltx-rail-more');
            if (moreBtn) LiquidGlass.ensureApplied(moreBtn);
          } catch (e) {}
        }
      }

      function resetFilter() {
        const wasActive = filterActive;
        filterActive = false;
        const lists = document.querySelectorAll('.movie-list.jhs-ltx-only');
        lists.forEach(function (l) {
          l.classList.remove('jhs-ltx-only');
          if (typeof WaterfallEngine !== 'undefined' && l.classList.contains('emby-masonry')) {
            try { WaterfallEngine.register(l); } catch (e) {}
          }
        });
        if (ctx.enabled) updateNativeFilterButton();
        if ((wasActive || lists.length) && typeof WaterfallEngine !== 'undefined' && typeof WaterfallEngine.refresh === 'function') {
          WaterfallEngine.refresh();
        }
      }

      // 递归提取节点文本，跳过脚本自身注入的 LTX 徽章与可选按钮区，确保 enhanceDetailPage 幂等不自触发
      function getTextWithoutLtxBadge(el, skipButtons) {
        if (!el) return '';
        let out = '';
        const walk = function (node) {
          if (!node) return;
          if (node.nodeType === 3) { out += node.nodeValue || ''; return; }
          if (node.nodeType !== 1) return;
          if (node.classList && node.classList.contains('jhs-ltx-magnet-badge')) return;
          if (skipButtons && node.classList && node.classList.contains('buttons')) return;
          for (let i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i]);
        };
        walk(el);
        return out;
      }

      // 详情页增强（类别高亮 + 磁力流出标）：
      // 1. 若详情页自身已含官方 c7=390 标签，先零请求顺路并入本地索引；
      // 2. 类别高亮以官方标签或本地索引为依据；
      // 3. 磁力行标注：明确含独立 LTX 词元（如 DVRT-082 LTX / _LTX / [LTX]）直标，
      //    仅通用「破解/流出」字样仍须经官方标签或本地索引确认（防止 #171 误标）。
      function enhanceDetailPage() {
        if (!ctx.enabled || !isLtxPluginEnabled() || !isDetailPage()) return;
        const mSlug = (location.pathname || '').match(/\/v\/([^\/?#]+)/);
        const slug = mSlug ? mSlug[1] : '';
        const fbEl = document.querySelector('.video-detail .panel-block.first-block .value');
        const h2Strong = document.querySelector('h2.title strong');
        const rawCode = (fbEl ? fbEl.textContent : '') || (h2Strong ? h2Strong.textContent : '');
        const code = rawCode.trim().replace(/\s+/g, '');

        const pageHasLtxTag = LtxIndexManager.harvestDetailDoc(document, slug, code);
        const isIndexOrTagLtx = pageHasLtxTag || LtxIndexManager.isLtx(slug, code);

        // 类别标签 Cyber Violet 高亮（仅匹配官方 c7=390 / vft=6 链接或精确 LTX 词元，跳过用户已排除类别）
        document.querySelectorAll('.em-cat, .panel-block a, .badge').forEach(function (el) {
          const isDeletedCat = !!(el.closest && el.closest('.is-del-cat'));
          const isLtxCat = isIndexOrTagLtx && !isDeletedCat && (
            LtxIndexManager.isLtxCategoryItem({ text: el.textContent || '', href: el.getAttribute ? (el.getAttribute('href') || '') : '' }) ||
            (el.matches && el.matches('a[href*="c7=390"], a[href*="vft=6"]'))
          );
          if (isLtxCat) {
            if (!el.classList.contains('jhs-ltx-cat')) el.classList.add('jhs-ltx-cat');
          } else if (el.classList.contains('jhs-ltx-cat')) {
            el.classList.remove('jhs-ltx-cat');
          }
        });

        // 磁力行增强
        document.querySelectorAll('#magnets-content .item, .magnet-links .item, .magnet-item').forEach(function (row) {
          const nameEl = row.querySelector('.name, .magnet-name, a[href^="magnet:"]');
          const magnetWrap = row.querySelector('.magnet-name') || nameEl || row;
          const nameText = getTextWithoutLtxBadge(nameEl, false);
          const magnetWrapText = getTextWithoutLtxBadge(magnetWrap, false);
          const rowText = getTextWithoutLtxBadge(row, true);
          const hasExplicitLtx = LtxIndexManager.isExplicitLtxText(nameText) || LtxIndexManager.isExplicitLtxText(magnetWrapText);
          const isLtxMagnet = hasExplicitLtx || (isIndexOrTagLtx && /流出|無碼流出|无码流出|破解/i.test(rowText));
          if (isLtxMagnet) {
            if (!row.classList.contains('jhs-ltx-magnet')) row.classList.add('jhs-ltx-magnet');
            if (nameEl && !nameEl.querySelector('.jhs-ltx-magnet-badge')) {
              const badge = document.createElement('span');
              badge.className = 'jhs-ltx-magnet-badge';
              badge.textContent = 'LTX 破解';
              nameEl.insertBefore(badge, nameEl.firstChild);
            }
          } else {
            if (row.classList.contains('jhs-ltx-magnet')) row.classList.remove('jhs-ltx-magnet');
            row.querySelectorAll('.jhs-ltx-magnet-badge').forEach(function (b) { b.remove(); });
          }
        });
      }

      // 全局点击监听与导航拦截：仅皮肤开启且开启 LTX 专区与页内筛选插件时拦截 vft=6
      function initClickGuards() {
        if (boundClickGuard) return;
        boundClickGuard = true;

        document.addEventListener('click', function (e) {
          if (!ctx.enabled || !isLtxPluginEnabled() || !isPluginEnabled('ltxInPageFilter')) return;
          if (!e || !e.target || typeof e.target.closest !== 'function') return;
          // 匹配任意包含 vft=6 的链接（如原生的「LTX破解」按钮）
          const link = e.target.closest('a[href*="vft=6"]');
          if (!link) return;

          // 拦截原生 302 访问，转为在当前页面切换 LTX 筛选突出显示
          e.preventDefault();
          e.stopPropagation();

          if (e.shiftKey) {
            // Shift + 点击：快速直达完整专区页面
            if (typeof recordPlansRedirectIntent === 'function') recordPlansRedirectIntent('ltx');
            location.href = '/tags?c7=390';
            return;
          }

          if (typeof clearPlansRedirectIntent === 'function') clearPlansRedirectIntent();
          toggleFilter(link);
        }, true);
      }

      function teardown() {
        filterActive = false;
        const rail = document.getElementById('jhs-ltx-rail');
        if (rail) rail.remove();
        document.querySelectorAll('.jhs-ltx-tag, .jhs-ltx-magnet-badge').forEach(function (el) { el.remove(); });
        document.querySelectorAll('[data-jhs-ltx-created="1"]').forEach(function (el) {
          if (el.children.length === 0) el.remove();
          else delete el.dataset.jhsLtxCreated;
        });
        document.querySelectorAll('.jhs-ltx-hit, .jhs-ltx-only, .jhs-ltx-cat, .jhs-ltx-magnet').forEach(function (el) {
          el.classList.remove('jhs-ltx-hit', 'jhs-ltx-only', 'jhs-ltx-cat', 'jhs-ltx-magnet');
        });
        document.querySelectorAll('a.button[href*="vft=6"][data-jhs-ltx-selected="1"]').forEach(function (btn) {
          btn.classList.remove('is-selected');
          delete btn.dataset.jhsLtxSelected;
        });
      }

      return {
        applyToItem: applyToItem,
        applyToAllItems: applyToAllItems,
        toggleFilter: toggleFilter,
        resetFilter: resetFilter,
        renderHomeRail: renderHomeRail,
        refreshHomeRailDom: refreshHomeRailDom,
        enhanceDetailPage: enhanceDetailPage,
        initClickGuards: initClickGuards,
        updateNativeFilterButton: updateNativeFilterButton,
        teardown: teardown
      };
    })();
  }

  function createTop250ViewManager(ctx) {
    const {
      scoreMemCache,
      memCacheSetCapped,
      log,
      secretGet,
      secretSet,
      secretRemove,
      escapeHtml,
      escapeAttr,
      formatCssBgUrl,
      isJavdbVipUser,
      getActorName,
      normActorName,
      resolveLibraryTargetLocale,
      buildLibraryCanonicalIndex,
      matchTagSelectionWithCanon,
      matchEntitySelectionWithCanon,
      getMovieScore,
      isPluginEnabled,
      isReferrerRankingPath,
      extractVideoCodePrefix,
      masonryAspect,
      detectDetailUiLocale,
      parseJavdbRatingText,
      ratingHasScore,
      ratingHasCount,
      WaterfallEngine,
      SET_KEYS,
      ReviewListInfiniteManager,
      gmHttp,
      markCredPurged,
      ensureDynamicFocusGrid,
      attachCard3D,
      buildActorNameSlugMap,
      showToast,
      switchTab
    } = ctx;
    return (function () {
      const API_BASE = 'https://jdforrepam.com/api';
      const APP_AUTH_KEY = 'jhs_appAuthorization';
      const DB_NAME = 'javdb_top250_cache';
      const DB_VERSION = 1;
      const STORE_NAME = 'cache_items';

      const state = {
        mode: 'playback',     // 默认免登录热播榜秒开呈现
        // TOP250 参数
        handleType: 'all',    // 'all' | 'video_type' | 'year'
        typeValue: '',        // '' | '0' | '1' | '2' | '3' | '2025'
        hasCnsub: '',         // '' | '1' | '0'
        page: 1,              // 1..5
        // Playback 参数
        period: 'daily',      // 'daily' | 'weekly' | 'monthly'
        filterBy: 'high_score'
      };

      let cachedMovies = [];
      let cachedBoardAwardName = 'JavDB 影片TOP250';
      let isFetching = false;
      let top250LoadSeq = 0;
      let top250ReloadPending = false; // 加载进行中又收到新的切换请求时置位，当前加载结束后按最新状态重新加载
      let top250FilterState = {
        keyword: '',
        scoreMax: 5.0,
        awards: [],
        actors: [],
        makers: [],
        series: [],
        directors: [],
        tags: [],
        codePrefixes: [],
        years: [],
        coactMode: false,
        tagStrictMode: false,
        awardStrictMode: false,
        onlyFavEntities: false,
        pinFavEntities: true,
        showActorAvatars: false,
        actorAvatarSize: 'small',
        hideMaleActors: true
      };

      function applyTop250RandomBg(panel) {
        if (!panel) return;
        const on = localStorage.getItem(SET_KEYS.randomBg);
        let bgEl = panel.querySelector('.efav-bg');
        if (!bgEl) {
          bgEl = document.createElement('div');
          bgEl.className = 'efav-bg';
          panel.insertBefore(bgEl, panel.firstChild);
        }
        if (on === '0') {
          bgEl.style.backgroundImage = 'none';
          return;
        }
        const list = cachedMovies || [];
        if (list.length) {
          const m = list[Math.floor(Math.random() * list.length)];
          const src = updateImgServer(m.coverLarge || m.coverThumb || m.cover_url || m.thumb_url || '');
          const bgCss = src ? formatCssBgUrl(src) : '';
          if (bgCss) bgEl.style.backgroundImage = 'url("' + bgCss + '")';
        }
      }
      let isSyncingAll = false;
      let currentContainer = null;
      const memCache = new Map();

      // IndexedDB 存储支持（连接复用，避免高频打开句柄）
      let dbConnection = null;
      let dbOpenPromise = null;
      function openDB() {
        if (dbConnection) return Promise.resolve(dbConnection);
        if (dbOpenPromise) return dbOpenPromise;
        dbOpenPromise = new Promise(function (resolve, reject) {
          if (typeof indexedDB === 'undefined') { dbOpenPromise = null; reject(new Error('IndexedDB unsupported')); return; }
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = function (e) {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            }
          };
          req.onsuccess = function (e) {
            dbConnection = e.target.result;
            dbConnection.onversionchange = function () { dbConnection.close(); dbConnection = null; dbOpenPromise = null; };
            resolve(dbConnection);
          };
          req.onerror = function (e) { dbOpenPromise = null; reject(e.target.error); };
          req.onblocked = function () { dbOpenPromise = null; reject(new Error('IndexedDB open blocked')); };
        });
        return dbOpenPromise;
      }

      let top250PruneScheduled = false;
      function getCachePrefixTtl(key) {
        if (!key || typeof key !== 'string') return 0;
        if (key.indexOf('playback_') === 0) return 3600000;
        if (key.indexOf('top_web_') === 0 || key.indexOf('top_api_') === 0 || key.indexOf('top_all_') === 0) return 86400000;
        if (key.indexOf('movie_score_') === 0) return 7 * 86400000;
        if (key.indexOf('t250_detail_') === 0) return 30 * 86400000;
        return 0;
      }

      function deleteCached(key) {
        if (!key) return Promise.resolve(false);
        memCache.delete(key);
        return openDB().then(function (db) {
          return new Promise(function (resolve) {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).delete(key);
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
            tx.onabort = function () { resolve(false); };
          });
        }).catch(function () { return false; });
      }

      async function pruneExpiredCache() {
        try {
          const db = await openDB();
          const now = Date.now();
          return await new Promise(function (resolve) {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            let removed = 0;
            const req = store.openCursor();
            req.onsuccess = function (ev) {
              const cursor = ev.target.result;
              if (!cursor) return;
              const row = cursor.value;
              const k = row && row.key;
              const ttl = getCachePrefixTtl(k);
              if (ttl > 0 && (!row.data || !row.time || (now - row.time >= ttl))) {
                memCache.delete(k);
                try { cursor.delete(); removed++; } catch (e) {}
              }
              cursor.continue();
            };
            tx.oncomplete = function () { resolve(removed); };
            tx.onerror = function () { resolve(0); };
            tx.onabort = function () { resolve(0); };
          });
        } catch (e) {
          return 0;
        }
      }

      function schedulePruneExpiredCache() {
        if (top250PruneScheduled) return;
        top250PruneScheduled = true;
        const run = function () { pruneExpiredCache().catch(function () {}); };
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(run, { timeout: 6000 });
        } else {
          setTimeout(run, 4000);
        }
      }

      async function getCached(key, ttlMs) {
        schedulePruneExpiredCache();
        if (memCache.has(key)) {
          const item = memCache.get(key);
          if (Date.now() - item.time < ttlMs) return item.data;
          memCache.delete(key);
        }
        try {
          const db = await openDB();
          return new Promise(function (resolve) {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(key);
            req.onsuccess = function () {
              const res = req.result;
              if (res && res.data && (Date.now() - res.time < ttlMs)) {
                if (typeof memCacheSetCapped === 'function') memCacheSetCapped(memCache, key, { time: res.time, data: res.data }, 300);
                else memCache.set(key, { time: res.time, data: res.data });
                resolve(res.data);
              } else {
                if (res) deleteCached(key);
                resolve(null);
              }
            };
            req.onerror = function () { resolve(null); };
            tx.onabort = function () { resolve(null); };
          });
        } catch (e) {
          return null;
        }
      }

      async function setCachedMany(entries) {
        const now = Date.now();
        (entries || []).forEach(function (entry) {
          if (entry && entry.key) {
            if (typeof memCacheSetCapped === 'function') memCacheSetCapped(memCache, entry.key, { time: now, data: entry.data }, 300);
            else memCache.set(entry.key, { time: now, data: entry.data });
          }
        });
        try {
          const db = await openDB();
          return new Promise(function (resolve) {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            (entries || []).forEach(function (entry) {
              if (entry && entry.key) store.put({ key: entry.key, data: entry.data, time: now });
            });
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
            tx.onabort = function () { resolve(false); };
          });
        } catch (e) {
          return false;
        }
      }
      async function setCached(key, data) { return setCachedMany([{ key: key, data: data }]); }

      function updateImgServer(str) {
        if (!str || typeof str !== 'string') return '';
        if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.resolveImg === 'function') {
          return ctx.FAV.resolveImg(str);
        }
        let s = str.trim();
        if (!s) return '';
        if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:/i.test(s)) return '';
        // 1. 移动端 API 缩略图路径 small_covers 在 c0.jdbstatic.com 会触发 403，必须映射为 thumbs
        s = s.replace(/\/small_covers\//g, '/thumbs/');
        // 2. 历史/加密前缀 /rhe951l4q 统一剥离或替换至可用图床域名
        s = s.replace(/(?:https?:)?\/\/[^/]+\/rhe951l4q(?=\/|$)/ig, 'https://c0.jdbstatic.com');
        s = s.replace(/^\/?rhe951l4q(?=\/|$)/i, '');
        // 3. 修复误带 javdb 网站镜像域名的相对图片路径
        s = s.replace(/^(?:https?:)?\/\/(?:www\.)?javdb\d*\.(?:com|me|life|party|today|vip)\/(covers|thumbs|avatars|samples)/i, 'https://c0.jdbstatic.com/$1');
        if (/^(?:https?:)?\/\//i.test(s)) {
          return /^\/\//.test(s) ? ('https:' + s) : s;
        }
        return 'https://c0.jdbstatic.com' + (s.charAt(0) === '/' ? '' : '/') + s;
      }

      function getAuthToken() {
        return secretGet(APP_AUTH_KEY);
      }

      function getSignature() {
        return (typeof ReviewListInfiniteManager !== 'undefined' && ReviewListInfiniteManager.getSignature)
          ? ReviewListInfiniteManager.getSignature() : '';
      }

      // 严格判定移动端 HTTP 错误是否属于明确的 JWT 鉴权失败（与 TOP250 共享）
      // 仅在携带 Token 时，HTTP 401 或明确含 JWT 错误 JSON 的 HTTP 403 才返回 JWTVerificationError；
      // Cloudflare/WAF HTML 403、HTTP 500 或无 Token 时的鉴权失败绝不误判或清除本地 Token。
      function classifyMobileJwtError(httpErr, hasToken) {
        if (!hasToken) return null;
        const status = Number(httpErr && httpErr.status) || 0;
        let errJson = null;
        if (httpErr && typeof httpErr.responseText === 'string' && httpErr.responseText) {
          try { errJson = JSON.parse(httpErr.responseText); } catch (e) {}
        }
        if (status === 401) {
          return { success: 0, action: 'JWTVerificationError', message: (errJson && errJson.message) || '移动端 Token 已失效 (HTTP 401)' };
        }
        if (status === 403 && errJson && (errJson.action === 'JWTVerificationError' || /token|jwt|auth|expired|unauthorized/i.test(String(errJson.message || '')))) {
          return { success: 0, action: 'JWTVerificationError', message: errJson.message || '移动端 Token 已失效 (HTTP 403)' };
        }
        return null;
      }

      // 解析官方网页榜单 HTML 中的作品列表（供 /rankings/top 与 /rankings/playback 复用）
      function parseOfficialRankingDoc(doc, offset, awardName) {
        let items = Array.from(doc.querySelectorAll('.movie-list .item'));
        if (!items.length) items = Array.from(doc.querySelectorAll('.item'));
        return items.map(function (item, i) {
          const link = item.querySelector('a[href^="/v/"]');
          if (!link) return null;
          const match = (link.getAttribute('href') || '').match(/\/v\/([^/?#]+)/);
          if (!match) return null;
          const titleEl = item.querySelector('.video-title, .title');
          const titleText = (titleEl ? titleEl.textContent : link.textContent || '').replace(/\s+/g, ' ').trim();
          const code = (item.querySelector('.video-title strong, strong') || {}).textContent || (titleText.match(/\b[A-Z0-9]+-\d+\b/i) || [''])[0];
          const title = titleText.replace(code, '').trim();
          const img = item.querySelector('.cover img, img');
          const cover = img ? (img.getAttribute('data-src') || img.getAttribute('src') || '') : '';
          const rankText = (item.querySelector('.top250-rank-badge, .rank, .tag.is-dark') || {}).textContent || '';
          const rankMatch = rankText.match(/\d+/);
          const scoreText = (item.querySelector('.score .value, .score') || {}).textContent || '';
          const parsedScore = parseJavdbRatingText(scoreText);
          const date = ((item.querySelector('.meta, .time') || {}).textContent || '').trim();
          const hasCnsub = /中字|字幕|ch(?:inese)?\s*sub|cnsub/i.test(item.textContent || '');
          const rank = rankMatch ? parseInt(rankMatch[0], 10) : (offset || 0) + i + 1;
          return {
            id: match[1], code: String(code).trim(), number: String(code).trim(),
            title: title || titleText, origin_title: title || titleText,
            detailHref: '/v/' + match[1], coverThumb: cover, coverLarge: cover,
            thumb_url: cover, cover_url: cover, date: date, release_date: date,
            score: parsedScore.hasScore ? parsedScore.score : 0,
            has_cnsub: hasCnsub, magnets_count: 0,
            _topRank: rank,
            awards: awardName ? [{ name: awardName, rank: rank }] : []
          };
        }).filter(Boolean);
      }

      // 使用当前 JAVDB 网页 VIP 会话读取官方 /rankings/playback?p=...
      async function fetchOfficialPlayback(period) {
        const p = period || 'daily';
        const url = location.origin + '/rankings/playback?p=' + encodeURIComponent(p);
        const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) throw new Error('JAVDB 官方热播榜请求失败 (' + response.status + ')');
        if (response.url) {
          const finalUrl = new URL(response.url, location.origin);
          if (!/\/rankings\/playback\b/i.test(finalUrl.pathname)) {
            throw new Error('当前网页会话无权访问官方热播榜（可能未登录或非 VIP，已重定向至 ' + finalUrl.pathname + '）');
          }
        }
        const html = await response.text();
        if (/window\.location\.href\s*=\s*['"]\/(?:login|plans)/i.test(html)) {
          throw new Error('JAVDB 未返回热播榜数据：当前网页会话未登录、Cookie 已失效或非 VIP 账号');
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const movies = parseOfficialRankingDoc(doc, 0, '');
        if (!movies.length) {
          throw new Error('当前网页会话无权访问官方热播榜（非 VIP 账号请使用移动端 Token 解锁）');
        }
        return movies;
      }

      // 移动端 API 热播榜单路径（支持无 Token 试探及携带 Bearer Token 访问）
      async function fetchPlaybackViaMobileApi(period, token) {
        const p = period || 'daily';
        const url = API_BASE + '/v1/rankings/playback?period=' + encodeURIComponent(p) + '&filter_by=high_score';
        const sig = getSignature();
        // 第一性原理修复：仅传单一 jdSignature，杜绝重复与伪造 UA 触发 HTTP 400
        const headers = { 'jdSignature': sig };
        if (token) headers['authorization'] = 'Bearer ' + token;

        let text;
        try {
          text = await gmHttp.get(url, headers);
        } catch (httpErr) {
          const jwtErr = classifyMobileJwtError(httpErr, !!token);
          if (jwtErr) {
            const jErr = new Error(jwtErr.message);
            jErr.action = 'JWTVerificationError';
            throw jErr;
          }
          const status = Number(httpErr && httpErr.status) || 0;
          let ej = null;
          if (httpErr && typeof httpErr.responseText === 'string' && httpErr.responseText) {
            try { ej = JSON.parse(httpErr.responseText); } catch (e) {}
          }
          if (!token && status === 401) {
            const aErr = new Error((ej && ej.message) || '请登录帐号');
            aErr.action = 'PlaybackAuthRequired';
            throw aErr;
          }
          if (!token && status === 403 && ej && (ej.action === 'JWTVerificationError' || /请登录|請先登入|請登入|login|token|jwt|auth|vip|unauthorized/i.test(String(ej.message || '')))) {
            const aErr = new Error(ej.message || '请登录帐号');
            aErr.action = 'PlaybackAuthRequired';
            throw aErr;
          }
          throw httpErr;
        }

        const res = JSON.parse(text);
        if (res.data && Array.isArray(res.data.movies)) {
          return res.data.movies;
        }
        if (Array.isArray(res)) {
          return res;
        }
        if (token && res.action === 'JWTVerificationError') {
          const jErr = new Error(res.message || '移动端 Token 已失效');
          jErr.action = 'JWTVerificationError';
          throw jErr;
        }
        const msg = (res && res.message) ? String(res.message) : '获取热播榜失败';
        if (!token && /请登录|請先登入|請登入|login|unauth|jwt|token|vip/i.test(msg)) {
          const aErr = new Error(msg);
          aErr.action = 'PlaybackAuthRequired';
          throw aErr;
        }
        if (res && res.success === 0 && /请登录|請先登入|請登入|login|vip/i.test(msg)) {
          const aErr = new Error(msg);
          aErr.action = 'PlaybackAuthRequired';
          throw aErr;
        }
        throw new Error(msg);
      }

      // 1. 获取热播榜单（优先尝试同源网页 VIP 会话 /rankings/playback，失败则走移动端接口并按需携带 Bearer Token）
      async function fetchPlayback(period, bypassCache) {
        const p = period || 'daily';
        const token = getAuthToken();
        const webKey = 'playback_web_' + p;
        const apiKey = 'playback_api_' + p;
        const legacyKey = 'playback_' + p;
        if (!bypassCache) {
          const cachedWeb = await getCached(webKey, 3600000); // 1小时缓存
          if (cachedWeb && cachedWeb.length) return cachedWeb;
          const cachedApi = await getCached(apiKey, 3600000);
          if (cachedApi && cachedApi.length) return cachedApi;
          const cachedLegacy = await getCached(legacyKey, 3600000);
          if (cachedLegacy && cachedLegacy.length) return cachedLegacy;
        }

        try {
          const webMovies = await fetchOfficialPlayback(p);
          if (webMovies && webMovies.length) {
            await setCached(webKey, webMovies);
            return webMovies;
          }
        } catch (webErr) {
          // 网页会话未登录或非 VIP（例如 302 至 /plans）时，回退至移动端热播接口
        }

        const apiMovies = await fetchPlaybackViaMobileApi(p, token);
        if (apiMovies && apiMovies.length) {
          await setCached(apiKey, apiMovies);
        }
        return apiMovies;
      }

      // 2. 获取 TOP250 榜单（优先使用 JAVDB 网页会话直读 /rankings/top，失败且有 Token 时降级移动端 API；支持按通道锁定分页）
      async function fetchTop(handleType, typeValue, page, bypassCache, preferredChannel, awardName) {
        const token = getAuthToken();
        const webKey = 'top_web_' + handleType + '_' + typeValue + '_p' + page;
        const apiKey = 'top_api_' + handleType + '_' + typeValue + '_p' + page;

        if (preferredChannel === 'web') {
          if (!bypassCache) {
            const cachedWeb = await getCached(webKey, 86400000);
            if (cachedWeb && cachedWeb.length) return { success: 1, data: { movies: cachedWeb }, fromCache: true, channel: 'web' };
          }
          try {
            const movies = await fetchOfficialTop(handleType, typeValue, page, awardName);
            if (movies && movies.length) await setCached(webKey, movies);
            return { success: 1, data: { movies: movies }, fromJavdbSession: true, channel: 'web' };
          } catch (webErr) {
            if (webErr && webErr.action === 'OfficialSessionError') {
              return { success: 0, action: 'OfficialSessionError', message: webErr.message };
            }
            throw webErr;
          }
        }

        if (preferredChannel === 'api') {
          if (!bypassCache) {
            const cachedApi = await getCached(apiKey, 86400000);
            if (cachedApi && cachedApi.length) return { success: 1, data: { movies: cachedApi }, fromCache: true, channel: 'api' };
          }
          if (!token) {
            return { success: 0, action: 'OfficialSessionError', message: '移动端 Token 未配置或已失效，请配置移动端 Token 后重试' };
          }
          return await fetchTopViaMobileApi(handleType, typeValue, page, apiKey, token, null);
        }

        if (!bypassCache) {
          const cachedWeb = await getCached(webKey, 86400000);
          if (cachedWeb && cachedWeb.length) return { success: 1, data: { movies: cachedWeb }, fromCache: true, channel: 'web' };
          const cachedApi = await getCached(apiKey, 86400000);
          if (cachedApi && cachedApi.length) return { success: 1, data: { movies: cachedApi }, fromCache: true, channel: 'api' };
        }

        // 第一步：优先尝试当前 JAVDB 网页登录会话直读官方榜单，无需移动端 Token
        try {
          const movies = await fetchOfficialTop(handleType, typeValue, page, awardName);
          if (movies && movies.length) await setCached(webKey, movies);
          return { success: 1, data: { movies: movies }, fromJavdbSession: true, channel: 'web' };
        } catch (webErr) {
          // 第二步：网页端不可用时，若本地已配置移动端 Token 则平滑回退至移动端 API
          if (!token) {
            if (webErr && webErr.action === 'OfficialSessionError') {
              return { success: 0, action: 'OfficialSessionError', message: webErr.message };
            }
            throw webErr;
          }
          return await fetchTopViaMobileApi(handleType, typeValue, page, apiKey, token, webErr);
        }
      }

      // 移动端 API 路径：严禁反向回退网页通道（避免同一榜单混页导致缺漏与排名错位）
      async function fetchTopViaMobileApi(handleType, typeValue, page, cacheKey, token, webSessionError) {
        const url = API_BASE + '/v1/movies/top?start_rank=1&type=' + encodeURIComponent(handleType) +
                    '&type_value=' + encodeURIComponent(typeValue) +
                    '&ignore_watched=false&page=' + page + '&limit=50';
        const sig = getSignature();
        const headers = { 'jdSignature': sig };
        if (token) headers['authorization'] = 'Bearer ' + token;

        let text;
        try {
          text = await gmHttp.get(url, headers);
        } catch (httpErr) {
          const jwtErr = classifyMobileJwtError(httpErr, !!token);
          if (jwtErr) return jwtErr;
          throw httpErr;
        }
        const res = JSON.parse(text);
        if (res.success === 1 && res.data && Array.isArray(res.data.movies)) {
          await setCached(cacheKey, res.data.movies);
          return Object.assign({}, res, { channel: 'api' });
        }
        if (res.action === 'JWTVerificationError') {
          return res;
        }
        const msg = (res && res.message) || (webSessionError && webSessionError.message) || '获取TOP250数据失败';
        return {
          success: 0,
          action: (webSessionError && webSessionError.action) || 'OfficialSessionError',
          message: msg
        };
      }

      // 使用当前 JAVDB 网页登录会话读取官方 /rankings/top（按 page=1..8 原生分页，每页约 40 条）
      async function fetchOfficialTop(handleType, typeValue, page, awardName) {
        const pageNo = Math.max(1, parseInt(page, 10) || 1);
        const params = [];
        if (pageNo > 1) params.push('page=' + pageNo);
        if (handleType === 'video_type' && typeValue) params.push('t=' + encodeURIComponent(typeValue));
        else if (handleType === 'year' && typeValue) params.push('t=' + encodeURIComponent('y' + typeValue));
        const qs = params.length ? '?' + params.join('&') : '';
        const url = location.origin + '/rankings/top' + qs;
        const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) throw new Error('JAVDB 官方 TOP250 请求失败 (' + response.status + ')');
        if (response.url) {
          let finalPath = '';
          try {
            finalPath = new URL(response.url, location.origin).pathname;
          } catch (e) {}
          if (finalPath && !/\/rankings\/top\b/i.test(finalPath)) {
            const rErr = new Error('当前网页会话无权访问官方 TOP250 榜单（已重定向至 ' + finalPath + '，请登录或配置移动端 Token）');
            rErr.action = 'OfficialSessionError';
            throw rErr;
          }
        }
        const html = await response.text();
        // 未登录时 /rankings/top 返回 HTTP 200 及一段 JS 跳转语句 window.location.href='/login' 或 '/plans'
        if (/window\.location\.href\s*=\s*['"]\/(?:login|plans)/i.test(html)) {
          const sErr = new Error('JAVDB 未返回榜单数据：当前网页会话未登录或 Cookie 已失效（可使用移动端凭据或登录网页后再试）');
          sErr.action = 'OfficialSessionError';
          throw sErr;
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const perPage = 40;
        const offset = (pageNo - 1) * perPage;
        const resolvedAward = awardName || getCurrentBoardAwardName({ handleType: handleType, typeValue: typeValue });
        const movies = parseOfficialRankingDoc(doc, offset, resolvedAward);
        if (!movies.length) {
          if (pageNo > 1) return []; // 后续分页为空表示已到底
          const anyItem = doc.querySelector('.item');
          if (anyItem) {
            const eErr = new Error('已读取 JAVDB 榜单页面，但当前筛选条件下没有影片（可尝试切换类型或年份）');
            eErr.action = 'OfficialSessionError';
            throw eErr;
          }
          const pErr = new Error('当前网页会话无权访问官方 TOP250 榜单（非 VIP 账号请使用移动端凭据解锁）');
          pErr.action = 'OfficialSessionError';
          throw pErr;
        }
        return movies;
      }

      // 异步评分加载与持久化系统（复用顶层共享 scoreMemCache）
      let scoreQueueRunning = false;
      const scoreQueue = [];

      function queueScoreFetch(movieId) {
        if (!movieId || scoreMemCache.has(movieId) || Date.now() < topSyncCooldown) return;
        if (!scoreQueue.includes(movieId)) scoreQueue.push(movieId);
        processScoreQueue();
      }

      async function processScoreQueue() {
        if (scoreQueueRunning) return;
        scoreQueueRunning = true;

        try {
          // 串行单线程温和拉取评分，杜绝并发轰炸；与 TOP250 后台离线同步共享限流冷却
          while (scoreQueue.length > 0) {
            const id = scoreQueue.shift();
            try {
              const cached = await getCached('movie_score_' + id, 7 * 86400000);
              if (cached && typeof cached.score !== 'undefined') {
                memCacheSetCapped(scoreMemCache, id, cached, 500);
                applyScoreToDom(id, cached.score);
                continue;
              }
              if (Date.now() < topSyncCooldown) {
                log('processScoreQueue 处于限流冷却期，已暂停评分补抓');
                scoreQueue.length = 0;
                break;
              }

              const url = API_BASE + '/v4/movies/' + encodeURIComponent(id);
              // 第一性原理清洗：仅传单一合法签名与可选 Token，杜绝 host 与伪造 UA 触发 HTTP 400
              const headers = { 'jdSignature': getSignature() };
              const tok = getAuthToken();
              if (tok) headers['authorization'] = 'Bearer ' + tok;

              const text = await gmHttp.get(url, headers);
              const res = JSON.parse(text);
              if (res && res.data && res.data.movie) {
                const score = res.data.movie.score != null ? parseFloat(res.data.movie.score) : 0;
                const watched = res.data.movie.watched_count || 0;
                const info = { score: score, watchedCount: watched };
                memCacheSetCapped(scoreMemCache, id, info, 500);
                await setCached('movie_score_' + id, info);
                applyScoreToDom(id, score);
              }
            } catch (e) {
              const msg = (e && e.message) ? e.message : String(e);
              const st = Number(e && e.status) || 0;
              // 遇到 429/403 触发 5 分钟共享限流冷却，清空队列并中止
              if (st === 429 || st === 403 || /429|403|Challenge|Rate limit/i.test(msg)) {
                topSyncCooldown = Date.now() + 5 * 60 * 1000;
                log('processScoreQueue 遇限流风控熔断（已进入 5 分钟冷却）: ' + msg);
                scoreQueue.length = 0;
                break;
              }
            }
            await new Promise(function (r) { setTimeout(r, 800 + Math.floor(Math.random() * 400)); });
          }
        } finally {
          scoreQueueRunning = false;
        }
      }

      function applyScoreToDom(id, score) {
        const scoreVal = score > 0 ? score.toFixed(1) : '0.0';
        const starsHtml = renderStars(scoreVal);
        const el = document.getElementById('score_' + id);
        if (el) {
          el.innerHTML = '<span class="value"><span class="score-stars">' + starsHtml + '</span> &nbsp;' + scoreVal + '分</span>';
        }
        const nEl = document.getElementById('n_score_' + id);
        if (nEl) {
          nEl.innerHTML = '<span class="value"><span class="score-stars">' + starsHtml + '</span> &nbsp;' + scoreVal + '分</span>';
        }
      }

      // 更新 TOP250 单个卡片为完整信息卡片（直接复用 FAVUI.buildCard，保证与收藏夹 100% 同步，零重复代码）
      function updateTopCardInDom(m) {
        const listEl = currentContainer ? currentContainer.querySelector('#t250-movie-list') : null;
        if (!listEl) return;
        const escAttrSel = function (v) {
          const s = String(v == null ? '' : v);
          return (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
            ? CSS.escape(s)
            : s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        };
        const itemEl = (m.id != null && m.id !== '' ? listEl.querySelector('[data-movie-id="' + escAttrSel(m.id) + '"]') : null) ||
          listEl.querySelector('[data-code="' + escAttrSel(m.code || m.number) + '"]');
        if (!itemEl) return;

        if (typeof ctx.FAVUI !== 'undefined' && typeof ctx.FAVUI.buildCard === 'function') {
          const newCard = ctx.FAVUI.buildCard(m);
          // 根治瀑布流首部卡片闪烁：保留外层 .item 的几何定位与尺寸，仅平滑替换内部 .box 节点，
          // 彻底杜绝无 transform 瞬态落于 (0, 0) 触发重绘闪现的问题
          if (itemEl.style.width) newCard.style.width = itemEl.style.width;
          if (itemEl.style.transform) newCard.style.transform = itemEl.style.transform;
          const oldBox = itemEl.querySelector('.box');
          const newBox = newCard.querySelector('.box');
          if (oldBox && newBox) {
            oldBox.replaceWith(newBox);
          } else {
            itemEl.replaceWith(newCard);
          }
        }
      }

      function normCode(c) {
        return String(c || '').trim().toUpperCase().replace(/[\s\-_]+/g, '');
      }

      function getCurrentBoardAwardName(st) {
        if (!st) return 'JavDB 影片TOP250';
        if (st.handleType === 'year' && st.typeValue) {
          return 'JavDB ' + st.typeValue + '年度TOP250';
        }
        if (st.handleType === 'video_type') {
          if (st.typeValue === '1') return 'JavDB 無碼影片TOP250';
          if (st.typeValue === '2') return 'JavDB 歐美影片TOP250';
          if (st.typeValue === '3') return 'JavDB FC2影片TOP250';
          return 'JavDB 有碼影片TOP250';
        }
        return 'JavDB 影片TOP250';
      }

      function mergeMovieAwards(existingAwards, curAward) {
        const map = new Map();
        function addAw(aw) {
          if (!aw || !aw.name) return;
          let k = String(aw.name).trim();
          // 自动清洗历史残留的粗糙纯 "TOP250" 标，标准化归一到官方 "JavDB 影片TOP250"
          if (/^top\s*250$/i.test(k)) k = 'JavDB 影片TOP250';
          const r = (typeof aw.rank === 'number' && aw.rank > 0) ? aw.rank : null;
          if (!map.has(k)) {
            map.set(k, { name: k, rank: r });
          } else if (r && (!map.get(k).rank || r < map.get(k).rank)) {
            map.get(k).rank = r;
          }
        }
        if (Array.isArray(existingAwards)) existingAwards.forEach(addAw);
        if (curAward) addAw(curAward);
        return Array.from(map.values());
      }

      // TOP250 独立缓存层：读取所有已缓存的详情记录 (t250_detail_*)，实现与用户真实收藏夹严格物理隔离
      async function getAllCachedDetails() {
        try {
          const db = await openDB();
          return new Promise(function (resolve) {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = function () {
              const res = req.result || [];
              const detailMap = new Map();
              const now = Date.now();
              const TTL = 30 * 86400000; // 30天有效持久化
              res.forEach(function (item) {
                if (item && item.key && item.key.startsWith('t250_detail_') && item.data) {
                  if (now - item.time < TTL) {
                    const k = item.key.replace('t250_detail_', '');
                    detailMap.set(k, item.data);
                    detailMap.set(k.toUpperCase(), item.data);
                    const nc = normCode(k);
                    if (nc) detailMap.set(nc, item.data);
                  }
                }
              });
              resolve(detailMap);
            };
            req.onerror = function () { resolve(new Map()); };
          });
        } catch (e) {
          return new Map();
        }
      }

      const TOP250_USER_ASSET_KEYS = [
        'listIds', 'reviewStatus', 'reviewSyncedAt', 'userScore', 'reviewId',
        'customMeta', 'notes', 'customCover', 'views', 'listSyncedAt', 'addedAt'
      ];
      function stripUserAssetFields(rec) {
        if (!rec || typeof rec !== 'object') return rec;
        const clean = Object.assign({}, rec);
        for (let i = 0; i < TOP250_USER_ASSET_KEYS.length; i++) {
          delete clean[TOP250_USER_ASSET_KEYS[i]];
        }
        return clean;
      }

      // 将单部作品详情存入 TOP250 独立缓存（多索引存储：番号大写、规范化番号、ID，单事务批量写入；严禁混入收藏库用户资产字段）
      async function cacheMovieDetail(rec, id) {
        if (!rec) return;
        const code = (rec.code || rec.number || '').trim();
        if (!code && !id) return;
        const cleanRec = stripUserAssetFields(rec);
        const upperCode = code.toUpperCase();
        const normC = normCode(code);
        const entries = [];
        if (upperCode) entries.push({ key: 't250_detail_' + upperCode, data: cleanRec });
        if (normC) entries.push({ key: 't250_detail_' + normC, data: cleanRec });
        if (id) {
          entries.push({ key: 't250_detail_' + id, data: cleanRec });
          entries.push({ key: 't250_detail_' + String(id).toLowerCase(), data: cleanRec });
        }
        await setCachedMany(entries);
      }

      // 后台温和全量同步引擎：串行平滑补齐数据存入收藏夹数据库并广播
      let topSyncRunning = false;
      let topSyncAbort = false;
      let topSyncGeneration = 0;
      let topSyncCooldown = 0;

      function abortSync() {
        topSyncAbort = true;
        topSyncGeneration++;
        topSyncRunning = false;
      }

      async function syncTop250Details(pendingQueue, reusedCount, cachedMovies, existingMap, boardAwardName, expectedSeq) {
        if (!pendingQueue || !pendingQueue.length) return;
        if ((expectedSeq != null && expectedSeq !== top250LoadSeq) || (typeof state !== 'undefined' && state.mode !== 'top')) return;
        if (topSyncRunning) {
          abortSync();
          await new Promise(function (r) { setTimeout(r, 50); });
        }
        if ((expectedSeq != null && expectedSeq !== top250LoadSeq) || (typeof state !== 'undefined' && state.mode !== 'top')) return;
        if (Date.now() < topSyncCooldown) {
          log('TOP250 后台同步处于限流冷却中，暂缓执行以保护 IP');
          return;
        }
        const frozenAwardName = boardAwardName || getCurrentBoardAwardName(state);
        topSyncRunning = true;
        topSyncAbort = false;
        const myGen = ++topSyncGeneration;

        // 自适应安全并发引擎：
        // 1. 读取用户全局并发配置 (默认 3，安全上限保护在 4，可在工具栏滑块按节点体质自由调节)
        // 2. 采用微批平滑呼吸间隔 (350ms ~ 550ms)，吞吐量维持在 4~5 请求/秒，既绝不触发 Cloudflare WAF 突发封锁，又大幅缩短耗时至 30~45 秒
        // 3. 严格风控熔断机制：一旦遇到 HTTP 429、403 或 Cloudflare 挑战，所有并发 worker 瞬间集体刹车，严防封禁 IP！
        // 4. 离开 TOP250 视图或切换年份即刻中止未跑完的后台拉取
        const userConc = Math.max(1, Math.min(4, parseInt(localStorage.getItem('javdbEmbyConcurrency') || '3', 10) || 3));
        let syncedCount = 0;
        let circuitBroken = false;
        let cursor = 0;
        const totalPending = pendingQueue.length;
        const isRunStale = function () {
          return topSyncAbort || topSyncGeneration !== myGen || circuitBroken ||
            (expectedSeq != null && expectedSeq !== top250LoadSeq) ||
            (typeof state !== 'undefined' && state.mode !== 'top');
        };

        async function worker() {
          while (cursor < totalPending) {
            if (isRunStale()) break;
            const item = pendingQueue[cursor++];
            if (!item) break;

            try {
              const url = API_BASE + '/v4/movies/' + encodeURIComponent(item.id);
              // 第一性原理清洗：仅传单一合法签名与可选 Token，彻底杜绝违规 host 触发假风控
              const headers = { 'jdSignature': getSignature() };
              const tok = getAuthToken();
              if (tok) headers['authorization'] = 'Bearer ' + tok;

              const text = await gmHttp.get(url, headers);
              if (isRunStale()) break;
              const res = JSON.parse(text);
              if (res && res.data && res.data.movie) {
                const mov = res.data.movie;
                const code = mov.number || item.number || '';
                const upperCode = code.toUpperCase();
                const normC = normCode(code);
                const existingRec = existingMap.get(upperCode) || (normC ? existingMap.get(normC) : null) || {};

                const score = (mov.score != null && mov.score !== '') ? parseFloat(mov.score) : 0;
                const watched = mov.watched_count != null ? mov.watched_count : 0;
                const sInfo = { score: score, watchedCount: watched };
                memCacheSetCapped(scoreMemCache, item.id, sInfo, 500);

                const curAward = { name: frozenAwardName, rank: item._topRank };
                const officialActors = (mov.actors || []).map(function (a) {
                  return {
                    name: a.name || '',
                    href: '/actors/' + (a.id || ''),
                    avatar: updateImgServer(a.avatar_url || '')
                  };
                });
                const officialCats = (mov.tags || []).map(function (t) { return { text: t.name, href: '/tags/' + t.id }; });
                const officialTitle = mov.origin_title || mov.title || item.title || existingRec.title || '';
                const officialDate = mov.release_date || item.release_date || existingRec.date || '';
                const officialDuration = mov.duration ? (mov.duration + ' 分鐘') : (existingRec.duration || '');
                const officialThumb = updateImgServer(mov.thumb_url || item.thumb_url || existingRec.coverThumb || '');
                const officialLarge = updateImgServer(mov.cover_url || item.cover_url || existingRec.coverLarge || '');
                const officialMaker = mov.maker_name ? { text: mov.maker_name, href: '/makers/' + (mov.maker_id || '') } : (existingRec.maker || null);
                const officialSeries = mov.series_name ? { text: mov.series_name, href: '/series/' + (mov.series_id || '') } : (existingRec.series || null);
                const officialDirector = mov.director_name ? { text: mov.director_name, href: '/directors/' + (mov.director_id || '') } : (existingRec.director || null);
                const rawReviewCnt = mov.reviews_count != null
                  ? mov.reviews_count
                  : (mov.score_count != null ? mov.score_count : mov.rating_count);
                const parsedReviewCnt = Number(rawReviewCnt);
                const hasRealScore = !isNaN(score) && score > 0;
                const hasRealCount = !isNaN(parsedReviewCnt) && parsedReviewCnt > 0;
                const officialRating = hasRealScore
                  ? {
                    score: score,
                    count: hasRealCount ? Math.floor(parsedReviewCnt) : 0,
                    hasScore: true,
                    hasCount: hasRealCount,
                    text: score.toFixed(1) + '分' + (hasRealCount ? '，由' + Math.floor(parsedReviewCnt) + '人評價' : '')
                  }
                  : null;
                const detailSyncedAt = Date.now();
                const mergedCacheAwards = mergeMovieAwards(existingRec.awards || (item.itemRef && item.itemRef.awards), curAward);

                // TOP250 独立缓存仅保存官方元数据与榜单排名，严禁混入收藏库用户资产字段
                const cacheRecord = stripUserAssetFields({
                  code: code,
                  title: officialTitle,
                  date: officialDate,
                  duration: officialDuration,
                  coverThumb: officialThumb,
                  coverLarge: officialLarge,
                  detailHref: '/v/' + item.id,
                  rating: officialRating || (ratingHasScore(existingRec.rating) ? existingRec.rating : null),
                  actors: officialActors,
                  maker: officialMaker,
                  series: officialSeries,
                  director: officialDirector,
                  categories: officialCats,
                  awards: mergedCacheAwards,
                  has_cnsub: !!mov.has_cnsub,
                  magnets_count: mov.magnets_count || 0,
                  detailComplete: true,
                  detailError: null,
                  detailSyncedAt: detailSyncedAt
                });

                // 写回收藏库前经 FAV.mutateMovie 串行重读最新库记录：仅当该作品当前仍属于真实收藏时合入非空官方元数据，保留并发用户资产
                let mergedDisplayRecord = cacheRecord;
                const buildMergedFav = function (liveBase) {
                  const favMergedAwards = mergeMovieAwards(liveBase.awards, curAward);
                  let nextRating = liveBase.rating || null;
                  if (ratingHasScore(officialRating)) {
                    if (!ratingHasCount(officialRating) && ratingHasCount(liveBase.rating)) {
                      const keepCnt = Math.floor(liveBase.rating.count);
                      nextRating = {
                        score: officialRating.score,
                        count: keepCnt,
                        hasScore: true,
                        hasCount: true,
                        text: officialRating.score.toFixed(1) + '分，由' + keepCnt + '人評價'
                      };
                    } else {
                      nextRating = officialRating;
                    }
                  }
                  return Object.assign({}, liveBase, {
                    code: liveBase.code || code,
                    title: officialTitle || liveBase.title || '',
                    date: officialDate || liveBase.date || '',
                    duration: officialDuration || liveBase.duration || '',
                    coverThumb: officialThumb || liveBase.coverThumb || '',
                    coverLarge: officialLarge || liveBase.coverLarge || '',
                    detailHref: '/v/' + item.id,
                    rating: nextRating,
                    actors: officialActors.length ? officialActors : (liveBase.actors || []),
                    maker: officialMaker || liveBase.maker || null,
                    series: officialSeries || liveBase.series || null,
                    director: officialDirector || liveBase.director || null,
                    categories: officialCats.length ? officialCats : (liveBase.categories || []),
                    awards: favMergedAwards,
                    has_cnsub: !!mov.has_cnsub,
                    magnets_count: mov.magnets_count || 0,
                    detailComplete: true,
                    detailError: null,
                    detailSyncedAt: detailSyncedAt
                  });
                };
                const stripFavRecord = function (rec) {
                  const stripFn = (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.stripHost === 'function') ? ctx.FAV.stripHost : function (u) { return u; };
                  return Object.assign({}, rec, {
                    coverThumb: rec.coverThumb ? stripFn(rec.coverThumb) : '',
                    coverLarge: rec.coverLarge ? stripFn(rec.coverLarge) : '',
                    actors: (rec.actors || []).map(function (act) {
                      return Object.assign({}, act, { avatar: act.avatar ? stripFn(act.avatar) : '' });
                    })
                  });
                };
                if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.mutateMovie === 'function' && code) {
                  if (isRunStale()) break;
                  try {
                    const mRes = await ctx.FAV.mutateMovie(code, function (liveBase) {
                      const isUserFav = !!(liveBase && (
                        (Array.isArray(liveBase.listIds) && liveBase.listIds.length > 0) ||
                        !!liveBase.reviewStatus
                      ));
                      if (!isUserFav) return null;
                      const mergedFav = buildMergedFav(liveBase);
                      mergedDisplayRecord = mergedFav;
                      return stripFavRecord(mergedFav);
                    }, { allowCreate: false, autoDeleteIfEmpty: false });
                    if (mRes && mRes.op === 'put' && mRes.movie) {
                      mergedDisplayRecord = Object.assign({}, mRes.movie, {
                        coverThumb: mergedDisplayRecord.coverThumb,
                        coverLarge: mergedDisplayRecord.coverLarge,
                        actors: mergedDisplayRecord.actors
                      });
                    }
                  } catch (e) {}
                } else if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.dbGetMovie === 'function' && code) {
                  let latestFav = null;
                  let hasLiveDb = true;
                  try {
                    latestFav = await ctx.FAV.dbGetMovie(code);
                    if (!latestFav && upperCode && upperCode !== code) latestFav = await ctx.FAV.dbGetMovie(upperCode);
                  } catch (e) {
                    hasLiveDb = false;
                  }
                  if (isRunStale()) break;
                  const liveBase = hasLiveDb ? latestFav : existingRec;
                  const isUserFav = !!(liveBase && (
                    (Array.isArray(liveBase.listIds) && liveBase.listIds.length > 0) ||
                    !!liveBase.reviewStatus
                  ));
                  if (isUserFav) {
                    mergedDisplayRecord = buildMergedFav(liveBase);
                    try {
                      if (typeof ctx.FAV.dbPutMovie === 'function') {
                        await ctx.FAV.dbPutMovie(stripFavRecord(mergedDisplayRecord));
                      }
                    } catch (e) {}
                  }
                }

                // 核心持久化：无论是否属于用户收藏，一律写入 javdb_top250_cache 独立缓存库（纯官方元数据）
                await cacheMovieDetail(cacheRecord, item.id);

                if (isRunStale()) break;
                if (isUserFav) {
                  existingMap.set(upperCode, mergedDisplayRecord);
                  if (normC) existingMap.set(normC, mergedDisplayRecord);
                } else if (hasLiveDb) {
                  existingMap.delete(upperCode);
                  if (normC) existingMap.delete(normC);
                }

                if (item.itemRef) {
                  if (!isUserFav && hasLiveDb) {
                    TOP250_USER_ASSET_KEYS.forEach(function (k) { delete item.itemRef[k]; });
                  }
                  const domDisplay = (isUserFav && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.getEffectiveMovie === 'function')
                    ? ctx.FAV.getEffectiveMovie(mergedDisplayRecord)
                    : mergedDisplayRecord;
                  Object.assign(item.itemRef, domDisplay);
                  item.itemRef._topRank = item._topRank;
                  updateTopCardInDom(item.itemRef);
                }
                syncedCount++;

                // 每完成 5 部在错落瀑布流模式下适当微调布局
                if (syncedCount % 5 === 0) {
                  const layout = localStorage.getItem(SET_KEYS.layout) || 'grid';
                  if (layout === 'masonry') {
                    const listEl = currentContainer ? currentContainer.querySelector('#t250-movie-list') : null;
                    if (listEl) {
                      try { WaterfallEngine.refresh(); } catch (e) {}
                    }
                  }
                }
              }
            } catch (err) {
              const errMsg = (err && err.message) ? err.message : String(err);
              const errStatus = Number(err && err.status) || 0;
              log('TOP250 单条详情同步异常(' + item.id + '): ' + errMsg);
              // 触及风控（429 / 403 / Cloudflare Challenge）立即熔断退出！
              if (errStatus === 429 || errStatus === 403 || /429|403|Challenge|Rate limit|Blocked|Cloudflare/i.test(errMsg)) {
                circuitBroken = true;
                topSyncAbort = true;
                topSyncCooldown = Date.now() + 5 * 60 * 1000; // 冷却 5 分钟
                showToast('⚠️ 检测到 JAVDB 访问频率限制 (HTTP 403/429)，已紧急停止后台同步，以保护您的 IP！');
                break;
              }
            }

            // 平滑人机呼吸间隔：350ms ~ 550ms，既不触发 Cloudflare WAF 突发封锁，又兼顾高速吞吐
            const waitMs = 350 + Math.floor(Math.random() * 200);
            await new Promise(function (r) { setTimeout(r, waitMs); });
          }
        }

        // 启动自适应并发池
        const workers = [];
        for (let w = 0; w < userConc; w++) {
          workers.push(worker());
        }
        await Promise.all(workers);

        if (topSyncGeneration === myGen) {
          topSyncRunning = false;
        }
        const isCurrentRun = !circuitBroken && !topSyncAbort && topSyncGeneration === myGen &&
          (expectedSeq == null || expectedSeq === top250LoadSeq) &&
          (typeof state === 'undefined' || state.mode === 'top');
        if (isCurrentRun && syncedCount > 0) {
          const totalCount = (Array.isArray(cachedMovies) && cachedMovies.length) ? cachedMovies.length : (reusedCount + totalPending);
          showToast('🏆 TOP250 数据同步完成！共 ' + totalCount + ' 部（复用 ' + reusedCount + ' 部，高速平滑补齐 ' + syncedCount + ' 部）');
        }
        if (isCurrentRun) {
          const layout = localStorage.getItem(SET_KEYS.layout) || 'grid';
          if (layout === 'masonry') {
            const listEl = currentContainer ? currentContainer.querySelector('#t250-movie-list') : null;
            if (listEl) {
              try {
                WaterfallEngine.register(listEl);
                WaterfallEngine.refresh();
              } catch (e) {}
            }
          }
        }
      }

      // 3. 全量获取 TOP250 榜单（网页登录态优先 /rankings/top?page=1..8，单次加载锁定同一通道防缺漏错位；切榜或卸载即提前中止）
      async function fetchFullTop(handleType, typeValue, onProgress, awardName, expectedSeq) {
        const isStale = function () {
          return !ctx.enabled || !currentContainer || (expectedSeq != null && expectedSeq !== top250LoadSeq);
        };
        async function runChannelPass(forcedChannel) {
          const all = [];
          const seen = new Set();
          let channel = forcedChannel || null;
          let maxPages = channel === 'api' ? 5 : 8;
          let page1FromCache = false;
          let lastErr = null;
          let failedPage = 0;

          for (let p = 1; p <= maxPages; p++) {
            if (isStale()) return { success: 0, aborted: true };
            if (onProgress) onProgress(p, maxPages);
            let res;
            try {
              res = await fetchTop(handleType, typeValue, p, false, channel, awardName);
            } catch (err) {
              if (isStale()) return { success: 0, aborted: true };
              if (p === 1 && all.length === 0) throw err;
              if (!forcedChannel && channel === 'web' && page1FromCache && p >= 2 && err && err.action === 'OfficialSessionError' && getAuthToken()) {
                return { restartOnApi: true };
              }
              lastErr = err;
              failedPage = p;
              break;
            }
            if (isStale()) return { success: 0, aborted: true };

            if (!res || res.success !== 1 || !res.data || !Array.isArray(res.data.movies)) {
              if (p === 1 && all.length === 0) {
                return res || {
                  success: 0,
                  action: 'OfficialSessionError',
                  message: '未能加载 TOP250。请先在当前域名登录 JAVDB 网页账号（与浏览器顶栏一致），刷新页面后再试；或在右上角填写移动端 Token。'
                };
              }
              if (res && res.action === 'JWTVerificationError') {
                secretRemove(APP_AUTH_KEY);
                updateAuthBadge();
              }
              if (!forcedChannel && channel === 'web' && page1FromCache && p >= 2 && res && res.action === 'OfficialSessionError' && getAuthToken()) {
                return { restartOnApi: true };
              }
              lastErr = res;
              failedPage = p;
              break;
            }

            if (!channel) {
              channel = res.channel || (res.fromJavdbSession ? 'web' : 'api');
              maxPages = channel === 'api' ? 5 : 8;
              if (p === 1 && res.fromCache) page1FromCache = true;
            }

            const pageMovies = res.data.movies;
            if (!pageMovies || pageMovies.length === 0) {
              break;
            }

            let added = 0;
            for (let i = 0; i < pageMovies.length; i++) {
              const m = pageMovies[i];
              const k = m && (m.id || m.number || m.code);
              if (!k || seen.has(k)) continue;
              seen.add(k);
              all.push(m);
              added++;
              if (all.length >= 250) break;
            }
            if (all.length >= 250) break;
            if (p >= 2 && added === 0) break;
            if (pageMovies.length < 15 && p >= 2) break;
            if (p < maxPages && !res.fromCache) {
              if (isStale()) return { success: 0, aborted: true };
              await new Promise(function (r) { setTimeout(r, 320 + Math.floor(Math.random() * 280)); });
            }
          }

          if (isStale()) return { success: 0, aborted: true };
          if (all.length > 0) {
            if (failedPage > 0) {
              const partialMsg = (lastErr && lastErr.message) ? String(lastErr.message) : '';
              return {
                success: 1,
                data: { movies: all },
                channel: channel,
                partial: true,
                failedPage: failedPage,
                partialMessage: partialMsg
              };
            }
            return { success: 1, data: { movies: all }, channel: channel };
          }
          if (lastErr && lastErr.action === 'JWTVerificationError') {
            return lastErr;
          }
          return lastErr || {
            success: 0,
            action: 'OfficialSessionError',
            message: '未能加载 TOP250。请先在当前域名登录 JAVDB 网页账号（与浏览器顶栏一致），刷新页面后再试；或在右上角填写移动端 Token。'
          };
        }

        let passRes = await runChannelPass(null);
        if (isStale()) return { success: 0, aborted: true };
        if (passRes && passRes.restartOnApi) {
          passRes = await runChannelPass('api');
        }
        return passRes;
      }

      // 3. 一键离线缓存全部 250 部影片（组合架构：后台自动入库）
      async function syncAllTop250(btnEl) {
        if (!ctx.enabled || !currentContainer || isSyncingAll) return;
        isSyncingAll = true;
        if (btnEl) {
          btnEl.classList.add('syncing');
          btnEl.textContent = '⏳ 正在缓存 0/8...';
        }

        try {
          const awardName = getCurrentBoardAwardName({ handleType: 'all', typeValue: '' });
          const seen = new Set();
          const addSeen = function (movies) {
            (movies || []).forEach(function (m) {
              const k = m && (m.id || m.number || m.code);
              if (k) seen.add(k);
            });
          };

          const res1 = await fetchTop('all', '', 1, true, null, awardName);
          if (!res1 || res1.success !== 1 || !res1.data || !Array.isArray(res1.data.movies)) {
            if (res1 && res1.action === 'JWTVerificationError') {
              secretRemove(APP_AUTH_KEY);
              updateAuthBadge();
            }
            throw new Error((res1 && res1.message) || '第 1 页缓存失败');
          }
          const channel = res1.channel || (res1.fromJavdbSession ? 'web' : 'api');
          const maxPages = channel === 'api' ? 5 : 8;
          addSeen(res1.data.movies);
          if (btnEl) btnEl.textContent = '⏳ 正在缓存 1/' + maxPages + '...';

          for (let p = 2; p <= maxPages && seen.size < 250; p++) {
            await new Promise(function (r) { setTimeout(r, 250); }); // 温和延迟，避免限流
            if (!ctx.enabled || !currentContainer) return;
            if (btnEl) btnEl.textContent = '⏳ 正在缓存 ' + p + '/' + maxPages + '...';
            const res = await fetchTop('all', '', p, true, channel, awardName);
            if (!res || res.success !== 1) {
              if (res && res.action === 'JWTVerificationError') {
                secretRemove(APP_AUTH_KEY);
                updateAuthBadge();
              }
              throw new Error((res && res.message) || ('第 ' + p + ' 页缓存失败'));
            }
            const movies = (res.data && Array.isArray(res.data.movies)) ? res.data.movies : [];
            if (!movies.length) break;
            const prevSize = seen.size;
            addSeen(movies);
            if (seen.size === prevSize) break;
          }
          if (!ctx.enabled || !currentContainer) return;
          if (btnEl) {
            btnEl.classList.remove('syncing');
            btnEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:14px;color:#34d399;">cloud_done</span> 250部已离线缓存';
          }
          updateCacheBadge();
          if (ctx.enabled && currentContainer && state.mode === 'top') loadData();
        } catch (err) {
          if (btnEl) {
            btnEl.classList.remove('syncing');
            btnEl.textContent = '❌ 缓存失败，点击重试';
          }
          log('TOP250 全量缓存失败: ' + err.message);
        } finally {
          isSyncingAll = false;
        }
      }

      async function checkFullTopCached() {
        const webSeen = new Set();
        for (let p = 1; p <= 8; p++) {
          const w = await getCached('top_web_all__p' + p, 86400000);
          if (!w || !w.length) break;
          w.forEach(function (m) {
            const k = m && (m.id || m.number || m.code);
            if (k) webSeen.add(k);
          });
          if (webSeen.size >= 250) return true;
        }

        const apiSeen = new Set();
        let apiPages = 0;
        for (let p = 1; p <= 5; p++) {
          const a = await getCached('top_api_all__p' + p, 86400000) || await getCached('top_all__p' + p, 86400000);
          if (!a || !a.length) break;
          apiPages++;
          a.forEach(function (m) {
            const k = m && (m.id || m.number || m.code);
            if (k) apiSeen.add(k);
          });
          if (apiSeen.size >= 250) return true;
        }
        return apiPages === 5;
      }

      async function loginAccount(username, password) {
        const url = API_BASE + '/v1/sessions';
        const sig = getSignature();
        const boundary = '--dio-boundary-2210433284';
        const headers = {
          'content-type': 'multipart/form-data; boundary=' + boundary,
          'jdSignature': sig
        };
        const body =
          '--' + boundary + '\r\nContent-Disposition: form-data; name="username"\r\n\r\n' + username + '\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="password"\r\n\r\n' + password + '\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="device_uuid"\r\n\r\n04b9534d-5118-53de-9f87-2ddded77111e\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="device_name"\r\n\r\niPhone\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="device_model"\r\n\r\niPhone\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="platform"\r\n\r\nios\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="system_version"\r\n\r\n17.4\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="app_version"\r\n\r\nofficial\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="app_version_number"\r\n\r\n1.9.29\r\n' +
          '--' + boundary + '\r\nContent-Disposition: form-data; name="app_channel"\r\n\r\nofficial\r\n' +
          '--' + boundary + '--\r\n';
        const text = await gmHttp.post(url, body, headers);
        const res = JSON.parse(text);
        if (res.success === 1 && res.data && res.data.token) {
          if (!secretSet(APP_AUTH_KEY, res.data.token)) {
            throw new Error('凭据保存失败，请检查脚本管理器存储权限');
          }
          return res.data.token;
        }
        throw new Error(res.message || '登录失败');
      }

      function showLoginModal(onSuccess) {
        let modal = document.getElementById('top250-login-modal');
        if (modal) {
          if (typeof modal._closeModal === 'function') modal._closeModal();
          else modal.remove();
        }

        modal = document.createElement('div');
        modal.id = 'top250-login-modal';
        modal.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
        modal.innerHTML =
          '<div style="background:#1e222d;border:1px solid rgba(255,255,255,.15);border-radius:14px;width:90%;max-width:420px;box-shadow:0 12px 36px rgba(0,0,0,.6);color:#e2e8f0;overflow:hidden;">' +
            '<div style="padding:16px 20px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;">' +
              '<div style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:#fff;">' +
                '<span class="material-symbols-outlined" style="color:#fed368;font-size:20px;">key</span> 验证 JAVDB 账号凭据' +
              '</div>' +
              '<button id="t250-login-close" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:20px;padding:4px;line-height:1;">✕</button>' +
            '</div>' +
            '<div style="padding:16px 20px;">' +
              '<div style="font-size:12px;color:#94a3b8;margin-bottom:14px;line-height:1.5;">TOP250 默认优先使用您当前浏览器的 JAVDB 网页登录态；也可在此配置移动端 Token 作为备选（普通免费 JAVDB 账号即可，无需 VIP）。</div>' +
              '<div style="display:flex;gap:10px;margin-bottom:14px;border-bottom:1px solid rgba(255,255,255,.08);padding-bottom:10px;">' +
                '<button type="button" id="tab-btn-pwd" style="background:none;border:none;color:#fed368;font-size:13px;font-weight:700;cursor:pointer;padding:4px 8px;border-bottom:2px solid #fed368;">账号密码登录</button>' +
                '<button type="button" id="tab-btn-token" style="background:none;border:none;color:#94a3b8;font-size:13px;cursor:pointer;padding:4px 8px;border-bottom:2px solid transparent;">直接粘贴 Token</button>' +
              '</div>' +
              '<div id="sec-login-pwd">' +
                '<div style="margin-bottom:12px;">' +
                  '<input type="text" id="t250-login-user" class="jhs-input-text" placeholder="用户名 / 注册邮箱" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other" style="width:100%;box-sizing:border-box;padding:9px 12px;background:#141720;border:1px solid rgba(255,255,255,.15);border-radius:8px;color:#fff;font-size:13px;">' +
                '</div>' +
                '<div style="margin-bottom:14px;">' +
                  '<input type="text" id="t250-login-pass" class="jhs-input-text" placeholder="密码" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other" style="width:100%;box-sizing:border-box;padding:9px 12px;background:#141720;border:1px solid rgba(255,255,255,.15);border-radius:8px;color:#fff;font-size:13px;-webkit-text-security:disc!important;text-security:disc!important;">' +
                '</div>' +
                '<button id="t250-login-submit" style="width:100%;padding:10px;background:#00a4dc;color:#fff;border:none;border-radius:8px;font-size:13.5px;font-weight:700;cursor:pointer;transition:background .2s;">立即登录获取凭证</button>' +
              '</div>' +
              '<div id="sec-login-token" style="display:none;">' +
                '<div style="margin-bottom:14px;">' +
                  '<textarea id="t250-token-input" class="jhs-input-text" placeholder="粘贴您的 JAVDB 移动端 Bearer Token..." autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other" style="width:100%;height:80px;box-sizing:border-box;padding:9px 12px;background:#141720;border:1px solid rgba(255,255,255,.15);border-radius:8px;color:#fff;font-size:12px;resize:none;"></textarea>' +
                '</div>' +
                '<button id="t250-token-save" style="width:100%;padding:10px;background:#22c55e;color:#fff;border:none;border-radius:8px;font-size:13.5px;font-weight:700;cursor:pointer;">保存 Token 并使用</button>' +
              '</div>' +
              '<div id="t250-login-err" style="color:#f87171;font-size:12px;margin-top:10px;display:none;"></div>' +
            '</div>' +
          '</div>';

        document.body.appendChild(modal);

        const onKeydown = function (e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeModal();
          }
        };
        const closeModal = function () {
          document.removeEventListener('keydown', onKeydown, true);
          ['t250-login-user', 't250-login-pass', 't250-token-input'].forEach(function (id) {
            const inp = modal.querySelector('#' + id);
            if (inp) {
              if (typeof markCredPurged === 'function') markCredPurged(inp);
              else inp.value = '';
            }
          });
          modal.remove();
        };
        modal._closeModal = closeModal;
        document.addEventListener('keydown', onKeydown, true);
        modal.querySelector('#t250-login-close').addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });

        const tabPwd = modal.querySelector('#tab-btn-pwd');
        const tabTok = modal.querySelector('#tab-btn-token');
        const secPwd = modal.querySelector('#sec-login-pwd');
        const secTok = modal.querySelector('#sec-login-token');
        const errEl = modal.querySelector('#t250-login-err');

        tabPwd.addEventListener('click', function () {
          tabPwd.style.color = '#fed368'; tabPwd.style.borderBottomColor = '#fed368'; tabPwd.style.fontWeight = '700';
          tabTok.style.color = '#94a3b8'; tabTok.style.borderBottomColor = 'transparent'; tabTok.style.fontWeight = '400';
          secPwd.style.display = ''; secTok.style.display = 'none'; errEl.style.display = 'none';
        });
        tabTok.addEventListener('click', function () {
          tabTok.style.color = '#fed368'; tabTok.style.borderBottomColor = '#fed368'; tabTok.style.fontWeight = '700';
          tabPwd.style.color = '#94a3b8'; tabPwd.style.borderBottomColor = 'transparent'; tabPwd.style.fontWeight = '400';
          secTok.style.display = ''; secPwd.style.display = 'none'; errEl.style.display = 'none';
        });

        const submitBtn = modal.querySelector('#t250-login-submit');
        const userIn = modal.querySelector('#t250-login-user');
        const passIn = modal.querySelector('#t250-login-pass');

        submitBtn.addEventListener('click', async function () {
          const u = userIn.value.trim();
          const p = passIn.value.trim();
          if (!u || !p) {
            errEl.textContent = '请输入用户名和密码';
            errEl.style.display = 'block';
            return;
          }
          submitBtn.disabled = true;
          submitBtn.textContent = '正在验证登录...';
          errEl.style.display = 'none';
          try {
            await loginAccount(u, p);
            closeModal();
            updateAuthBadge();
            if (typeof onSuccess === 'function') onSuccess();
          } catch (err) {
            errEl.textContent = err.message || '登录异常，请稍候重试';
            errEl.style.display = 'block';
            submitBtn.disabled = false;
            submitBtn.textContent = '立即登录获取凭证';
          }
        });

        const saveTokBtn = modal.querySelector('#t250-token-save');
        const tokInput = modal.querySelector('#t250-token-input');
        saveTokBtn.addEventListener('click', function () {
          const val = (tokInput.value || '').trim();
          if (!val) {
            errEl.textContent = '请输入有效 Token';
            errEl.style.display = 'block';
            return;
          }
          const cleanTok = val.replace(/^Bearer\s+/i, '');
          if (!secretSet(APP_AUTH_KEY, cleanTok)) {
            errEl.textContent = '凭据保存失败，请检查脚本管理器存储权限';
            errEl.style.display = 'block';
            return;
          }
          closeModal();
          updateAuthBadge();
          if (typeof onSuccess === 'function') onSuccess();
        });
      }

      function renderStars(score) {
        const s = Math.min(5, Math.max(0, Math.round(parseFloat(score) || 0)));
        let html = '';
        for (let i = 0; i < s; i++) html += '<i class="icon-star" style="color:#f59e0b;margin-right:1px;"></i>';
        for (let i = s; i < 5; i++) html += '<i class="icon-star gray" style="color:#64748b;margin-right:1px;"></i>';
        return html;
      }

      function getDynamicYears() {
        const curYear = new Date().getFullYear();
        const yrs = [];
        for (let y = curYear; y >= 2008; y--) yrs.push(y);
        return yrs;
      }

      function renderYearButtonsHtml() {
        const yrs = getDynamicYears();
        let html = '';
        yrs.forEach(function (y) {
          const active = (state.handleType === 'year' && state.typeValue === String(y)) ? 'active' : '';
          html += '<button type="button" class="top250-pill ' + active + '" data-year="' + y + '">' + y + '</button>';
        });
        return html;
      }

      // 全量加载 TOP250，无需分页

      function getAuthBadgeHtml() {
        const token = getAuthToken();
        if (token) {
          return '<span class="material-symbols-outlined" style="font-size:14px;color:#34d399;">verified_user</span> 移动端 Token 已存 <span style="font-size:10px;opacity:.7;">(点此管理)</span>';
        }
        return '<span class="material-symbols-outlined" style="font-size:14px;color:#38bdf8;">public</span> 使用 JAVDB 网页登录态 <span style="font-size:10px;opacity:.7;">(点此切换Token)</span>';
      }

      function updateAuthBadge() {
        if (!currentContainer) return;
        const b = currentContainer.querySelector('#t250-auth-badge');
        if (b) b.innerHTML = getAuthBadgeHtml();
      }

      async function updateCacheBadge() {
        if (!currentContainer) return;
        const badgeWrap = currentContainer.querySelector('#t250-cache-status');
        if (!badgeWrap) return;
        if (state.mode === 'top') {
          const isFull = await checkFullTopCached();
          if (isFull) {
            badgeWrap.innerHTML = '<span class="top250-cache-badge"><span class="material-symbols-outlined" style="font-size:13px;">offline_pin</span> 全量250已缓存</span>';
          } else {
            badgeWrap.innerHTML = '<button type="button" class="top250-sync-btn" id="t250-sync-btn"><span class="material-symbols-outlined" style="font-size:13px;">sync</span> 离线缓存全量250部</button>';
            const sBtn = badgeWrap.querySelector('#t250-sync-btn');
            if (sBtn) sBtn.addEventListener('click', function () { syncAllTop250(sBtn); });
          }
        } else {
          badgeWrap.innerHTML = '<span style="font-size:11px;color:#94a3b8;opacity:.8;">⚡ 热播数据按需实时呈现</span>';
        }
      }

      function prepareListForStatusHtml(listEl) {
        if (!listEl) return;
        try { WaterfallEngine.unregister(listEl); } catch (e) {}
        try { WaterfallEngine.clearInline(listEl.parentElement || listEl); } catch (e) {}
        listEl.classList.remove('emby-masonry', 'emby-dynamic-focus');
      }

      async function loadData() {
        if (!ctx.enabled || !currentContainer) return;
        // 代数屏障只阻止旧回包更新界面，不会自动中止旧的全量分页。当前 GM 调用的合并与
        // 取消语义不统一，不能把 AbortController 当成等价替换；异步取消与过期写入要分开评估。
        const mySeq = ++top250LoadSeq;
        if (isFetching) { top250ReloadPending = true; return; }
        isFetching = true;

        const snapMode = state.mode;
        const snapHandleType = state.handleType;
        const snapTypeValue = state.typeValue;
        const snapPeriod = state.period;
        const boardAwardName = getCurrentBoardAwardName({ handleType: snapHandleType, typeValue: snapTypeValue });

        const bannerEl = currentContainer ? currentContainer.querySelector('#t250-partial-banner') : null;
        if (bannerEl) {
          bannerEl.style.display = 'none';
          bannerEl.innerHTML = '';
        }
        const listEl = currentContainer ? currentContainer.querySelector('#t250-movie-list') : null;
        if (listEl) {
          prepareListForStatusHtml(listEl);
          listEl.innerHTML = '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:80px 0;color:#94a3b8;font-size:15px;"><span style="display:inline-block;animation:spin 1s linear infinite;font-size:24px;margin-bottom:8px;">⏳</span><br>正在加载榜单数据...</div>';
        }

        try {
          if (snapMode === 'playback') {
            const movies = await fetchPlayback(snapPeriod);
            if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;
            cachedMovies = movies || [];
            cachedBoardAwardName = '';
            renderMoviesList(cachedMovies);
          } else {
            const res = await fetchFullTop(snapHandleType, snapTypeValue, function (cur, total) {
              if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;
              if (listEl) {
                prepareListForStatusHtml(listEl);
                listEl.innerHTML = '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:80px 0;color:#94a3b8;font-size:15px;"><span style="display:inline-block;animation:spin 1s linear infinite;font-size:24px;margin-bottom:8px;">⏳</span><br>正在加载全量 TOP250 (' + cur + '/' + total + ')...</div>';
              }
            }, boardAwardName, mySeq);
            if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer || (res && res.aborted)) return;
            if (res.success === 1 && res.data && Array.isArray(res.data.movies)) {
              const freshMovies = res.data.movies;
              freshMovies.forEach(function (m, idx) { m._topRank = idx + 1; });

              // 数据库复用与后台温和同步逻辑
              let existingMap = new Map();
              try {
                if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.dbAllMovies === 'function') {
                  const allFavMovies = await ctx.FAV.dbAllMovies();
                  if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;
                  if (Array.isArray(allFavMovies)) {
                    allFavMovies.forEach(function (fm) {
                      if (fm && fm.code) {
                        const c = fm.code.trim().toUpperCase();
                        existingMap.set(c, fm);
                        existingMap.set(normCode(c), fm);
                      }
                      if (fm && fm.detailHref) existingMap.set(fm.detailHref.toLowerCase(), fm);
                    });
                  }
                }
              } catch (dbErr) {
                if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;
                log('读取收藏夹本地数据库失败: ' + dbErr.message);
              }

              const cachedDetailsMap = await getAllCachedDetails();
              if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;

              let reusedCount = 0;
              const pendingQueue = [];
              freshMovies.forEach(function (m, idx) {
                const code = (m.number || m.code || '').trim().toUpperCase();
                const normC = normCode(code);
                const href = m.id ? ('/v/' + m.id).toLowerCase() : '';
                const idKey = m.id ? String(m.id).toUpperCase() : '';
                const favRec = existingMap.get(code) || (normC ? existingMap.get(normC) : null) || (href ? existingMap.get(href) : null);
                const rawCacheRec = cachedDetailsMap.get(code) || (normC ? cachedDetailsMap.get(normC) : null) ||
                                    (idKey ? cachedDetailsMap.get(idKey) : null) || (m.id ? cachedDetailsMap.get(m.id) : null);
                const cacheRec = rawCacheRec ? stripUserAssetFields(rawCacheRec) : null;
                const existing = favRec || cacheRec;
                const displayRec = (favRec && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.getEffectiveMovie === 'function')
                  ? ctx.FAV.getEffectiveMovie(favRec)
                  : existing;
                const curAward = { name: boardAwardName, rank: idx + 1 };
                m._topRank = idx + 1;
                if (existing && existing.detailComplete) {
                  reusedCount++;
                  Object.assign(m, displayRec);
                  m._topRank = idx + 1;
                  m.awards = mergeMovieAwards(existing.awards, curAward);
                  existingMap.set(code, existing);
                  if (normC) existingMap.set(normC, existing);
                } else if (existing) {
                  Object.assign(m, displayRec);
                  m._topRank = idx + 1;
                  m.awards = mergeMovieAwards(existing.awards, curAward);
                  existingMap.set(code, existing);
                  if (normC) existingMap.set(normC, existing);
                  pendingQueue.push({ id: m.id, number: m.number || m.code, _topRank: idx + 1, itemRef: m });
                } else {
                  m.awards = [curAward];
                  pendingQueue.push({ id: m.id, number: m.number || m.code, _topRank: idx + 1, itemRef: m });
                }
                if (m.thumb_url) m.thumb_url = updateImgServer(m.thumb_url);
                if (m.cover_url) m.cover_url = updateImgServer(m.cover_url);
                if (m.coverThumb) m.coverThumb = updateImgServer(m.coverThumb);
                if (m.coverLarge) m.coverLarge = updateImgServer(m.coverLarge);
              });

              cachedMovies = freshMovies;
              cachedBoardAwardName = boardAwardName;
              renderMoviesList(cachedMovies);

              if (res.partial) {
                if (bannerEl) {
                  const reasonText = res.partialMessage ? ('（' + escapeHtml(String(res.partialMessage)) + '）') : '';
                  bannerEl.innerHTML =
                    '<span>⚠️ 榜单仅加载前 ' + freshMovies.length + ' 部（第 ' + (res.failedPage || '?') + ' 页中断' + reasonText + '），已暂缓后台详情同步以防触发限流。</span>' +
                    '<button type="button" id="t250-partial-retry-btn" style="background:rgba(245,158,11,.25);color:#fef3c7;border:1px solid rgba(245,158,11,.45);padding:5px 12px;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;">重新加载完整榜单</button>';
                  bannerEl.style.display = 'flex';
                  const prBtn = bannerEl.querySelector('#t250-partial-retry-btn');
                  if (prBtn) prBtn.addEventListener('click', function () { loadData(); });
                }
              } else if (pendingQueue.length > 0) {
                syncTop250Details(pendingQueue, reusedCount, cachedMovies, existingMap, boardAwardName, mySeq);
              } else if (reusedCount > 0) {
                showToast('🏆 TOP250 数据已就绪！共 ' + freshMovies.length + ' 部作品全部复用自本地数据库');
              }
            } else {
              const msg = String(res.message || '');
              const isJwtFailure = res.action === 'JWTVerificationError' ||
                (!!getAuthToken() && res.action !== 'OfficialSessionError' && /JWT|Bearer|Token\s*已|憑證過期|凭证过期|invalid\s*token/i.test(msg));
              if (isJwtFailure) {
                secretRemove(APP_AUTH_KEY);
                if (listEl) {
                  prepareListForStatusHtml(listEl);
                  listEl.innerHTML =
                    '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:70px 20px;color:#e2e8f0;">' +
                      '<div style="font-size:18px;font-weight:700;margin-bottom:10px;color:#fed368;">' + escapeHtml(res.message || '移动端 Token 已失效') + '</div>' +
                      '<div style="font-size:13px;color:#94a3b8;margin-bottom:20px;max-width:500px;margin-left:auto;margin-right:auto;line-height:1.6;">您保存的移动端凭证不可用（已清除）。可重新登录获取 Token，或先在浏览器登录 JAVDB 网页端后点「刷新重试」。</div>' +
                      '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">' +
                        '<button type="button" id="t250-prompt-retry-web-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">刷新重试（网页登录态）</button>' +
                        '<button type="button" id="t250-prompt-login-btn" style="background:#00a4dc;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">配置移动端 Token</button>' +
                        '<button type="button" id="t250-prompt-playback-btn" style="background:rgba(255,255,255,.1);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">切换热播榜</button>' +
                      '</div>' +
                    '</div>';
                  const rwBtn = listEl.querySelector('#t250-prompt-retry-web-btn');
                  if (rwBtn) rwBtn.addEventListener('click', function () { loadData(); });
                  const pBtn = listEl.querySelector('#t250-prompt-login-btn');
                  if (pBtn) pBtn.addEventListener('click', function () { showLoginModal(function () { loadData(); }); });
                  const pbBtn = listEl.querySelector('#t250-prompt-playback-btn');
                  if (pbBtn) pbBtn.addEventListener('click', function () { switchMode('playback'); });
                }
              } else if (msg) {
                if (listEl) {
                  prepareListForStatusHtml(listEl);
                  listEl.innerHTML =
                    '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:70px 20px;color:#e2e8f0;">' +
                      '<div style="font-size:18px;font-weight:700;margin-bottom:10px;color:#fed368;">🏆 TOP250 暂未获取到数据</div>' +
                      '<div style="font-size:13px;color:#94a3b8;margin-bottom:20px;max-width:520px;margin-left:auto;margin-right:auto;line-height:1.65;">' + escapeHtml(msg) + '</div>' +
                      '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">' +
                        '<button type="button" id="t250-prompt-retry-web-btn" style="background:#00a4dc;color:#fff;border:none;padding:10px 22px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">刷新页面重试</button>' +
                        '<button type="button" id="t250-prompt-login-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">用移动端 Token</button>' +
                        '<button type="button" id="t250-prompt-playback-btn" style="background:rgba(255,255,255,.08);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">切换热播榜</button>' +
                      '</div>' +
                    '</div>';
                  const rwBtn2 = listEl.querySelector('#t250-prompt-retry-web-btn');
                  if (rwBtn2) rwBtn2.addEventListener('click', function () { loadData(); });
                  const pBtn2 = listEl.querySelector('#t250-prompt-login-btn');
                  if (pBtn2) pBtn2.addEventListener('click', function () { showLoginModal(function () { loadData(); }); });
                  const pbBtn2 = listEl.querySelector('#t250-prompt-playback-btn');
                  if (pbBtn2) pbBtn2.addEventListener('click', function () { switchMode('playback'); });
                }
              } else {
                throw new Error(res.message || '获取TOP250数据失败');
              }
            }
          }
        } catch (err) {
          if (mySeq !== top250LoadSeq || !ctx.enabled || !currentContainer) return;
          if (listEl) {
            const isPlayback = snapMode === 'playback';
            const isJwtErr = !!(err && err.action === 'JWTVerificationError');
            const isPlaybackAuth = isPlayback && !!(err && err.action === 'PlaybackAuthRequired');
            if (isJwtErr) {
              const hadToken = !!getAuthToken();
              if (hadToken) secretRemove(APP_AUTH_KEY);
              const switchBtnHtml = isPlayback
                ? '<button type="button" id="t250-switch-top-btn" style="background:rgba(255,255,255,.1);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">切换 TOP250 榜单</button>'
                : '<button type="button" id="t250-switch-pb-btn" style="background:rgba(255,255,255,.1);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">切换热播榜</button>';
              prepareListForStatusHtml(listEl);
              listEl.innerHTML =
                '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:70px 20px;color:#e2e8f0;">' +
                  '<div style="font-size:18px;font-weight:700;margin-bottom:10px;color:#fed368;">' + escapeHtml((err && err.message) || '移动端 Token 已失效') + '</div>' +
                  '<div style="font-size:13px;color:#94a3b8;margin-bottom:20px;max-width:520px;margin-left:auto;margin-right:auto;line-height:1.6;">您保存的移动端凭证不可用' + (hadToken ? '（已清除）' : '') + '。可重新配置移动端 Token，或在浏览器登录 JAVDB ' + (isPlayback ? 'VIP ' : '') + '网页端后点「重试」。</div>' +
                  '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">' +
                    '<button type="button" id="t250-retry-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">重试</button>' +
                    '<button type="button" id="t250-prompt-login-btn" style="background:#00a4dc;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">配置移动端 Token</button>' +
                    switchBtnHtml +
                  '</div>' +
                '</div>';
            } else if (isPlaybackAuth) {
              prepareListForStatusHtml(listEl);
              listEl.innerHTML =
                '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:70px 20px;color:#e2e8f0;">' +
                  '<div style="font-size:18px;font-weight:700;margin-bottom:10px;color:#fed368;">📺 热播榜单需要登录凭据</div>' +
                  '<div style="font-size:13px;color:#94a3b8;margin-bottom:20px;max-width:520px;margin-left:auto;margin-right:auto;line-height:1.65;">当前网页会话无 VIP 热播权限，且移动端热播接口返回：' + escapeHtml((err && err.message) || '请登录帐号') + '。可在浏览器登录 JAVDB VIP 账号后点击「重试」，或配置移动端 Token 解锁。</div>' +
                  '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">' +
                    '<button type="button" id="t250-retry-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">重试</button>' +
                    '<button type="button" id="t250-prompt-login-btn" style="background:#00a4dc;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">配置移动端 Token</button>' +
                    '<button type="button" id="t250-switch-top-btn" style="background:rgba(255,255,255,.1);color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:14px;cursor:pointer;">切换 TOP250 榜单</button>' +
                  '</div>' +
                '</div>';
            } else {
              const subHint = isPlayback
                ? '可点击下方按钮重试、配置移动端 Token，或切换至 TOP250 榜单'
                : '可点击下方按钮重试、配置移动端 Token，或切换至热播榜单';
              const extraBtns = isPlayback
                ? '<button type="button" id="t250-prompt-login-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:6px 16px;border-radius:6px;font-size:13px;cursor:pointer;">配置移动端 Token</button>' +
                  '<button type="button" id="t250-switch-top-btn" style="background:#00a4dc;color:#fff;border:none;padding:6px 18px;border-radius:6px;font-size:13px;cursor:pointer;">切换 TOP250 榜单</button>'
                : '<button type="button" id="t250-prompt-login-btn" style="background:rgba(255,255,255,.12);color:#fff;border:none;padding:6px 16px;border-radius:6px;font-size:13px;cursor:pointer;">配置移动端 Token</button>' +
                  '<button type="button" id="t250-switch-pb-btn" style="background:#00a4dc;color:#fff;border:none;padding:6px 18px;border-radius:6px;font-size:13px;cursor:pointer;">切换热播榜</button>';
              prepareListForStatusHtml(listEl);
              listEl.innerHTML =
                '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:60px 20px;color:#f87171;">' +
                  '<div style="font-size:16px;font-weight:700;margin-bottom:8px;">加载失败: ' + escapeHtml((err && err.message) || '网络异常') + '</div>' +
                  '<div style="font-size:12px;color:#94a3b8;margin-bottom:16px;">' + subHint + '</div>' +
                  '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;">' +
                    '<button type="button" id="t250-retry-btn" style="background:rgba(255,255,255,.1);color:#fff;border:none;padding:6px 18px;border-radius:6px;font-size:13px;cursor:pointer;">重试</button>' +
                    extraBtns +
                  '</div>' +
                '</div>';
            }
            const rBtn = listEl.querySelector('#t250-retry-btn');
            if (rBtn) rBtn.addEventListener('click', function () { loadData(); });
            const pBtn3 = listEl.querySelector('#t250-prompt-login-btn');
            if (pBtn3) pBtn3.addEventListener('click', function () { showLoginModal(function () { loadData(); }); });
            const spbBtn = listEl.querySelector('#t250-switch-pb-btn');
            if (spbBtn) spbBtn.addEventListener('click', function () { switchMode('playback'); });
            const stopBtn = listEl.querySelector('#t250-switch-top-btn');
            if (stopBtn) stopBtn.addEventListener('click', function () { switchMode('top'); });
          }
        } finally {
          // 无论结果是否过期都必须释放锁，否则过期的加载会让面板永久停在加载中
          isFetching = false;
          if (mySeq === top250LoadSeq) {
            updateAuthBadge();
            updateCacheBadge();
          }
          if (top250ReloadPending) {
            top250ReloadPending = false;
            loadData();
          }
        }
      }

      // 4. 标准 Emby 卡片渲染（对齐 FAVUI，全面支持错落瀑布流与完整卡片同步）
      function renderMoviesList(movies) {
        const listEl = currentContainer ? currentContainer.querySelector('#t250-movie-list') : null;
        if (!listEl) return;
        if (!movies || !movies.length) {
          prepareListForStatusHtml(listEl);
          listEl.innerHTML = '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:60px 0;color:#94a3b8;font-size:14px;">未找到符合筛选条件的影片</div>';
          return;
        }

        const layout = localStorage.getItem(SET_KEYS.layout) || 'grid';
        listEl.className = 'movie-list' + (layout === 'masonry' ? ' emby-masonry' : '') + (layout === 'dynamic-focus' ? ' emby-dynamic-focus' : '');

        let filtered = movies;
        if (state.hasCnsub === '1') filtered = filtered.filter(function (m) { return m.has_cnsub; });
        else if (state.hasCnsub === '0') filtered = filtered.filter(function (m) { return !m.has_cnsub; });

        // TOP250 多维高级筛选 (反转评分筛选为 <= 逻辑，默认 5.0)
        if (top250FilterState.keyword) {
          const kw = top250FilterState.keyword.toLowerCase().trim();
          filtered = filtered.filter(function (m) {
            const c = (m.code || m.number || '').toLowerCase();
            const t = (m.title || m.origin_title || '').toLowerCase();
            return c.indexOf(kw) !== -1 || t.indexOf(kw) !== -1;
          });
        }
        if (top250FilterState.scoreMax != null && top250FilterState.scoreMax < 5.0) {
          filtered = filtered.filter(function (m) {
            const s = getMovieScore(m);
            return s > 0 && s <= top250FilterState.scoreMax;
          });
        }
        if (top250FilterState.awards && top250FilterState.awards.length > 0) {
          const awardFn = top250FilterState.awardStrictMode ? 'every' : 'some';
          filtered = filtered.filter(function (m) {
            return top250FilterState.awards[awardFn](function (t) {
              return (m.awards || []).some(function (x) {
                let n = typeof x === 'string' ? x : (x && x.name);
                if (/^top\s*250$/i.test(n)) n = 'JavDB 影片TOP250';
                return n === t;
              });
            });
          });
        }
        if (top250FilterState.tags && top250FilterState.tags.length > 0) {
          const tagFn = top250FilterState.tagStrictMode ? 'every' : 'some';
          const top250Loc = resolveLibraryTargetLocale(movies, detectDetailUiLocale(document));
          const top250OffTags = (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.getCachedOfficialTagMap === 'function') ? ctx.FAV.getCachedOfficialTagMap(top250Loc) : null;
          const top250Canon = buildLibraryCanonicalIndex(movies, top250Loc, top250OffTags);
          filtered = filtered.filter(function (m) {
            return top250FilterState.tags[tagFn](function (t) { return matchTagSelectionWithCanon(m, t, top250Canon); });
          });
        }
        if (top250FilterState.years && top250FilterState.years.length > 0) {
          filtered = filtered.filter(function (m) {
            const y = (m.date || m.release_date || '').slice(0, 4);
            return top250FilterState.years.includes(y);
          });
        }
        if (top250FilterState.actors && top250FilterState.actors.length > 0) {
          const getTopActors = function (mv) {
            return Array.isArray(mv.actors) ? mv.actors : (mv.actor ? (Array.isArray(mv.actor) ? mv.actor : [mv.actor]) : []);
          };
          const top250ActorSlugMap = (typeof buildActorNameSlugMap === 'function') ? buildActorNameSlugMap(movies, getTopActors, normActorName) : null;
          filtered = filtered.filter(function (m) {
            const acts = getTopActors(m);
            if (typeof ctx.ActorLinkManager !== 'undefined' && typeof ctx.ActorLinkManager.matchMovieActors === 'function') {
              return ctx.ActorLinkManager.matchMovieActors(acts, top250FilterState.actors, !!top250FilterState.coactMode, top250ActorSlugMap);
            }
            const nActs = acts.map(getActorName).filter(Boolean).map(normActorName);
            if (top250FilterState.coactMode) {
              return top250FilterState.actors.every(function (act) { return nActs.includes(normActorName(act)); });
            }
            return top250FilterState.actors.some(function (act) { return nActs.includes(normActorName(act)); });
          });
        }
        if (top250FilterState.codePrefixes && top250FilterState.codePrefixes.length > 0) {
          filtered = filtered.filter(function (m) {
            const p = extractVideoCodePrefix(m.code || m.number || '');
            return !!(p && top250FilterState.codePrefixes.includes(p));
          });
        }
        if (top250FilterState.makers && top250FilterState.makers.length > 0) {
          const t250EntCanon = buildLibraryCanonicalIndex(movies, resolveLibraryTargetLocale(movies, detectDetailUiLocale(document)));
          filtered = filtered.filter(function (m) {
            return matchEntitySelectionWithCanon(m.maker, top250FilterState.makers, 'makers', t250EntCanon);
          });
        }
        if (top250FilterState.series && top250FilterState.series.length > 0) {
          const t250EntCanonS = buildLibraryCanonicalIndex(movies, resolveLibraryTargetLocale(movies, detectDetailUiLocale(document)));
          filtered = filtered.filter(function (m) {
            return matchEntitySelectionWithCanon(m.series, top250FilterState.series, 'series', t250EntCanonS);
          });
        }
        if (top250FilterState.directors && top250FilterState.directors.length > 0) {
          const t250EntCanonD = buildLibraryCanonicalIndex(movies, resolveLibraryTargetLocale(movies, detectDetailUiLocale(document)));
          filtered = filtered.filter(function (m) {
            return matchEntitySelectionWithCanon(m.director, top250FilterState.directors, 'directors', t250EntCanonD);
          });
        }

        applyTop250RandomBg(currentContainer);

        if (!filtered.length) {
          prepareListForStatusHtml(listEl);
          listEl.innerHTML = '<div data-emby-status-box="1" style="grid-column:1/-1;text-align:center;padding:60px 0;color:#94a3b8;font-size:14px;">当前筛选条件下无影片</div>';
          return;
        }

        const isPlayback = state.mode === 'playback';

        if (isPlayback) {
          // 热播榜单保持 JAVDB 原样式与轻量渲染 (保持原样)
          let html = '';
          filtered.forEach(function (m, idx) {
            const rank = m._topRank || (idx + 1);
            const rankCls = rank === 1 ? 'top1' : (rank === 2 ? 'top2' : (rank === 3 ? 'top3' : ''));
            const coverLargeSrc = updateImgServer(m.coverLarge || m.cover_url || '');
            const coverThumbSrc = updateImgServer(m.coverThumb || m.thumb_url || '');
            const coverSrc = coverLargeSrc || coverThumbSrc || updateImgServer(m.coverLarge || m.coverThumb || m.cover_url || m.thumb_url || '');
            const code = m.code || m.number || '';
            const title = m.origin_title || m.title || '';
            const href = m.detailHref || ('/v/' + m.id);

            const sInfo = scoreMemCache.get(m.id);
            const score = sInfo ? sInfo.score : (m.score != null && m.score !== '' ? parseFloat(m.score) : null);
            const scoreVal = (score != null && score > 0) ? score.toFixed(1) : '0.0';
            const starsHtml = renderStars(scoreVal);
            if (!sInfo && (!m.score || parseFloat(m.score) === 0)) {
              queueScoreFetch(m.id);
            }

            const tagsHtml = m.has_cnsub
              ? '<span class="tag is-warning">含中字磁鏈</span>'
              : (m.magnets_count > 0 ? '<span class="tag is-success">含磁鏈</span>' : '<span class="tag is-info">無磁鏈</span>');

            const safeMid = escapeAttr(String(m.id || ''));
            html +=
              '<div class="item" id="' + safeMid + '" data-movie-id="' + safeMid + '" data-code="' + escapeAttr(code) + '">' +
                '<a href="' + escapeAttr(href) + '" class="box" title="' + escapeAttr(title) + '">' +
                  '<div class="top250-rank-badge ' + rankCls + '">' + (rank === 1 ? '👑 ' : '') + '#' + rank + '</div>' +
                  '<div class="cover">' +
                    '<img loading="lazy" referrerpolicy="no-referrer" src="' + escapeAttr(coverSrc) + '"' +
                      (coverLargeSrc ? ' data-large="' + escapeAttr(coverLargeSrc) + '"' : '') +
                      (coverThumbSrc ? ' data-thumb="' + escapeAttr(coverThumbSrc) + '"' : '') +
                      ' alt="">' +
                  '</div>' +
                  '<div class="video-title">' +
                    '<strong>' + escapeHtml(code) + '</strong> ' + escapeHtml(title) +
                  '</div>' +
                  '<div class="score" id="score_' + safeMid + '">' +
                    '<span class="value"><span class="score-stars">' + starsHtml + '</span> &nbsp;' + scoreVal + '分</span>' +
                  '</div>' +
                  '<div class="meta">' + escapeHtml(m.release_date || m.date || '') + '</div>' +
                  '<div class="tags has-addons">' + tagsHtml + (m.new_magnets ? ' <span class="tag is-info">今日新種</span>' : '') + '</div>' +
                  '<span class="emby-card-shine"></span>' +
                '</a>' +
              '</div>';
          });

          listEl.innerHTML = html;

          listEl.querySelectorAll('.item .box').forEach(function (box) {
            const itemEl = box.closest('.item');
            const code = itemEl ? (itemEl.dataset.code || '') : '';
            const img = box.querySelector('.cover img');
            const src = img ? (img.getAttribute('src') || '') : '';
            box.style.setProperty('--mz-ar', String(masonryAspect(src || code, code)));
            if (typeof attachCard3D === 'function') attachCard3D(box);
          });
          try { if (typeof ctx.FavCardBadgeManager !== 'undefined') ctx.FavCardBadgeManager.applyToContainer(listEl); } catch (e) {}
          try { if (typeof ctx.ListCardNewTabManager !== 'undefined') ctx.ListCardNewTabManager.applyToContainer(listEl); } catch (e) {}
        } else {
          // TOP250 完整卡片：直接复用 FAVUI.buildCard，保证与收藏夹 100% 同步，零重复代码，天然去除磁链标签
          listEl.innerHTML = '';
          const frag = document.createDocumentFragment();
          filtered.forEach(function (m, idx) {
            const rank = m._topRank || (idx + 1);
            m._topRank = rank;
            if (!m.awards || !m.awards.length) {
              m.awards = [{ name: cachedBoardAwardName || getCurrentBoardAwardName(state), rank: rank }];
            }
            if (!m.detailHref) m.detailHref = '/v/' + m.id;
            if (!m.code) m.code = m.number || '';
            if (!m.coverThumb && !m.coverLarge) {
              m.coverThumb = updateImgServer(m.thumb_url || m.cover_url || '');
              m.coverLarge = updateImgServer(m.cover_url || m.thumb_url || '');
            } else {
              if (m.coverThumb) m.coverThumb = updateImgServer(m.coverThumb);
              if (m.coverLarge) m.coverLarge = updateImgServer(m.coverLarge);
            }
            if (!m.coverThumb && m.coverLarge) m.coverThumb = m.coverLarge;
            if (!m.coverLarge && m.coverThumb) m.coverLarge = m.coverThumb;
            if (!m.date) m.date = m.release_date || '';
            if (!m.title) m.title = m.origin_title || '';
            if (!m.rating && (m.score != null || scoreMemCache.has(m.id))) {
              const sInfo = scoreMemCache.get(m.id);
              const score = sInfo ? sInfo.score : (parseFloat(m.score) || 0);
              const watched = sInfo ? sInfo.watchedCount : (m.watched_count || 0);
              m.rating = {
                score: score,
                count: watched,
                text: (score > 0 ? score.toFixed(1) + '分' : '0.0分') + (watched ? '，由' + watched + '人評價' : '')
              };
            }

            if (typeof ctx.FAVUI !== 'undefined' && typeof ctx.FAVUI.buildCard === 'function') {
              frag.appendChild(ctx.FAVUI.buildCard(m));
            }
          });
          listEl.appendChild(frag);
          try { if (typeof ctx.FavCardBadgeManager !== 'undefined') ctx.FavCardBadgeManager.applyToContainer(listEl); } catch (e) {}
        }

        if (layout === 'masonry') {
          try {
            WaterfallEngine.register(listEl);
            WaterfallEngine.refresh();
          } catch (e) {}
        } else if (layout === 'dynamic-focus') {
          try {
            ensureDynamicFocusGrid(listEl);
          } catch (e) {}
        }
      }

      function getActiveTop250FilterCount() {
        let cnt = 0;
        if (top250FilterState.keyword) cnt++;
        if (top250FilterState.scoreMax != null && top250FilterState.scoreMax < 5.0) cnt++;
        cnt += (top250FilterState.awards || []).length;
        cnt += (top250FilterState.actors || []).length;
        cnt += (top250FilterState.makers || []).length;
        cnt += (top250FilterState.series || []).length;
        cnt += (top250FilterState.directors || []).length;
        cnt += (top250FilterState.tags || []).length;
        cnt += (top250FilterState.codePrefixes || []).length;
        cnt += (top250FilterState.years || []).length;
        return cnt;
      }

      function updateTop250FilterBadge() {
        if (!currentContainer) return;
        const badge = currentContainer.querySelector('#t250-filter-badge');
        const btn = currentContainer.querySelector('#t250-filter-btn');
        const cnt = getActiveTop250FilterCount();
        if (badge) {
          badge.textContent = String(cnt);
          badge.style.display = cnt > 0 ? 'inline-flex' : 'none';
        }
        if (btn) {
          btn.classList.toggle('active', cnt > 0);
        }
      }

      // TOP250 与画廊/收藏夹共享同一个标准筛选架构 (openFilterModal)
      function getFilter() { return top250FilterState; }
      function setFilter(f) {
        top250FilterState = Object.assign(top250FilterState, f);
        updateTop250FilterBadge();
        renderMoviesList(cachedMovies);
      }
      function resetFilter() {
        top250FilterState = {
          keyword: '',
          scoreMax: 5.0,
          awards: [],
          actors: [],
          makers: [],
          series: [],
          directors: [],
          tags: [],
          codePrefixes: [],
          years: [],
          coactMode: false,
          tagStrictMode: false,
          awardStrictMode: false,
          onlyFavEntities: false,
          pinFavEntities: true,
          showActorAvatars: false,
          actorAvatarSize: 'small',
          hideMaleActors: true
        };
        updateTop250FilterBadge();
        renderMoviesList(cachedMovies);
      }
      function applySubnavMode(sub, panel) {
        if (!panel) panel = currentContainer;
        abortSync();
        state.mode = sub;
        if (!panel || !panel.isConnected) return;
        panel.querySelectorAll('.top250-subnav-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.subnav === sub); });
        const topBar = panel.querySelector('#top250-filter-bar');
        const playBar = panel.querySelector('#playback-filter-bar');
        if (topBar) topBar.style.display = sub === 'top' ? '' : 'none';
        if (playBar) playBar.style.display = sub === 'playback' ? '' : 'none';
        updateCacheBadge();
        loadData();
      }

      // 显式定义闭包内 switchMode 供 loadData 错误重试/切换面板直接调用（并统一导出至 Top250ViewManager）
      function switchMode(m) {
        applySubnavMode(m, currentContainer);
      }

      function getCachedMovies() {
        return cachedMovies;
      }

      function bindPanelEvents(panel) {
        const fBtn = panel.querySelector('#t250-filter-btn');
        if (fBtn) {
          fBtn.addEventListener('click', function () {
            if (typeof ctx.FAVUI !== 'undefined' && typeof ctx.FAVUI.openFilterModal === 'function') {
              ctx.FAVUI.openFilterModal('top250');
            } else {
              log('FAVUI.openFilterModal 尚未就绪');
            }
          });
        }

        // 榜单类型切换 (TOP250 vs 热播)
        panel.querySelectorAll('.top250-subnav-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const sub = btn.dataset.subnav;
            if (state.mode === sub) return;
            applySubnavMode(sub, panel);
          });
        });

        // 账号凭证状态点击
        const authBadge = panel.querySelector('#t250-auth-badge');
        if (authBadge) {
          authBadge.addEventListener('click', function () {
            showLoginModal(function () {
              updateAuthBadge();
              if (state.mode === 'top' || state.mode === 'playback') {
                abortSync();
                loadData();
              }
            });
          });
        }

        // TOP250 分类按钮
        panel.querySelectorAll('#top250-filter-bar [data-cat]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            abortSync();
            const cat = btn.dataset.cat;
            if (cat === 'all') {
              state.handleType = 'all';
              state.typeValue = '';
            } else {
              state.handleType = 'video_type';
              state.typeValue = cat;
            }
            state.page = 1;
            panel.querySelectorAll('#top250-filter-bar [data-cat]').forEach(function (b) { b.classList.toggle('active', b === btn); });
            panel.querySelectorAll('#top250-filter-bar [data-year]').forEach(function (b) { b.classList.remove('active'); });
            loadData();
          });
        });

        // 年份筛选按钮
        panel.querySelectorAll('#top250-filter-bar [data-year]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            abortSync();
            const yr = btn.dataset.year;
            state.handleType = 'year';
            state.typeValue = yr;
            state.page = 1;
            panel.querySelectorAll('#top250-filter-bar [data-cat]').forEach(function (b) { b.classList.remove('active'); });
            panel.querySelectorAll('#top250-filter-bar [data-year]').forEach(function (b) { b.classList.toggle('active', b === btn); });
            loadData();
          });
        });

        // 字幕筛选按钮 (TOP250 与 Playback)
        panel.querySelectorAll('[data-sub]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const sVal = btn.dataset.sub;
            state.hasCnsub = sVal;
            const p = btn.closest('.top250-filter-box');
            if (p) {
              p.querySelectorAll('[data-sub]').forEach(function (b) { b.classList.toggle('active', b === btn); });
            }
            renderMoviesList(cachedMovies);
          });
        });

        // Playback 周期按钮
        panel.querySelectorAll('#playback-filter-bar [data-period]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            abortSync();
            const pr = btn.dataset.period;
            state.period = pr;
            panel.querySelectorAll('#playback-filter-bar [data-period]').forEach(function (b) { b.classList.toggle('active', b === btn); });
            loadData();
          });
        });
      }

      function mount(panel) {
        try { if (panel) WaterfallEngine.unregisterTree(panel); } catch (e) {}
        currentContainer = panel;
        panel.innerHTML =
          '<div class="top250-wrap">' +
            '<div class="top250-header">' +
              '<div class="top250-subnav-group">' +
                '<button type="button" class="top250-subnav-btn ' + (state.mode === 'top' ? 'active' : '') + '" data-subnav="top">' +
                  '<span class="material-symbols-outlined" style="color:#fed368;font-size:18px;">workspace_premium</span> JAVDB 影片 TOP250' +
                '</button>' +
                '<button type="button" class="top250-subnav-btn ' + (state.mode === 'playback' ? 'active' : '') + '" data-subnav="playback">' +
                  '<span class="material-symbols-outlined" style="color:#f87171;font-size:18px;">local_fire_department</span> 热播榜单' +
                '</button>' +
              '</div>' +
              '<div class="top250-header-actions">' +
                '<div id="t250-cache-status"></div>' +
                '<div id="t250-auth-badge" style="cursor:pointer;font-size:12px;color:#94a3b8;display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.05);padding:5px 12px;border-radius:20px;border:1px solid rgba(255,255,255,.08);">' +
                  getAuthBadgeHtml() +
                '</div>' +
              '</div>' +
            '</div>' +

            // TOP250 工具栏
            '<div id="top250-filter-bar" class="top250-filter-box" style="' + (state.mode === 'top' ? '' : 'display:none;') + '">' +
              '<div class="top250-filter-row">' +
                '<div class="top250-filter-left">' +
                  '<span class="top250-label">类型：</span>' +
                  '<button type="button" class="top250-pill ' + (state.handleType === 'all' ? 'active' : '') + '" data-cat="all">全部</button>' +
                  '<button type="button" class="top250-pill ' + (state.handleType === 'video_type' && state.typeValue === '0' ? 'active' : '') + '" data-cat="0">有码</button>' +
                  '<button type="button" class="top250-pill ' + (state.handleType === 'video_type' && state.typeValue === '1' ? 'active' : '') + '" data-cat="1">无码</button>' +
                  '<button type="button" class="top250-pill ' + (state.handleType === 'video_type' && state.typeValue === '2' ? 'active' : '') + '" data-cat="2">欧美</button>' +
                  '<button type="button" class="top250-pill ' + (state.handleType === 'video_type' && state.typeValue === '3' ? 'active' : '') + '" data-cat="3">FC2</button>' +
                '</div>' +
                '<div class="top250-filter-right">' +
                  '<button type="button" id="t250-filter-btn" class="top250-pill efav-btn" style="margin-right:10px;"><span class="material-symbols-outlined" style="font-size:15px;vertical-align:-2px;">filter_alt</span> 筛选<span id="t250-filter-badge" class="efav-filter-badge" style="display:none;margin-left:4px;padding:1px 6px;border-radius:10px;background:#fed368;color:#000;font-size:11px;font-weight:700;">0</span></button>' +
                  '<span class="top250-label">字幕：</span>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '' ? 'active' : '') + '" data-sub="">全部</button>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '1' ? 'active' : '') + '" data-sub="1">含中字磁链</button>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '0' ? 'active' : '') + '" data-sub="0">无字幕</button>' +
                '</div>' +
              '</div>' +
              '<div class="top250-filter-row" style="border-top:1px solid rgba(255,255,255,.05);padding-top:10px;">' +
                '<div style="display:flex;align-items:center;gap:6px;width:100%;overflow:hidden;">' +
                  '<span class="top250-label" style="flex-shrink:0;">年份：</span>' +
                  '<div class="top250-year-container" id="t250-year-box">' +
                    renderYearButtonsHtml() +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +

            // Playback 热播工具栏
            '<div id="playback-filter-bar" class="top250-filter-box" style="' + (state.mode === 'playback' ? '' : 'display:none;') + '">' +
              '<div class="top250-filter-row">' +
                '<div class="top250-filter-left">' +
                  '<span class="top250-label">排行周期：</span>' +
                  '<button type="button" class="top250-pill ' + (state.period === 'daily' ? 'active' : '') + '" data-period="daily">日榜</button>' +
                  '<button type="button" class="top250-pill ' + (state.period === 'weekly' ? 'active' : '') + '" data-period="weekly">周榜</button>' +
                  '<button type="button" class="top250-pill ' + (state.period === 'monthly' ? 'active' : '') + '" data-period="monthly">月榜</button>' +
                '</div>' +
                '<div class="top250-filter-right">' +
                  '<span class="top250-label">字幕：</span>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '' ? 'active' : '') + '" data-sub="">全部</button>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '1' ? 'active' : '') + '" data-sub="1">含中字磁链</button>' +
                  '<button type="button" class="top250-pill ' + (state.hasCnsub === '0' ? 'active' : '') + '" data-sub="0">无字幕</button>' +
                '</div>' +
              '</div>' +
            '</div>' +

            // 部分加载提示横幅
            '<div id="t250-partial-banner" style="display:none;margin:0 0 14px;padding:10px 14px;border-radius:10px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.32);color:#fde68a;font-size:13px;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;"></div>' +

            // 网格容器
            '<div id="t250-movie-list" class="movie-list h cols-4 vcols-8"></div>' +
          '</div>';

        bindPanelEvents(panel);
        updateCacheBadge();
        loadData();
      }

      // 5. JAVDB 排行榜入口接管（严格遵守红线四：仅在皮肤开启时接管 /rankings/top、/rankings/playback 及对应 /plans 改道）
      function hookNativePage() {
        if (!ctx.enabled) return;
        const canBypassPlans = isPluginEnabled('reviewListInfinite') && !isJavdbVipUser();
        const isPlans = canBypassPlans && location.pathname.startsWith('/plans') && (isReferrerRankingPath('top') || isReferrerRankingPath('playback'));
        const isTop = /^\/rankings\/top(\/|\?|$)/.test(location.pathname) || (location.pathname.startsWith('/advanced_search') && location.search.includes('handleTop'));
        const isPlayback = /^\/rankings\/playback(\/|\?|$)/.test(location.pathname) || (isPlans && isReferrerRankingPath('playback')) || (location.pathname.startsWith('/advanced_search') && location.search.includes('handlePlayback'));
        if (!isTop && !isPlayback && !isPlans) return;

        state.mode = isPlayback ? 'playback' : 'top';
        switchTab('top250');
      }

      function unmount() {
        abortSync();
        top250LoadSeq++;
        top250ReloadPending = false;
        try { if (currentContainer) WaterfallEngine.unregisterTree(currentContainer); } catch (e) {}
        currentContainer = null;
      }

      return {
        mount: mount,
        unmount: unmount,
        loadData: loadData,
        hookNativePage: hookNativePage,
        showLoginModal: showLoginModal,
        abortSync: abortSync,
        cacheMovieDetail: cacheMovieDetail,
        getAllCachedDetails: getAllCachedDetails,
        switchMode: switchMode,
        updateImgServer: updateImgServer,
        fetchPlayback: fetchPlayback,
        fetchTop: fetchTop,
        syncAllTop250: syncAllTop250,
        applyTop250RandomBg: applyTop250RandomBg,
        getCachedMovies: getCachedMovies,
        getFilter: getFilter,
        setFilter: setFilter,
        resetFilter: resetFilter
      };
    })();
  }

  function createStatisticsCenter(ctx) {
    const {
      VERSION,
      log,
      secretGet,
      escapeHtml,
      escapeAttr,
      getEntityText,
      getActorName,
      extractEntitySlugByKind,
      resolveLibraryTargetLocale,
      buildLibraryCanonicalIndex,
      getMovieScore,
      detectDetailUiLocale,
      openSettingsPanel
    } = ctx;
    return (function () {
      async function collectStats() {
        const stats = {
          moviesCount: 0,
          watchedCount: 0,
          wantCount: 0,
          fullDetailCount: 0,
          fullDetailPercent: 0,
          galleryCount: 0,
          galleryCovers: 0,
          galleryPreviews: 0,
          notesCount: 0,
          listsCount: 0,
          actorsCount: 0,
          correctionsCount: 0,
          avgScore: '0.0',
          scoreDistribution: {
            god: 0,       // >= 4.5
            great: 0,     // 4.0 - 4.4
            good: 0,      // 3.5 - 3.9
            normal: 0,    // < 3.5
            none: 0       // 未评分
          },
          top250AwardsCount: 0,
          topActresses: [],   // [{ name, count }]
          topMakers: [],      // [{ name, count }]
          topSeries: [],      // [{ name, count }]
          topDirectors: [],   // [{ name, count }]
          yearDistribution: [], // [{ year, count }]
          system: {
            version: VERSION,
            activeTab: localStorage.getItem(ctx.HOME_TAB_KEY) || 'home',
            skinEnabled: ctx.enabled,
            dbStatus: '正常就绪',
            dbHasError: false,
            tokenPreview: (function () {
              const t = secretGet('jhs_appAuthorization');
              if (!t) return '未登录 (免登录模式)';
              return t.slice(0, 8) + '...' + t.slice(-6);
            })(),
            hasSignature: !!localStorage.getItem('jb_jdsignature')
          }
        };

        try {
          if (typeof ctx.FAV !== 'undefined') {
            const [allDataRes, galleryRes, notesRes, genderRes, allMoviesRes] = await Promise.allSettled([
              ctx.FAV.getAll ? ctx.FAV.getAll() : Promise.resolve({ lists: [], videos: [] }),
              ctx.FAV.dbAllGallery ? ctx.FAV.dbAllGallery() : Promise.resolve([]),
              ctx.FAV.dbAllNotes ? ctx.FAV.dbAllNotes() : Promise.resolve([]),
              ctx.FAV.dbAllActorGenders ? ctx.FAV.dbAllActorGenders() : Promise.resolve({}),
              ctx.FAV.dbAllMovies ? ctx.FAV.dbAllMovies() : Promise.resolve([])
            ]);

            const allData = allDataRes.status === 'fulfilled' ? (allDataRes.value || {}) : {};
            const failedStores = [];
            if (allDataRes.status === 'rejected' || (allData && allData.error)) failedStores.push('收藏库');
            if (galleryRes.status === 'rejected') failedStores.push('预览画廊');
            if (notesRes.status === 'rejected') failedStores.push('备注');
            if (genderRes.status === 'rejected') failedStores.push('演员性别');
            if (allMoviesRes.status === 'rejected') failedStores.push('作品表');
            if (failedStores.length) {
              stats.system.dbHasError = true;
              stats.system.dbStatus = '读取异常（' + failedStores.join('、') + '）';
            }
            const rawVideos = Array.isArray(allData.videos) ? allData.videos : [];
            // 仅统计真实收藏（在清单中或有想看/看过标记）
            const videos = rawVideos.filter(function (v) {
              return (Array.isArray(v.listIds) && v.listIds.length > 0) || !!v.reviewStatus;
            });
            const lists = Array.isArray(allData.lists) ? allData.lists : [];
            const gallery = galleryRes.status === 'fulfilled' ? (galleryRes.value || []) : [];
            const notes = notesRes.status === 'fulfilled' ? (notesRes.value || []) : [];
            const genderMap = genderRes.status === 'fulfilled' ? (genderRes.value || {}) : {};
            const allDbMovies = allMoviesRes.status === 'fulfilled' ? (allMoviesRes.value || []) : [];

            // 用户订正作品数（含有 customMeta 且有有效修改项，与 hasValidCustomMeta 口径一致）
            let correctionsCount = 0;
            allDbMovies.forEach(function (m) {
              if (!m || !m.customMeta) return;
              const cm = m.customMeta;
              const hasActors = cm.actors && ((cm.actors.added && cm.actors.added.length > 0) || (cm.actors.deleted && cm.actors.deleted.length > 0) || (cm.actors.deletedSlugs && cm.actors.deletedSlugs.length > 0));
              const hasCategories = cm.categories && ((cm.categories.added && cm.categories.added.length > 0) || (cm.categories.deleted && cm.categories.deleted.length > 0));
              if (hasActors || hasCategories || cm.director || cm.maker || cm.series) {
                correctionsCount++;
              }
            });

            // 封面统计口径：按已收藏预览图/样图对应的独立作品数量计算（ADR-0036 主键为 vid|rel）
            const galleryWorkCodes = new Set();
            gallery.forEach(function (g) {
              const c = g.code || (g.id ? String(g.id).split('|')[0] : '');
              if (c) galleryWorkCodes.add(c.toUpperCase());
            });

            // 备注数：notes 表记录数 + 仅存在于旧版 m.notes 且未在 notes 表出现对应 code: 键的作品
            const notedCodeKeys = new Set();
            notes.forEach(function (n) {
              if (n && typeof n.key === 'string' && n.key.indexOf('code:') === 0 && n.content && String(n.content).trim()) {
                notedCodeKeys.add(n.key.slice(5).trim().toUpperCase());
              }
            });
            let legacyOnlyNoteCount = 0;
            allDbMovies.forEach(function (m) {
              if (m && typeof m.notes === 'string' && m.notes.trim() && m.code) {
                if (!notedCodeKeys.has(String(m.code).trim().toUpperCase())) legacyOnlyNoteCount++;
              }
            });

            // 统计已看与想看作品数（优先遍历包含所有标记的 allDbMovies，降级为 videos）
            let watchedCount = 0;
            let wantCount = 0;
            const targetMovieList = (allDbMovies && allDbMovies.length) ? allDbMovies : videos;
            targetMovieList.forEach(function (v) {
              if (!v) return;
              if (v.reviewStatus === 'watched') {
                watchedCount++;
              } else if (v.reviewStatus === 'wishlist' || v.reviewStatus === 'want' || v.reviewStatus === 'wanted') {
                wantCount++;
              }
            });

            stats.moviesCount = videos.length;
            stats.watchedCount = watchedCount;
            stats.wantCount = wantCount;
            stats.listsCount = lists.length;
            stats.notesCount = notes.length + legacyOnlyNoteCount;
            stats.galleryCount = gallery.length;
            stats.galleryCovers = galleryWorkCodes.size;
            stats.galleryPreviews = gallery.length;
            stats.correctionsCount = correctionsCount;

            let fullCnt = 0;
            let totalScore = 0;
            let scoredCount = 0;
            const actressMap = {}, makerMap = {}, seriesMap = {}, directorMap = {}, yearMap = {};
            const statLoc = resolveLibraryTargetLocale(videos, detectDetailUiLocale(document));
            const statOffTags = (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.getCachedOfficialTagMap === 'function') ? ctx.FAV.getCachedOfficialTagMap(statLoc) : null;
            const statCanonIdx = buildLibraryCanonicalIndex(videos, statLoc, statOffTags);
            const actressViewsMap = {};
            const uniqueActressesSet = new Set();
            let top250Cnt = 0;

            videos.forEach(function (v) {
              const mk = getEntityText(v.maker);
              const sr = getEntityText(v.series);
              const dr = getEntityText(v.director);
              const mActors = Array.isArray(v.actors) ? v.actors : (v.actor ? (Array.isArray(v.actor) ? v.actor : [v.actor]) : []);

              const hasActors = mActors.length > 0;
              const isComplete = !!(v.detailComplete || v.isFull || v.detailFetched || (hasActors && mk));
              if (isComplete) fullCnt++;

              const rawScore = getMovieScore(v);
              if (!isNaN(rawScore) && rawScore > 0) {
                totalScore += rawScore;
                scoredCount++;
                if (rawScore >= 4.5) stats.scoreDistribution.god++;
                else if (rawScore >= 4.0) stats.scoreDistribution.great++;
                else if (rawScore >= 3.5) stats.scoreDistribution.good++;
                else stats.scoreDistribution.normal++;
              } else {
                stats.scoreDistribution.none++;
              }

              if ((v.awards && Array.isArray(v.awards) && v.awards.length) || v._topRank || v.isTop250) {
                top250Cnt++;
              }

              // 直接依托数据库中演员性别表 (genderMap[slug] === 'M') 剔除男优，纯正统计女优
              mActors.forEach(function (a) {
                const name = getActorName(a);
                if (!name) return;

                if (a && typeof a === 'object') {
                  const slugMatch = (a.href || '').match(/\/actors\/([^\/\?\#]+)/);
                  const slug = slugMatch ? slugMatch[1] : (a.slug || '');
                  if (slug && genderMap[slug] === 'M') return;
                }

                uniqueActressesSet.add(name);
                actressMap[name] = (actressMap[name] || 0) + 1;

                // 累计常浏览女优热度（作品真实浏览次数 views）
                const vViews = (typeof v.views === 'number' && v.views > 0) ? v.views : 0;
                if (vViews > 0) {
                  actressViewsMap[name] = (actressViewsMap[name] || 0) + vViews;
                }
              });

              const mkSlug = (v.maker && v.maker.href) ? extractEntitySlugByKind('makers', v.maker.href) : '';
              const mkDisp = (mkSlug && statCanonIdx.entitySlugToText.makers[mkSlug]) || mk;
              if (mkDisp) makerMap[mkDisp] = (makerMap[mkDisp] || 0) + 1;
              const srSlug = (v.series && v.series.href) ? extractEntitySlugByKind('series', v.series.href) : '';
              const srDisp = (srSlug && statCanonIdx.entitySlugToText.series[srSlug]) || sr;
              if (srDisp) seriesMap[srDisp] = (seriesMap[srDisp] || 0) + 1;
              const drSlug = (v.director && v.director.href) ? extractEntitySlugByKind('directors', v.director.href) : '';
              const drDisp = (drSlug && statCanonIdx.entitySlugToText.directors[drSlug]) || dr;
              if (drDisp) directorMap[drDisp] = (directorMap[drDisp] || 0) + 1;

              const d = v.date || v.release_date || '';
              const yMatch = String(d).match(/(19\d\d|20\d\d)/);
              const yr = yMatch ? yMatch[1] : '';
              if (yr) yearMap[yr] = (yearMap[yr] || 0) + 1;
            });

            stats.fullDetailCount = fullCnt;
            stats.fullDetailPercent = videos.length ? Math.round((fullCnt / videos.length) * 100) : 0;
            stats.avgScore = scoredCount ? (totalScore / scoredCount).toFixed(2) : '0.0';
            stats.top250AwardsCount = top250Cnt;
            stats.actorsCount = uniqueActressesSet.size;

            function toTopList(map, limit) {
              return Object.keys(map)
                .map(function (k) { return { name: k, count: map[k] }; })
                .sort(function (a, b) { return b.count - a.count; })
                .slice(0, limit);
            }

            stats.topActresses = toTopList(actressMap, 10);
            stats.topMakers = toTopList(makerMap, 5);
            stats.topSeries = toTopList(seriesMap, 5);
            stats.topDirectors = toTopList(directorMap, 5);

            // 常浏览女优 TOP 5 (浏览量降序)
            stats.topFrequentActresses = Object.keys(actressViewsMap)
              .filter(function (k) { return actressViewsMap[k] > 0; })
              .map(function (k) { return { name: k, count: actressViewsMap[k] }; })
              .sort(function (a, b) { return b.count - a.count; })
              .slice(0, 5);

            stats.yearDistribution = Object.keys(yearMap)
              .map(function (k) { return { year: k, count: yearMap[k] }; })
              .sort(function (a, b) { return b.year.localeCompare(a.year); })
              .slice(0, 6);
          }
        } catch (e) {
          log('统计数据提取异常: ' + e.message);
        }

        return stats;
      }

      async function renderPanel(container) {
        if (!container) return;
        container.innerHTML = '<div style="padding:40px;text-align:center;color:#94a3b8;"><span style="display:inline-block;animation:spin 1s linear infinite;font-size:24px;margin-bottom:8px;">⏳</span><br>正在汇总媒体库与数据库各项统计指标...</div>';
        try {
          const data = await collectStats();
          const sc = data.scoreDistribution;
          const totalScored = (data.moviesCount - sc.none) || 1;

          function pct(val, tot) {
            return tot ? Math.round((val / tot) * 100) : 0;
          }

          let html = '<div style="display:flex;flex-direction:column;gap:16px;font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,sans-serif;">';

          // 顶栏与刷新按钮
          html += '<div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,.08);">' +
            '<div>' +
              '<div style="font-size:16px;font-weight:700;color:#fff;display:flex;align-items:center;gap:8px;">' +
                '<span class="material-symbols-outlined" style="color:#d946ef;font-size:22px;">query_stats</span> 媒体库数据统计中心' +
              '</div>' +
              '<div style="font-size:12px;color:#94a3b8;margin-top:2px;">基于本地 IndexedDB 数据库的收藏资产与画像分析</div>' +
            '</div>' +
            '<button type="button" id="stat-btn-refresh" class="jhs-btn jhs-btn-secondary" style="font-size:12px;padding:6px 12px;display:flex;align-items:center;gap:4px;">' +
              '<span class="material-symbols-outlined" style="font-size:16px;">refresh</span> 重新统计' +
            '</button>' +
          '</div>';

          // 1. 核心 KPI 矩阵 (含观影标记共8项)
          html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;">' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">收藏影片总数</div>' +
              '<div style="font-size:22px;font-weight:800;color:#00a4dc;">' + data.moviesCount + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">部影片入库</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:10px 12px;text-align:center;display:flex;flex-direction:column;justify-content:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:6px;display:flex;align-items:center;justify-content:center;gap:4px;">' +
                '<span class="material-symbols-outlined" style="font-size:14px;color:#10b981;">bookmark_added</span> 观影标记' +
              '</div>' +
              '<div style="display:flex;flex-direction:column;gap:4px;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;padding:3px 8px;background:rgba(16,185,129,.08);border-radius:6px;border:1px solid rgba(16,185,129,.18);">' +
                  '<span style="font-size:11px;color:#cbd5e1;display:flex;align-items:center;gap:4px;">' +
                    '<span class="material-symbols-outlined" style="font-size:14px;color:#10b981;">check_circle</span> 已看' +
                  '</span>' +
                  '<span style="font-size:13px;font-weight:800;color:#10b981;">' + (data.watchedCount || 0) + ' <span style="font-size:10px;font-weight:400;color:#94a3b8;">部</span></span>' +
                '</div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;padding:3px 8px;background:rgba(245,158,11,.08);border-radius:6px;border:1px solid rgba(245,158,11,.18);">' +
                  '<span style="font-size:11px;color:#cbd5e1;display:flex;align-items:center;gap:4px;">' +
                    '<span class="material-symbols-outlined" style="font-size:14px;color:#f59e0b;">bookmark</span> 想看' +
                  '</span>' +
                  '<span style="font-size:13px;font-weight:800;color:#f59e0b;">' + (data.wantCount || 0) + ' <span style="font-size:10px;font-weight:400;color:#94a3b8;">部</span></span>' +
                '</div>' +
              '</div>' +
              '<div style="font-size:10px;color:#64748b;margin-top:4px;">共 ' + ((data.watchedCount || 0) + (data.wantCount || 0)) + ' 部已标记</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">详情补全率</div>' +
              '<div style="font-size:22px;font-weight:800;color:#10b981;">' + data.fullDetailPercent + '%</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">' + data.fullDetailCount + ' / ' + data.moviesCount + ' 已补全</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">预览收藏</div>' +
              '<div style="font-size:22px;font-weight:800;color:#f59e0b;">' + data.galleryCount + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">' + data.galleryCovers + ' 封面 · ' + data.galleryPreviews + ' 样图</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">收录女优</div>' +
              '<div style="font-size:22px;font-weight:800;color:#cf3d35;">' + data.actorsCount + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">位专属女优</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">自定义笔记</div>' +
              '<div style="font-size:22px;font-weight:800;color:#38bdf8;">' + data.notesCount + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">条专属备忘</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">清单数</div>' +
              '<div style="font-size:22px;font-weight:800;color:#a78bfa;">' + data.listsCount + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">自建清单</div>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px;text-align:center;">' +
              '<div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">用户订正</div>' +
              '<div style="font-size:22px;font-weight:800;color:#22c55e;">' + (data.correctionsCount || 0) + '</div>' +
              '<div style="font-size:11px;color:#64748b;margin-top:2px;">部订正作品</div>' +
            '</div>' +
          '</div>';

          // 2. 评分阶梯分布 & 荣誉与年代
          html += '<div style="display:grid;grid-template-columns:1.2fr 0.8fr;gap:12px;">' +
            '<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;min-width:0;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">' +
                '<span style="font-size:13px;font-weight:700;color:#fff;display:flex;align-items:center;gap:6px;"><span class="material-symbols-outlined" style="color:#f59e0b;font-size:18px;">star</span> 评分阶梯分布</span>' +
                '<span style="font-size:12px;color:#f59e0b;font-weight:700;white-space:nowrap;">均分 ' + data.avgScore + '</span>' +
              '</div>' +
              '<div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">' +
                '<div style="display:flex;align-items:center;gap:8px;"><span style="width:72px;flex-shrink:0;color:#94a3b8;">4.5+ 神作</span><div style="flex:1;min-width:0;height:8px;background:rgba(255,255,255,.06);border-radius:4px;overflow:hidden;"><div style="width:' + pct(sc.god, totalScored) + '%;height:100%;background:#f59e0b;border-radius:4px;"></div></div><span style="min-width:74px;flex-shrink:0;white-space:nowrap;text-align:right;color:#cbd5e1;">' + sc.god + ' (' + pct(sc.god, totalScored) + '%)</span></div>' +
                '<div style="display:flex;align-items:center;gap:8px;"><span style="width:72px;flex-shrink:0;color:#94a3b8;">4.0~4.4 优秀</span><div style="flex:1;min-width:0;height:8px;background:rgba(255,255,255,.06);border-radius:4px;overflow:hidden;"><div style="width:' + pct(sc.great, totalScored) + '%;height:100%;background:#10b981;border-radius:4px;"></div></div><span style="min-width:74px;flex-shrink:0;white-space:nowrap;text-align:right;color:#cbd5e1;">' + sc.great + ' (' + pct(sc.great, totalScored) + '%)</span></div>' +
                '<div style="display:flex;align-items:center;gap:8px;"><span style="width:72px;flex-shrink:0;color:#94a3b8;">3.5~3.9 良好</span><div style="flex:1;min-width:0;height:8px;background:rgba(255,255,255,.06);border-radius:4px;overflow:hidden;"><div style="width:' + pct(sc.good, totalScored) + '%;height:100%;background:#00a4dc;border-radius:4px;"></div></div><span style="min-width:74px;flex-shrink:0;white-space:nowrap;text-align:right;color:#cbd5e1;">' + sc.good + ' (' + pct(sc.good, totalScored) + '%)</span></div>' +
                '<div style="display:flex;align-items:center;gap:8px;"><span style="width:72px;flex-shrink:0;color:#94a3b8;">&lt;3.5 普通</span><div style="flex:1;min-width:0;height:8px;background:rgba(255,255,255,.06);border-radius:4px;overflow:hidden;"><div style="width:' + pct(sc.normal, totalScored) + '%;height:100%;background:#64748b;border-radius:4px;"></div></div><span style="min-width:74px;flex-shrink:0;white-space:nowrap;text-align:right;color:#cbd5e1;">' + sc.normal + ' (' + pct(sc.normal, totalScored) + '%)</span></div>' +
              '</div>' +
            '</div>' +

            '<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;min-width:0;">' +
              '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:10px;display:flex;align-items:center;gap:6px;">' +
                '<span class="material-symbols-outlined" style="color:#fed368;font-size:18px;">workspace_premium</span> 榜单荣誉与年代' +
              '</div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;background:rgba(254,211,104,.08);border:1px solid rgba(254,211,104,.2);border-radius:8px;padding:10px;margin-bottom:10px;">' +
                '<div style="min-width:0;"><div style="font-size:13px;font-weight:700;color:#fed368;">TOP250 金标影片</div><div style="font-size:11px;color:#94a3b8;">收藏库中入选 JAVDB TOP250</div></div>' +
                '<div style="font-size:20px;font-weight:800;color:#fed368;white-space:nowrap;flex-shrink:0;margin-left:8px;">' + data.top250AwardsCount + ' 部</div>' +
              '</div>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                data.yearDistribution.map(function (y) {
                  return '<div style="background:rgba(255,255,255,.05);padding:3px 8px;border-radius:6px;font-size:11px;color:#cbd5e1;">' + y.year + '年: <b style="color:#fff;">' + y.count + '</b></div>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>';

          // 3. TOP 排行榜三列网格 (1列: 收藏女优TOP10; 2列中列: 常浏览女优TOP5+导演TOP5; 3列: 片商TOP5+系列TOP5)
          html += '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">' +
            // 1列：收藏女优 TOP 10（纯正排除男优，宝石红高亮）
            '<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;min-width:0;">' +
              '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:10px;display:flex;align-items:center;gap:6px;">' +
                '<span class="material-symbols-outlined" style="color:#cf3d35;font-size:18px;">favorite</span> 收藏女优 TOP 10' +
              '</div>' +
              '<div style="display:flex;flex-direction:column;gap:6px;">' +
                (data.topActresses.length ? data.topActresses.map(function (a, i) {
                  const color = i === 0 ? '#f59e0b' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#b45309' : '#94a3b8'));
                  return '<div title="' + escapeAttr(a.name) + '" style="display:flex;align-items:center;justify-content:space-between;padding:4px 8px;background:rgba(255,255,255,.02);border-radius:6px;font-size:12px;cursor:default;">' +
                    '<span style="color:' + color + ';font-weight:700;width:20px;">#' + (i + 1) + '</span>' +
                    '<span title="' + escapeAttr(a.name) + '" style="flex:1;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 6px;">' + escapeHtml(a.name) + '</span>' +
                    '<span style="color:#cf3d35;font-weight:600;">' + a.count + '部</span>' +
                  '</div>';
                }).join('') : '<div style="color:#64748b;font-size:12px;">暂无女优数据</div>') +
              '</div>' +
            '</div>' +

            // 2列（中列）：常浏览女优 TOP 5 置于上方，收藏导演 TOP 5 置于下方
            '<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:12px;min-width:0;">' +
              '<div>' +
                '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:8px;display:flex;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="color:#ec4899;font-size:18px;">visibility</span> 常浏览女优 TOP 5' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:5px;">' +
                  (data.topFrequentActresses && data.topFrequentActresses.length ? data.topFrequentActresses.map(function (fa, i) {
                    const color = i === 0 ? '#f59e0b' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#b45309' : '#94a3b8'));
                    return '<div title="' + escapeAttr(fa.name) + '" style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;background:rgba(255,255,255,.02);border-radius:6px;font-size:12px;cursor:default;">' +
                      '<span style="color:' + color + ';font-weight:700;width:20px;">#' + (i + 1) + '</span>' +
                      '<span title="' + escapeAttr(fa.name) + '" style="flex:1;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 4px;">' + escapeHtml(fa.name) + '</span>' +
                      '<span style="color:#ec4899;font-weight:600;">' + fa.count + '次浏览</span>' +
                    '</div>';
                  }).join('') : '<div style="color:#64748b;font-size:12px;">暂无浏览记录 (点击卡片进入详情时自动累计)</div>') +
                '</div>' +
              '</div>' +
              '<div>' +
                '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:8px;display:flex;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="color:#a78bfa;font-size:18px;">movie_filter</span> 收藏导演 TOP 5' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:5px;">' +
                  (data.topDirectors.length ? data.topDirectors.map(function (d, i) {
                    const color = i === 0 ? '#f59e0b' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#b45309' : '#94a3b8'));
                    return '<div title="' + escapeAttr(d.name) + '" style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;background:rgba(255,255,255,.02);border-radius:6px;font-size:12px;cursor:default;">' +
                      '<span style="color:' + color + ';font-weight:700;width:20px;">#' + (i + 1) + '</span>' +
                      '<span title="' + escapeAttr(d.name) + '" style="flex:1;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 4px;">' + escapeHtml(d.name) + '</span>' +
                      '<span style="color:#a78bfa;font-weight:600;">' + d.count + '部</span>' +
                    '</div>';
                  }).join('') : '<div style="color:#64748b;font-size:12px;">暂无导演数据 (可先在收藏夹补全详情)</div>') +
                '</div>' +
              '</div>' +
            '</div>' +

            // 3列（右列）：片商 TOP 5 & 系列 TOP 5
            '<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:12px;min-width:0;">' +
              '<div>' +
                '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:8px;display:flex;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="color:#00a4dc;font-size:18px;">domain</span> 收藏片商 TOP 5' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:5px;">' +
                  (data.topMakers.length ? data.topMakers.map(function (m, i) {
                    const color = i === 0 ? '#f59e0b' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#b45309' : '#94a3b8'));
                    return '<div title="' + escapeAttr(m.name) + '" style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;background:rgba(255,255,255,.02);border-radius:6px;font-size:12px;cursor:default;">' +
                      '<span style="color:' + color + ';font-weight:700;width:20px;">#' + (i + 1) + '</span>' +
                      '<span title="' + escapeAttr(m.name) + '" style="flex:1;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 4px;">' + escapeHtml(m.name) + '</span>' +
                      '<span style="color:#00a4dc;font-weight:600;">' + m.count + '部</span>' +
                    '</div>';
                  }).join('') : '<div style="color:#64748b;font-size:12px;">暂无片商数据</div>') +
                '</div>' +
              '</div>' +
              '<div>' +
                '<div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:8px;display:flex;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="color:#10b981;font-size:18px;">view_carousel</span> 收藏系列 TOP 5' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:5px;">' +
                  (data.topSeries.length ? data.topSeries.map(function (s, i) {
                    const color = i === 0 ? '#f59e0b' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#b45309' : '#94a3b8'));
                    return '<div title="' + escapeAttr(s.name) + '" style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;background:rgba(255,255,255,.02);border-radius:6px;font-size:12px;cursor:default;">' +
                      '<span style="color:' + color + ';font-weight:700;width:20px;">#' + (i + 1) + '</span>' +
                      '<span title="' + escapeAttr(s.name) + '" style="flex:1;color:#f1f5f9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:0 4px;">' + escapeHtml(s.name) + '</span>' +
                      '<span style="color:#10b981;font-weight:600;">' + s.count + '部</span>' +
                    '</div>';
                  }).join('') : '<div style="color:#64748b;font-size:12px;">暂无系列数据</div>') +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';

          // 4. 存储与系统状态栏
          const dbStatusColor = data.system.dbHasError ? '#f87171' : '#94a3b8';
          html += '<div style="background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.06);border-radius:8px;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:11.5px;color:#94a3b8;">' +
            '<span>IndexedDB: javdb_emby_fav (<span style="color:' + dbStatusColor + ';">' + escapeHtml(data.system.dbStatus) + '</span>) | 皮肤版本: v' + escapeHtml(data.system.version) + '</span>' +
            '<span>移动端授权: ' + escapeHtml(data.system.tokenPreview) + '</span>' +
          '</div>';

          html += '</div>';
          container.innerHTML = html;

          const rf = container.querySelector('#stat-btn-refresh');
          if (rf) rf.addEventListener('click', function () { renderPanel(container); });
        } catch (err) {
          container.innerHTML = '<div style="padding:30px;text-align:center;color:#ef4444;">统计加载失败: ' + escapeHtml((err && err.message) || String(err || '未知错误')) + '</div>';
        }
      }

      return {
        collectStats: collectStats,
        renderPanel: renderPanel,
        showModal: function () {
          if (typeof openSettingsPanel === 'function') openSettingsPanel('diagnostics');
        }
      };
    })();
  }

  function createActressService(ctx) {
    const {
      gmHttp
    } = ctx;
    return {
      _cacheKey: 'jhs_actress_info_v3',
      _aliasCacheKey: 'jhs_actress_aliases_v1',
      _aliasMem: null,
      _inflight: Object.create(null),
      _legacyCleaned: false,

      // 常见简繁/艺名种子分组（运行期由 MediaWiki redirects + langlinks 自动持续扩充）
      _seedAliasGroups: [
        ['三上悠亜', '三上悠亚', '三上悠亞', '鬼頭桃菜'],
        ['河北彩伽', '河北彩花'],
        ['新ありな', '新有菜', '橋本ありな', '橋本有菜', '桥本有菜'],
        ['楓カレン', '楓可憐', '枫可怜', '田中レモン', '田中檸檬', '田中柠檬'],
        ['安齋らら', '安齋拉拉', '安斋拉拉', 'RION', '宇都宮しをん'],
        ['涼森れむ', '涼森玲夢', '凉森玲梦'],
        ['桃乃木かな', '桃乃木香奈'],
        ['明日花キララ', '明日花綺羅', '明日花绮罗'],
        ['相沢みなみ', '相澤南', '相泽南'],
        ['桜空もも', '櫻空桃', '樱空桃'],
        ['明里つむぎ', '明里紬'],
        ['架乃ゆら', '架乃由羅', '架乃由罗'],
        ['小宵こなん', '小宵虎南'],
        ['葵つかさ', '葵司'],
        ['深田えいみ', '深田詠美', '深田咏美'],
        ['高橋しょう子', '高橋聖子', '高桥圣子'],
        ['天使もえ', '天使萌'],
        ['七ツ森りり', '七森莉莉'],
        ['本郷愛', '本鄉愛', '本乡爱', '二階堂夢', '二阶堂梦'],
        ['山手梨愛', '山手梨爱'],
        ['凪ひかる', '凪光', '有栖花あか', '有栖花緋']
      ],

      getLocalCache: function () {
        if (!this._legacyCleaned) {
          this._legacyCleaned = true;
          try {
            localStorage.removeItem('jhs_actress_info_v2');
            localStorage.removeItem('jhs_repo_index_cache');
          } catch (e) {}
        }
        try {
          const raw = localStorage.getItem(this._cacheKey);
          const parsed = raw ? JSON.parse(raw) : {};
          // 自动净化历史版本遗留的 24h 毒化负缓存（清理所有历史未标记 _v4Safe 或已超 10 分钟的 _miss 记录，给女优自愈探测机会）
          const now = Date.now();
          let cleaned = false;
          Object.keys(parsed).forEach(function (k) {
            if (parsed[k] && parsed[k]._miss) {
              if (!parsed[k]._v4Safe || (now - parsed[k]._ts > 10 * 60 * 1000)) {
                delete parsed[k];
                cleaned = true;
              }
            }
          });
          if (cleaned) {
            try { localStorage.setItem(this._cacheKey, JSON.stringify(parsed)); } catch (e) {}
          }
          return parsed;
        } catch (e) { return {}; }
      },
      saveLocalCache: function (cache) {
        try {
          if (cache && typeof cache === 'object') {
            const keys = Object.keys(cache);
            if (keys.length > 300) {
              for (let i = 0; i < 60 && i < keys.length; i++) delete cache[keys[i]];
            }
          }
          localStorage.setItem(this._cacheKey, JSON.stringify(cache));
        } catch (e) {}
      },

      _cleanActorName: function (n) {
        return String(n || '').replace(/[\s\u2640\u2642]+/g, '').trim();
      },

      _splitNameCandidates: function (rawName) {
        const text = String(rawName || '').trim();
        if (!text) return [];
        const seen = new Set();
        const out = [];
        const push = function (v) {
          const s = String(v || '').replace(/[\u2640\u2642]/g, '').trim();
          if (s && !seen.has(s)) { seen.add(s); out.push(s); }
        };
        // 优先保留括弧前主艺名，再拆分别名片段
        const beforeParen = text.split(/[（(]/)[0].trim();
        if (beforeParen && !/[,，\/|]/.test(beforeParen)) push(beforeParen);
        text.split(/[,，\/|()（）]+/).forEach(push);
        push(text);
        return out;
      },

      _ensureAliasMap: function () {
        if (this._aliasMem) return this._aliasMem;
        const map = Object.create(null);
        const addGroup = function (group) {
          const cleanGroup = [];
          const seen = new Set();
          for (let i = 0; i < group.length; i++) {
            const item = String(group[i] || '').replace(/[\u2640\u2642]/g, '').trim();
            if (item && !seen.has(item)) { seen.add(item); cleanGroup.push(item); }
          }
          if (cleanGroup.length < 2) return;
          for (let i = 0; i < cleanGroup.length; i++) {
            const k = cleanGroup[i];
            const set = new Set(map[k] || []);
            for (let j = 0; j < cleanGroup.length; j++) {
              if (cleanGroup[j] !== k) set.add(cleanGroup[j]);
            }
            map[k] = Array.from(set);
          }
        };
        this._seedAliasGroups.forEach(addGroup);
        try {
          const stored = JSON.parse(localStorage.getItem(this._aliasCacheKey) || '{}');
          if (stored && typeof stored === 'object') {
            Object.keys(stored).forEach(function (k) {
              if (Array.isArray(stored[k])) addGroup([k].concat(stored[k]));
            });
          }
        } catch (e) {}
        this._aliasMem = map;
        return map;
      },

      recordAliasGroup: function (names) {
        if (!Array.isArray(names) || names.length < 2) return;
        const map = this._ensureAliasMap();
        const unique = [];
        const seen = new Set();
        for (let i = 0; i < names.length; i++) {
          const v = String(names[i] || '').replace(/[\u2640\u2642]/g, '').trim();
          if (v && !seen.has(v)) { seen.add(v); unique.push(v); }
        }
        if (unique.length < 2) return;
        let changed = false;
        for (let i = 0; i < unique.length; i++) {
          const k = unique[i];
          const prev = map[k] || [];
          const nextSet = new Set(prev);
          for (let j = 0; j < unique.length; j++) {
            if (unique[j] !== k) nextSet.add(unique[j]);
          }
          if (nextSet.size !== prev.length) {
            map[k] = Array.from(nextSet);
            changed = true;
          }
        }
        if (changed) {
          try {
            const obj = {};
            const keys = Object.keys(map).slice(-600);
            keys.forEach(function (k) { obj[k] = map[k]; });
            localStorage.setItem(this._aliasCacheKey, JSON.stringify(obj));
          } catch (e) {}
        }
      },

      getAliases: function (name) {
        const map = this._ensureAliasMap();
        const candidates = this._splitNameCandidates(name);
        const out = [];
        const seen = new Set();
        const add = function (v) {
          if (v && !seen.has(v)) { seen.add(v); out.push(v); }
        };
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          const compact = this._cleanActorName(c);
          const list1 = map[c];
          const list2 = compact && compact !== c ? map[compact] : null;
          if (Array.isArray(list1)) list1.forEach(add);
          if (Array.isArray(list2)) list2.forEach(add);
        }
        return out;
      },

      _cleanWikiCellText: function (el) {
        if (!el) return '';
        try {
          const clone = el.cloneNode(true);
          clone.querySelectorAll('sup, style, script, .reference, .noprint, [style*="display:none"], [style*="display: none"]').forEach(function (n) {
            n.remove();
          });
          clone.querySelectorAll('br').forEach(function (br) {
            br.replaceWith(' ');
          });
          return (clone.textContent || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
        } catch (e) {
          return (el.textContent || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
        }
      },

      parseWikiInfobox: function (doc, wikiUrl) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return null;
        const rows = doc.querySelectorAll('table.infobox tr, .infobox tr');
        let birthday = '', age = '', height = '', heightFromMetric = false;
        let weight = '', threeSizeText = '', threeSizeFromMetric = false;
        let braSize = '', activeRaw = '', retireRaw = '';

        for (let i = 0; i < rows.length; i++) {
          const tr = rows[i];
          const th = tr.querySelector('th');
          const td = tr.querySelector('td');
          if (!th || !td) continue;
          const label = this._cleanWikiCellText(th).replace(/\s+/g, '');
          if (!label) continue;
          const val = this._cleanWikiCellText(td);
          if (!val) continue;

          if (/^(生年月日|出生(?:日期|年月)?|誕生日|生日)$/.test(label)) {
            const cleanDate = val.replace(/^\(?\d{4}-\d{2}-\d{2}\)?\s*/, '').trim();
            const dm = cleanDate.match(/(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}[./-]\d{1,2}[./-]\d{1,2})/);
            if (dm && !birthday) {
              birthday = dm[1].replace(/\s+/g, '');
            } else if (!birthday) {
              birthday = cleanDate.replace(/[（(]\s*\d{1,3}\s*[歳岁歲]\s*[）)]/g, '').trim();
            }
            if (!age) {
              const am = cleanDate.match(/[（(]\s*(\d{1,3})\s*[歳岁歲]/);
              if (am) age = am[1] + '岁';
            }
            continue;
          }

          if (/^(現年齢|現年齡|年齢|年齡|年紀|年纪)$/.test(label)) {
            const am = val.match(/(\d{1,3})\s*[歳岁歲]?/);
            if (am) {
              const n = parseInt(am[1], 10);
              if (n >= 15 && n <= 99) age = n + '岁';
            }
            continue;
          }

          if (/身長|身高/.test(label)) {
            const hasImperial = /\b(?:ft|in|inch|inches|lb|lbs)\b|英寸|英尺|磅/i.test(val);
            const hm = val.match(/(\d{2,3}(?:\.\d+)?)\s*(?:cm|厘米|公分)/i);
            if (hm && (!height || !heightFromMetric)) {
              height = hm[1] + 'cm';
              heightFromMetric = true;
            } else if (!height && !hasImperial) {
              const rawNum = val.match(/\b(1[3-9]\d|20\d)\b/);
              if (rawNum) height = rawNum[1] + 'cm';
            }
            const wm = val.match(/(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤)/i);
            if (wm && !weight) weight = wm[1] + 'kg';
            continue;
          }

          if (/体重|體重/.test(label)) {
            const wm = val.match(/(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤)/i);
            if (wm && !weight) weight = wm[1] + 'kg';
            continue;
          }

          if (/スリーサイズ|三围|三圍|体型/.test(label)) {
            const hasMetricUnit = /cm|厘米|公分/i.test(val);
            const hasImperial = /\b(?:in|inch|inches)\b|英寸/i.test(val);
            if (hasImperial && !hasMetricUnit) continue;
            const m3 = val.match(/(\d{2,3})\s*[-–—~～\/]\s*(\d{2,3})\s*[-–—~～\/]\s*(\d{2,3})/) ||
                       val.match(/B\s*(\d{2,3})[^0-9]{1,8}W\s*(\d{2,3})[^0-9]{1,8}H\s*(\d{2,3})/i);
            if (m3 && (!threeSizeText || (hasMetricUnit && !threeSizeFromMetric))) {
              const b = parseInt(m3[1], 10), w = parseInt(m3[2], 10), h = parseInt(m3[3], 10);
              // 仅采信厘米级三围（英寸行约 20-45，公制胸/臀通常 >= 50）
              if (b >= 50 && h >= 50) {
                threeSizeText = b + '-' + w + '-' + h;
                threeSizeFromMetric = hasMetricUnit;
              }
            }
            continue;
          }

          if (/ブラサイズ|罩杯|カップ/.test(label)) {
            const normalized = val.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) {
              return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
            }).trim();
            const cm = normalized.match(/\b([A-Za-z](?:\s*-\s*\d{2,3})?)\b/);
            if (cm && !braSize) {
              braSize = cm[1].replace(/\s+/g, '').toUpperCase() + '罩杯';
            }
            continue;
          }

          if (/^(活動期間|活動時期|活躍年代|活跃年代|デビュー|出道)/.test(label)) {
            if (!activeRaw) activeRaw = val;
            continue;
          }

          if (/活動内容|活動領域|職業|职业/.test(label)) {
            if (!activeRaw && /\d{4}/.test(val)) activeRaw = val;
            continue;
          }

          if (/^(引退|退役|引退日)$/.test(label)) {
            if (!retireRaw) retireRaw = val;
          }
        }

        // 若页面未单列現年齢，则按公历出生年月日兜底计算当前年龄
        if (!age && birthday) {
          const bm = birthday.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
          if (bm) {
            const by = parseInt(bm[1], 10), bmo = parseInt(bm[2], 10), bd = parseInt(bm[3], 10);
            if (by > 1940 && by < new Date().getFullYear()) {
              const now = new Date();
              let calcAge = now.getFullYear() - by;
              if ((now.getMonth() + 1) < bmo || ((now.getMonth() + 1) === bmo && now.getDate() < bd)) calcAge--;
              if (calcAge >= 15 && calcAge <= 99) age = calcAge + '岁';
            }
          }
        }

        if (!birthday && !age && !height && !threeSizeText && !braSize && !activeRaw && !retireRaw) {
          return null;
        }

        const bodyText = this._getWikiBodyText(doc);
        const bodyRetired = /元AV女優|元セクシー女優|AV引退|AV女優を引退|完全引退|前AV女[優优]|已引退|正式引退/.test(bodyText);
        return {
          birthday: birthday,
          age: age,
          height: height,
          weight: weight,
          threeSizeText: threeSizeText,
          braSize: braSize,
          activeRaw: activeRaw,
          retireRaw: retireRaw,
          bodyRetired: bodyRetired,
          url: wikiUrl
        };
      },

      _getWikiBodyText: function (doc) {
        if (!doc || typeof doc.querySelector !== 'function') return '';
        const el = doc.querySelector('.mw-parser-output') || doc.querySelector('#mw-content-text') || doc.body;
        return el ? (el.textContent || '') : '';
      },

      _isActressWikiBody: function (bodyText) {
        return /AV|女優|女优|成人影片|色情片|寫真偶像|写真偶像|セクシー|グラビア|モデル|アイドル/i.test(String(bodyText || ''));
      },

      _wikiCharFoldMap: {
        '亜': '亚', '亞': '亚', '愛': '爱', '綾': '绫', '嵐': '岚', '伊': '伊', '稲': '稻',
        '宇': '宇', '雲': '云', '栄': '荣', '榮': '荣', '絵': '绘', '繪': '绘', '桜': '樱',
        '櫻': '樱', '奥': '奥', '奧': '奥', '華': '华', '菓': '果', '海': '海',
        '寛': '宽', '観': '观', '綺': '绮', '輝': '辉', '義': '义', '久': '久',
        '響': '响', '暁': '晓', '曉': '晓', '橋': '桥', '恵': '惠', '経': '经', '結': '结',
        '健': '健', '見': '见', '原': '原', '広': '广', '廣': '广', '香': '香', '黒': '黑',
        '菜': '菜', '崎': '崎', '咲': '咲', '紗': '纱', '実': '实', '實': '实',
        '寿': '寿', '壽': '寿', '樹': '树', '純': '纯', '緒': '绪', '小': '小', '松': '松',
        '鬆': '松', '条': '条', '條': '条', '城': '城', '真': '真', '眞': '真', '神': '神',
        '瀬': '濑', '瀨': '濑', '聖': '圣', '斉': '齐', '齊': '齐', '静': '静', '靜': '静',
        '雪': '雪', '千': '千', '早': '早', '蒼': '苍', '沢': '泽', '澤': '泽', '達': '达',
        '知': '知', '竹': '竹', '中': '中', '長': '长', '津': '津', '鶴': '鹤', '天': '天',
        '田': '田', '東': '东', '桃': '桃', '藤': '藤', '奈': '奈', '南': '南', '二': '二',
        '乃': '乃', '馬': '马', '梅': '梅', '白': '白', '美': '美', '浜': '滨', '濱': '滨',
        '富': '富', '風': '风', '福': '福', '文': '文', '穂': '穗', '歩': '步', '望': '望',
        '麻': '麻', '舞': '舞', '夢': '梦', '明': '明', '木': '木', '野': '野', '優': '优',
        '由': '由', '祐': '佑', '悠': '悠', '有': '有', '陽': '阳', '遙': '遥', '遥': '遥',
        '藍': '蓝', '蘭': '兰', '梨': '梨', '理': '理', '里': '里', '龍': '龙', '竜': '龙',
        '涼': '凉', '凜': '凛', '怜': '怜', '憐': '怜', '鈴': '铃', '麗': '丽', '蓮': '莲',
        '恋': '恋', '戀': '恋', '詠': '咏', '織': '织', '絢': '绚', '紬': '紬', '飛': '飞',
        '鳥': '鸟', '島': '岛', '嶋': '岛', '鳳': '凤', '詩': '诗', '葉': '叶',
        '陰': '阴', '國': '国', '国': '国', '圓': '圆',
        '園': '园', '萬': '万', '與': '与', '為': '为', '樂': '乐', '書': '书', '會': '会',
        '學': '学', '藝': '艺', '開': '开', '門': '门', '間': '间', '關': '关',
        '電': '电', '青': '青', '紅': '红', '緑': '绿', '綠': '绿', '金': '金',
        '銀': '银', '鐵': '铁', '高': '高', '新': '新', '古': '古',
        '買': '买', '賣': '卖', '車': '车', '西': '西', '北': '北'
      },

      _stripWikiDisambig: function (title) {
        return String(title || '').replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim();
      },

      _normalizeWikiTitleForMatch: function (title) {
        const base = this._stripWikiDisambig(title).replace(/[\s·・\u2640\u2642]+/g, '');
        if (!base) return '';
        const map = this._wikiCharFoldMap;
        let out = '';
        for (let i = 0; i < base.length; i++) {
          const ch = base[i];
          out += map[ch] || ch;
        }
        return out.toLowerCase();
      },

      _isWikiTitleCandidateMatch: function (wikiTitle, candidates) {
        const target = this._normalizeWikiTitleForMatch(wikiTitle);
        if (!target || !Array.isArray(candidates)) return false;
        for (let i = 0; i < candidates.length; i++) {
          const candNorm = this._normalizeWikiTitleForMatch(candidates[i]);
          if (candNorm && candNorm === target) return true;
        }
        return false;
      },

      _fetchWikiDoc: async function (lang, title) {
        if (!title) return null;
        // 1. 优先采用官方 MediaWiki parse API（带 origin=* 原生支持跨域 CORS，轻量直达纯 Infobox 内容）
        const apiUrl = 'https://' + lang + '.wikipedia.org/w/api.php?action=parse&page=' +
          encodeURIComponent(title) + '&redirects=1&prop=text&format=json&origin=*';
        let apiErr = null;
        try {
          let json = null;
          try {
            const txt = await (typeof gmHttp !== 'undefined'
              ? gmHttp.get(apiUrl, undefined, { anonymous: true })
              : fetch(apiUrl, { credentials: 'omit' }).then(function (r) {
                if (!r.ok) { const he = new Error('HTTP ' + r.status); he.status = r.status; throw he; }
                return r.text();
              }));
            if (txt) json = typeof txt === 'string' ? JSON.parse(txt) : txt;
          } catch (err) {
            apiErr = err;
            if (!err || err.status !== 429) {
              try {
                const resp = await fetch(apiUrl, { credentials: 'omit' });
                if (resp.ok) {
                  json = await resp.json();
                  apiErr = null;
                } else {
                  const he = new Error('HTTP ' + resp.status);
                  he.status = resp.status;
                  apiErr = he;
                }
              } catch (fErr) {
                apiErr = fErr || apiErr;
              }
            }
          }
          if (json) {
            if (json.error) {
              const errCode = String(json.error.code || '');
              // 仅 missingtitle / invalidtitle 确认为查无词条；其余错误转走 HTML 退路或按失败处理
              if (errCode === 'missingtitle' || errCode === 'invalidtitle') {
                return null;
              }
              if (errCode === 'ratelimited') {
                const rlErr = new Error('Wikipedia API ratelimited');
                rlErr.code = 'RATE_LIMIT';
                throw rlErr;
              }
              apiErr = new Error('Wikipedia API error: ' + errCode);
            } else if (json.parse && json.parse.text && json.parse.text['*']) {
              const doc = new DOMParser().parseFromString(json.parse.text['*'], 'text/html');
              const resolvedTitle = json.parse.title || title;
              const wikiUrl = 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(resolvedTitle);
              return { doc: doc, url: wikiUrl, title: resolvedTitle };
            } else {
              apiErr = new Error('INVALID_WIKI_API_RESPONSE');
            }
          }
        } catch (e) {
          if (e && e.code === 'RATE_LIMIT') throw e;
          apiErr = e;
        }

        // 2. 降级兜底：直接抓取维基条目完整 HTML 页面（遇限流 429 直接抛错，不追加请求）
        if (apiErr && (apiErr.status === 429 || apiErr.code === 'RATE_LIMIT')) {
          throw apiErr;
        }
        const url = 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(title);
        try {
          const html = await gmHttp.get(url, undefined, { anonymous: true });
          if (!html) throw new Error('EMPTY_WIKI_HTML');
          const doc = new DOMParser().parseFromString(html, 'text/html');
          if (doc.querySelector('#noarticletext')) return null;
          const heading = doc.querySelector('#firstHeading');
          const resolvedTitle = (heading ? heading.textContent.trim() : '') || title;
          return { doc: doc, url: url, title: resolvedTitle };
        } catch (e) {
          if (e && e.status === 404) return null; // 404 同样可确认为词条不存在
          throw (e || apiErr || new Error('WIKI_FETCH_FAILED'));
        }
      },

      _fetchJson: async function (url) {
        let primaryErr = null;
        try {
          const txt = await gmHttp.get(url, undefined, { anonymous: true });
          if (!txt) throw new Error('EMPTY_JSON');
          return typeof txt === 'string' ? JSON.parse(txt) : txt;
        } catch (e) {
          primaryErr = e;
          if (e && e.status === 429) throw e;
        }
        try {
          const r = await fetch(url, { credentials: 'omit' });
          if (!r.ok) {
            const he = new Error('HTTP ' + r.status);
            he.status = r.status;
            throw he;
          }
          return await r.json();
        } catch (fe) {
          throw (fe || primaryErr || new Error('FETCH_JSON_FAILED'));
        }
      },

      _resolveZhAndJaTitle: async function (candidates) {
        const titles = candidates.slice(0, 5).filter(Boolean);
        if (!titles.length) return { jaTitle: '', zhTitle: '' };
        const apiUrl = 'https://zh.wikipedia.org/w/api.php?action=query&titles=' +
          encodeURIComponent(titles.join('|')) +
          '&redirects=1&converttitles=1&prop=langlinks&lllang=ja&format=json&origin=*';
        const data = await this._fetchJson(apiUrl);
        if (data && data.error) {
          const apiErr = new Error('WIKI_API_ERROR: ' + (data.error.code || 'unknown'));
          apiErr.wikiErrorCode = data.error.code || 'unknown';
          throw apiErr;
        }
        if (!data || !data.query || !data.query.pages) return { jaTitle: '', zhTitle: '' };
        const pages = Object.values(data.query.pages);
        let jaTitle = '', zhTitle = '';
        for (let i = 0; i < pages.length; i++) {
          const p = pages[i];
          if (!p || p.missing !== undefined) continue;
          if (!zhTitle && p.title) zhTitle = p.title;
          if (!jaTitle && Array.isArray(p.langlinks) && p.langlinks.length) {
            const ll = p.langlinks[0];
            const t = ll['*'] || ll.title || '';
            if (t) jaTitle = t;
          }
        }
        return { jaTitle: jaTitle, zhTitle: zhTitle };
      },

      _searchWikiTitles: async function (lang, query) {
        if (!query) return [];
        const apiUrl = 'https://' + lang + '.wikipedia.org/w/api.php?action=opensearch&search=' +
          encodeURIComponent(query) + '&limit=5&namespace=0&format=json&origin=*';
        const data = await this._fetchJson(apiUrl);
        if (data && data.error) {
          const apiErr = new Error('WIKI_API_ERROR: ' + (data.error.code || 'unknown'));
          apiErr.wikiErrorCode = data.error.code || 'unknown';
          throw apiErr;
        }
        return (Array.isArray(data) && Array.isArray(data[1]))
          ? data[1].filter(function (t) { return typeof t === 'string' && t.trim(); })
          : [];
      },

      _searchWikiTitle: async function (lang, query) {
        const list = await this._searchWikiTitles(lang, query);
        return list[0] || '';
      },

      lookupWiki: async function (name) {
        if (!name) return null;
        const baseCands = this._splitNameCandidates(name);
        const aliasCands = this.getAliases(name);
        const allCands = [];
        const seen = new Set();
        baseCands.concat(aliasCands).forEach(function (c) {
          if (c && !seen.has(c)) { seen.add(c); allCands.push(c); }
        });

        // 日语维基优先尝试含假名候选，减少无谓 404
        const jaFirst = allCands.slice().sort(function (a, b) {
          const aKana = /[\u3040-\u30ff]/.test(a) ? 0 : 1;
          const bKana = /[\u3040-\u30ff]/.test(b) ? 0 : 1;
          return aKana - bKana;
        });

        let hadRequestError = false;
        const triedJa = new Set();
        const tryJaPage = async (title) => {
          if (!title || triedJa.has(title)) return null;
          triedJa.add(title);
          const res = await this._fetchWikiDoc('ja', title);
          if (!res) return null;
          const parsed = this.parseWikiInfobox(res.doc, res.url);
          if (parsed) {
            const heading = res.doc.querySelector('#firstHeading');
            const resolvedTitle = this._stripWikiDisambig(res.title || (heading ? heading.textContent.trim() : '') || title);
            this.recordAliasGroup(baseCands.concat([this._stripWikiDisambig(title), resolvedTitle]));
          }
          return parsed;
        };

        // 1. 直查日文维基（最多尝试 2 个高概率候选，避免连串 404）
        for (let i = 0; i < jaFirst.length && i < 2; i++) {
          try {
            const hit = await tryJaPage(jaFirst[i]);
            if (hit) return hit;
          } catch (e) {
            hadRequestError = true;
          }
        }

        // 2. 通过中文维基 MediaWiki API (redirects + converttitles + langlinks=ja) 桥接标准日文词条
        let bridged = { jaTitle: '', zhTitle: '' };
        try {
          bridged = await this._resolveZhAndJaTitle(allCands);
        } catch (e) {
          hadRequestError = true;
        }
        if (bridged.jaTitle) {
          try {
            const hit = await tryJaPage(bridged.jaTitle);
            if (hit) {
              this.recordAliasGroup(allCands.concat([this._stripWikiDisambig(bridged.zhTitle), this._stripWikiDisambig(bridged.jaTitle)]));
              return hit;
            }
          } catch (e) {
            hadRequestError = true;
          }
        }

        // 3a. 若中文维基桥接直接命中准确词条，读取其 Infobox
        if (bridged.zhTitle) {
          try {
            const zhRes = await this._fetchWikiDoc('zh', bridged.zhTitle);
            if (zhRes) {
              const parsedZh = this.parseWikiInfobox(zhRes.doc, zhRes.url);
              if (parsedZh) {
                const resolvedZh = this._stripWikiDisambig(zhRes.title || bridged.zhTitle);
                this.recordAliasGroup(baseCands.concat([this._stripWikiDisambig(bridged.zhTitle), resolvedZh]));
                return parsedZh;
              }
            }
          } catch (e) {
            hadRequestError = true;
          }
        } else {
          // 3b. 中文 opensearch 兜底：必须归一化基础词条名匹配候选且正文含演艺/女优关键词，杜绝前缀命中张冠李戴
          try {
            const zhMatches = await this._searchWikiTitles('zh', baseCands[0] || name);
            for (let i = 0; i < zhMatches.length; i++) {
              const zhCand = zhMatches[i];
              if (!this._isWikiTitleCandidateMatch(zhCand, allCands)) continue;
              try {
                const zhRes = await this._fetchWikiDoc('zh', zhCand);
                if (!zhRes) continue;
                const bodyText = this._getWikiBodyText(zhRes.doc);
                if (!this._isActressWikiBody(bodyText)) continue;
                const parsedZh = this.parseWikiInfobox(zhRes.doc, zhRes.url);
                if (parsedZh) {
                  const resolvedZh = this._stripWikiDisambig(zhRes.title || zhCand);
                  if (this._isWikiTitleCandidateMatch(resolvedZh, allCands)) {
                    this.recordAliasGroup(baseCands.concat([resolvedZh]));
                  }
                  return parsedZh;
                }
              } catch (errDoc) {
                hadRequestError = true;
              }
            }
          } catch (errSearch) {
            hadRequestError = true;
          }
        }

        // 4. 最后尝试日文 opensearch 并同时校验词条名匹配 + 正文含演艺/女优关键词
        try {
          const jaMatches = await this._searchWikiTitles('ja', baseCands[0] || name);
          for (let i = 0; i < jaMatches.length; i++) {
            const jaCand = jaMatches[i];
            if (!jaCand || triedJa.has(jaCand) || !this._isWikiTitleCandidateMatch(jaCand, allCands)) continue;
            triedJa.add(jaCand);
            try {
              const res = await this._fetchWikiDoc('ja', jaCand);
              if (!res) continue;
              const bodyText = this._getWikiBodyText(res.doc);
              if (!this._isActressWikiBody(bodyText)) continue;
              const parsed = this.parseWikiInfobox(res.doc, res.url);
              if (parsed) {
                const resolvedJa = this._stripWikiDisambig(res.title || jaCand);
                if (this._isWikiTitleCandidateMatch(resolvedJa, allCands)) {
                  this.recordAliasGroup(baseCands.concat([resolvedJa]));
                }
                return parsed;
              }
            } catch (errDoc) {
              hadRequestError = true;
            }
          }
        } catch (errSearchJa) {
          hadRequestError = true;
        }

        if (hadRequestError) {
          throw new Error('WIKI_LOOKUP_FAILED');
        }
        return null;
      },

      computeStatus: function (data) {
        if (!data) return '现役';
        const retireRaw = (data.retireRaw || '').trim();
        if (retireRaw && retireRaw !== '―' && retireRaw !== '-' && retireRaw !== '?' && retireRaw !== '？') return '引退';
        if (data.bodyRetired) return '引退';
        const activeRaw = data.activeRaw || '';
        if (!activeRaw) return '现役';
        if (/引退|退役/.test(activeRaw)) return '引退';
        if (/現在|現役|活動中|継続中/.test(activeRaw)) return '现役';
        const years = activeRaw.match(/\d{4}/g);
        if (!years || years.length < 2) return '现役';
        const endYear = parseInt(years[years.length - 1], 10);
        if (isNaN(endYear)) return '现役';
        const mmMatch = activeRaw.match(new RegExp(endYear + "\\D+?(\\d{1,2})月"));
        const endMonth = mmMatch ? (parseInt(mmMatch[1], 10) - 1) : 11;
        const endDate = new Date(endYear, endMonth + 1, 0);
        const halfYearAgo = new Date();
        halfYearAgo.setMonth(halfYearAgo.getMonth() - 6);
        return endDate < halfYearAgo ? '引退' : '现役';
      },

      getActressData: async function (name) {
        if (!name) return null;
        const cache = this.getLocalCache();
        const cached = cache[name];
        if (cached && cached._ts) {
          const ageMs = Date.now() - cached._ts;
          if (cached._miss) {
            if (ageMs < 10 * 60 * 1000) return null; // 负缓存严格限制为 10 分钟短缓存，坚决杜绝 24 小时死锁
          } else if (ageMs < 7 * 86400000) {
            return cached;
          }
        }

        if (this._inflight[name]) return this._inflight[name];
        const self = this;
        this._inflight[name] = (async function () {
          try {
            const data = await self.lookupWiki(name);
            const freshCache = self.getLocalCache();
            if (data) {
              data.status = self.computeStatus(data);
              data._ts = Date.now();
              freshCache[name] = data;
              self.saveLocalCache(freshCache);
              return data;
            }
            // 若已有过期的有效资料记录，不以 _miss 覆盖旧档案
            if (cached && !cached._miss) {
              return cached;
            }
            // 仅在全部请求成功完成且明确查无结果时写入短期负缓存（10分钟）
            freshCache[name] = { _miss: true, _v4Safe: true, _ts: Date.now() };
            self.saveLocalCache(freshCache);
            return null;
          } catch (err) {
            // 发生网络/限流/接口异常时绝不写入 _miss 负缓存，并保留过期的有效记录
            return (cached && !cached._miss) ? cached : null;
          } finally {
            delete self._inflight[name];
          }
        })();
        return this._inflight[name];
      }
    };
  }

  function createFavoriteActressManager(ctx) {
    const {
      log,
      toAbsUrl,
      isJavdbUserLoggedIn,
      ACTOR_UNCENSORED_TEXT_RE,
      stripActorUncensoredSuffix,
      parseActorPageMeta,
      isPluginEnabled,
      ActressService,
      showToast
    } = ctx;
    return (function () {
      const STORAGE_KEY = 'javdb_fav_actresses'; // 旧版 localStorage 键，仅作启动并集迁移来源，IDB 写成功后移除
      const META_KEY = 'fav_actresses';
      const LAST_SYNC_KEY = 'javdb_fav_actresses_sync_time';
      const LAST_ATTEMPT_KEY = 'javdb_fav_actresses_sync_attempt'; // 后台自动同步的最近尝试时间（含失败与熔断）
      const LAST_ONLINE_COUNT_KEY = 'javdb_fav_actresses_online_count'; // 最近一次完整同步时线上的演员数（按演员 ID 计）
      const IGNORE_STRINGS = new Set([
        '刪除', '删除', '取消收藏', '收藏', '全部', '演員', '演员', '女優', '女优', '有碼', '有码', '無碼', '无码', '歐美', '欧美', '男優', '男优',
        'censored', 'uncensored', 'western', 'rankings', 'actors', 'actress', 'actresses', 'tags', 'makers', 'series', 'all', 'delete', 'remove', 'follow', 'following', 'unfollow',
        'Censored', 'Uncensored', 'Western', 'Rankings', 'Actors', 'Actress', 'Actresses', 'Tags', 'Makers', 'Series', 'All', 'Delete', 'Remove', 'Follow', 'Following', 'Unfollow',
        'undefined', 'null'
      ]);
      let memFavs = null; // Set of starIds & normalized names
      let loadedFromDb = false;
      let dbReadOk = false;
      let loadPromise = null;
      let writeChain = Promise.resolve(true);
      let resetGen = 0;
      let syncPromise = null;
      const starIdNamesMap = new Map(); // starId -> Set<string>
      const uncollectedStarIds = new Set();

      function absorbRawList(raw, targetSet) {
        let cleaned = false;
        if (!Array.isArray(raw)) return false;
        raw.forEach(function (item) {
          let str = '';
          if (typeof item === 'string') str = item.trim();
          else if (item && typeof item === 'object') {
            if (item.starId) str = String(item.starId).trim();
            else if (item.name) str = String(item.name).trim();
          }
          if (str && !IGNORE_STRINGS.has(str.toLowerCase()) && !IGNORE_STRINGS.has(str) && str.length >= 2) {
            targetSet.add(str);
          } else if (str) {
            cleaned = true;
          }
        });
        return cleaned;
      }

      function getFavSet() {
        if (memFavs) return memFavs;
        memFavs = new Set();
        // 冷启动在 IDB 异步水合完成前，先以旧 localStorage（若有）同步预热内存视图，绝不在顶层同步引用 FAV（TOPLEVEL-NO-TDZ）
        try {
          const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
          absorbRawList(raw, memFavs);
        } catch (e) {}
        return memFavs;
      }

      function persistFavSetWith(mutatorFn) {
        const myResetGen = resetGen;
        writeChain = writeChain.catch(function () { return false; }).then(async function () {
          if (myResetGen !== resetGen) return false;
          if (typeof ctx.FAV === 'undefined' || typeof ctx.FAV.dbSetMeta !== 'function') {
            log('收藏女优保存失败：FAV.dbSetMeta 尚未就绪');
            if (typeof showToast === 'function') {
              try { showToast('❌ 收藏女优保存失败：数据库模块未就绪'); } catch (e) {}
            }
            return false;
          }
          // 在串行链内重读 IndexedDB 最新基线，避免链外快照覆盖并发/跨标签变更
          let base = new Set();
          if (typeof ctx.FAV.dbGetMeta === 'function') {
            try {
              const latestRaw = await ctx.FAV.dbGetMeta(META_KEY);
              if (myResetGen !== resetGen) return false;
              if (Array.isArray(latestRaw)) absorbRawList(latestRaw, base);
            } catch (readErr) {
              log('收藏女优保存前重读 IndexedDB 失败: ' + ((readErr && readErr.message) || readErr));
              if (typeof showToast === 'function') {
                try { showToast('❌ 收藏女优读取失败，已中止覆盖以防丢失数据'); } catch (e) {}
              }
              return false;
            }
          } else {
            const cur = memFavs ? memFavs : getFavSet();
            base = new Set(cur);
          }
          const nextSet = mutatorFn(base);
          if (!nextSet) return true;
          if (myResetGen !== resetGen) return false;
          const arr = Array.from(nextSet);
          try {
            await ctx.FAV.dbSetMeta(META_KEY, arr);
            if (myResetGen !== resetGen) return false;
            memFavs = nextSet;
            return true;
          } catch (err) {
            log('收藏女优保存至 IndexedDB 失败: ' + ((err && err.message) || err));
            if (typeof showToast === 'function') {
              try { showToast('❌ 收藏女优保存失败，请检查浏览器存储权限'); } catch (e) {}
            }
            return false;
          }
        });
        return writeChain;
      }

      function saveFavSet(candidateSet) {
        return persistFavSetWith(function (base) {
          return candidateSet || base;
        });
      }

      async function ensureLoaded() {
        if (loadedFromDb) return getFavSet();
        if (loadPromise) return loadPromise;
        loadPromise = (async function () {
          const merged = getFavSet();
          let hasLegacy = false;
          let cleanedLegacy = false;
          try {
            const rawLsStr = localStorage.getItem(STORAGE_KEY);
            if (rawLsStr !== null) {
              const parsed = JSON.parse(rawLsStr || '[]');
              if (Array.isArray(parsed)) {
                hasLegacy = true;
                if (absorbRawList(parsed, merged)) cleanedLegacy = true;
              }
            }
          } catch (e) {}

          let dbRaw = null;
          let dbOk = false;
          if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.dbGetMeta === 'function') {
            try {
              dbRaw = await ctx.FAV.dbGetMeta(META_KEY);
              dbOk = true;
            } catch (err) {
              log('读取 IndexedDB 收藏女优失败: ' + ((err && err.message) || err));
            }
          }

          let dbChangedByClean = false;
          if (Array.isArray(dbRaw)) {
            if (absorbRawList(dbRaw, merged)) dbChangedByClean = true;
          }
          memFavs = merged;

          if (dbOk) {
            dbReadOk = true;
            const needsPersist = hasLegacy || dbChangedByClean || cleanedLegacy || (!Array.isArray(dbRaw) && merged.size > 0);
            if (needsPersist) {
              const saved = await persistFavSetWith(function (base) {
                merged.forEach(function (x) { base.add(x); });
                return base;
              });
              if (saved) {
                loadedFromDb = true;
                if (hasLegacy) {
                  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
                }
              }
            } else {
              loadedFromDb = true;
            }
          }
          markBadges(document);
          return memFavs;
        })().finally(function () {
          loadPromise = null;
        });
        return loadPromise;
      }

      async function reloadFromDb() {
        resetGen++;
        if (typeof ctx.FAV === 'undefined' || typeof ctx.FAV.dbGetMeta !== 'function') return getFavSet();
        try {
          const dbRaw = await ctx.FAV.dbGetMeta(META_KEY);
          const next = new Set();
          if (Array.isArray(dbRaw)) absorbRawList(dbRaw, next);
          memFavs = next;
          dbReadOk = true;
          loadedFromDb = true;
          markBadges(document);
          return memFavs;
        } catch (err) {
          log('重载 IndexedDB 收藏女优失败: ' + ((err && err.message) || err));
          return getFavSet();
        }
      }

      function resetMemory() {
        resetGen++;
        memFavs = new Set();
        dbReadOk = true;
        loadedFromDb = true;
        starIdNamesMap.clear();
        uncollectedStarIds.clear();
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        markBadges(document);
      }

      function isValidStarId(starId) {
        const sid = String(starId || '').trim();
        return !!(sid && !IGNORE_STRINGS.has(sid) && !IGNORE_STRINGS.has(sid.toLowerCase()));
      }

      function isLikelyStarId(val) {
        return typeof val === 'string' && !IGNORE_STRINGS.has(val) && !IGNORE_STRINGS.has(val.toLowerCase()) &&
          ((/^[A-Za-z0-9_-]{2,12}$/.test(val) && /\d/.test(val)) || (/^[A-Za-z0-9_-]{2,10}$/.test(val) && /[a-z].*[A-Z]/.test(val)));
      }

      function recordStarNames(starId, rawNames) {
        if (!isValidStarId(starId)) return;
        const sid = String(starId).trim();
        let nameSet = starIdNamesMap.get(sid);
        if (!nameSet) {
          if (starIdNamesMap.size >= 1000) {
            const oldest = starIdNamesMap.keys().next().value;
            if (oldest !== undefined) starIdNamesMap.delete(oldest);
          }
          nameSet = new Set();
          starIdNamesMap.set(sid, nameSet);
        }
        (rawNames || []).forEach(function (rawStr) {
          if (!rawStr) return;
          String(rawStr).split(/[,，\/]/).forEach(function (part) {
            const p = part.trim();
            if (!p || p.length < 2 || IGNORE_STRINGS.has(p) || IGNORE_STRINGS.has(p.toLowerCase())) return;
            nameSet.add(p);
            const clean = p.replace(/[\s\u2640\u2642]/g, '');
            if (clean && clean.length >= 2 && !IGNORE_STRINGS.has(clean) && !IGNORE_STRINGS.has(clean.toLowerCase())) {
              nameSet.add(clean);
            }
          });
        });
      }

      function collectActorBasicKeys(starId, extraNames) {
        const keys = [];
        const seen = new Set();
        const push = function (k) {
          const v = String(k || '').trim();
          if (!v || IGNORE_STRINGS.has(v) || IGNORE_STRINGS.has(v.toLowerCase()) || seen.has(v)) return;
          seen.add(v);
          keys.push(v);
        };
        if (isValidStarId(starId)) push(starId);
        (extraNames || []).forEach(function (rawStr) {
          if (!rawStr) return;
          String(rawStr).split(/[,，\/]/).forEach(function (part) {
            const p = part.trim();
            if (!p) return;
            if (p.length >= 2 || (extraNames.length === 1 && p === String(rawStr).trim())) push(p);
            const clean = p.replace(/[\s\u2640\u2642]/g, '');
            if (clean && clean.length >= 2) push(clean);
          });
        });
        return keys;
      }

      function collectActorAliasKeys(starId, extraNames) {
        const keys = [];
        const seen = new Set();
        const queue = [];
        const seenTerms = new Set();
        const push = function (k) {
          const v = String(k || '').trim();
          if (!v || IGNORE_STRINGS.has(v) || IGNORE_STRINGS.has(v.toLowerCase()) || seen.has(v)) return;
          seen.add(v);
          keys.push(v);
        };
        const enqueue = function (raw, allowSingleToken) {
          if (!raw) return;
          String(raw).split(/[,，\/]/).forEach(function (part) {
            const p = part.trim();
            if (!p || IGNORE_STRINGS.has(p) || IGNORE_STRINGS.has(p.toLowerCase())) return;
            if (p.length >= 2 || allowSingleToken) {
              push(p);
              if (!seenTerms.has(p)) { seenTerms.add(p); queue.push(p); }
            }
            const clean = p.replace(/[\s\u2640\u2642]/g, '');
            if (clean && clean.length >= 2 && !IGNORE_STRINGS.has(clean) && !IGNORE_STRINGS.has(clean.toLowerCase())) {
              push(clean);
              if (!seenTerms.has(clean)) { seenTerms.add(clean); queue.push(clean); }
            }
          });
        };
        const sid = isValidStarId(starId) ? String(starId).trim() : '';
        if (sid) {
          push(sid);
          const cachedNames = starIdNamesMap.get(sid);
          if (cachedNames) cachedNames.forEach(function (n) { enqueue(n, false); });
        }
        (extraNames || []).forEach(function (n) { enqueue(n, true); });
        if (typeof ActressService !== 'undefined' && typeof ActressService.getAliases === 'function') {
          let qi = 0;
          while (qi < queue.length && keys.length < 64) {
            const term = queue[qi++];
            try {
              const aliases = ActressService.getAliases(term) || [];
              for (let i = 0; i < aliases.length; i++) {
                enqueue(aliases[i], false);
              }
            } catch (e) {}
          }
        }
        return keys;
      }

      async function persistKeysAfterHydrate(addMode, keys) {
        if (!keys || !keys.length) return true;
        if (!loadedFromDb || !dbReadOk) {
          await ensureLoaded();
        }
        if (!dbReadOk) {
          log('跳过收藏女优写入：IndexedDB 初始读取尚未成功，避免局部集合覆盖已有记录');
          if (typeof showToast === 'function') {
            try { showToast('❌ 收藏女优数据库未就绪，本次修改暂未写入本地'); } catch (e) {}
          }
          return false;
        }
        const saved = await persistFavSetWith(function (nextSet) {
          keys.forEach(function (k) {
            if (addMode) nextSet.add(k); else nextSet.delete(k);
          });
          return nextSet;
        });
        if (saved) markBadges(document);
        return saved;
      }

      function checkNameOrAliasInSet(s, val) {
        if (!val || IGNORE_STRINGS.has(val) || IGNORE_STRINGS.has(val.toLowerCase())) return false;
        if (s.has(val)) return true;
        // 兼容可能带有的 ♀ ♂ 符号或者空格
        const clean = val.replace(/[\s\u2640\u2642]/g, '');
        if (clean && s.has(clean)) return true;

        // 智能别名联动（基于 ActressService 种子映射 + MediaWiki 运行期桥接结果）
        if (typeof ActressService !== 'undefined' && typeof ActressService.getAliases === 'function') {
          const candidates = ActressService.getAliases(val).concat(clean && clean !== val ? ActressService.getAliases(clean) : []);
          for (let i = 0; i < candidates.length; i++) {
            const alias = candidates[i];
            const cleanAlias = alias.replace(/[\s\u2640\u2642]/g, '');
            if (s.has(alias) || (cleanAlias && s.has(cleanAlias))) return true;
          }
        }
        return false;
      }

      function isFavorite(nameOrId, starId) {
        const s = getFavSet();
        const sid = (starId !== undefined && isValidStarId(starId)) ? String(starId).trim() : '';
        if (sid) {
          if (s.has(sid)) return true;
          if (uncollectedStarIds.has(sid)) return false;
          let hasAnyStarId = false;
          for (const k of s) {
            if (isLikelyStarId(k)) { hasAnyStarId = true; break; }
          }
          if (hasAnyStarId) return false;
          return checkNameOrAliasInSet(s, nameOrId ? String(nameOrId).trim() : '');
        }
        if (!nameOrId) return false;
        return checkNameOrAliasInSet(s, String(nameOrId).trim());
      }

      function toggleFavorite(name, starId, extraNames) {
        const sid = isValidStarId(starId) ? String(starId).trim() : '';
        const current = isFavorite(name, sid);
        const willFav = !current;
        const allNames = [];
        if (name) allNames.push(name);
        if (Array.isArray(extraNames)) extraNames.forEach(function (x) { if (x) allNames.push(x); });
        else if (extraNames) allNames.push(extraNames);

        let keys;
        if (willFav) {
          if (sid) {
            recordStarNames(sid, allNames);
            uncollectedStarIds.delete(sid);
          }
          keys = collectActorBasicKeys(sid, allNames);
        } else {
          keys = collectActorAliasKeys(sid, allNames);
          if (sid) {
            uncollectedStarIds.add(sid);
            starIdNamesMap.delete(sid);
          }
        }

        persistKeysAfterHydrate(willFav, keys);
        return willFav;
      }

      // 给指定容器内的所有演员 Chip 与收藏夹卡片头像打上红心徽章 (以 starId 为主, 名字为辅；受「女优信息与收藏标记」开关控制)
      function markBadges(root) {
        const container = root || (typeof document !== 'undefined' ? document : null);
        if (!container || typeof container.querySelectorAll !== 'function') return;
        const showFavHeart = isPluginEnabled('actressInfo');
        container.querySelectorAll('.emby-actor-chip').forEach(function (chip) {
          const name = (chip.getAttribute('data-actor-name') || (chip.querySelector('.nm') ? chip.querySelector('.nm').textContent : '')).trim();
          const href = chip.getAttribute('href') || '';
          const m = href.match(/\/actors\/([^\/\?\#]+)/);
          const starId = m ? m[1] : '';
          if (starId && name) recordStarNames(starId, [name]);
          const ava = chip.querySelector('.ava');
          if (ava) {
            const favored = showFavHeart && isFavorite(name, starId);
            ava.classList.toggle('is-favorite', favored);
          }
        });
        container.querySelectorAll('.efav-actor-badge').forEach(function (badge) {
          const nameEl = badge.querySelector('.efav-actor-name');
          const name = (nameEl ? nameEl.textContent : '').trim();
          const href = badge.getAttribute('data-href') || '';
          const m = href.match(/\/actors\/([^\/\?\#]+)/);
          const starId = m ? m[1] : '';
          if (starId && name) recordStarNames(starId, [name]);
          const favored = showFavHeart && isFavorite(name, starId);
          badge.classList.toggle('is-favorite', favored);
        });
      }

      // 演员个人主页（/actors/{id}）即时嗅探自愈与按钮事件联动
      function autoHarvestActorPage() {
        const m = location.pathname.match(/^\/actors\/([a-zA-Z0-9_-]+)/);
        if (!m) return;
        const starId = m[1];
        if (!isValidStarId(starId)) return;

        const names = [];
        const actorSecNameEl = document.querySelector('.actor-section-name');
        const titleEl = actorSecNameEl || document.querySelector('h2.title strong, .actor-section h2 strong, .actor-info h2 strong, h2.title');
        if (titleEl && titleEl.textContent) {
          titleEl.textContent.split(/[,，\/]/).forEach(function (p) {
            const nm = stripActorUncensoredSuffix(p);
            if (nm) names.push(nm);
          });
        }
        const subTitleEl = document.querySelector('.sub-title, strong.sub-title');
        if (subTitleEl && subTitleEl.textContent) {
          subTitleEl.textContent.split(/[,，\/]/).forEach(function (p) {
            const nm = stripActorUncensoredSuffix(p);
            if (nm) names.push(nm);
          });
        }
        const docTitle = document.title || '';
        if (docTitle.includes('|')) {
          const t = stripActorUncensoredSuffix(docTitle.split('|')[0]);
          if (t && t.length >= 2) names.push(t);
        }
        const primaryCleanName = names[0] || starId;
        recordStarNames(starId, names);

        const pageMeta = parseActorPageMeta(document);
        const avaImgEl = document.querySelector('.actor-section img, .actor-info img, figure.image img, img.avatar');
        const rawAva = avaImgEl ? (avaImgEl.getAttribute('data-javdb-app-cover-orig') || avaImgEl.getAttribute('data-src') || avaImgEl.getAttribute('src') || '') : '';
        const cleanAva = (rawAva && rawAva.indexOf('blob:') !== 0 && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.stripHost === 'function')
          ? ctx.FAV.stripHost(rawAva)
          : (rawAva && rawAva.indexOf('blob:') !== 0 ? rawAva : '');

        const isBtnVisible = function (el) {
          if (!el) return false;
          if (el.style && el.style.display === 'none') return false;
          if (typeof getComputedStyle === 'function') {
            try {
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden') return false;
            } catch (e) {}
          }
          return true;
        };
        const uncollectBtn = document.querySelector('#button-uncollect-actor, a.button-uncollect, a[href*="/uncollect"]');
        const collectBtn = document.querySelector('#button-collect-actor, a.button-collect');
        const isVisiblyCollected = !!(uncollectBtn && isBtnVisible(uncollectBtn));

        if (isVisiblyCollected) {
          // 用户在 JAVDB 上已收藏该演员，等待数据库持久化后更新内存镜像与徽章
          uncollectedStarIds.delete(starId);
          const s = getFavSet();
          const addedKeys = collectActorBasicKeys(starId, names).filter(function (k) { return !s.has(k); });
          if (addedKeys.length) persistKeysAfterHydrate(true, addedKeys);
        }
        if (typeof ctx.FavoriteEntityManager !== 'undefined' && typeof ctx.FavoriteEntityManager.updateActorMeta === 'function') {
          try {
            ctx.FavoriteEntityManager.updateActorMeta(starId, {
              name: primaryCleanName,
              avatar: cleanAva,
              siteCount: pageMeta.siteCount,
              uncensored: pageMeta.uncensored,
              ackNew: true,
              upsertIfMissing: !!(isVisiblyCollected && isJavdbUserLoggedIn())
            });
          } catch (e) {}
        } else if (isVisiblyCollected && typeof ctx.FavoriteEntityManager !== 'undefined' && typeof ctx.FavoriteEntityManager.acknowledgeNew === 'function') {
          try { ctx.FavoriteEntityManager.acknowledgeNew('actors', starId); } catch (e) {}
        }

        // 仅保留页面加载时的只读核验、顺带采数与未读清零；收藏/取消收藏实时写入已由 installListIntercept 响应回包驱动
        if (collectBtn && !collectBtn._favBound) collectBtn._favBound = true;
        if (uncollectBtn && !uncollectBtn._favBound) uncollectBtn._favBound = true;
      }

      // 从 DOM 中提取演员 starId 与名字入库 (超强容错，兼容 JAVDB 各种卡片结构)
      function harvestFromDoc(doc, targetSet, targetIdsSet) {
        const list = doc || document;
        let count = 0;
        const addedKeys = [];
        const seenKeys = new Set();
        const s = targetSet || getFavSet();
        const trackAdd = function (key) {
          if (targetSet) {
            if (!s.has(key)) { s.add(key); count++; }
          } else if (!s.has(key) && !seenKeys.has(key)) {
            seenKeys.add(key);
            addedKeys.push(key);
            count++;
          }
        };

        // 1. 定位所有演员卡片容器
        const structuredActors = [];
        const seenStructIds = Object.create(null);
        const cards = list.querySelectorAll('.box.actor-box, .actor-box, #actors .box, #collection-actors .box, .actors .box');
        cards.forEach(function (card) {
          const mainA = card.querySelector('a[href^="/actors/"]:not([href*="uncollect"])') || card.querySelector('a[href*="/actors/"]');
          if (!mainA) return;
          const href = mainA.getAttribute('href') || '';
          const m = href.match(/\/actors\/([a-zA-Z0-9_-]+)/);
          const starId = m ? m[1] : '';
          if (isValidStarId(starId)) {
            trackAdd(starId);
            if (targetIdsSet) targetIdsSet.add(starId);
            if (!targetSet) uncollectedStarIds.delete(starId);
          }

          // 提取姓名及别名（title 中常包含所有别名，如："田中檸檬, 田中レモン, 楓カレン, 枫花恋"）
          const titleAttr = (mainA.getAttribute('title') || '').trim();
          const strongText = card.querySelector('strong') ? card.querySelector('strong').textContent.trim() : '';
          const imgEl = card.querySelector('img');
          const rawAva = imgEl ? (imgEl.getAttribute('data-javdb-app-cover-orig') || imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '') : '';
          const cleanAva = (rawAva && rawAva.indexOf('blob:') !== 0 && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.stripHost === 'function')
            ? ctx.FAV.stripHost(rawAva)
            : (rawAva && rawAva.indexOf('blob:') !== 0 ? rawAva : '');

          const infoEl = card.querySelector('.info, span.info, .tag');
          const infoTxt = infoEl ? infoEl.textContent.trim() : '';
          const isUnc = ACTOR_UNCENSORED_TEXT_RE.test(infoTxt) ||
            /[（(]\s*(?:無[碼码]|无[碼码]|uncensored)\s*[）)]/i.test(strongText + ' ' + titleAttr);

          const candidateStrings = [];
          if (titleAttr) candidateStrings.push(titleAttr);
          if (strongText) candidateStrings.push(strongText);
          if (isValidStarId(starId) && candidateStrings.length) recordStarNames(starId, candidateStrings);

          const aliases = [];
          candidateStrings.forEach(function (rawStr) {
            const parts = rawStr.split(/[,，\/]/).map(function (p) { return p.trim(); }).filter(Boolean);
            parts.forEach(function (p) {
              const clean = stripActorUncensoredSuffix(p).replace(/[\s\u2640\u2642]/g, '');
              if (clean && clean.length >= 2 && !IGNORE_STRINGS.has(clean)) {
                trackAdd(clean);
                aliases.push(clean);
              }
            });
          });
          if (isValidStarId(starId) && !seenStructIds[starId]) {
            seenStructIds[starId] = 1;
            const cleanPrimary = stripActorUncensoredSuffix(strongText || aliases[0] || starId);
            structuredActors.push({
              id: starId,
              name: cleanPrimary,
              aliases: aliases.filter(function (x) { return x !== cleanPrimary; }),
              avatar: cleanAva,
              siteCount: 0,
              uncensored: isUnc
            });
          }
        });

        // 兜底策略：如果是在非标准列表页，安全提取合规演员链接
        if (cards.length === 0) {
          const links = list.querySelectorAll('a[href*="/actors/"]:not([href*="uncollect"])');
          links.forEach(function (a) {
            const href = a.getAttribute('href') || '';
            const m = href.match(/\/actors\/([a-zA-Z0-9_-]+)/);
            const starId = m ? m[1] : '';
            if (!isValidStarId(starId)) return;
            trackAdd(starId);
            if (targetIdsSet) targetIdsSet.add(starId);
            if (!targetSet) uncollectedStarIds.delete(starId);

            const txt = (a.getAttribute('title') || a.textContent || '').trim();
            if (txt) recordStarNames(starId, [txt]);
            const parts = txt.split(/[,，\/]/).map(function (p) { return p.trim(); }).filter(Boolean);
            parts.forEach(function (p) {
              const clean = p.replace(/[\s\u2640\u2642]/g, '');
              if (clean && clean.length >= 2 && !IGNORE_STRINGS.has(clean)) {
                trackAdd(clean);
              }
            });
          });
        }

        if (!targetSet && addedKeys.length > 0) persistKeysAfterHydrate(true, addedKeys);
        if (structuredActors.length && typeof ctx.FavoriteEntityManager !== 'undefined' && typeof ctx.FavoriteEntityManager.syncActorsMirror === 'function') {
          if (targetSet && Array.isArray(targetSet._embyActorsOut)) {
            structuredActors.forEach(function (it) { targetSet._embyActorsOut.push(it); });
          } else if (!targetSet) {
            ctx.FavoriteEntityManager.syncActorsMirror(structuredActors, false);
          }
        }
        return count;
      }

      // 真正带 credentials: 'same-origin' 与 15s 超时保护的安全拉取
      async function fetchPageHtml(url) {
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(function () {
          try { if (ac) ac.abort(); } catch (e) {}
        }, 15000);
        try {
          const res = await fetch(url, {
            method: 'GET',
            credentials: 'same-origin',
            signal: ac ? ac.signal : undefined,
            headers: {
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'X-Requested-With': 'XMLHttpRequest'
            }
          });
          if (res.status === 401 || res.status === 403) throw new Error('HTTP ' + res.status + ' 拒绝访问（未登录或需人机验证）');
          if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + res.statusText);
          if (res.url) {
            let pathname = '';
            try {
              const origin = (typeof location !== 'undefined' && location && location.origin) ? location.origin : 'https://javdb.com';
              pathname = new URL(res.url, origin).pathname;
            } catch (e) { pathname = String(res.url); }
            if (!/\/users\/collection_actors\b/i.test(pathname)) {
              throw new Error('收藏演员列表页被重定向至其他页面（请确认登录状态）');
            }
          }
          const text = await res.text();
          const head = text.slice(0, 3000);
          if (/cf-challenge|Checking your browser|Just a moment|__cf_chl/i.test(head)) {
            throw new Error('遭遇 Cloudflare 人机验证，请在新标签页打开 JAVDB 完成人机验证');
          }
          if (/<title[^>]*>\s*(?:登入|登录|Sign\s*in)|\/login|\/sign_in/i.test(head) && /password|密碼|密码/i.test(text)) {
            throw new Error('未检测到 JAVDB 登录状态，请先在当前浏览器登录 JAVDB 账号后再同步');
          }
          return text;
        } catch (err) {
          if (err && err.name === 'AbortError') {
            throw new Error('请求收藏演员列表页超时，请稍后重试');
          }
          throw err;
        } finally {
          clearTimeout(timer);
        }
      }

      // 全量同步抓取已收藏演员（支持多达 300 页海量收藏，友好延时防 429 封禁，双向精准同步；在途单例防重）
      function sync(progressCb) {
        if (!isJavdbUserLoggedIn()) {
          return Promise.reject(new Error('未检测到 JAVDB 登录状态，请先在当前浏览器登录 JAVDB 账号后再同步'));
        }
        if (syncPromise) return syncPromise;
        syncPromise = (async function () {
          await ensureLoaded();
          let page = 1;
          let total = 0;
          let fetchedPages = 0;
          const maxPages = 300;
          let nextUrl = '/users/collection_actors';
          let lastErr = null;
          let truncatedByLoop = false;
          const visited = Object.create(null);
          const onlineSet = new Set();
          onlineSet._embyActorsOut = [];
          const onlineIds = new Set(); // 只记演员 ID，供熔断按同口径比较（onlineSet 里还混有姓名与别名）
          const origin = (typeof location !== 'undefined' && location && location.origin) ? location.origin : 'https://javdb.com';

          while (nextUrl && page <= maxPages) {
            let urlKey = String(nextUrl);
            try {
              const parsed = new URL(nextUrl, origin);
              urlKey = parsed.pathname + parsed.search;
            } catch (e) {}
            if (visited[urlKey]) {
              truncatedByLoop = true;
              break;
            }
            visited[urlKey] = 1;

            try {
              if (page > 1) {
                // 友好延时：每页间隔 1200ms，杜绝高频连击触发 Cloudflare 429/403 风控
                await new Promise(function (r) { setTimeout(r, 1200); });
              }
              if (progressCb) progressCb('正在同步第 ' + page + ' 页已收藏女优…');
              const html = await fetchPageHtml(nextUrl);
              fetchedPages++;
              const parser = new DOMParser();
              const doc = parser.parseFromString(html, 'text/html');
              const added = harvestFromDoc(doc, onlineSet, onlineIds);
              total += added;

              // 寻找显式下一页链接
              const nextA = doc.querySelector('.pagination a.pagination-next, a[rel="next"].pagination-next, a.pagination-next:not([disabled]):not(.is-disabled)');
              let foundHref = '';
              if (nextA && nextA.getAttribute('href') && !nextA.getAttribute('href').startsWith('javascript:')) {
                foundHref = nextA.getAttribute('href');
              }

              if (foundHref) {
                nextUrl = toAbsUrl(foundHref);
                page++;
              } else {
                nextUrl = null;
              }
            } catch (err) {
              lastErr = err;
              break;
            }
          }

          if (lastErr && fetchedPages === 0) {
            throw lastErr;
          }

          // 双向收敛：成功完成全量遍历（未触发回路截断或熔断）时，精准同步线上集合（含清空为 0 的情形）
          const isComplete = !lastErr && nextUrl === null && !truncatedByLoop;
          const isTruncated = !lastErr && (nextUrl !== null || truncatedByLoop);
          const cur = getFavSet();
          // 防灾熔断：线上演员数比上次完整同步时断崖式下跌（不足 30%）时不覆盖本地，避免网页临时改版或会话问题清空本地收藏。
          // 比较必须同口径：有数值基线（即使 <10）时以基线为准；无基线记录时退回本地集合大小。
          const rawLast = localStorage.getItem(LAST_ONLINE_COUNT_KEY);
          const hasBaseline = rawLast !== null && rawLast !== '' && !isNaN(Number(rawLast));
          const lastOnlineCount = hasBaseline ? parseInt(rawLast, 10) : 0;
          const isCatastrophicDrop = !lastErr && (hasBaseline
            ? (lastOnlineCount >= 10 && onlineIds.size < Math.floor(lastOnlineCount * 0.3))
            : (cur.size >= 10 && onlineSet.size < Math.floor(cur.size * 0.3)));

          if (!dbReadOk && (!isComplete || isCatastrophicDrop)) {
            throw lastErr || new Error('收藏女优数据库读取失败，已跳过部分同步以防覆盖原有记录');
          }

          const useFullReplace = !!(isComplete && !isCatastrophicDrop);
          const saved = await persistFavSetWith(function (base) {
            if (useFullReplace) {
              return new Set(onlineSet);
            }
            if (onlineSet.size > 0) {
              onlineSet.forEach(function (x) { base.add(x); });
            }
            return base;
          });
          if (!saved) {
            throw new Error('收藏女优写入本地数据库失败，请检查浏览器存储权限后重试');
          }
          dbReadOk = true;
          loadedFromDb = true;
          if (useFullReplace) {
            uncollectedStarIds.clear();
          } else {
            onlineIds.forEach(function (sid) { uncollectedStarIds.delete(sid); });
          }
          const curCount = getCount();
          try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}

          if (useFullReplace) {
            localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
            localStorage.setItem(LAST_ONLINE_COUNT_KEY, String(onlineIds.size));
          }
          if (typeof ctx.FavoriteEntityManager !== 'undefined' && typeof ctx.FavoriteEntityManager.syncActorsMirror === 'function') {
            try { await ctx.FavoriteEntityManager.syncActorsMirror(onlineSet._embyActorsOut || [], useFullReplace); } catch (e) {}
          }
          markBadges(document);
          return {
            complete: useFullReplace,
            truncated: !!isTruncated,
            circuitBroken: !!isCatastrophicDrop,
            error: lastErr ? (lastErr.message || String(lastErr)) : null,
            onlineCount: onlineIds.size,
            localCount: curCount,
            fetchedPages: fetchedPages
          };
        })().finally(function () {
          syncPromise = null;
        });
        return syncPromise;
      }

      // 后台静默同步（每 24 小时至多 1 次）
      async function autoSync() {
        try {
          if (!isJavdbUserLoggedIn()) return; // 严格守卫：未登录不执行后台自动同步
          const last = parseInt(localStorage.getItem(LAST_SYNC_KEY) || '0', 10);
          const lastAttempt = parseInt(localStorage.getItem(LAST_ATTEMPT_KEY) || '0', 10);
          const now = Date.now();
          if (now - last < 24 * 3600 * 1000) return;
          // 失败、中断或熔断不会更新 LAST_SYNC_KEY；没有这层冷却，每次打开页面都会从第 1 页重爬全部关注
          if (now - lastAttempt < 6 * 3600 * 1000) return;
          localStorage.setItem(LAST_ATTEMPT_KEY, String(now));
          await sync();
        } catch (e) {}
      }

      // 穿透传输：真正向 JAVDB 服务端提交收藏/取消收藏请求，实现账号与本地完全双向同步
      async function remoteToggleFavorite(actorName, starId, extraNames) {
        if (!isJavdbUserLoggedIn()) {
          throw new Error('未检测到 JAVDB 登录状态，请先登录 JAVDB 账号');
        }
        const sid = String(starId || '').trim();
        if (!isValidStarId(sid)) {
          throw new Error('未识别到有效演员 ID，无法提交至 JAVDB');
        }
        await ensureLoaded();
        const s = getFavSet();
        const current = isFavorite(actorName, sid);
        const willFav = !current;
        const action = willFav ? 'collect' : 'uncollect';

        // 提取 JAVDB 页面上的 CSRF Token
        const csrfMeta = document.querySelector('meta[name="csrf-token"]');
        const csrf = csrfMeta ? csrfMeta.content : '';

        const bodyData = new URLSearchParams();
        if (csrf) bodyData.append('authenticity_token', csrf);

        const res = await fetch('/actors/' + encodeURIComponent(sid) + '/' + action, {
          method: 'POST',
          credentials: 'same-origin',
          __embySkipIntercept: true,
          headers: {
            'X-CSRF-Token': csrf,
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': '*/*;q=0.5, text/javascript, application/javascript',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
          },
          body: bodyData.toString()
        });

        if (res.redirected || (res.url && /sign_in|login/i.test(res.url)) || res.status === 401 || res.status === 403) {
          throw new Error('未检测到 JAVDB 登录状态，请先登录 JAVDB 账号');
        }
        if (res.status === 422) {
          throw new Error('登录状态或页面安全令牌可能已失效 (HTTP 422)，请刷新页面或重新登录后重试');
        }
        if (!res.ok) {
          throw new Error('JAVDB 响应异常 (HTTP ' + res.status + ')');
        }

        // 服务端成功写入，若初始读取尚未成功则跳过本地覆写并报错，避免返回伪成功
        if (!dbReadOk) {
          log('跳过收藏女优本地写入：IndexedDB 初始读取尚未成功，避免局部集合覆盖已有记录');
          throw new Error('JAVDB 已更新，但本地数据库初始读取未就绪，已跳过本地覆写以防丢失记录');
        }

        const allNames = [];
        if (actorName) allNames.push(actorName);
        if (Array.isArray(extraNames)) extraNames.forEach(function (x) { if (x) allNames.push(x); });
        else if (extraNames) allNames.push(extraNames);

        let keys;
        if (willFav) {
          recordStarNames(sid, allNames);
          uncollectedStarIds.delete(sid);
          keys = collectActorBasicKeys(sid, allNames);
        } else {
          keys = collectActorAliasKeys(sid, allNames);
          uncollectedStarIds.add(sid);
          starIdNamesMap.delete(sid);
        }

        const saved = await persistFavSetWith(function (base) {
          keys.forEach(function (k) {
            if (willFav) base.add(k); else base.delete(k);
          });
          return base;
        });
        if (!saved) {
          if (willFav) {
            uncollectedStarIds.add(sid);
          } else {
            uncollectedStarIds.delete(sid);
            recordStarNames(sid, allNames);
          }
          throw new Error('JAVDB 已更新，但本地保存失败，请检查浏览器存储权限后重试');
        }
        if (typeof ctx.FavoriteEntityManager !== 'undefined' && typeof ctx.FavoriteEntityManager.handleRealtimeCollectWrite === 'function') {
          try {
            let chipAva = '';
            const chipImg = document.querySelector('.emby-actor-chip[href*="/actors/' + sid + '"] img');
            const rawChip = chipImg ? (chipImg.getAttribute('data-official-avatar') || chipImg.getAttribute('src') || '') : '';
            if (rawChip && rawChip.indexOf('blob:') !== 0 && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.stripHost === 'function') {
              chipAva = ctx.FAV.stripHost(rawChip);
            }
            ctx.FavoriteEntityManager.handleRealtimeCollectWrite('actors', sid, willFav, {
              name: stripActorUncensoredSuffix(actorName),
              avatar: chipAva,
              skipActressSync: true
            });
          } catch (e) {}
        }
        if (typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.broadcastFavSync === 'function') {
          try { ctx.FAV.broadcastFavSync('favActresses', 'put'); } catch (e) {}
        }
        markBadges(document);
        return willFav;
      }

      async function applyExternalToggle(starId, willFav, extraNames) {
        const sid = isValidStarId(starId) ? String(starId).trim() : '';
        if (!sid) return false;
        const allNames = [];
        (Array.isArray(extraNames) ? extraNames : (extraNames ? [extraNames] : [])).forEach(function (n) {
          if (n) allNames.push(n);
        });
        let keys;
        if (willFav) {
          recordStarNames(sid, allNames);
          uncollectedStarIds.delete(sid);
          keys = collectActorBasicKeys(sid, allNames);
        } else {
          keys = collectActorAliasKeys(sid, allNames);
          uncollectedStarIds.add(sid);
          starIdNamesMap.delete(sid);
        }
        const saved = await persistKeysAfterHydrate(!!willFav, keys);
        if (saved && typeof ctx.FAV !== 'undefined' && typeof ctx.FAV.broadcastFavSync === 'function') {
          try { ctx.FAV.broadcastFavSync('favActresses', 'put'); } catch (e) {}
        }
        return saved;
      }

      function getRecordedNames(starId) {
        const sid = isValidStarId(starId) ? String(starId).trim() : '';
        if (!sid) return [];
        const set = starIdNamesMap.get(sid);
        return set ? Array.from(set) : [];
      }

      function getCount() {
        return getFavSet().size;
      }

      function dump() {
        return Array.from(getFavSet());
      }

      return {
        isFavorite: isFavorite,
        toggleFavorite: toggleFavorite,
        remoteToggleFavorite: remoteToggleFavorite,
        applyExternalToggle: applyExternalToggle,
        getRecordedNames: getRecordedNames,
        markBadges: markBadges,
        autoHarvestActorPage: autoHarvestActorPage,
        harvestFromDoc: harvestFromDoc,
        sync: sync,
        autoSync: autoSync,
        ensureLoaded: ensureLoaded,
        reloadFromDb: reloadFromDb,
        resetMemory: resetMemory,
        getCount: getCount,
        dump: dump
      };
    })();
  }

  function createJavdbAppCoverService(ctx) {
    const {
      __gmRawXhr,
      STORAGE_KEY,
      isPluginEnabled,
      isDetailPage,
      dfPopup,
      GM_xmlhttpRequest
    } = ctx;
    return (function () {
      const APP_HOST = 'tp.spfcas.com';
      const APP_PREFIX = '/rhe951l4q';
      const IMG_ATTRS = ['src', 'data-src', 'data-original', 'data-lazy-src'];
      const MAX_CONCURRENCY = 4;
      const MAX_BLOB_CACHE = 400;
      const FAIL_RETRY_MS = 60000;
      const MIN_VERIFY_BYTES = 1024;
      const TAIL_SLACK = 64;

      const blobCache = new Map();   // appUrl -> blobUrl
      const inFlight = new Map();    // appUrl -> Promise<blobUrl>
      const failMap = new Map();     // appUrl -> 0 (permanent 403/404) | expireTs
      const dirtySet = new Set();    // appUrls that needed cache-busting retry
      const queue = [];

      let activeCount = 0;
      let pauseDepth = 0;
      let paused = false;
      let started = false;
      let generation = 0;
      let bustSeq = 0;
      let observer = null;

      function isActive() {
        if (!isPluginEnabled('javdbAppCover')) return false;
        if (ctx.enabled) return true;
        try {
          // 首次安装（未写入过皮肤开关键与本插件开关）保持零原生 DOM 侵入；
          // 已使用过皮肤或主动操作过本开关后，关闭皮肤回到原生样式时仍持续替换无水印封面。
          return localStorage.getItem(STORAGE_KEY) !== null ||
                 localStorage.getItem('javdb_plugin_javdbAppCover') !== null;
        } catch (e) {
          return false;
        }
      }

      function isBlocked(appUrl) {
        const exp = failMap.get(appUrl);
        if (exp === undefined) return false;
        if (exp === 0) return true;
        if (Date.now() >= exp) {
          failMap.delete(appUrl);
          return false;
        }
        return true;
      }

      function toAppCoverUrl(rawUrl, preferFullCover) {
        if (!rawUrl || typeof rawUrl !== 'string') return '';
        const trimmed = rawUrl.trim();
        if (!trimmed || trimmed.indexOf('blob:') === 0 || trimmed.indexOf('data:') === 0) return '';
        let u;
        try {
          u = new URL(trimmed, location.href);
        } catch (e) {
          return '';
        }
        const host = u.hostname.toLowerCase();
        if (host !== APP_HOST && !/(?:^|\.)jdbstatic\.com$/i.test(host)) return '';
        const m = u.pathname.match(/^\/(?:rhe951l4q\/)?(covers|small_covers|thumbs)\/([^\/]+)\/([^\/]+)\.jpg$/i);
        if (!m) return '';
        const kind = (preferFullCover || m[1].toLowerCase() === 'covers') ? 'covers' : 'small_covers';
        let part = '', file = '';
        try {
          part = decodeURIComponent(m[2]).toLowerCase();
          file = decodeURIComponent(m[3]);
        } catch (e) {
          return '';
        }
        if (!/^[a-z0-9_-]+$/i.test(part) || !/^[a-z0-9._~-]+$/i.test(file)) return '';
        return 'https://' + APP_HOST + APP_PREFIX + '/' + kind + '/' + encodeURIComponent(part) + '/' + encodeURIComponent(file) + '.jpg';
      }

      function asBytes(buf) {
        if (!buf) return null;
        if (buf instanceof Uint8Array) return buf;
        if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
        if (ArrayBuffer.isView(buf)) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        return null;
      }

      function detectMime(bytes) {
        const b = asBytes(bytes);
        if (!b || b.length < 4) return '';
        if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
        if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
        if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
            b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
          return 'image/webp';
        }
        return '';
      }

      function decodePayload(rawBytes) {
        const b = asBytes(rawBytes);
        if (!b || b.length < 4) throw new Error('Empty App cover payload');
        if (detectMime(b)) return b;
        const key = b[0];
        const out = new Uint8Array(b.length - 1);
        for (let i = 1; i < b.length; i++) {
          out[i - 1] = b[i] ^ key;
        }
        if (!detectMime(out)) throw new Error('Decoded App cover is not a valid image');
        return out;
      }

      function isSofMarker(mk) {
        return mk === 0xC0 || mk === 0xC1 || mk === 0xC2 || mk === 0xC3 ||
               mk === 0xC5 || mk === 0xC6 || mk === 0xC7 ||
               mk === 0xC9 || mk === 0xCA || mk === 0xCB ||
               mk === 0xCD || mk === 0xCE || mk === 0xCF;
      }

      function isCompleteJpeg(b) {
        let pos = 2;
        let seenSof = false;
        let seenSos = false;
        while (pos < b.length) {
          if (b[pos] !== 0xFF) return false;
          while (pos < b.length && b[pos] === 0xFF) pos++;
          if (pos >= b.length) return false;
          const mk = b[pos++];
          if (mk === 0x00) return false;
          if (mk === 0xD9) return seenSof && seenSos && (b.length - pos) <= TAIL_SLACK;
          if (mk === 0xD8 || (mk >= 0xD0 && mk <= 0xD7)) return false;
          if (mk === 0x01) continue;
          if (mk < 0xC0 || pos + 2 > b.length) return false;
          const segLen = (b[pos] << 8) | b[pos + 1];
          if (segLen < 2 || pos + segLen > b.length) return false;
          if (isSofMarker(mk)) seenSof = true;
          pos += segLen;
          if (mk === 0xDA) {
            seenSos = true;
            while (pos < b.length - 1) {
              if (b[pos] !== 0xFF) { pos++; continue; }
              const next = b[pos + 1];
              if (next === 0x00 || (next >= 0xD0 && next <= 0xD7)) { pos += 2; continue; }
              if (next === 0xFF) { pos++; continue; }
              break;
            }
            if (pos >= b.length - 1) return false;
          }
        }
        return false;
      }

      function hasBytesNearEnd(b, sig) {
        const floor = Math.max(0, b.length - TAIL_SLACK);
        for (let i = b.length - sig.length; i >= floor; i--) {
          let match = true;
          for (let j = 0; j < sig.length; j++) {
            if (b[i + j] !== sig[j]) { match = false; break; }
          }
          if (match) return true;
        }
        return false;
      }

      function isCompleteImage(bytes) {
        const b = asBytes(bytes);
        const mime = detectMime(b);
        if (!b || !mime) return false;
        if (b.length < MIN_VERIFY_BYTES) return true;
        if (mime === 'image/jpeg') return isCompleteJpeg(b);
        if (mime === 'image/png') return hasBytesNearEnd(b, [0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82]);
        if (mime === 'image/webp') {
          const riffSize = ((b[4]) | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
          return (riffSize + 8) <= b.length && (riffSize + 8) >= (b.length - TAIL_SLACK);
        }
        return true;
      }

      function freshUrl(url) {
        bustSeq++;
        return url + (url.indexOf('?') === -1 ? '?' : '&') + '_jhs_ac=' + Date.now() + '_' + bustSeq;
      }

      function fetchRawBytes(url) {
        const xhr = __gmRawXhr || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
        if (!xhr) return Promise.reject(new Error('GM_xmlhttpRequest unavailable'));
        return new Promise(function (resolve, reject) {
          xhr({
            method: 'GET',
            url: url,
            responseType: 'arraybuffer',
            anonymous: true,
            timeout: 20000,
            headers: { 'Accept': 'image/jpeg,image/*,*/*' },
            onload: function (res) {
              const st = Number(res && res.status) || 0;
              if (st < 200 || st >= 400) {
                const err = new Error('HTTP ' + st);
                err.missing = (st === 403 || st === 404);
                reject(err);
                return;
              }
              let bytes = asBytes(res && res.response);
              if (!bytes && res && typeof res.responseText === 'string' && res.responseText) {
                bytes = new Uint8Array(res.responseText.length);
                for (let i = 0; i < res.responseText.length; i++) bytes[i] = res.responseText.charCodeAt(i) & 0xFF;
              }
              try {
                resolve(decodePayload(bytes));
              } catch (decErr) {
                decErr.invalidPayload = true;
                reject(decErr);
              }
            },
            onerror: function () { reject(new Error('Network error')); },
            ontimeout: function () { reject(new Error('Timeout')); },
            onabort: function () { reject(new Error('Aborted')); }
          });
        });
      }

      function pumpQueue() {
        if (paused) return;
        while (activeCount < MAX_CONCURRENCY && queue.length > 0) {
          const job = queue.shift();
          activeCount++;
          Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(function () {
            activeCount--;
            pumpQueue();
          });
        }
      }

      function enqueue(run) {
        return new Promise(function (resolve, reject) {
          queue.push({ run: run, resolve: resolve, reject: reject });
          pumpQueue();
        });
      }

      function pause() {
        pauseDepth++;
        paused = true;
      }

      function resume() {
        pauseDepth = Math.max(0, pauseDepth - 1);
        if (pauseDepth === 0) {
          paused = false;
          pumpQueue();
        }
      }

      function storeBlobUrl(appUrl, decodedBytes) {
        const mime = detectMime(decodedBytes) || 'image/jpeg';
        const blobUrl = URL.createObjectURL(new Blob([decodedBytes], { type: mime }));
        blobCache.set(appUrl, blobUrl);
        if (blobCache.size > MAX_BLOB_CACHE) {
          const liveBlobSet = new Set();
          try {
            document.querySelectorAll('img[data-javdb-app-cover]').forEach(function (el) {
              if (el.src && el.src.indexOf('blob:') === 0) liveBlobSet.add(el.src);
            });
            const detailBg = document.getElementById('emby-detail-bg');
            const bgStyle = detailBg && detailBg.style ? detailBg.style.backgroundImage : '';
            const bgMatch = bgStyle ? bgStyle.match(/url\(\s*["']?(blob:[^"')]+)["']?\s*\)/i) : null;
            if (bgMatch && bgMatch[1]) liveBlobSet.add(bgMatch[1]);
          } catch (e) {}
          for (const entry of blobCache.entries()) {
            if (blobCache.size <= MAX_BLOB_CACHE) break;
            if (!liveBlobSet.has(entry[1])) {
              try { URL.revokeObjectURL(entry[1]); } catch (e) {}
              blobCache.delete(entry[0]);
            }
          }
        }
        return blobUrl;
      }

      function loadAppCover(appUrl) {
        if (blobCache.has(appUrl)) return Promise.resolve(blobCache.get(appUrl));
        if (inFlight.has(appUrl)) return inFlight.get(appUrl);
        if (isBlocked(appUrl)) return Promise.reject(new Error('Blocked cover'));

        const myGen = generation;
        const p = enqueue(async function () {
          if (myGen !== generation) {
            const cancelErr = new Error('Cancelled');
            cancelErr.cancelled = true;
            throw cancelErr;
          }
          let decoded = null;
          const initialUrl = dirtySet.has(appUrl) ? freshUrl(appUrl) : appUrl;
          try {
            decoded = await fetchRawBytes(initialUrl);
          } catch (err) {
            if (!err || !err.invalidPayload) throw err;
          }
          if (!decoded || !isCompleteImage(decoded)) {
            dirtySet.add(appUrl);
            const retried = await fetchRawBytes(freshUrl(appUrl));
            if (!isCompleteImage(retried)) {
              const incErr = new Error('Incomplete JPEG after retry');
              incErr.invalidPayload = true;
              throw incErr;
            }
            decoded = retried;
          }
          if (myGen !== generation) {
            const cancelErr2 = new Error('Cancelled');
            cancelErr2.cancelled = true;
            throw cancelErr2;
          }
          return storeBlobUrl(appUrl, decoded);
        });

        inFlight.set(appUrl, p);
        return p.catch(function (err) {
          if (!err || !err.cancelled) {
            if (myGen === generation) {
              failMap.set(appUrl, (err && err.missing) ? 0 : (Date.now() + FAIL_RETRY_MS));
            }
          }
          throw err;
        }).finally(function () {
          if (inFlight.get(appUrl) === p) inFlight.delete(appUrl);
        });
      }

      function extractTargetInfo(img) {
        if (!img || img.tagName !== 'IMG') return null;
        if (img.classList && (img.classList.contains('rucaptcha-image') || img.classList.contains('emby-site-logo'))) return null;
        if (img.hasAttribute('data-official-avatar') || img.hasAttribute('data-gfriends-actress')) return null;
        if (img.closest && img.closest('#emby-df-preview')) return null; // 动态聚焦悬停大图由 upgradePopupImg 独立按原尺寸升级
        for (let i = 0; i < IMG_ATTRS.length; i++) {
          const attr = IMG_ATTRS[i];
          const val = img.getAttribute(attr) || '';
          const appUrl = toAppCoverUrl(val, false);
          if (appUrl) return { attr: attr, origVal: val, appUrl: appUrl };
        }
        return null;
      }

      function syncDetailHeroMirrors(origVal, blobUrl) {
        try {
          if (!isDetailPage()) return;
          const safeOrig = (origVal && String(origVal).indexOf('blob:') !== 0) ? String(origVal) : '';
          const bg = document.getElementById('emby-detail-bg');
          if (bg) {
            if (safeOrig && (!bg.dataset.javdbAppCoverOrig || bg.dataset.javdbAppCoverOrig.indexOf('blob:') === 0)) {
              bg.dataset.javdbAppCoverOrig = safeOrig;
            }
            const nextBg = 'url("' + blobUrl + '")';
            if (bg.style.backgroundImage !== nextBg) bg.style.backgroundImage = nextBg;
          }
          const cbImg = document.querySelector('#emby-compact-bar .ecb-poster img');
          if (cbImg) {
            if (cbImg.dataset.javdbAppCoverOrig && cbImg.dataset.javdbAppCoverOrig.indexOf('blob:') === 0) {
              delete cbImg.dataset.javdbAppCoverOrig;
            }
            const curSrc = cbImg.getAttribute('src') || '';
            const nonBlobCur = (curSrc && curSrc.indexOf('blob:') !== 0) ? curSrc : '';
            const finalOrig = cbImg.dataset.javdbAppCoverOrig || safeOrig || nonBlobCur;
            if (finalOrig && !cbImg.dataset.javdbAppCoverOrig) {
              cbImg.dataset.javdbAppCoverOrig = finalOrig;
            }
            cbImg.dataset.javdbAppCover = '1';
            if (curSrc !== blobUrl) {
              delete cbImg.dataset.imgFbTries;
              if (cbImg.style.display === 'none') cbImg.style.display = '';
              cbImg.setAttribute('src', blobUrl);
            }
          }
        } catch (e) {}
      }

      function applyBlobToImg(img, info, blobUrl) {
        if (!img || !blobUrl) return;
        if (!img.dataset.javdbAppCoverOrig && info.origVal && info.origVal.indexOf('blob:') !== 0) {
          img.dataset.javdbAppCoverOrig = info.origVal;
        }
        img.dataset.javdbAppCover = info.appUrl;
        for (let i = 0; i < IMG_ATTRS.length; i++) {
          const k = IMG_ATTRS[i];
          if (img.getAttribute(k) === info.origVal) {
            img.setAttribute(k, blobUrl);
          }
        }
        if (img.getAttribute('src') !== blobUrl) {
          delete img.dataset.imgFbTries;
          if (img.style.display === 'none') img.style.display = '';
          img.setAttribute('src', blobUrl);
        }
        if (img.classList.contains('video-cover') || (img.closest && img.closest('#emby-detail-hero .poster-wrap, .emby-detail-herocover'))) {
          syncDetailHeroMirrors(img.dataset.javdbAppCoverOrig || info.origVal, blobUrl);
        }
      }

      function processImg(img) {
        if (!isActive() || !img || img.nodeType !== 1) return;
        const info = extractTargetInfo(img);
        if (!info) return;
        const cachedBlob = blobCache.get(info.appUrl);
        if (cachedBlob) {
          if (img.getAttribute('src') !== cachedBlob) applyBlobToImg(img, info, cachedBlob);
          return;
        }
        if (isBlocked(info.appUrl) || img.dataset.javdbAppCoverPending === info.appUrl) return;
        img.dataset.javdbAppCoverPending = info.appUrl;
        loadAppCover(info.appUrl).then(function (blobUrl) {
          delete img.dataset.javdbAppCoverPending;
          if (!isActive() || !img.isConnected) return;
          const cur = extractTargetInfo(img);
          if (cur && cur.appUrl !== info.appUrl) return;
          applyBlobToImg(img, info, blobUrl);
        }).catch(function () {
          delete img.dataset.javdbAppCoverPending;
        });
      }

      function upgradePopupImg(popupImg, origUrl) {
        if (!isActive() || !popupImg || !origUrl) return;
        const safeOrigUrl = (String(origUrl).indexOf('blob:') !== 0) ? String(origUrl) : '';
        if (!safeOrigUrl) return;
        const fullAppUrl = toAppCoverUrl(safeOrigUrl, true);
        if (!fullAppUrl) return;
        // 缓存命中与防重入前即更新预期键与原图属性，阻断前一张卡片在途回调晚到覆盖
        popupImg.dataset.dfExpectedCover = fullAppUrl;
        popupImg.dataset.javdbAppCoverOrig = safeOrigUrl;
        const cached = blobCache.get(fullAppUrl);
        if (cached) {
          popupImg.dataset.javdbAppCover = fullAppUrl;
          delete popupImg.dataset.imgFbTries;
          if (popupImg.style.display === 'none') popupImg.style.display = '';
          if (popupImg.getAttribute('src') !== cached) popupImg.setAttribute('src', cached);
          return;
        }
        if (isBlocked(fullAppUrl)) return;
        loadAppCover(fullAppUrl).then(function (blobUrl) {
          if (!isActive() || popupImg.dataset.dfExpectedCover !== fullAppUrl) return;
          if (typeof dfPopup !== 'undefined' && dfPopup.hidden) return;
          popupImg.dataset.javdbAppCover = fullAppUrl;
          popupImg.dataset.javdbAppCoverOrig = safeOrigUrl;
          delete popupImg.dataset.imgFbTries;
          if (popupImg.style.display === 'none') popupImg.style.display = '';
          if (popupImg.getAttribute('src') !== blobUrl) popupImg.setAttribute('src', blobUrl);
        }).catch(function () {});
      }

      function scanScope(root) {
        if (!isActive()) return;
        const scope = root || document;
        if (scope.nodeType === 1 && scope.tagName === 'IMG') {
          processImg(scope);
          return;
        }
        if (scope.querySelectorAll) {
          scope.querySelectorAll('img').forEach(processImg);
        }
      }

      function restoreImg(img) {
        if (!img || !img.dataset) return;
        const orig = img.dataset.javdbAppCoverOrig || '';
        if (!orig || orig.indexOf('blob:') === 0) return;
        const curSrc = img.getAttribute('src') || '';
        IMG_ATTRS.forEach(function (attr) {
          const v = img.getAttribute(attr);
          if (v === curSrc || (v && v.indexOf('blob:') === 0)) {
            img.setAttribute(attr, orig);
          }
        });
        if (img.getAttribute('src') !== orig) img.setAttribute('src', orig);
        delete img.dataset.imgFbTries;
        if (img.style.display === 'none') img.style.display = '';
        delete img.dataset.javdbAppCover;
        delete img.dataset.javdbAppCoverPending;
        delete img.dataset.javdbAppCoverOrig;
        delete img.dataset.dfExpectedCover;
      }

      function restoreAll() {
        const pickNonBlob = function (el) {
          if (!el) return '';
          const o = (el.dataset && el.dataset.javdbAppCoverOrig) || el.getAttribute('data-javdb-app-cover-orig') || '';
          if (o && o.indexOf('blob:') !== 0) return o;
          const s = el.getAttribute('src') || '';
          return (s && s.indexOf('blob:') !== 0) ? s : '';
        };
        const detailOrig =
          pickNonBlob(document.querySelector('#emby-detail-hero .poster-wrap img')) ||
          pickNonBlob(document.querySelector('.video-detail img.video-cover')) ||
          pickNonBlob(document.querySelector('.emby-detail-herocover img')) ||
          (function () {
            const bgEl = document.getElementById('emby-detail-bg');
            const bgOrig = bgEl && bgEl.dataset ? bgEl.dataset.javdbAppCoverOrig : '';
            return (bgOrig && bgOrig.indexOf('blob:') !== 0) ? bgOrig : '';
          })();

        const cbImg = document.querySelector('#emby-compact-bar .ecb-poster img');
        if (cbImg && (!cbImg.dataset.javdbAppCoverOrig || cbImg.dataset.javdbAppCoverOrig.indexOf('blob:') === 0) && detailOrig) {
          const cbSrc = cbImg.getAttribute('src') || '';
          if (cbSrc.indexOf('blob:') === 0 || cbImg.hasAttribute('data-javdb-app-cover')) {
            cbImg.dataset.javdbAppCoverOrig = detailOrig;
          }
        }

        document.querySelectorAll('img[data-javdb-app-cover], img[data-javdb-app-cover-orig], #emby-compact-bar .ecb-poster img, #emby-df-preview img').forEach(restoreImg);
        const bg = document.getElementById('emby-detail-bg');
        if (bg && bg.dataset.javdbAppCoverOrig) {
          if (bg.dataset.javdbAppCoverOrig.indexOf('blob:') !== 0) {
            bg.style.backgroundImage = 'url("' + bg.dataset.javdbAppCoverOrig + '")';
          }
          delete bg.dataset.javdbAppCoverOrig;
        }
      }

      function startObserver() {
        const target = document.documentElement || document.body;
        if (!target || typeof MutationObserver !== 'function') return;
        if (observer) observer.disconnect();
        observer = new MutationObserver(function (muts) {
          if (!isActive()) return;
          for (let i = 0; i < muts.length; i++) {
            const m = muts[i];
            if (m.type === 'attributes') {
              processImg(m.target);
            } else if (m.addedNodes && m.addedNodes.length) {
              for (let j = 0; j < m.addedNodes.length; j++) {
                const n = m.addedNodes[j];
                if (n && n.nodeType === 1) scanScope(n);
              }
            }
          }
        });
        observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: IMG_ATTRS });
      }

      function start() {
        if (started || !isActive()) return;
        started = true;
        scanScope(document);
        startObserver();
      }

      function stop() {
        generation++;
        if (observer) { observer.disconnect(); observer = null; }
        while (queue.length > 0) {
          const job = queue.shift();
          const err = new Error('Cancelled');
          err.cancelled = true;
          job.reject(err);
        }
        inFlight.clear();
        pauseDepth = 0;
        paused = false;
        failMap.clear();
        dirtySet.clear();
        restoreAll();
        blobCache.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
        blobCache.clear();
        started = false;
      }

      function sync() {
        if (isActive()) {
          if (!started) start();
          else scanScope(document);
        } else if (started) {
          stop();
        }
      }

      return {
        isActive: isActive,
        toAppCoverUrl: toAppCoverUrl,
        decodePayload: decodePayload,
        isCompleteImage: isCompleteImage,
        scanScope: scanScope,
        upgradePopupImg: upgradePopupImg,
        pause: pause,
        resume: resume,
        start: start,
        stop: stop,
        sync: sync
      };
    })();
  }

  function createHdTrailerService(ctx) {
    const {
      __gmRawXhr,
      netTimeoutRace,
      log,
      secretGet,
      escapeHtml,
      escapeAttr,
      isJavdbUserLoggedIn,
      isPluginEnabled,
      isDetailPage,
      LiquidGlass,
      JavdbAppCoverService,
      currentPageCode,
      showToast,
      GM_xmlhttpRequest
    } = ctx;
    return (function () {
      const HLS_CDN_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
      const CACHE_TTL = 10 * 60 * 1000;
      const resolveCache = new Map();
      const inFlightMap = new Map();
      let hlsLibPromise = null;
      let cachedHlsClass = null;
      let activeSession = null;

      const DMM_QUALITIES = [
        { quality: 'sm_s', rank: 10, text: '240p' },
        { quality: 'dm_s', rank: 20, text: '360p' },
        { quality: 'dmb_s', rank: 30, text: '480p' },
        { quality: 'dmb_w', rank: 40, text: '480p 宽' },
        { quality: 'mmb', rank: 60, text: '432p' },
        { quality: 'mhb', rank: 70, text: '576p' },
        { quality: 'mhb_w', rank: 75, text: '720p 宽' },
        { quality: 'hmb', rank: 80, text: '720p' },
        { quality: 'hhb', rank: 90, text: '1080p' },
        { quality: 'hhbs', rank: 100, text: '1080p60' },
        { quality: '4k', rank: 110, text: '4K' },
        { quality: '4ks', rank: 120, text: '4K60' }
      ];
      const QUALITY_RANK = new Map(DMM_QUALITIES.map(function (i) { return [i.quality, i.rank]; }));

      const TrailerDiag = {
        byKey: new Map(),
        lastKey: '',
        reset: function (key) {
          const k = String(key || '').toUpperCase();
          this.lastKey = k;
          this.byKey.set(k, []);
          while (this.byKey.size > 40) this.byKey.delete(this.byKey.keys().next().value);
        },
        note: function (key, stage, source, status, detail) {
          if (arguments.length <= 4 && (key === 'dmm-search' || key === 'dmm-cid')) {
            detail = status; status = source; source = stage; stage = key; key = this.lastKey;
          }
          const k = String(key || this.lastKey || '').toUpperCase();
          this.lastKey = k;
          let list = this.byKey.get(k);
          if (!list) {
            list = [];
            this.byKey.set(k, list);
            while (this.byKey.size > 40) this.byKey.delete(this.byKey.keys().next().value);
          }
          list.push({ stage: stage, source: source || '', status: status || 0, detail: detail || '' });
          if (list.length > 40) list.shift();
        },
        summary: function (key) {
          const k = String(key || this.lastKey || '').toUpperCase();
          const list = this.byKey.get(k) || [];
          const c = { rate: 0, nosrc: 0, geo: 0, net: 0, cidEmpty: 0 };
          list.forEach(function (it) {
            if (it.stage === 'dmm-search') {
              if (it.status === 403 || it.status === 429 || it.status === 503) c.rate++;
              else if (it.status === 0) c.net++;
              else if (it.detail === 'no-match') c.nosrc++;
            } else if (it.stage === 'dmm-cid') {
              if (it.detail === 'geo') c.geo++;
              else if (it.status === 403 || it.status === 429 || it.status === 503) c.rate++;
              else if (it.status === 0) c.net++;
              else if (it.detail === 'cid-empty') c.cidEmpty++;
            }
          });
          return c;
        }
      };

      function normalizeTrailerCode(raw) {
        const s = String(raw || '').trim();
        if (!s) return '';
        const up = s.replace(/\s+/g, '-').replace(/^FC2[-_]?PPV[-_]?/i, 'FC2-').toUpperCase();
        const unc = up.match(/^(?:PACOPACOMAMA|PACO|10MUSUME|10MU|1PONDO|CARIBBEANCOM|CARIBBEAN|CARIB|HEYZO)?[-_\s]*(\d{6})([-_])(\d{2,3})$/i);
        if (unc && !/^(?:PACO|10MU|1PONDO|CARIB|HEYZO)/i.test(up)) return unc[1] + unc[2] + unc[3];
        const compact = up.match(/^([A-Z]{2,10})(\d{3,6})$/);
        if (compact) return compact[1] + '-' + compact[2].replace(/^0+(?=\d{3})/, '');
        return up;
      }

      // 普通解析也经原始 XHR：线路结果由本模块 resolveCache / inFlightMap 管理，不能被底层短备忘
      // 固定住刚完成的解析结果；探活的 Range 与下载的流式回调同样本来就不适合走合并层。
      function gmReq(opt) {
        const xhr = __gmRawXhr || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
        if (!xhr) return Promise.reject(new Error('GM_xmlhttpRequest unavailable'));
        return new Promise(function (resolve, reject) {
          if (opt.signal && opt.signal.aborted) { reject(new Error('Aborted')); return; }
          let handle = null;
          const onAbort = function () {
            try { if (handle && handle.abort) handle.abort(); } catch (e) {}
            reject(new Error('Aborted'));
          };
          if (opt.signal) opt.signal.addEventListener('abort', onAbort, { once: true });
          handle = xhr({
            method: opt.method || 'GET',
            url: opt.url,
            headers: opt.headers || {},
            data: opt.data,
            responseType: opt.responseType,
            timeout: opt.timeout || 6000,
            anonymous: !!opt.anonymous,
            onload: function (r) {
              if (opt.signal) opt.signal.removeEventListener('abort', onAbort);
              resolve(r);
            },
            onerror: function () {
              if (opt.signal) opt.signal.removeEventListener('abort', onAbort);
              reject(new Error('Network error'));
            },
            ontimeout: function () {
              if (opt.signal) opt.signal.removeEventListener('abort', onAbort);
              reject(new Error('Timeout'));
            },
            onabort: function () {
              if (opt.signal) opt.signal.removeEventListener('abort', onAbort);
              reject(new Error('Aborted'));
            }
          });
        });
      }

      // 严格比对 DMM content_id 与目标番号，仅容忍补零位数差异与 1STAR 类单数字前缀，彻底杜绝子串播错片
      function dmmContentIdMatches(contentId, makerProduct, idLower, idNoHyphen) {
        if (makerProduct && makerProduct === idLower) return true;
        if (!contentId) return false;
        const split = function (str) {
          const m = String(str || '').toLowerCase().match(/^(\d*)([a-z]+)(\d+)([a-z]*)$/);
          if (!m || !m[2]) return null;
          return { lead: m[1], maker: m[2], num: String(m[3] || '').replace(/^0+(?=\d)/, '') };
        };
        const a = split(contentId);
        const b = split(idNoHyphen);
        if (!a || !b || a.num !== b.num) return false;
        return a.maker === b.maker || a.maker === (b.lead + b.maker) || (a.lead + a.maker) === b.maker;
      }

      function inferDmmHitsFromCode(code) {
        const m = String(code || '').trim().match(/^(\d*[A-Z]{2,10})-(\d{2,6})$/i);
        if (!m) return [];
        const maker = m[1].toLowerCase();
        const num = m[2];
        const nums = [num];
        const stripped = num.replace(/^0+(?=\d)/, '');
        if (stripped && stripped !== num) nums.push(stripped);
        nums.push(num.padStart(5, '0'), num.padStart(6, '0'), num.padStart(7, '0'));
        const makers = [maker];
        if (/^[a-z]/.test(maker)) makers.push('1' + maker);
        makers.push(maker + '1');
        const cids = [];
        makers.forEach(function (mk) {
          nums.forEach(function (n) {
            const cid = mk + n;
            if (/^[a-z0-9]{4,18}$/.test(cid) && cids.indexOf(cid) === -1) cids.push(cid);
          });
        });
        const rankFn = function (cid) {
          const isBaseMaker = cid.indexOf(maker) === 0 && !/^\d/.test(cid.slice(maker.length, maker.length + 1) === '1' && cid.length > maker.length + 5 ? '1' : '');
          const basePenalty = (cid === maker + num.padStart(5, '0')) ? 0
            : (cid === maker + num || (stripped && cid === maker + stripped)) ? 1
            : (cid === maker + num.padStart(6, '0')) ? 2
            : (cid === maker + num.padStart(7, '0')) ? 3
            : (cid === '1' + maker + num.padStart(5, '0')) ? 4
            : (cid === '1' + maker + num) ? 5
            : 6;
          return isBaseMaker ? basePenalty : basePenalty;
        };
        cids.sort(function (a, b) { return rankFn(a) - rankFn(b); });
        return cids.slice(0, 7).map(function (cid) {
          return { serviceCode: 'digital', floorCode: 'videoa', contentId: cid };
        });
      }

      function buildDmmGuessCandidates(hit) {
        const cid = String((hit && hit.contentId) || '').toLowerCase();
        if (!/^[a-z0-9]{4,18}$/.test(cid)) return [];
        const pfx = cid.slice(0, 3);
        const out = [];
        // HLS 多码率清单优先于低清猜测 MP4（配合 GMHlsLoader 在桌面端 Chrome 可免跨域自适应最高画质）
        out.push({
          url: 'https://cc3001.dmm.com/hlsvideo/freepv/' + cid[0] + '/' + pfx + '/' + cid + '/playlist.m3u8',
          alt: 'https://cc3001.dmm.co.jp/hlsvideo/freepv/' + cid[0] + '/' + pfx + '/' + cid + '/playlist.m3u8',
          label: 'DMM HLS 自适应 (m3u8)',
          quality: 'hls',
          source: 'dmm',
          isHls: true,
          unverified: true
        });
        const suffixes = [
          { s: '_mhb_w', q: '720p' },
          { s: '_dmb_w', q: '480p 宽' },
          { s: '_dm_w', q: '360p' },
          { s: '_sm_w', q: '240p' }
        ];
        suffixes.forEach(function (item) {
          const mk = function (host) {
            return 'https://' + host + '/litevideo/freepv/' + cid[0] + '/' + pfx + '/' + cid + '/' + cid + item.s + '.mp4';
          };
          out.push({
            url: mk('cc3001.dmm.com'),
            alt: mk('cc3001.dmm.co.jp'),
            label: 'DMM 直链 ' + item.q,
            quality: '',
            source: 'dmm',
            unverified: true
          });
        });
        return out;
      }

      async function extractDmmTrailerLinks(hit, signal, timeoutMs, diagKey, isConfirmedHit) {
        if (!hit || !hit.contentId) return null;
        const playerUrl = (hit.serviceCode && hit.floorCode)
          ? ('https://www.dmm.co.jp/service/digitalapi/-/html5_player/=/cid=' + hit.contentId +
             '/mtype=AhRVShI_/service=' + hit.serviceCode + '/floor=' + hit.floorCode + '/mode=/')
          : ('https://www.dmm.co.jp/service/digitalapi/-/html5_player/=/cid=' + hit.contentId +
             '/v=' + Math.floor(Date.now() / 1000));
        let r;
        try {
          r = await gmReq({
            url: playerUrl,
            timeout: timeoutMs || 4000,
            signal: signal,
            anonymous: true,
            headers: { 'Accept-Language': 'ja-JP,ja;q=0.9', 'Cookie': 'age_check_done=1' }
          });
        } catch (e) {
          TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, 0, 'network');
          return null;
        }
        const txt = (r && r.responseText) || '';
        if (txt.indexOf('このサービスはお住まいの地域からは') >= 0) {
          TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, r.status || 0, 'geo');
          return null;
        }
        if (!r || r.status === 403 || r.status === 429 || r.status === 503 || r.status >= 500 || r.status === 0) {
          TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, (r && r.status) || 0, 'http-fail');
          return null;
        }
        const argsMatch = txt.match(/const\s+args\s*=\s*({[\s\S]*?});/);
        if (!argsMatch) {
          if (isConfirmedHit && r.status === 200) {
            TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, 200, 'cid-empty');
          } else {
            TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, r.status || 0, 'no-bitrates');
          }
          return null;
        }
        let args = null;
        try { args = JSON.parse(argsMatch[1]); } catch (e) { return null; }
        if (!args || !Array.isArray(args.bitrates)) return null;
        const qKeys = DMM_QUALITIES.map(function (i) { return i.quality; }).join('|');
        const qRx = new RegExp('(' + qKeys + ')\\.mp4(?:[?#].*)?$');
        const qMap = {};
        args.bitrates.forEach(function (item) {
          let u = item && item.src;
          if (!u || typeof u !== 'string') return;
          const m = u.match(qRx);
          if (!m || !m[1]) return;
          if (u.indexOf('//') === 0) u = 'https:' + u;
          u = u.replace(/^http:/i, 'https:');
          qMap[m[1]] = u;
        });
        if (!Object.keys(qMap).length) {
          if (isConfirmedHit && r.status === 200) {
            TrailerDiag.note(diagKey, 'dmm-cid', hit.contentId, 200, 'cid-empty');
          }
          return null;
        }
        return qMap;
      }

      // 历史移植（v7.8.0）内置的 DMM Affiliate 默认检索参数；归属权与公开授权未独立考证，
      // 仅在推导出错时的末尾补搜中使用，支持在「设置中心 → 外部网站」填写用户自有凭据覆盖。
      const DEFAULT_DMM_API_ID = 'UrwskPfkqQ0DuVry2gYL';
      const DEFAULT_DMM_AFFILIATE_ID = '10278-996';

      async function searchDmmContentIds(code, signal, diagKey) {
        const idLower = code.toLowerCase();
        const idNoHyphen = code.replace(/-/g, '').toLowerCase();
        let userApiId = '', userAffId = '';
        try {
          if (typeof secretGet === 'function') {
            userApiId = String(secretGet('javdb_dmm_api_id') || '').trim();
            userAffId = String(secretGet('javdb_dmm_affiliate_id') || '').trim();
          }
        } catch (e) {}
        const hasUserCred = !!(userApiId && userAffId);
        const activeApiId = hasUserCred ? userApiId : DEFAULT_DMM_API_ID;
        const activeAffId = hasUserCred ? userAffId : DEFAULT_DMM_AFFILIATE_ID;
        const keywords = [code.replace('-', '00'), code];
        const lists = await Promise.all(keywords.map(async function (kw) {
          if (signal && signal.aborted) return [];
          try {
            const qs = new URLSearchParams({
              api_id: activeApiId,
              affiliate_id: activeAffId,
              output: 'json',
              site: 'FANZA',
              sort: 'match',
              keyword: kw
            });
            const r = await gmReq({
              url: 'https://api.dmm.com/affiliate/v3/ItemList?' + qs.toString(),
              headers: { 'Accept': 'application/json,text/plain,*/*' },
              timeout: 4200,
              signal: signal,
              anonymous: true
            });
            if (!r || r.status < 200 || r.status >= 300) {
              TrailerDiag.note(diagKey, 'dmm-search', 'DMM ItemList', r ? r.status : 0, 'http-error');
              return [];
            }
            let data = null;
            try { data = JSON.parse(r.responseText || ''); } catch (e) {
              TrailerDiag.note(diagKey, 'dmm-search', 'DMM ItemList', r ? r.status : 0, 'not-json');
              return [];
            }
            const items = (data && data.result && data.result.items) || [];
            if (!items.length) TrailerDiag.note(diagKey, 'dmm-search', 'DMM ItemList', r ? r.status : 0, 'no-match');
            const out = [];
            for (let i = 0; i < items.length && out.length < 3; i++) {
              const it = items[i];
              const cid = String(it.content_id || '').toLowerCase();
              const mp = String(it.maker_product || '').toLowerCase();
              if (!dmmContentIdMatches(cid, mp, idLower, idNoHyphen)) continue;
              out.push({ serviceCode: it.service_code, floorCode: it.floor_code, contentId: it.content_id });
            }
            return out;
          } catch (e) {
            TrailerDiag.note(diagKey, 'dmm-search', 'DMM ItemList', 0, 'network');
            return [];
          }
        }));
        const seen = new Set();
        const merged = [];
        lists.forEach(function (arr) {
          arr.forEach(function (h) {
            const k = [h.serviceCode, h.floorCode, h.contentId].join('|');
            if (h.contentId && !seen.has(k)) { seen.add(k); merged.push(h); }
          });
        });
        return merged.slice(0, 4);
      }

      function validateLazyOfficialEndpoint(rawAttr, baseHref) {
        const raw = String(rawAttr || '').trim();
        if (!raw) return '';
        try {
          const base = new URL(baseHref || (typeof location !== 'undefined' && location ? location.href : 'https://javdb.com/'));
          const resolved = new URL(raw, base);
          if (resolved.origin !== base.origin) return '';
          if (!/^\/v\/[^/?#]+\/preview_url\/?$/i.test(resolved.pathname)) return '';
          return resolved.href;
        } catch (e) { return ''; }
      }

      function parseLazyOfficialResponse(contentType, bodyText, baseHref) {
        const ct = String(contentType || '');
        if (!/json/i.test(ct)) return '';
        try {
          const obj = JSON.parse(String(bodyText || ''));
          const rawUrl = obj && typeof obj.url === 'string' ? obj.url.trim() : '';
          if (!rawUrl) return '';
          const base = baseHref || (typeof location !== 'undefined' && location ? location.href : 'https://javdb.com/');
          const u = new URL(rawUrl, base);
          if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
          return u.href;
        } catch (e) { return ''; }
      }

      function getOfficialJavdbTrailerInfo(code) {
        const out = { directUrl: '', lazyEndpoint: '' };
        try {
          if (!isDetailPage()) return out;
          const pageC = (typeof currentPageCode === 'function' ? currentPageCode() : '') || '';
          if (pageC && normalizeTrailerCode(pageC) !== normalizeTrailerCode(code)) return out;
          const box = document.querySelector('.preview-video-container');
          const candidates = [];
          const addCand = function (el) {
            if (el && candidates.indexOf(el) === -1) candidates.push(el);
          };
          if (box) {
            addCand(box);
            const rawHref = (box.getAttribute && box.getAttribute('href')) || '';
            if (rawHref && rawHref.charAt(0) === '#' && rawHref.length > 1) {
              addCand(document.getElementById(rawHref.slice(1)));
            }
          }
          addCand(document.getElementById('preview-video-box'));
          addCand(document.getElementById('preview-video'));

          for (let i = 0; i < candidates.length; i++) {
            const cont = candidates[i];
            const a = cont.querySelector ? cont.querySelector('a[href*=".mp4"], a[href*=".m3u8"]') : null;
            if (a && a.href && /^https?:/i.test(a.href)) {
              out.directUrl = a.href;
              return out;
            }
            const v = (cont.tagName === 'VIDEO') ? cont : (cont.querySelector ? cont.querySelector('video') : null);
            if (v) {
              const vSrc = (v.getAttribute && v.getAttribute('src')) || v.src || '';
              if (vSrc && /^https?:/i.test(vSrc)) {
                out.directUrl = vSrc;
                return out;
              }
              const s = v.querySelector ? v.querySelector('source[src]') : null;
              const sSrc = s ? ((s.getAttribute && s.getAttribute('src')) || s.src || '') : '';
              if (sSrc && /^https?:/i.test(sSrc)) {
                out.directUrl = sSrc;
                return out;
              }
              if (!out.lazyEndpoint && v.getAttribute) {
                const ep = validateLazyOfficialEndpoint(v.getAttribute('data-url'));
                if (ep) out.lazyEndpoint = ep;
              }
            }
            if (!out.lazyEndpoint && cont.getAttribute) {
              const ep2 = validateLazyOfficialEndpoint(cont.getAttribute('data-url'));
              if (ep2) out.lazyEndpoint = ep2;
            }
          }
        } catch (e) {}
        return out;
      }

      function getOfficialJavdbTrailerUrl(code) {
        return getOfficialJavdbTrailerInfo(code).directUrl;
      }

      const lazyOfficialInFlight = new Map();
      function fetchLazyOfficialTrailerUrl(cacheKey, endpoint) {
        const validEp = validateLazyOfficialEndpoint(endpoint);
        if (!validEp) return Promise.resolve('');
        if (typeof isJavdbUserLoggedIn === 'function' && !isJavdbUserLoggedIn()) {
          return Promise.resolve('');
        }
        const inFlightKey = cacheKey + '|' + validEp;
        if (lazyOfficialInFlight.has(inFlightKey)) return lazyOfficialInFlight.get(inFlightKey);

        const csrfMeta = document.querySelector('meta[name="csrf-token"]');
        const csrfToken = csrfMeta ? (csrfMeta.getAttribute('content') || '') : '';
        const headers = {
          'Accept': 'application/json, text/plain, */*',
          'X-Requested-With': 'XMLHttpRequest'
        };
        if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const reqP = fetch(validEp, {
          method: 'GET',
          credentials: 'same-origin',
          headers: headers,
          signal: ac ? ac.signal : undefined
        }).then(function (resp) {
          if (!resp || !resp.ok) return '';
          const ct = resp.headers ? (resp.headers.get('content-type') || '') : '';
          if (!/json/i.test(ct)) return '';
          return resp.text().then(function (txt) {
            return parseLazyOfficialResponse(ct, txt);
          });
        }).catch(function () { return ''; });

        const task = netTimeoutRace(reqP, 6000, 'HdTrailer.lazyOfficial').catch(function () {
          try { if (ac) ac.abort(); } catch (e) {}
          return '';
        }).then(function (resolvedUrl) {
          const now = Date.now();
          const prev = resolveCache.get(cacheKey);
          if (resolvedUrl) {
            const item = cleanSource({ url: resolvedUrl, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' });
            const next = Object.assign({ official: null, direct: null, dmm: null }, prev || {});
            next.official = { sources: [item], expires: now + CACHE_TTL };
            next.lazyOfficialMissUntil = 0;
            resolveCache.set(cacheKey, next);
          } else if (prev) {
            prev.lazyOfficialMissUntil = now + 30000;
          }
          return resolvedUrl || '';
        }).finally(function () {
          if (lazyOfficialInFlight.get(inFlightKey) === task) lazyOfficialInFlight.delete(inFlightKey);
        });

        lazyOfficialInFlight.set(inFlightKey, task);
        return task;
      }

      function buildStudioDirectSources(rawCode) {
        const id = String(rawCode || '').trim();
        const out = [];
        const pondo = id.match(/^(?:1pondo[-_])?(\d{6})[-_](\d{3})$/i);
        if (pondo) {
          const slug = pondo[1] + '_' + pondo[2];
          out.push({ url: 'https://smovie.1pondo.tv/sample/movies/' + slug + '/720p.mp4', label: '一本道直链 720p', quality: 'hmb', source: 'direct' });
          out.push({ url: 'https://smovie.1pondo.tv/sample/movies/' + slug + '/480p.mp4', label: '一本道直链 480p', quality: 'dmb_s', source: 'direct' });
        }
        const carib = id.match(/^(?:carib(?:bean)?|caribbeancom)[-_]?(\d{6})[-_](\d{3})$/i);
        if (carib) {
          out.push({ url: 'https://smovie.caribbeancom.com/sample/movies/' + carib[1] + '_' + carib[2] + '/480p.mp4', label: '加勒比直链 480p', quality: 'dmb_s', source: 'direct' });
        }
        const paco = id.match(/^(?:paco(?:pacomama)?)[-_]?(\d{6})[-_](\d{3})$/i);
        if (paco) {
          out.push({ url: 'https://smovie.pacopacomama.com/sample/movies/' + paco[1] + '_' + paco[2] + '/480p.mp4', label: 'Pacopacomama 480p', quality: 'dmb_s', source: 'direct' });
        }
        const tenmu = id.match(/^(?:10mu(?:sume)?)[-_]?(\d{6})[-_](\d{2,3})$/i);
        if (tenmu) {
          out.push({ url: 'https://smovie.10musume.com/sample/movies/' + tenmu[1] + '_' + tenmu[2] + '/480p.mp4', label: '天然むすめ 480p', quality: 'dmb_s', source: 'direct' });
        }
        const heyzo = id.match(/^heyzo[-_]?(\d{3,5})$/i);
        if (heyzo) {
          out.push({ url: 'https://www.heyzo.com/contents/3000/' + heyzo[1] + '/sample.mp4', label: 'HEYZO 官方直链', quality: 'dmb_s', source: 'direct' });
        }
        const th = id.match(/^(?:tokyo[-_]?hot[-_]?)?([kn])[-_]?0*(\d{1,6})$/i);
        if (th) {
          out.push({ url: 'https://my.cdn.tokyo-hot.com/media/samples/' + th[1].toLowerCase() + th[2].padStart(4, '0') + '.mp4', label: '东京热官方直链', quality: 'dmb_s', source: 'direct' });
        }
        return out;
      }

      function cleanSource(s) {
        return {
          url: s.url,
          alt: s.alt || '',
          label: s.label,
          quality: s.quality || '',
          source: s.source || '',
          isHls: !!(s.isHls || /\.m3u8(?:[?#]|$)/i.test(s.url || '')),
          unverified: !!s.unverified
        };
      }

      function getQualityText(q) {
        const hit = DMM_QUALITIES.find(function (i) { return i.quality === q; });
        return hit ? hit.text : q;
      }

      function isDmmEligibleCode(code) {
        return /^\d*[A-Z]{2,10}-\d{2,6}$/i.test(code) && !/^FC2-/i.test(code) && code.indexOf('VR-') === -1;
      }

      function readFreshBucket(bucket, now) {
        if (!bucket || !bucket.expires || bucket.expires <= now || !Array.isArray(bucket.sources)) return null;
        return bucket.sources.map(cleanSource);
      }

      function combineCachedBuckets(officialList, directList, dmmList, rawCode) {
        const seen = new Set();
        const out = [];
        const addAll = function (arr) {
          if (!Array.isArray(arr)) return;
          arr.forEach(function (item) {
            if (!item || !item.url || seen.has(item.url)) return;
            seen.add(item.url);
            out.push(cleanSource(item));
          });
        };
        const liveOfficial = getOfficialJavdbTrailerUrl(rawCode);
        if (liveOfficial) {
          addAll([{ url: liveOfficial, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' }]);
        } else {
          addAll(officialList);
        }
        addAll(directList);
        addAll(dmmList);
        return out;
      }

      async function doResolve(rawCode, cacheKey, notify, opts) {
        TrailerDiag.reset(cacheKey);
        const allowLazyOfficial = !!(opts && opts.allowLazyOfficial);
        const code = normalizeTrailerCode(rawCode);
        const needsDmm = isDmmEligibleCode(code);
        const existingEntry = resolveCache.get(cacheKey);
        const now = Date.now();
        const cachedOfficial = existingEntry ? readFreshBucket(existingEntry.official, now) : null;
        const cachedDirect = existingEntry ? readFreshBucket(existingEntry.direct, now) : null;

        const sources = [];
        const seen = new Set();
        const push = function (item) {
          if (!item || !item.url || seen.has(item.url)) return;
          seen.add(item.url);
          sources.push(cleanSource(item));
        };

        // 1. JAVDB 页面现成原生预告片（0 延迟）；若为新版懒加载 data-url=/v/{slug}/preview_url，仅在用户主动打开播放器且已登录时并发按需解析 (#186)
        const officialInfo = getOfficialJavdbTrailerInfo(rawCode);
        let lazyOfficialTask = null;
        if (officialInfo.directUrl) {
          push({ url: officialInfo.directUrl, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' });
          notify(sources);
        } else if (cachedOfficial && cachedOfficial.length) {
          cachedOfficial.forEach(push);
          notify(sources);
        } else if (allowLazyOfficial && officialInfo.lazyEndpoint && (!existingEntry || !existingEntry.lazyOfficialMissUntil || existingEntry.lazyOfficialMissUntil <= now)) {
          lazyOfficialTask = fetchLazyOfficialTrailerUrl(cacheKey, officialInfo.lazyEndpoint).then(function (u) {
            if (u) {
              push({ url: u, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' });
              notify(sources);
            }
            return u;
          });
        }

        // 2. 无码厂商官方直链
        const studioDirect = buildStudioDirectSources(rawCode);
        if (studioDirect.length) {
          studioDirect.forEach(push);
        } else if (cachedDirect && cachedDirect.length) {
          cachedDirect.forEach(push);
        }
        if (sources.length) notify(sources);

        // 3. DMM / FANZA 高清多码率直连 + HLS
        let dmmResolvedVerified = false;
        if (needsDmm) {
          try {
            const inferredHits = inferDmmHitsFromCode(code);
            if (inferredHits.length) {
              buildDmmGuessCandidates(inferredHits[0]).forEach(push);
              notify(sources);
            }
            let qualityMaps = [];
            if (inferredHits.length) {
              const maps = await Promise.all(inferredHits.map(function (h) {
                return extractDmmTrailerLinks(h, null, 2800, cacheKey, false);
              }));
              maps.forEach(function (m) { if (m) qualityMaps.push(m); });
            }
            if (!qualityMaps.length) {
              const searchedHits = await searchDmmContentIds(code, null, cacheKey);
              const maps2 = await Promise.all(searchedHits.slice(0, 3).map(function (h) {
                return extractDmmTrailerLinks(h, null, 3500, cacheKey, true);
              }));
              maps2.forEach(function (m) { if (m) qualityMaps.push(m); });
            }
            const dmmVerified = [];
            const dmmSeen = new Set();
            qualityMaps.forEach(function (qm) {
              Object.keys(qm).forEach(function (q) {
                const u = qm[q];
                if (!u || dmmSeen.has(u)) return;
                dmmSeen.add(u);
                dmmVerified.push({
                  url: u,
                  label: 'DMM/FANZA ' + getQualityText(q),
                  quality: q,
                  source: 'dmm',
                  unverified: false
                });
              });
            });
            dmmVerified.sort(function (a, b) {
              return (QUALITY_RANK.get(b.quality) || 0) - (QUALITY_RANK.get(a.quality) || 0);
            });
            if (dmmVerified.length) {
              dmmResolvedVerified = true;
              dmmVerified.forEach(push);
              notify(sources);
            }
          } catch (e) {}
        }

        if (lazyOfficialTask) {
          try { await lazyOfficialTask; } catch (e) {}
        }

        const finalOut = sources.map(cleanSource);
        // 分来源缓存：只有对应来源自身取得已验证线路时才缓存；绝不用原生预告的成功掩盖 DMM 失败 (#174)
        const cacheable = finalOut.filter(function (s) { return s.url.indexOf('blob:') !== 0; });
        const officialBucketSources = cacheable.filter(function (s) { return s.source === 'official' && !s.unverified; });
        const directBucketSources = cacheable.filter(function (s) { return s.source === 'direct' && !s.unverified; });
        const dmmBucketSources = dmmResolvedVerified ? cacheable.filter(function (s) { return s.source === 'dmm'; }) : [];
        const writeNow = Date.now();
        const prevEntry = resolveCache.get(cacheKey);
        const nextEntry = {
          official: officialBucketSources.length
            ? { sources: officialBucketSources, expires: writeNow + CACHE_TTL }
            : (prevEntry && prevEntry.official && prevEntry.official.expires > writeNow ? prevEntry.official : null),
          direct: directBucketSources.length
            ? { sources: directBucketSources, expires: writeNow + CACHE_TTL }
            : (prevEntry && prevEntry.direct && prevEntry.direct.expires > writeNow ? prevEntry.direct : null),
          dmm: (dmmBucketSources.length && dmmBucketSources.some(function (s) { return !s.unverified; }))
            ? { sources: dmmBucketSources, expires: writeNow + CACHE_TTL }
            : null,
          lazyOfficialMissUntil: (prevEntry && prevEntry.lazyOfficialMissUntil > writeNow) ? prevEntry.lazyOfficialMissUntil : 0
        };
        if (nextEntry.official || nextEntry.direct || nextEntry.dmm) {
          resolveCache.set(cacheKey, nextEntry);
          if (resolveCache.size > 80) resolveCache.delete(resolveCache.keys().next().value);
        } else {
          resolveCache.delete(cacheKey);
        }
        if (finalOut.length) notify(finalOut);
        return finalOut;
      }

      function resolve(rawCode, onUpdate, opts) {
        const key = normalizeTrailerCode(rawCode) || String(rawCode || '').trim().toUpperCase();
        if (!key) return Promise.resolve([]);
        const allowLazyOfficial = !!(opts && opts.allowLazyOfficial);
        const needsDmm = isDmmEligibleCode(key);
        const cached = resolveCache.get(key);
        if (cached) {
          const now = Date.now();
          const freshOfficial = readFreshBucket(cached.official, now);
          const freshDirect = readFreshBucket(cached.direct, now);
          const freshDmm = readFreshBucket(cached.dmm, now);
          const dmmSatisfied = !needsDmm || !!(freshDmm && freshDmm.length && freshDmm.some(function (s) { return !s.unverified; }));
          const hasAnyFresh = !!((freshOfficial && freshOfficial.length) || (freshDirect && freshDirect.length) || (freshDmm && freshDmm.length));
          if (hasAnyFresh && dmmSatisfied) {
            const copy = combineCachedBuckets(freshOfficial, freshDirect, freshDmm, rawCode);
            if (onUpdate && copy.length) onUpdate(copy);
            const offInfo = allowLazyOfficial ? getOfficialJavdbTrailerInfo(rawCode) : { directUrl: '', lazyEndpoint: '' };
            const shouldTryLazy = allowLazyOfficial && !offInfo.directUrl && !(freshOfficial && freshOfficial.length) &&
              !!offInfo.lazyEndpoint && (!cached.lazyOfficialMissUntil || cached.lazyOfficialMissUntil <= now);
            if (!shouldTryLazy) return Promise.resolve(copy);
            return fetchLazyOfficialTrailerUrl(key, offInfo.lazyEndpoint).then(function (u) {
              if (!u) return copy;
              const officialItem = cleanSource({ url: u, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' });
              const merged = copy.some(function (s) { return s.url === officialItem.url; }) ? copy : [officialItem].concat(copy);
              if (onUpdate && merged.length) onUpdate(merged);
              return merged;
            });
          }
        }
        const existing = inFlightMap.get(key);
        if (existing) {
          if (onUpdate && existing._lastSnapshot && existing._lastSnapshot.length) {
            try { onUpdate(existing._lastSnapshot.map(cleanSource)); } catch (e) {}
          }
          if (onUpdate && existing._addListener) existing._addListener(onUpdate);
          const offInfo = allowLazyOfficial ? getOfficialJavdbTrailerInfo(rawCode) : { directUrl: '', lazyEndpoint: '' };
          if (allowLazyOfficial && !offInfo.directUrl && offInfo.lazyEndpoint) {
            const lazyP = fetchLazyOfficialTrailerUrl(key, offInfo.lazyEndpoint).then(function (u) {
              if (u && onUpdate) {
                const item = cleanSource({ url: u, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' });
                const baseSnap = (existing._lastSnapshot || []).map(cleanSource);
                const nextSnap = baseSnap.some(function (s) { return s.url === item.url; }) ? baseSnap : [item].concat(baseSnap);
                try { onUpdate(nextSnap); } catch (e) {}
              }
              return u;
            });
            return Promise.all([existing, lazyP]).then(function (pair) {
              const list = pair[0].map(cleanSource);
              const u = pair[1];
              if (u && !list.some(function (s) { return s.url === u; })) {
                list.unshift(cleanSource({ url: u, label: 'JAVDB 官方预告片', quality: 'hmb', source: 'official' }));
              }
              return list;
            });
          }
          return existing.then(function (list) { return list.map(cleanSource); });
        }
        const listeners = [];
        if (onUpdate) listeners.push(onUpdate);
        let task = null;
        const notify = function (list) {
          const snap = list.map(cleanSource);
          if (task) task._lastSnapshot = snap;
          listeners.forEach(function (fn) { try { fn(snap); } catch (e) {} });
        };
        task = doResolve(rawCode, key, notify, { allowLazyOfficial: allowLazyOfficial }).finally(function () {
          if (inFlightMap.get(key) === task) inFlightMap.delete(key);
        });
        task._lastSnapshot = null;
        task._addListener = function (fn) { if (typeof fn === 'function') listeners.push(fn); };
        inFlightMap.set(key, task);
        return task;
      }

      function prefetch(rawCode) {
        if (!rawCode || !isPluginEnabled('hdTrailer')) return;
        resolve(rawCode, null, { allowLazyOfficial: false }).catch(function () {});
      }

      function isDmmMediaUrl(url) {
        try {
          const base = typeof location !== 'undefined' && location && location.href ? location.href : 'https://javdb.com/';
          const host = new URL(url, base).hostname.toLowerCase();
          return /(?:^|\.)dmm\.(?:com|co\.jp)$/.test(host);
        } catch (e) { return false; }
      }

      // 1 字节 Range 探活：收到 200/206 响应头立即 abort() 断流，避免后台跑满整部 MP4
      function probeUrl(url) {
        if (!url || url.indexOf('blob:') === 0) return Promise.resolve(true);
        const xhr = __gmRawXhr || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
        if (!xhr) return Promise.resolve(null);
        return new Promise(function (resolveProbe) {
          let done = false;
          let req = null;
          const isHls = /\.m3u8(?:[?#]|$)/i.test(url);
          let isSameOrigin = false;
          try {
            if (typeof location !== 'undefined' && location && location.origin) {
              isSameOrigin = new URL(url, location.href).origin === location.origin;
            }
          } catch (e) {}
          const abortRaw = function () { try { if (req && req.abort) req.abort(); } catch (e) {} };
          const finish = function (val) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolveProbe(val);
          };
          const timer = setTimeout(function () { finish(null); abortRaw(); }, 5500);
          try {
            const headers = isHls
              ? { 'Accept': 'application/vnd.apple.mpegurl,application/x-mpegURL,*/*' }
              : { 'Range': 'bytes=0-0', 'Accept': '*/*' };
            if (isHls && isDmmMediaUrl(url)) {
              headers['Referer'] = 'https://www.dmm.co.jp/';
            }
            req = xhr({
              method: 'GET',
              url: url,
              headers: headers,
              timeout: 5500,
              anonymous: !isSameOrigin,
              onreadystatechange: function (r) {
                if (done || !r || r.readyState < 2 || !r.status) return;
                if (!isHls && (r.status === 200 || r.status === 206)) {
                  finish(true);
                  abortRaw();
                } else if (r.status >= 400) {
                  finish(false);
                  abortRaw();
                }
              },
              onload: function (r) {
                if (isHls) {
                  const ok = (r.status === 200) && /#EXTM3U/i.test(String(r.responseText || '').slice(0, 128));
                  finish(ok);
                } else {
                  finish(r.status === 200 || r.status === 206);
                }
              },
              onerror: function () { finish(false); },
              ontimeout: function () { finish(false); },
              onabort: function () { finish(null); }
            });
          } catch (e) { finish(false); }
        });
      }

      // 融合自 laosiji 的免跨域 GMHlsLoader + 按需懒加载 hls.js（突破桌面 Chrome 无法直播防盗链 m3u8 的限制）
      // 通过临时 module/exports 或隔离对象接收 UMD 导出，缓存于闭包变量 cachedHlsClass，避免污染页面/全局 window.Hls
      function loadHlsClass() {
        if (cachedHlsClass && typeof cachedHlsClass.isSupported === 'function' && cachedHlsClass.isSupported()) {
          return Promise.resolve(cachedHlsClass);
        }
        if (hlsLibPromise) return hlsLibPromise;
        hlsLibPromise = gmReq({ url: HLS_CDN_URL, timeout: 15000, anonymous: true }).then(function (r) {
          if (!r || r.status < 200 || r.status >= 300 || !r.responseText) {
            hlsLibPromise = null;
            return null;
          }
          try {
            const fakeModule = { exports: {} };
            const factory = new Function('module', 'exports', 'window', 'self', 'globalThis', r.responseText + '\n;return (module.exports && module.exports.isSupported) ? module.exports : (module.exports && module.exports.default) || (window && window.Hls) || (self && self.Hls) || (typeof Hls !== "undefined" ? Hls : null);');
            let HlsCls = null;
            try {
              const shell = Object.create(window);
              HlsCls = factory.call(shell, fakeModule, fakeModule.exports, shell, shell, shell);
            } catch (_) {
              const fallbackModule = { exports: {} };
              HlsCls = factory.call(window, fallbackModule, fallbackModule.exports, window, window, window);
            }
            if (HlsCls && typeof HlsCls.isSupported === 'function' && HlsCls.isSupported()) {
              cachedHlsClass = HlsCls;
              return HlsCls;
            }
          } catch (e) { log('hls.js 初始化失败: ' + e.message); }
          hlsLibPromise = null;
          return null;
        }).catch(function () {
          hlsLibPromise = null;
          return null;
        });
        return hlsLibPromise;
      }

      function createGmHlsLoaderClass() {
        const xhr = __gmRawXhr || GM_xmlhttpRequest;
        return class GMHlsLoader {
          constructor(config) {
            this.config = config;
            this.context = null;
            this.callbacks = null;
            this.loader = null;
            this.requestId = 0;
            this.stats = this.makeStats();
          }
          makeStats() {
            return {
              aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
              trequest: 0, tfirst: 0, tload: 0,
              loading: { start: 0, first: 0, end: 0 },
              parsing: { start: 0, end: 0 },
              buffering: { start: 0, first: 0, end: 0 }
            };
          }
          destroy() { this.abort(); }
          abort() {
            if (this.stats) this.stats.aborted = true;
            this.requestId++;
            try { if (this.loader && this.loader.abort) this.loader.abort(); } catch (e) {}
            this.loader = null;
          }
          load(context, config, callbacks) {
            const reqId = ++this.requestId;
            this.context = context;
            this.callbacks = callbacks;
            const url = context.url;
            const isBin = context.responseType === 'arraybuffer' || /\.(?:ts|m4s|mp4|key)(?:[?#]|$)/i.test(url);
            const now = performance.now();
            const st = this.stats = this.makeStats();
            st.trequest = now; st.tfirst = now; st.tload = now; st.loading.start = now;
            const headers = {
              'Accept': isBin ? '*/*' : 'application/vnd.apple.mpegurl, application/x-mpegURL, */*'
            };
            if (isDmmMediaUrl(url)) {
              headers['Referer'] = 'https://www.dmm.co.jp/';
            }
            if (context.rangeStart !== undefined && context.rangeEnd !== undefined) {
              headers['Range'] = 'bytes=' + context.rangeStart + '-' + (context.rangeEnd - 1);
            }
            let isSameOrigin = false;
            try {
              if (typeof location !== 'undefined' && location && location.origin) {
                isSameOrigin = new URL(url, location.href).origin === location.origin;
              }
            } catch (e) {}
            this.loader = xhr({
              method: 'GET',
              url: url,
              responseType: isBin ? 'arraybuffer' : 'text',
              timeout: 20000,
              anonymous: !isSameOrigin,
              headers: headers,
              onprogress: function (ev) {
                if (reqId !== this.requestId || st.aborted) return;
                st.loaded = Number((ev && ev.loaded) || st.loaded || 0);
                st.total = Number((ev && ev.total) || st.total || st.loaded || 0);
                if (!st.loading.first && st.loaded > 0) st.loading.first = performance.now();
                if (st.loaded > 0 && callbacks.onProgress) callbacks.onProgress(st, context, undefined, null);
              }.bind(this),
              onload: function (res) {
                if (reqId !== this.requestId || st.aborted) return;
                const code = Number(res.status || 0);
                const endNow = performance.now();
                st.tload = endNow; st.loading.end = endNow;
                st.loading.first = st.loading.first || endNow;
                if (code < 200 || code >= 300) {
                  if (callbacks.onError) callbacks.onError({ code: code, text: res.statusText || '', url: url }, context, null, st);
                  return;
                }
                let data = res.response !== undefined ? res.response : (res.responseText || '');
                if (isBin && !(data instanceof ArrayBuffer)) {
                  if (ArrayBuffer.isView(data)) {
                    data = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
                  } else {
                    const txt = String(data || '');
                    const u8 = new Uint8Array(txt.length);
                    for (let i = 0; i < txt.length; i++) u8[i] = txt.charCodeAt(i) & 0xFF;
                    data = u8.buffer;
                  }
                }
                st.loaded = (data && (data.byteLength || data.length)) || st.loaded || 0;
                st.total = st.total || st.loaded;
                if (callbacks.onSuccess) {
                  callbacks.onSuccess({ data: data, url: res.finalUrl || url }, st, context, { code: code, url: res.finalUrl || url });
                }
              }.bind(this),
              onerror: function () {
                if (reqId !== this.requestId || st.aborted) return;
                if (callbacks.onError) callbacks.onError({ code: 0, text: 'network error', url: url }, context, null, st);
              }.bind(this),
              ontimeout: function () {
                if (reqId !== this.requestId || st.aborted) return;
                if (callbacks.onTimeout) callbacks.onTimeout(st, context, null);
              }.bind(this)
            });
          }
        };
      }

      function getDiagInfo(kind, diagKey) {
        const s = TrailerDiag.summary(diagKey);
        let title = '未找到可用预告片源';
        let desc = '已尝试：JAVDB 原生预告 / DMM 高清画质与 HLS / 无码厂商直链。可在上方选择「javspyl 在线解析」线路继续观看。';
        let tip = '';
        if (kind === 'timeout') {
          title = '解析响应超时';
          desc = '网络响应较慢，可关闭窗口后重新点击重试。';
        } else if (s.rate > 0) {
          title = 'DMM 接口触发频率限制 (HTTP 403/429)';
          desc = 'DMM/FANZA 搜索接口暂时限制了当前出口 IP，并非该番号没有预告片。';
          tip = '建议稍等片刻或切换代理节点后再试。';
        } else if (s.geo > 0) {
          title = 'DMM 判定当前网络为受限地区';
          desc = '该作品在 DMM 限制仅日本地区可获取预览流。';
          tip = '建议切换日本出口代理再试，或直接使用右侧外部播放站点。';
        } else if (s.net > 0) {
          title = '无法连接 DMM/源站接口（网络超时或连接异常）';
          desc = '直连请求未能到达 DMM 或片源服务器，并非该番号一定没有预告片。';
          tip = '建议检查网络连接、脚本代理放行或切换代理节点后再试。';
        } else if (s.nosrc > 0) {
          title = '该番号在 DMM/FANZA 未收录对应商品';
          desc = '商品检索正常返回，但未匹配到该番号的官方预告片。';
        } else if (s.cidEmpty > 0) {
          title = '该作品在 DMM 未提供预览视频';
          desc = '已定位到商品，但官方未上传免费试看片段。';
        } else if (kind === 'play-failed') {
          title = '已解析到片源，但所有线路加载失败';
          desc = '可能由于当前网络环境到源站 CDN 连接中断或防盗链阻断。';
        }
        return { title: title, desc: desc, tip: tip };
      }

      function renderDiagHtml(kind, srcList, diagKey) {
        const info = getDiagInfo(kind, diagKey);
        const triedTxt = (kind === 'play-failed' && srcList && srcList.length)
          ? ('<div style="margin-top:8px;font-size:11.5px;color:#64748b;">已尝试线路：' + srcList.map(function (x) { return escapeHtml(x.label); }).join('、') + '</div>')
          : '';
        return '<div style="max-width:480px;line-height:1.6;">' +
          '<div style="font-size:15px;font-weight:700;color:#f1f5f9;">' + escapeHtml(info.title) + '</div>' +
          '<div style="font-size:12.5px;color:#94a3b8;margin-top:6px;">' + escapeHtml(info.desc) + '</div>' +
          (info.tip ? '<div style="font-size:12px;color:#38bdf8;margin-top:6px;">' + escapeHtml(info.tip) + '</div>' : '') +
          triedTxt +
        '</div>';
      }

      function saveBlobDownload(blob, filename) {
        const a = document.createElement('a');
        const objUrl = URL.createObjectURL(blob);
        a.href = objUrl;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          a.remove();
          try { URL.revokeObjectURL(objUrl); } catch (e) {}
        }, 10000);
      }

      function parseHlsAttrList(raw) {
        const attrs = {};
        const str = String(raw || '');
        const re = /([A-Z0-9-]+)=("(?:[^"\\]|\\.)*"|[^,]*)/gi;
        let m;
        while ((m = re.exec(str)) !== null) {
          let val = m[2].trim();
          if (val.length >= 2 && val.charAt(0) === '"' && val.charAt(val.length - 1) === '"') {
            val = val.slice(1, -1).replace(/\\(.)/g, '$1');
          }
          attrs[m[1].toUpperCase()] = val;
        }
        return attrs;
      }

      function parseHlsByteRange(raw, prevOffset) {
        const m = String(raw || '').trim().match(/^(\d+)(?:@(\d+))?$/);
        if (!m) return null;
        const len = parseInt(m[1], 10);
        if (!isFinite(len) || len <= 0) return null;
        const start = m[2] !== undefined ? parseInt(m[2], 10) : (prevOffset || 0);
        return { start: start, end: start + len - 1, nextOffset: start + len };
      }

      function parseHlsHexIv(ivRaw) {
        const hex = String(ivRaw || '').trim().replace(/^0x/i, '');
        if (!/^[0-9a-f]{1,32}$/i.test(hex)) throw new Error('HLS 加密 IV 格式无效');
        const padded = hex.padStart(32, '0');
        const out = new Uint8Array(16);
        for (let i = 0; i < 16; i++) {
          out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
        }
        return out;
      }

      function buildHlsSeqIv(seq) {
        const out = new Uint8Array(16);
        const dv = new DataView(out.buffer);
        const n = Math.max(0, Math.floor(Number(seq) || 0));
        const hi = Math.floor(n / 0x100000000);
        const lo = n >>> 0;
        dv.setUint32(8, hi, false);
        dv.setUint32(12, lo, false);
        return out;
      }

      function parseHlsMediaPlaylist(plText, plUrl) {
        const resolveRel = function (base, rel) { try { return new URL(rel.trim(), base).href; } catch (e) { return rel.trim(); } };
        let mediaSequence = 0;
        let currentKey = null;
        let currentMap = null;
        let nextByteRange = null;
        let prevByteOffset = 0;
        let hasInitMap = false;
        const segments = [];
        const lines = String(plText || '').split(/\r?\n/);

        for (let i = 0; i < lines.length; i++) {
          const ln = lines[i].trim();
          if (!ln) continue;
          if (ln.indexOf('#EXT-X-MEDIA-SEQUENCE:') === 0) {
            const seq = parseInt(ln.slice('#EXT-X-MEDIA-SEQUENCE:'.length).trim(), 10);
            if (isFinite(seq) && seq >= 0) mediaSequence = seq;
            continue;
          }
          if (ln.indexOf('#EXT-X-KEY:') === 0) {
            const attrs = parseHlsAttrList(ln.slice('#EXT-X-KEY:'.length));
            const method = String(attrs.METHOD || 'NONE').toUpperCase();
            if (method === 'NONE') {
              currentKey = null;
            } else if (method === 'AES-128') {
              const kf = attrs.KEYFORMAT ? String(attrs.KEYFORMAT).toLowerCase() : 'identity';
              if (kf !== 'identity') {
                return { mediaSequence: mediaSequence, segments: [], hasInitMap: hasInitMap, unsupportedMethod: method + ' (' + attrs.KEYFORMAT + ')' };
              }
              if (!attrs.URI) throw new Error('HLS 加密清单缺少密钥 URI');
              currentKey = { method: 'AES-128', uri: resolveRel(plUrl, attrs.URI), ivHex: attrs.IV || '' };
            } else {
              return { mediaSequence: mediaSequence, segments: [], hasInitMap: hasInitMap, unsupportedMethod: method };
            }
            continue;
          }
          if (ln.indexOf('#EXT-X-MAP:') === 0) {
            const attrs = parseHlsAttrList(ln.slice('#EXT-X-MAP:'.length));
            if (attrs.URI) {
              const br = attrs.BYTERANGE ? parseHlsByteRange(attrs.BYTERANGE, 0) : null;
              currentMap = {
                uri: resolveRel(plUrl, attrs.URI),
                byteRange: br,
                key: (currentKey && currentKey.method === 'AES-128' && currentKey.ivHex) ? currentKey : null
              };
              hasInitMap = true;
            }
            continue;
          }
          if (ln.indexOf('#EXT-X-BYTERANGE:') === 0) {
            const br = parseHlsByteRange(ln.slice('#EXT-X-BYTERANGE:'.length), prevByteOffset);
            if (br) {
              nextByteRange = br;
              prevByteOffset = br.nextOffset;
            }
            continue;
          }
          if (ln.charAt(0) === '#') continue;
          segments.push({
            url: resolveRel(plUrl, ln),
            seq: mediaSequence + segments.length,
            key: currentKey,
            map: currentMap,
            byteRange: nextByteRange
          });
          nextByteRange = null;
        }
        return { mediaSequence: mediaSequence, segments: segments, hasInitMap: hasInitMap, unsupportedMethod: '' };
      }

      async function downloadRouteMedia(route, code, onProgress, signal) {
        const safeName = (String(code || 'trailer') + '-' + String(route.label || 'HD')).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 72);
        const xhr = __gmRawXhr || GM_xmlhttpRequest;
        const fetchBytes = function (u, extraHeaders, reqSignal) {
          const useSignal = reqSignal || signal;
          return new Promise(function (resolveB, rejectB) {
            if (useSignal && useSignal.aborted) { rejectB(new Error('已取消')); return; }
            let h = null;
            const onAb = function () { try { if (h && h.abort) h.abort(); } catch (e) {} rejectB(new Error('已取消')); };
            if (useSignal) useSignal.addEventListener('abort', onAb, { once: true });
            const hdrs = Object.assign({ 'Accept': '*/*' }, extraHeaders || {});
            if (isDmmMediaUrl(u)) hdrs['Referer'] = 'https://www.dmm.co.jp/';
            let isSameOrigin = false;
            try {
              if (typeof location !== 'undefined' && location && location.origin) {
                isSameOrigin = new URL(u, location.href).origin === location.origin;
              }
            } catch (e) {}
            h = xhr({
              method: 'GET',
              url: u,
              responseType: 'arraybuffer',
              timeout: 180000,
              anonymous: !isSameOrigin,
              headers: hdrs,
              onprogress: function (ev) {
                if (!route.isHls && ev && ev.total > 0 && onProgress) {
                  onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
                }
              },
              onload: function (res) {
                if (useSignal) useSignal.removeEventListener('abort', onAb);
                if (!res || res.status < 200 || res.status >= 300) {
                  rejectB(new Error('HTTP ' + (res ? res.status : 0)));
                  return;
                }
                const b = res.response instanceof ArrayBuffer ? new Uint8Array(res.response) : new Uint8Array(0);
                resolveB(b);
              },
              onerror: function () { if (useSignal) useSignal.removeEventListener('abort', onAb); rejectB(new Error('网络错误')); },
              ontimeout: function () { if (useSignal) useSignal.removeEventListener('abort', onAb); rejectB(new Error('下载超时')); },
              onabort: function () { if (useSignal) useSignal.removeEventListener('abort', onAb); rejectB(new Error('已取消')); }
            });
          });
        };

        if (route.url.indexOf('blob:') === 0) {
          const resp = await fetch(route.url);
          const blob = await resp.blob();
          saveBlobDownload(blob, safeName + '.mp4');
          return;
        }

        if (!route.isHls) {
          const bytes = await fetchBytes(route.url);
          saveBlobDownload(new Blob([bytes], { type: 'video/mp4' }), safeName + '.mp4');
          return;
        }

        // HLS 分片并发下载合并（支持 #EXT-X-MAP 初始化分片、#EXT-X-BYTERANGE 与标准 AES-128 Web Crypto 解密） (#146)
        const resolveRel = function (base, rel) { try { return new URL(rel.trim(), base).href; } catch (e) { return rel.trim(); } };
        let plUrl = route.url;
        let plText = new TextDecoder('utf-8').decode(await fetchBytes(plUrl, { 'Accept': 'application/vnd.apple.mpegurl,*/*' }));
        if (/#EXT-X-STREAM-INF:/i.test(plText)) {
          const lines = plText.split(/\r?\n/);
          let bestUrl = '';
          let bestBw = -1;
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].indexOf('#EXT-X-STREAM-INF:') === 0) {
              const bwM = lines[i].match(/BANDWIDTH=(\d+)/i);
              const bw = bwM ? parseInt(bwM[1], 10) : 0;
              for (let j = i + 1; j < lines.length; j++) {
                const uLine = lines[j].trim();
                if (!uLine) continue;
                if (uLine.charAt(0) !== '#' && bw >= bestBw) {
                  bestBw = bw;
                  bestUrl = resolveRel(plUrl, uLine);
                }
                break;
              }
            }
          }
          if (!bestUrl) throw new Error('未找到可用 HLS 子流');
          plUrl = bestUrl;
          plText = new TextDecoder('utf-8').decode(await fetchBytes(plUrl, { 'Accept': 'application/vnd.apple.mpegurl,*/*' }));
        }

        const parsed = parseHlsMediaPlaylist(plText, plUrl);
        if (parsed.unsupportedMethod) {
          throw new Error('该 HLS 流采用暂不支持的加密方式 (' + parsed.unsupportedMethod + ')，无法直接下载');
        }
        const segments = parsed.segments;
        if (!segments.length || segments.length > 1500) throw new Error('HLS 分片异常 (' + segments.length + ')');

        const needsDecrypt = segments.some(function (s) { return !!(s.key && s.key.method === 'AES-128'); });
        if (needsDecrypt && (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.subtle.importKey !== 'function')) {
          throw new Error('当前环境不支持 Web Crypto 解密 (AES-128)，无法下载加密 HLS');
        }

        const keyCache = new Map();
        const getCryptoKey = function (keyUri) {
          if (keyCache.has(keyUri)) return keyCache.get(keyUri);
          const p = fetchBytes(keyUri).then(function (keyBytes) {
            if (!keyBytes || keyBytes.byteLength !== 16) {
              throw new Error('HLS 密钥长度异常 (' + (keyBytes ? keyBytes.byteLength : 0) + ' 字节)');
            }
            return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['decrypt']);
          });
          keyCache.set(keyUri, p);
          return p;
        };

        const decryptBytes = async function (rawBytes, keyInfo, seq) {
          if (!keyInfo || keyInfo.method !== 'AES-128') return rawBytes;
          const cryptoKey = await getCryptoKey(keyInfo.uri);
          const iv = keyInfo.ivHex ? parseHlsHexIv(keyInfo.ivHex) : buildHlsSeqIv(seq);
          const plainBuf = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv }, cryptoKey, rawBytes);
          return new Uint8Array(plainBuf);
        };

        const mapCache = new Map();
        const getMapBytes = function (mapInfo) {
          const mKey = mapInfo.uri + '|' + (mapInfo.byteRange ? (mapInfo.byteRange.start + '-' + mapInfo.byteRange.end) : '');
          if (mapCache.has(mKey)) return mapCache.get(mKey);
          const hdrs = mapInfo.byteRange ? { 'Range': 'bytes=' + mapInfo.byteRange.start + '-' + mapInfo.byteRange.end } : null;
          const p = fetchBytes(mapInfo.uri, hdrs).then(function (raw) {
            return mapInfo.key ? decryptBytes(raw, mapInfo.key, 0) : raw;
          });
          mapCache.set(mKey, p);
          return p;
        };

        const chunks = new Array(segments.length);
        let cursor = 0;
        let doneCnt = 0;
        let poolFailed = false;
        const poolAc = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const onPoolExternalAbort = function () {
          poolFailed = true;
          try { if (poolAc) poolAc.abort(); } catch (e) {}
        };
        if (signal) {
          if (signal.aborted) { onPoolExternalAbort(); throw new Error('已取消'); }
          signal.addEventListener('abort', onPoolExternalAbort, { once: true });
        }
        const poolSignal = poolAc ? poolAc.signal : signal;
        const workers = Array.from({ length: Math.min(4, segments.length) }, async function () {
          try {
            while (!poolFailed && cursor < segments.length) {
              const myIdx = cursor++;
              if (myIdx >= segments.length) break;
              if (poolFailed || (poolSignal && poolSignal.aborted)) throw new Error('已取消');
              const seg = segments[myIdx];
              const hdrs = seg.byteRange ? { 'Range': 'bytes=' + seg.byteRange.start + '-' + seg.byteRange.end } : null;
              const raw = await fetchBytes(seg.url, hdrs, poolSignal);
              chunks[myIdx] = seg.key ? await decryptBytes(raw, seg.key, seg.seq) : raw;
              doneCnt++;
              if (onProgress && !poolFailed) onProgress(Math.min(99, Math.round((doneCnt / segments.length) * 100)));
            }
          } catch (err) {
            poolFailed = true;
            try { if (poolAc) poolAc.abort(); } catch (e) {}
            throw err;
          }
        });
        try {
          await Promise.all(workers);
        } finally {
          if (signal) signal.removeEventListener('abort', onPoolExternalAbort);
        }

        const outParts = [];
        let lastMapId = '';
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg.map) {
            const mId = seg.map.uri + '|' + (seg.map.byteRange ? (seg.map.byteRange.start + '-' + seg.map.byteRange.end) : '');
            if (mId !== lastMapId) {
              outParts.push(await getMapBytes(seg.map));
              lastMapId = mId;
            }
          }
          outParts.push(chunks[i]);
        }

        const isFmp4 = parsed.hasInitMap || /\.(?:m4s|mp4|cmf[av])(?:[?#]|$)/i.test(segments[0].url);
        saveBlobDownload(new Blob(outParts, { type: isFmp4 ? 'video/mp4' : 'video/mp2t' }), safeName + (isFmp4 ? '.mp4' : '.ts'));
      }

      function getDetailPosterUrl() {
        try {
          const img = document.querySelector('#emby-detail-hero .poster-wrap img, .video-detail img.video-cover');
          return img ? (img.currentSrc || img.src || '') : '';
        } catch (e) { return ''; }
      }

      function close() {
        if (activeSession) activeSession.close();
      }

      // javspyl.eu.org 是公开的番号预告解析站，按其页面地址 /{番号} 直接嵌入播放（不调用其内部接口）。
      // 番号分隔符保留原样（102126-001 与 102226_001 是不同作品），去掉 -4K 版本标记。
      const JAVSPYL_HOST = 'https://javspyl.eu.org/';
      function javspylPageUrl(rawCode) {
        const raw = String(rawCode || '').trim();
        // FC2-PPV-1234567 这类多段番号整体保留，否则通用规则会截成 PPV-123456
        const m = /^FC2/i.test(raw) ? null : raw.match(/[A-Za-z0-9]{2,12}[-_]\d{1,6}(?:_\d{4}-\d{2}-\d{2})?/);
        const c = (m ? m[0] : raw).replace(/-4K(?=_|$)/i, '');
        return c ? JAVSPYL_HOST + encodeURIComponent(c) : '';
      }

      function open(rawCode) {
        const code = String(rawCode || (typeof currentPageCode === 'function' ? currentPageCode() : '') || '').trim();
        if (!code) {
          if (typeof showToast === 'function') showToast('未识别到番号，无法解析预告片');
          return;
        }
        if (activeSession) activeSession.close();
        const oldModal = document.getElementById('emby-hd-trailer-modal');
        if (oldModal) oldModal.remove();

        let coverPaused = false;
        let overlay = null;
        let closeModalRef = null;
        try {
        const isWideInit = (typeof GM_getValue === 'function' ? GM_getValue('jhs_hd_tr_wide', false) : false) === true;
        const autoplayInit = (typeof GM_getValue === 'function' ? GM_getValue('jhs_hd_tr_autoplay', true) : true) !== false;
        const savedVol = Number(typeof GM_getValue === 'function' ? GM_getValue('jhs_hd_tr_vol', 0.6) : 0.6);

        overlay = document.createElement('div');
        overlay.id = 'emby-hd-trailer-modal';
        overlay.className = 'emby-hd-trailer-overlay';
        overlay.innerHTML =
          '<div class="emby-hd-trailer-card' + (isWideInit ? ' is-wide' : '') + '" role="dialog" aria-modal="true">' +
            '<div class="emby-hd-trailer-head">' +
              '<div class="emby-hd-trailer-title">' +
                '<span class="material-symbols-outlined" style="font-size:20px;color:#38bdf8;">full_hd</span>' +
                '<span>' + escapeHtml(code) + ' · 高清预告片</span>' +
                '<span class="emby-hd-trailer-badge" id="jhsTrBadge">解析中…</span>' +
              '</div>' +
              '<div class="emby-hd-trailer-tools">' +
                '<button type="button" class="emby-hd-trailer-tbtn" id="jhsTrDownload" title="下载当前线路视频"><span class="material-symbols-outlined">download</span><span id="jhsTrDlTxt">下载</span></button>' +
                '<button type="button" class="emby-hd-trailer-tbtn" id="jhsTrPip" title="画中画播放"><span class="material-symbols-outlined">picture_in_picture_alt</span></button>' +
                '<button type="button" class="emby-hd-trailer-tbtn" id="jhsTrWide" title="切换标准/宽屏窗口"><span class="material-symbols-outlined">aspect_ratio</span><span>' + (isWideInit ? '标准' : '宽屏') + '</span></button>' +
                '<button type="button" class="emby-hd-trailer-close" id="jhsTrClose" title="关闭 (Esc)">×</button>' +
              '</div>' +
            '</div>' +
            '<div class="emby-hd-trailer-routes" id="jhsTrRoutes"><span style="font-size:12px;color:#64748b;">正在并发探测 DMM 4K / 官方 / 厂商直链线路…</span></div>' +
            '<div class="emby-hd-trailer-diag-bar" id="jhsTrDiagBar" style="display:none;"></div>' +
            '<div class="emby-hd-trailer-stage" id="jhsTrStage">' +
              // HTMLMediaElement (<video>) 规范忽略 referrerpolicy；按 ADR-0014 不改文档级 Referrer Policy，直连 MP4 保留流式与低内存占用
              '<video class="emby-hd-trailer-video" id="jhsTrVideo" controls playsinline loop preload="auto"></video>' +
              '<iframe class="emby-hd-trailer-embed" id="jhsTrEmbed" title="javspyl 在线解析" style="display:none;" referrerpolicy="no-referrer"' +
                ' allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen' +
                ' sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"></iframe>' +
              '<div class="emby-hd-trailer-state" id="jhsTrState">' +
                '<div class="edv-spinner" style="margin-bottom:10px;"></div>' +
                '<div style="font-size:13px;">正在直连解析高清片源…</div>' +
              '</div>' +
            '</div>' +
            '<div class="emby-hd-trailer-foot">' +
              '<span id="jhsTrHint">空格播放/暂停 · 方向键快进/调音量 · Enter 全屏</span>' +
              '<label class="emby-hd-trailer-auto"><input type="checkbox" id="jhsTrAuto"' + (autoplayInit ? ' checked' : '') + '> 打开自动播放</label>' +
            '</div>' +
          '</div>';
        document.body.appendChild(overlay);

        const card = overlay.querySelector('.emby-hd-trailer-card');
        const video = overlay.querySelector('#jhsTrVideo');
        const stateEl = overlay.querySelector('#jhsTrState');
        const badgeEl = overlay.querySelector('#jhsTrBadge');
        const routesEl = overlay.querySelector('#jhsTrRoutes');
        const diagBarEl = overlay.querySelector('#jhsTrDiagBar');
        const hintEl = overlay.querySelector('#jhsTrHint');
        const dlBtn = overlay.querySelector('#jhsTrDownload');
        const dlTxt = overlay.querySelector('#jhsTrDlTxt');
        const pipBtn = overlay.querySelector('#jhsTrPip');
        const wideBtn = overlay.querySelector('#jhsTrWide');
        const closeBtn = overlay.querySelector('#jhsTrClose');
        const autoBox = overlay.querySelector('#jhsTrAuto');
        const embedEl = overlay.querySelector('#jhsTrEmbed');
        // 嵌入线路：只在所有直连线路都不可用时才自动选中；不能下载、不能画中画
        const embedRoute = { url: javspylPageUrl(code), label: 'javspyl 在线解析', source: 'javspyl', embed: true };
        const withEmbedRoute = function (list) {
          if (!embedRoute.url) return list;
          return list.filter(function (s) { return !s.embed; }).concat([Object.assign({}, embedRoute)]);
        };

        video.poster = getDetailPosterUrl();
        video.volume = (isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) ? savedVol : 0.6;

        let closed = false;
        let started = false;
        let sourceLoaded = false;
        let resolutionDone = false;
        let diagDismissed = false;
        let sources = [];
        let curIdx = 0;
        let failCount = 0;
        let probeToken = 0;
        const probedUrls = new Set();
        let attachSeq = 0;
        let activeHls = null;
        let dlAbort = null;
        let restoredPos = false;
        let lastSavePosAt = 0;
        const diagKey = normalizeTrailerCode(code) || code.toUpperCase();
        const posKey = 'jhs_hd_tr_pos_' + diagKey;

        const syncCardLiquidGlass = function () {
          if (!closed && typeof LiquidGlass !== 'undefined') LiquidGlass.ensureApplied(card);
        };
        const onCardTransitionEnd = function (e) {
          if (closed || !e || e.target !== card || e.propertyName !== 'width') return;
          requestAnimationFrame(syncCardLiquidGlass);
        };
        card.addEventListener('transitionend', onCardTransitionEnd);
        card.addEventListener('transitioncancel', onCardTransitionEnd);

        const updateDiagBanner = function () {
          if (!diagBarEl || closed) return;
          const cur = sources[curIdx];
          const isOnEmbed = !!(cur && cur.embed);
          const directList = sources.filter(function (s) { return !s.embed; });
          const hasAliveDirect = directList.some(function (s) { return !s._dead; });
          if (!isOnEmbed || hasAliveDirect || diagDismissed) {
            diagBarEl.style.display = 'none';
            diagBarEl.innerHTML = '';
            card.classList.remove('has-diag-bar');
            requestAnimationFrame(syncCardLiquidGlass);
            return;
          }
          const info = getDiagInfo(directList.length ? 'play-failed' : 'no-source', diagKey);
          diagBarEl.innerHTML =
            '<div class="emby-hd-trailer-diag-main">' +
              '<span class="emby-hd-trailer-diag-title">' + escapeHtml(info.title) + '</span>' +
              '<span class="emby-hd-trailer-diag-desc">' + escapeHtml(info.desc) + '</span>' +
              (info.tip ? '<span class="emby-hd-trailer-diag-tip">' + escapeHtml(info.tip) + ' 已自动切换至 javspyl 在线解析</span>'
                : '<span class="emby-hd-trailer-diag-tip">已自动切换至 javspyl 在线解析</span>') +
            '</div>' +
            '<button type="button" class="emby-hd-trailer-diag-close" title="收起提示" aria-label="收起提示">×</button>';
          const closeDiagBtn = diagBarEl.querySelector('.emby-hd-trailer-diag-close');
          if (closeDiagBtn) {
            closeDiagBtn.addEventListener('click', function () {
              diagDismissed = true;
              updateDiagBanner();
            });
          }
          diagBarEl.style.display = 'flex';
          card.classList.add('has-diag-bar');
          requestAnimationFrame(syncCardLiquidGlass);
        };

        const destroyHls = function () {
          if (activeHls) {
            try { activeHls.destroy(); } catch (e) {}
            activeHls = null;
          }
        };

        const savePlaybackPos = function (force) {
          try {
            const now = Date.now();
            if (force !== true && (now - lastSavePosAt) < 1500) return;
            lastSavePosAt = now;
            const ct = video.currentTime || 0;
            const dur = video.duration || 0;
            if (ct > 3 && isFinite(dur) && dur > 0 && (dur - ct) > 3) {
              sessionStorage.setItem(posKey, String(Math.floor(ct)));
            } else if (isFinite(dur) && dur > 0 && (dur - ct) <= 3) {
              sessionStorage.removeItem(posKey);
            }
          } catch (e) {}
        };

        const restorePlaybackPos = function () {
          if (restoredPos) return;
          const dur = video.duration || 0;
          if (!isFinite(dur) || dur <= 0) return;
          restoredPos = true;
          try {
            const saved = parseInt(sessionStorage.getItem(posKey) || '0', 10);
            if (saved > 3 && saved < dur - 3) {
              video.currentTime = saved;
            }
          } catch (e) {}
        };

        const closeModal = function () {
          if (closed) return;
          closed = true;
          probeToken++;
          attachSeq++;
          savePlaybackPos(true);
          if (dlAbort) { try { dlAbort.abort(); } catch (e) {} dlAbort = null; }
          destroyHls();
          try {
            if (document.pictureInPictureElement === video && document.exitPictureInPicture) {
              document.exitPictureInPicture().catch(function () {});
            }
            video.pause();
            video.removeAttribute('src');
            video.load();
            embedEl.src = 'about:blank';
          } catch (e) {}
          card.removeEventListener('transitionend', onCardTransitionEnd);
          card.removeEventListener('transitioncancel', onCardTransitionEnd);
          overlay.remove();
          document.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('blur', onWinBlur);
          window.removeEventListener('focus', onWinFocus);
          if (coverPaused && typeof JavdbAppCoverService !== 'undefined') {
            coverPaused = false;
            JavdbAppCoverService.resume();
          }
          if (activeSession && activeSession.overlay === overlay) activeSession = null;
        };
        closeModalRef = closeModal;

        const scoreOf = function (s) {
          if (s.embed) return -2;
          if (s.unverified) return s.isHls ? -0.5 : -1;
          const r = QUALITY_RANK.get(s.quality);
          return typeof r === 'number' ? r : 15;
        };

        const sortSources = function (list) {
          return list.slice().sort(function (a, b) { return scoreOf(b) - scoreOf(a); });
        };

        const tryPlay = function () {
          if (closed || !sourceLoaded) return;
          const p = video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function (err) {
              if (err && err.name === 'NotAllowedError' && !video.muted) {
                video.muted = true;
                hintEl.textContent = '已静音自动播放（点击播放器音量图标开启声音）';
                video.play().catch(function () {});
              }
            });
          }
        };

        const renderRoutes = function () {
          if (!sources.length) {
            routesEl.innerHTML = '<span style="font-size:12px;color:#64748b;">' + (resolutionDone ? '未找到可用线路' : '正在聚合线路…') + '</span>';
            badgeEl.textContent = resolutionDone ? '无源' : '解析中…';
            return;
          }
          routesEl.innerHTML = '';
          sources.forEach(function (s, i) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'emby-hd-route-chip' + (i === curIdx ? ' is-active' : '') + (s._dead ? ' is-dead' : '');
            const tagMap = { dmm: 'DMM', official: '官方', direct: '直链', javspyl: '在线' };
            const dotCls = s._probe === true ? ' ok' : (s._probe === false ? ' bad' : (s._probe === null ? ' wait' : ''));
            btn.innerHTML =
              '<span class="emby-hd-route-dot' + dotCls + '"></span>' +
              '<span>' + escapeHtml(s.label || ('线路 ' + (i + 1))) + '</span>' +
              '<span class="emby-hd-route-tag">' + escapeHtml(tagMap[s.source] || '源') + '</span>';
            btn.addEventListener('click', function () {
              selectRoute(i, { manual: true, play: true });
            });
            routesEl.appendChild(btn);
          });
          const verCnt = sources.filter(function (s) { return !s.unverified && !s.embed; }).length;
          badgeEl.textContent = sources.length + ' 线路' + (verCnt ? (' · ' + verCnt + ' 已验证') : '') + (resolutionDone ? '' : ' · 解析中');
        };

        const handleRouteFailure = function () {
          if (closed) return;
          const cur = sources[curIdx];
          // 若当前线路配有备用同构域名 (.co.jp) 且尚未尝试，先原地切换 alt 域名重试一次
          if (cur && cur.alt && !cur._altTried) {
            cur._altTried = true;
            cur.url = cur.alt;
            selectRoute(curIdx, { play: started || autoBox.checked, forceReload: true });
            return;
          }
          if (cur) { cur._dead = true; renderRoutes(); }
          failCount++;
          if (failCount > sources.length + 1) {
            if (resolutionDone) {
              stateEl.style.display = 'flex';
              stateEl.innerHTML = renderDiagHtml('play-failed', sources, diagKey);
            }
            return;
          }
          let nextIdx = -1;
          for (let i = curIdx + 1; i < sources.length; i++) { if (!sources[i]._dead) { nextIdx = i; break; } }
          if (nextIdx < 0) {
            for (let i = 0; i < curIdx; i++) { if (!sources[i]._dead) { nextIdx = i; break; } }
          }
          if (nextIdx >= 0) {
            selectRoute(nextIdx, { play: started || autoBox.checked });
          } else if (resolutionDone) {
            stateEl.style.display = 'flex';
            stateEl.innerHTML = renderDiagHtml('play-failed', sources, diagKey);
          }
        };

        const showVideoMode = function () {
          if (embedEl.style.display !== 'none') {
            embedEl.style.display = 'none';
            embedEl.src = 'about:blank';
          }
          if (closeBtn) closeBtn.classList.remove('is-embed-focus');
          if (diagBarEl) {
            diagBarEl.style.display = 'none';
            diagBarEl.innerHTML = '';
          }
          card.classList.remove('has-diag-bar');
          video.style.display = '';
          dlBtn.disabled = false;
          hintEl.textContent = '空格播放/暂停 · 方向键快进/调音量 · Enter 全屏';
          if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') pipBtn.style.display = '';
        };

        const attachEmbed = function (route) {
          ++attachSeq;
          destroyHls();
          try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
          sourceLoaded = false;
          video.style.display = 'none';
          pipBtn.style.display = 'none';
          dlBtn.disabled = true;
          stateEl.style.display = 'none';
          embedEl.style.display = '';
          if (embedEl.getAttribute('src') !== route.url) embedEl.src = route.url;
          hintEl.innerHTML = '由 javspyl.eu.org 在线解析播放 · 嵌入页获焦后 Esc 会被拦截，请点右上角 × 或弹窗外关闭 · <a href="' + escapeAttr(route.url) + '" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">新标签打开</a>';
          updateDiagBanner();
        };

        const attachStreamUrl = function (route, shouldPlay) {
          const mySeq = ++attachSeq;
          showVideoMode();
          destroyHls();
          stateEl.style.display = 'flex';
          stateEl.innerHTML = '<div class="edv-spinner" style="margin-bottom:10px;"></div><div style="font-size:12.5px;">正在连接 ' + escapeHtml(route.label) + '…</div>';

          const isM3u8 = !!(route.isHls || /\.m3u8(?:[?#]|$)/i.test(route.url));
          if (!isM3u8) {
            video.src = route.url;
            video.load();
            sourceLoaded = true;
            if (shouldPlay) tryPlay();
            return;
          }

          // HLS (.m3u8)：优先使用 GMHlsLoader + hls.js 免跨域播放，原生 Safari 兜底
          loadHlsClass().then(function (HlsCls) {
            if (closed || mySeq !== attachSeq) return;
            if (HlsCls) {
              let mediaRecoverCount = 0;
              const LoaderCls = createGmHlsLoaderClass();
              const hls = new HlsCls({
                enableWorker: false,
                loader: LoaderCls,
                maxBufferLength: 20,
                maxMaxBufferLength: 40
              });
              activeHls = hls;
              hls.on(HlsCls.Events.MANIFEST_PARSED, function (ev, data) {
                if (closed || mySeq !== attachSeq) return;
                // 默认选最高码率层
                if (data && Array.isArray(data.levels) && data.levels.length > 1) {
                  hls.currentLevel = data.levels.length - 1;
                }
                sourceLoaded = true;
                stateEl.style.display = 'none';
                if (shouldPlay) tryPlay();
              });
              hls.on(HlsCls.Events.ERROR, function (ev, data) {
                if (closed || mySeq !== attachSeq) return;
                if (data && data.fatal) {
                  if (data.type === HlsCls.ErrorTypes.MEDIA_ERROR && mediaRecoverCount < 2) {
                    mediaRecoverCount++;
                    try { hls.recoverMediaError(); return; } catch (e) {}
                  }
                  handleRouteFailure();
                }
              });
              hls.loadSource(route.url);
              hls.attachMedia(video);
            } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
              video.src = route.url;
              video.load();
              sourceLoaded = true;
              if (shouldPlay) tryPlay();
            } else {
              handleRouteFailure();
            }
          });
        };

        const selectRoute = function (idx, opts) {
          opts = opts || {};
          const s = sources[idx];
          if (!s || closed) return;
          curIdx = idx;
          if (opts.manual || opts.resetFail) { s._dead = false; failCount = 0; }
          if (opts.manual) {
            try { if (typeof GM_setValue === 'function') GM_setValue('jhs_hd_tr_quality', s.label || ''); } catch (e) {}
          }
          renderRoutes();
          if (s.embed) {
            video.dataset.jhsRouteUrl = s.url;
            attachEmbed(s);
          } else if (opts.forceReload || video.dataset.jhsRouteUrl !== s.url) {
            video.dataset.jhsRouteUrl = s.url;
            attachStreamUrl(s, !!opts.play);
          } else if (opts.play) {
            tryPlay();
          }
        };

        const pickPreferredIdx = function () {
          let savedLabel = '';
          try { savedLabel = (typeof GM_getValue === 'function' ? GM_getValue('jhs_hd_tr_quality', '') : '') || ''; } catch (e) {}
          if (savedLabel) {
            for (let i = 0; i < sources.length; i++) {
              if (!sources[i]._dead && !sources[i].embed && sources[i].label === savedLabel) return i;
            }
          }
          for (let i = 0; i < sources.length; i++) {
            if (!sources[i]._dead && !sources[i].unverified && !sources[i].embed) return i;
          }
          for (let i = 0; i < sources.length; i++) {
            if (!sources[i]._dead) return i;
          }
          return 0;
        };

        const runBackgroundProbes = function () {
          if (closed) return;
          const myToken = probeToken;
          const pending = sources.slice(0, 8).filter(function (s) {
            return s && !s.embed && s.url && s._probe === undefined && !probedUrls.has(s.url);
          });
          if (!pending.length) return;
          pending.forEach(function (s) {
            s._probe = null;
            probedUrls.add(s.url);
          });
          renderRoutes();
          let active = 0;
          const step = function () {
            while (active < 2 && pending.length > 0 && !closed && myToken === probeToken) {
              const item = pending.shift();
              const itemUrl = item.url;
              active++;
              probeUrl(itemUrl).then(function (ok) {
                active--;
                if (closed || myToken !== probeToken) return;
                const liveIdx = sources.findIndex(function (s) { return s && s.url === itemUrl; });
                const liveItem = liveIdx >= 0 ? sources[liveIdx] : null;
                if (ok === null) {
                  probedUrls.delete(itemUrl);
                  if (liveItem) liveItem._probe = undefined;
                } else if (liveItem) {
                  liveItem._probe = ok;
                  if (ok === false && liveItem.unverified && liveIdx !== curIdx) liveItem._dead = true;
                }
                renderRoutes();
                step();
              });
            }
          };
          step();
        };

        const onReceiveSources = function (incoming) {
          if (closed || !Array.isArray(incoming)) return;
          const prevUrl = sources[curIdx] && sources[curIdx].url;
          // 保留已有运行期探测状态
          const prevMap = new Map(sources.map(function (s) { return [s.url, s]; }));
          sources = sortSources(withEmbedRoute(incoming).map(function (s) {
            const old = prevMap.get(s.url);
            return old ? Object.assign({}, s, { _dead: old._dead, _probe: old._probe, _altTried: old._altTried }) : Object.assign({}, s);
          }));
          if (prevUrl) {
            const ni = sources.findIndex(function (s) { return s.url === prevUrl; });
            if (ni >= 0) curIdx = ni;
          }
          const cur = sources[curIdx];
          const hasVerifiedAlive = sources.some(function (s) { return !s.unverified && !s.embed && !s._dead; });
          const canSilentUpgrade = (!started && cur && (cur.unverified || cur.embed) && hasVerifiedAlive);
          const onEmbed = !!(cur && cur.embed && video.dataset.jhsRouteUrl === cur.url);
          if (sources.length && ((!sourceLoaded && !onEmbed) || !cur || cur._dead || canSilentUpgrade)) {
            const pick = pickPreferredIdx();
            // 直连线路还在解析时不提前切到嵌入页，等解析结束仍无直连线路再用
            if (!(sources[pick] && sources[pick].embed && !resolutionDone)) {
              selectRoute(pick, { play: started || autoBox.checked, resetFail: true });
            }
          }
          renderRoutes();
          runBackgroundProbes();
        };

        video.addEventListener('loadedmetadata', function () {
          if (closed) return;
          stateEl.style.display = 'none';
          sourceLoaded = true;
          restorePlaybackPos();
          const res = video.videoWidth ? (video.videoWidth + '×' + video.videoHeight) : '';
          const dur = isFinite(video.duration) && video.duration > 0 ? (Math.round(video.duration) + 's') : '';
          const curLabel = (sources[curIdx] && sources[curIdx].label) || '';
          hintEl.textContent = [curLabel, res, dur].filter(Boolean).join(' · ') || '片源已就绪';
        });
        video.addEventListener('playing', function () {
          if (closed) return;
          started = true;
          stateEl.style.display = 'none';
        });
        video.addEventListener('timeupdate', function () { savePlaybackPos(false); });
        video.addEventListener('volumechange', function () {
          try { if (typeof GM_setValue === 'function') GM_setValue('jhs_hd_tr_vol', video.volume); } catch (e) {}
        });
        video.addEventListener('error', function () {
          if (!activeHls) handleRouteFailure();
        });

        if (!document.pictureInPictureEnabled || typeof video.requestPictureInPicture !== 'function') {
          pipBtn.style.display = 'none';
        }
        pipBtn.addEventListener('click', function () {
          if (document.pictureInPictureElement === video) {
            document.exitPictureInPicture().catch(function () {});
          } else {
            video.requestPictureInPicture().catch(function () {
              if (typeof showToast === 'function') showToast('当前状态暂无法开启画中画');
            });
          }
        });

        wideBtn.addEventListener('click', function () {
          const nextWide = !card.classList.contains('is-wide');
          card.classList.toggle('is-wide', nextWide);
          wideBtn.querySelector('span:last-child').textContent = nextWide ? '标准' : '宽屏';
          try { if (typeof GM_setValue === 'function') GM_setValue('jhs_hd_tr_wide', nextWide); } catch (e) {}
          if (typeof LiquidGlass !== 'undefined') {
            const rawDur = (getComputedStyle(card).transitionDuration || '0s').split(',')[0].trim();
            const durVal = parseFloat(rawDur);
            if (!isFinite(durVal) || durVal <= 0) {
              requestAnimationFrame(syncCardLiquidGlass);
            }
          }
        });

        dlBtn.addEventListener('click', async function () {
          if (dlAbort) {
            dlAbort.abort();
            dlAbort = null;
            dlTxt.textContent = '下载';
            return;
          }
          const cur = sources[curIdx];
          if (!cur || !cur.url || cur.embed) {
            if (typeof showToast === 'function') showToast(cur && cur.embed ? 'javspyl 在线解析线路不支持下载' : '当前暂无可下载的有效线路');
            return;
          }
          dlAbort = typeof AbortController !== 'undefined' ? new AbortController() : { signal: null, abort: function () {} };
          dlTxt.textContent = '准备中…';
          try {
            await downloadRouteMedia(cur, code, function (pct) {
              dlTxt.textContent = pct + '%';
            }, dlAbort.signal);
            dlTxt.textContent = '已保存';
            if (typeof showToast === 'function') showToast('预告片下载完成');
            setTimeout(function () { if (!closed) dlTxt.textContent = '下载'; }, 2000);
          } catch (err) {
            dlTxt.textContent = '下载';
            if (err && err.message !== '已取消' && typeof showToast === 'function') {
              showToast('下载失败: ' + err.message);
            }
          } finally {
            dlAbort = null;
          }
        });

        autoBox.addEventListener('change', function () {
          const on = !!autoBox.checked;
          try { if (typeof GM_setValue === 'function') GM_setValue('jhs_hd_tr_autoplay', on); } catch (e) {}
          if (on && sourceLoaded && video.paused) tryPlay();
        });

        const onKeyDown = function (e) {
          if (closed) return;
          if (e.key === 'Escape') {
            e.preventDefault(); e.stopPropagation();
            closeModal();
            return;
          }
          const tag = (e.target && e.target.tagName) || '';
          if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tag)) return;
          if (sources[curIdx] && sources[curIdx].embed) return; // 嵌入页由其自身播放器处理按键
          if (e.key === ' ' || e.key === 'Spacebar') {
            e.preventDefault();
            if (video.paused) tryPlay(); else video.pause();
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (isFinite(video.duration)) video.currentTime = Math.min(video.duration, (video.currentTime || 0) + 3);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            video.currentTime = Math.max(0, (video.currentTime || 0) - 3);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            video.muted = false;
            video.volume = Math.min(1, Math.round((video.volume + 0.05) * 100) / 100);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            video.volume = Math.max(0, Math.round((video.volume - 0.05) * 100) / 100);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const stage = overlay.querySelector('#jhsTrStage');
            if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
            else if (stage && stage.requestFullscreen) stage.requestFullscreen().catch(function () {});
          }
        };

        // 跨域 iframe 获取焦点时浏览器会阻断父文档 Esc 按键，高亮右上角关闭按钮引导点击退出 (#144)
        const onWinBlur = function () {
          if (closed) return;
          setTimeout(function () {
            if (closed) return;
            const cur = sources[curIdx];
            if (cur && cur.embed && document.activeElement === embedEl && closeBtn) {
              closeBtn.classList.add('is-embed-focus');
            }
          }, 0);
        };
        const onWinFocus = function () {
          if (closeBtn) closeBtn.classList.remove('is-embed-focus');
        };

        document.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('blur', onWinBlur);
        window.addEventListener('focus', onWinFocus);
        overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (typeof LiquidGlass !== 'undefined') LiquidGlass.ensureApplied(card);

        activeSession = { overlay: overlay, close: closeModal };
        if (typeof JavdbAppCoverService !== 'undefined') {
          JavdbAppCoverService.pause();
          coverPaused = true;
        }

        resolve(code, onReceiveSources, { allowLazyOfficial: true }).then(function (finalList) {
          if (closed) return;
          resolutionDone = true;
          onReceiveSources(finalList);
          if (!sources.length) {
            stateEl.style.display = 'flex';
            stateEl.innerHTML = renderDiagHtml('no-source', [], diagKey);
            badgeEl.textContent = '无源';
          } else {
            renderRoutes();
          }
          updateDiagBanner();
        }).catch(function () {
          if (closed) return;
          resolutionDone = true;
          onReceiveSources([]);
          if (!sources.length) {
            stateEl.style.display = 'flex';
            stateEl.innerHTML = renderDiagHtml('no-source', [], diagKey);
            badgeEl.textContent = '失败';
          }
          updateDiagBanner();
        });
        } catch (initErr) {
          if (closeModalRef) {
            try { closeModalRef(); } catch (e) {}
          } else {
            if (coverPaused && typeof JavdbAppCoverService !== 'undefined') JavdbAppCoverService.resume();
            if (overlay) { try { overlay.remove(); } catch (e) {} }
          }
          throw initErr;
        }
      }

      return {
        resolve: resolve,
        prefetch: prefetch,
        open: open,
        close: close,
        dmmContentIdMatches: dmmContentIdMatches,
        inferDmmHitsFromCode: inferDmmHitsFromCode
      };
    })();
  }

  function createPreviewSys(ctx) {
    const {
      memCacheSetCapped,
      netTimeoutRace,
      log,
      toAbsUrl,
      gmHttp,
      getPreviewSiteConfigs,
      FAV,
      matchPreviewCode,
      buildPreviewSearchUrl,
      computePreviewSiteBudget,
      isPreviewHttp404,
      collectJavdbPreviewGallery,
      currentPageCode
    } = ctx;
    const PreviewSys = {
      cache: new Map(),
      pending: new Map(),
      reqGen: new Map(),
      pendingAbort: new Map(),
      TTL_MS: 7 * 24 * 60 * 60 * 1000, // 7 天本地持久化缓存，秒开
      NO_DATA_TTL_MS: 60 * 1000,       // 60 秒内存短期负缓存（仅限明确无剧照，不落 IndexedDB）

      _nextGen(pKey) {
        const next = (this.reqGen.get(pKey) || 0) + 1;
        this.reqGen.set(pKey, next);
        return next;
      },

      _isGenCurrent(pKey, gen) {
        return (this.reqGen.get(pKey) || 0) === gen;
      },

      _abortKey(pKey) {
        const prevAc = this.pendingAbort.get(pKey);
        if (prevAc) {
          this.pendingAbort.delete(pKey);
          try { prevAc.abort(); } catch (e) {}
        }
      },

      _bumpAndAbortForForce(normCode, siteId) {
        const allKey = 'all:' + normCode;
        this._nextGen(allKey);
        this._abortKey(allKey);
        if (siteId) {
          const sKey = 'site:' + normCode + ':' + siteId;
          this._nextGen(sKey);
          this._abortKey(sKey);
          return;
        }
        const prefix = 'site:' + normCode + ':';
        const keys = new Set();
        this.pending.forEach(function (_, k) { if (k.indexOf(prefix) === 0) keys.add(k); });
        this.pendingAbort.forEach(function (_, k) { if (k.indexOf(prefix) === 0) keys.add(k); });
        const self = this;
        keys.forEach(function (k) {
          self._nextGen(k);
          self._abortKey(k);
        });
      },

      _getL1NoData(key) {
        if (!this.cache.has(key)) return false;
        const c = this.cache.get(key);
        if (c && c.status === 'no-data') {
          if (c.expires && Date.now() < c.expires) return true;
          this.cache.delete(key);
        }
        return false;
      },

      clearNegativeCache() {
        const self = this;
        this.cache.forEach(function (v, k) {
          if (v && v.status === 'no-data') self.cache.delete(k);
        });
      },

      clearSiteCache(siteId) {
        if (!siteId) return;
        const self = this;
        const suffix = ':' + siteId;
        this.cache.forEach(function (v, k) {
          if (k.endsWith(suffix) || (v && (v.siteId === siteId || v.status === 'no-data'))) {
            self.cache.delete(k);
          }
        });
      },

      _dbPruneScheduled: false,

      _schedulePruneDbCache() {
        if (this._dbPruneScheduled) return;
        this._dbPruneScheduled = true;
        const self = this;
        const run = function () { self.pruneExpiredDbCache().catch(function () {}); };
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(run, { timeout: 6000 });
        } else {
          setTimeout(run, 4000);
        }
      },

      async pruneExpiredDbCache() {
        if (typeof FAV === 'undefined' || typeof FAV.dbAllMeta !== 'function' || typeof FAV.dbDeleteMetaMany !== 'function') return 0;
        try {
          const allMeta = await FAV.dbAllMeta();
          if (!allMeta || typeof allMeta !== 'object') return 0;
          const now = Date.now();
          const expiredKeys = [];
          Object.keys(allMeta).forEach(function (mk) {
            // 严格只清理 jhs_prev_ 前缀的剧照缓存（含番号键与站点键），绝不触碰状态键与 Gfriends 索引
            if (mk.indexOf('jhs_prev_') !== 0) return;
            const row = allMeta[mk];
            const valid = !!(row && row.time && (now - row.time < PreviewSys.TTL_MS) && row.data && row.data.status === 'success');
            if (!valid) expiredKeys.push(mk);
          });
          if (expiredKeys.length) {
            await FAV.dbDeleteMetaMany(expiredKeys);
          }
          return expiredKeys.length;
        } catch (e) {
          return 0;
        }
      },

      async _getDbCache(key) {
        this._schedulePruneDbCache();
        if (typeof FAV !== 'undefined' && typeof FAV.dbGetMeta === 'function') {
          try {
            const fullKey = 'jhs_prev_' + key;
            const row = await FAV.dbGetMeta(fullKey);
            if (row && row.time && (Date.now() - row.time < this.TTL_MS) && row.data && row.data.status === 'success') {
              return row.data;
            }
            if (row && typeof FAV.dbDeleteMeta === 'function') {
              FAV.dbDeleteMeta(fullKey).catch(function () {});
              // 若过期的是番号主缓存且带 siteId，同步检查站点键留给批量清理或直接清理过期项
              if (key.indexOf(':') === -1 && row.data && row.data.siteId) {
                const siteFullKey = 'jhs_prev_' + key + ':' + row.data.siteId;
                FAV.dbGetMeta(siteFullKey).then(function (sRow) {
                  if (sRow && (!sRow.time || Date.now() - sRow.time >= PreviewSys.TTL_MS || !sRow.data || sRow.data.status !== 'success')) {
                    FAV.dbDeleteMeta(siteFullKey).catch(function () {});
                  }
                }).catch(function () {});
              }
            }
          } catch (e) {}
        }
        return null;
      },

      _saveDbCache(key, data) {
        if (!data || data.status !== 'success') return;
        if (typeof FAV !== 'undefined' && typeof FAV.dbSetMeta === 'function') {
          try {
            FAV.dbSetMeta('jhs_prev_' + key, { time: Date.now(), data: data }).catch(function () {});
          } catch (e) {}
        }
      },

      async _deleteDbCache(key) {
        if (!key) return;
        if (typeof FAV !== 'undefined' && typeof FAV.dbDeleteMeta === 'function') {
          try {
            await FAV.dbDeleteMeta('jhs_prev_' + key);
          } catch (e) {}
        }
      },

      async invalidateCache(code, siteId) {
        if (!code) return;
        const normCode = String(code).trim().toUpperCase();
        if (!normCode) return;
        if (siteId) {
          const siteKey = normCode + ':' + siteId;
          this.cache.delete(siteKey);
          this.cache.delete(normCode);
          await Promise.all([
            this._deleteDbCache(siteKey),
            this._deleteDbCache(normCode)
          ]);
          return;
        }
        this.cache.delete(normCode);
        const delTasks = [this._deleteDbCache(normCode)];
        const sites = getPreviewSiteConfigs();
        for (let i = 0; i < sites.length; i++) {
          const s = sites[i];
          if (!s || !s.id) continue;
          const sk = normCode + ':' + s.id;
          this.cache.delete(sk);
          delTasks.push(this._deleteDbCache(sk));
        }
        await Promise.all(delTasks);
      },

      async fetch(code, force) {
        if (!code) return { status: 'no-data' };
        const normCode = String(code).trim().toUpperCase();
        const pKey = 'all:' + normCode;
        if (force) {
          this._bumpAndAbortForForce(normCode);
          await this.invalidateCache(normCode);
        }
        // 1. L1 内存镜像缓存
        if (!force && this.cache.has(normCode)) {
          const c = this.cache.get(normCode);
          if (c && c.status === 'success') return c;
          if (this._getL1NoData(normCode)) return { status: 'no-data', fromCache: true };
        }
        // 2. L2 IndexedDB 本地持久化缓存 (7天 TTL 毫秒级秒开，零网络)
        if (!force) {
          const dbCached = await this._getDbCache(normCode);
          if (dbCached) {
            memCacheSetCapped(this.cache, normCode, dbCached, 400);
            if (dbCached.siteId) memCacheSetCapped(this.cache, normCode + ':' + dbCached.siteId, dbCached, 400);
            return dbCached;
          }
        }
        if (!force && this.pending.has(pKey)) {
          return await this.pending.get(pKey);
        }

        const self = this;
        const myGen = this._nextGen(pKey);
        this._abortKey(pKey);
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (ac) this.pendingAbort.set(pKey, ac);
        const sig = ac ? ac.signal : null;
        const work = (async function () {
          const sites = getPreviewSiteConfigs().filter(function (s) { return s.enabled !== false; });
          let hadError = false;
          let timedOut = false;
          const deadline = Date.now() + 15000;
          for (let i = 0; i < sites.length; i++) {
            if (!self._isGenCurrent(pKey, myGen) || (sig && sig.aborted)) { timedOut = true; break; }
            const s = sites[i];
            const siteCacheKey = normCode + ':' + s.id;
            if (!force && self.cache.has(siteCacheKey)) {
              const sc = self.cache.get(siteCacheKey);
              if (sc && sc.status === 'success' && sc.img) {
                if (!self._isGenCurrent(pKey, myGen)) return { status: 'no-data', stale: true };
                memCacheSetCapped(self.cache, normCode, sc, 400);
                return sc;
              }
              if (self._getL1NoData(siteCacheKey)) continue;
            }
            const remainingTotal = deadline - Date.now();
            if (remainingTotal <= 600) {
              timedOut = true;
              break;
            }
            const siteBudget = computePreviewSiteBudget(remainingTotal, sites.length - i);
            const siteAc = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const siteSig = siteAc ? siteAc.signal : sig;
            const forwardAbort = function () { try { if (siteAc) siteAc.abort(); } catch (err) {} };
            if (sig && siteAc) sig.addEventListener('abort', forwardAbort, { once: true });
            let siteTimedOut = false;
            let siteErr = null;
            let res = null;
            try {
              res = await netTimeoutRace(self._fetchBySiteConfig(s, normCode, siteSig, siteBudget), siteBudget, 'PreviewSys.site');
            } catch (e) {
              siteErr = e;
              if (e && /timeout/i.test(String(e.message || ''))) siteTimedOut = true;
              try { if (siteAc) siteAc.abort(); } catch (err) {}
              log('预览图抓取 [' + s.name + '] 异常: ' + (e && e.message ? e.message : e));
            } finally {
              if (sig && siteAc) sig.removeEventListener('abort', forwardAbort);
            }
            if (!self._isGenCurrent(pKey, myGen) || (sig && sig.aborted)) {
              timedOut = true;
              hadError = true;
              break;
            }
            if (res && res.img) {
              if (!self._isGenCurrent(pKey, myGen) || (sig && sig.aborted)) {
                return { status: 'no-data', stale: true };
              }
              const out = { status: 'success', img: res.img, gallery: res.gallery || [res.img], source: s.name, siteId: s.id };
              memCacheSetCapped(self.cache, normCode, out, 400);
              memCacheSetCapped(self.cache, siteCacheKey, out, 400);
              self._saveDbCache(normCode, out);
              self._saveDbCache(siteCacheKey, out);
              return out;
            }
            if (siteErr || siteTimedOut) {
              hadError = true;
              if (self._isGenCurrent(pKey, myGen)) {
                const prevSc = self.cache.get(siteCacheKey);
                if (prevSc && prevSc.status === 'no-data') self.cache.delete(siteCacheKey);
              }
            } else if (self._isGenCurrent(pKey, myGen)) {
              memCacheSetCapped(self.cache, siteCacheKey, { status: 'no-data', expires: Date.now() + self.NO_DATA_TTL_MS }, 400);
            }
          }
          const noData = { status: 'no-data' };
          if (self._isGenCurrent(pKey, myGen) && !(sig && sig.aborted)) {
            if (!hadError && !timedOut) {
              memCacheSetCapped(self.cache, normCode, { status: 'no-data', expires: Date.now() + self.NO_DATA_TTL_MS }, 400);
            } else {
              const prevAgg = self.cache.get(normCode);
              if (prevAgg && prevAgg.status === 'no-data') self.cache.delete(normCode);
            }
          }
          return noData;
        })();

        const raced = netTimeoutRace(work, 15000, 'PreviewSys.fetch').catch(function (e) {
          try { if (ac) ac.abort(); } catch (err) {}
          log('预览图拉取总时限或异常: ' + (e && e.message ? e.message : e));
          if (self._isGenCurrent(pKey, myGen)) {
            const prevAgg = self.cache.get(normCode);
            if (prevAgg && prevAgg.status === 'no-data') self.cache.delete(normCode);
          }
          return { status: 'no-data' };
        });

        this.pending.set(pKey, raced);
        try {
          return await raced;
        } finally {
          if (this.pending.get(pKey) === raced) this.pending.delete(pKey);
          if (ac && this.pendingAbort.get(pKey) === ac) this.pendingAbort.delete(pKey);
        }
      },

      async fetchFromSite(siteId, code, force) {
        if (!code || !siteId) return { status: 'no-data' };
        const normCode = String(code).trim().toUpperCase();
        const cacheKey = normCode + ':' + siteId;
        const pKey = 'site:' + cacheKey;
        if (force) {
          this._bumpAndAbortForForce(normCode, siteId);
          await this.invalidateCache(normCode, siteId);
        }
        // 1. L1 内存镜像缓存
        if (!force && this.cache.has(cacheKey)) {
          const c = this.cache.get(cacheKey);
          if (c && c.status === 'success') return c;
          if (this._getL1NoData(cacheKey)) return { status: 'no-data', fromCache: true };
        }
        // 2. L2 IndexedDB 本地持久化缓存
        if (!force) {
          const dbCached = await this._getDbCache(cacheKey);
          if (dbCached) {
            memCacheSetCapped(this.cache, cacheKey, dbCached, 400);
            return dbCached;
          }
        }
        if (!force && this.pending.has(pKey)) {
          return await this.pending.get(pKey);
        }
        const sites = getPreviewSiteConfigs();
        const s = sites.find(function (item) { return item.id === siteId; });
        if (!s) return { status: 'no-data' };

        const self = this;
        const myGen = this._nextGen(pKey);
        this._abortKey(pKey);
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (ac) this.pendingAbort.set(pKey, ac);
        const sig = ac ? ac.signal : null;
        const siteBudget = 11000;
        const work = (async function () {
          let hadError = false;
          try {
            const res = await self._fetchBySiteConfig(s, normCode, sig, siteBudget);
            if (!self._isGenCurrent(pKey, myGen) || (sig && sig.aborted)) {
              return { status: 'no-data', stale: true };
            }
            if (res && res.img) {
              const out = { status: 'success', img: res.img, gallery: res.gallery || [res.img], source: s.name, siteId: s.id };
              memCacheSetCapped(self.cache, cacheKey, out, 400);
              self._saveDbCache(cacheKey, out);
              if (force) {
                memCacheSetCapped(self.cache, normCode, out, 400);
                self._saveDbCache(normCode, out);
              }
              return out;
            }
          } catch (e) {
            hadError = true;
            log('指定站点 [' + s.name + '] 抓取异常: ' + (e && e.message ? e.message : e));
          }
          if (self._isGenCurrent(pKey, myGen) && !(sig && sig.aborted)) {
            if (!hadError) {
              memCacheSetCapped(self.cache, cacheKey, { status: 'no-data', expires: Date.now() + self.NO_DATA_TTL_MS }, 400);
            } else {
              const prev = self.cache.get(cacheKey);
              if (prev && prev.status === 'no-data') self.cache.delete(cacheKey);
            }
          }
          return { status: 'no-data' };
        })();

        const raced = netTimeoutRace(work, 12000, 'PreviewSys.fetchFromSite').catch(function (e) {
          try { if (ac) ac.abort(); } catch (err) {}
          log('指定站点预览超时或异常: ' + (e && e.message ? e.message : e));
          if (self._isGenCurrent(pKey, myGen)) {
            const prev = self.cache.get(cacheKey);
            if (prev && prev.status === 'no-data') self.cache.delete(cacheKey);
          }
          return { status: 'no-data' };
        });

        this.pending.set(pKey, raced);
        try {
          return await raced;
        } finally {
          if (this.pending.get(pKey) === raced) this.pending.delete(pKey);
          if (ac && this.pendingAbort.get(pKey) === ac) this.pendingAbort.delete(pKey);
        }
      },

      async _fetchBySiteConfig(s, normCode, signal, budgetMs) {
        if (!s) return null;
        if (s.id === 'javfree') {
          return await this._fetchJavfree(normCode, signal, s, budgetMs);
        } else if (s.id === 'javstore') {
          return await this._fetchJavstore(normCode, signal, s, budgetMs);
        } else if (s.id === 'blogjav') {
          return await this._fetchBlogjav(normCode, signal, s, budgetMs);
        } else if (s.id === 'projectjav') {
          return await this._fetchProjectjav(normCode, signal, s, budgetMs);
        } else if (s.id === 'local') {
          return await this._fetchLocal(normCode, signal, s, budgetMs);
        } else if (s.template) {
          return await this._fetchCustom(s.template, normCode, signal, budgetMs);
        }
        return null;
      },

      async _fetchJavfree(code, signal, siteCfg, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        const uInfo = buildPreviewSearchUrl(siteCfg, 'https://javfree.me/search/{code}', code);
        let html = '';
        try {
          html = await gmHttp.request({ url: uInfo.searchUrl, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!html) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const candidates = Array.from(doc.querySelectorAll('.entry-title > a'));
        let matchedLink = null;
        for (let i = 0; i < candidates.length; i++) {
          const a = candidates[i];
          if (matchPreviewCode(a.textContent || '', code)) {
            matchedLink = a;
            break;
          }
        }
        if (!matchedLink) return null;
        const articleUrl = toAbsUrl(matchedLink.getAttribute('href') || '', uInfo.searchUrl);
        if (!articleUrl) return null;
        let artHtml = '';
        try {
          artHtml = await gmHttp.request({ url: articleUrl, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!artHtml) return null;
        const artDoc = new DOMParser().parseFromString(artHtml, 'text/html');
        const imgs = artDoc.querySelectorAll('p > img, .entry-content img');
        const gallery = [];
        imgs.forEach(function (im) {
          const rawSrc = im.getAttribute('src') || im.getAttribute('data-src');
          if (rawSrc && !/avatar|logo|icon|banner|(?:^|[^a-z0-9])ads(?=$|[^a-z0-9])/i.test(rawSrc)) {
            const clean = toAbsUrl(rawSrc, articleUrl).replace(/^http:/, 'https:');
            if (clean && gallery.indexOf(clean) === -1) gallery.push(clean);
          }
        });
        if (!gallery.length) return null;
        const primary = gallery[1] || gallery[0];
        return { img: primary, gallery: gallery };
      },

      async _fetchJavstore(code, signal, siteCfg, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        const uInfo = buildPreviewSearchUrl(siteCfg, 'https://javstore.net/search?q={code}', code);
        let html = '';
        try {
          html = await gmHttp.request({ url: uInfo.searchUrl, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!html) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const candidates = Array.from(doc.querySelectorAll('div.grid > a, a.group, article h2 a'));
        let targetHref = null;
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const h3Text = (cand.querySelector('h3') ? cand.querySelector('h3').textContent : '') || cand.textContent || '';
          if (matchPreviewCode(h3Text, code)) {
            targetHref = cand.getAttribute('href');
            break;
          }
        }
        if (!targetHref) return null; // 未匹配到精确番号则放弃，绝不盲目回退到搜索结果第一条
        targetHref = toAbsUrl(targetHref, uInfo.searchUrl);
        if (!targetHref) return null;
        let artHtml = '';
        try {
          artHtml = await gmHttp.request({ url: targetHref, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!artHtml) return null;
        const artDoc = new DOMParser().parseFromString(artHtml, 'text/html');
        const gallery = [];
        artDoc.querySelectorAll('.prose a[href*=".jpg"], .prose a[href*=".png"], .prose a[href*="_s.jpg"], .entry-content a[href*=".jpg"]').forEach(function (node) {
          const s = node.getAttribute('href');
          if (s && !/avatar|logo|banner/i.test(s)) {
            const u = toAbsUrl(s, targetHref).replace(/^http:/, 'https:');
            if (u && gallery.indexOf(u) === -1) gallery.push(u);
          }
        });
        if (!gallery.length) {
          artDoc.querySelectorAll('.prose img, .entry-content img').forEach(function (node) {
            const s = node.getAttribute('src');
            if (s && !/avatar|logo|banner/i.test(s)) {
              const u = toAbsUrl(s, targetHref).replace(/^http:/, 'https:');
              if (u && gallery.indexOf(u) === -1) gallery.push(u);
            }
          });
        }
        if (!gallery.length) return null;
        return { img: gallery[0], gallery: gallery };
      },

      async _fetchBlogjav(code, signal, siteCfg, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        const uInfo = buildPreviewSearchUrl(siteCfg, 'https://blogjav.net/?s={code}', code);
        let html = '';
        try {
          html = await gmHttp.request({ url: uInfo.searchUrl, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!html) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const article = Array.from(doc.querySelectorAll('article')).find(function (a) {
          const titleEl = a.querySelector('.entry-title a') || a.querySelector('h2 a');
          if (!titleEl) return false;
          return matchPreviewCode(titleEl.textContent || '', code);
        });
        const link = article ? (article.querySelector('.entry-title a') || article.querySelector('h2 a')) : null;
        if (!link) return null;
        const rawHref = link.getAttribute('href');
        if (!rawHref) return null;
        const href = toAbsUrl(rawHref, uInfo.searchUrl);
        let artHtml = '';
        try {
          artHtml = await gmHttp.request({ url: href, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!artHtml) return null;
        const artDoc = new DOMParser().parseFromString(artHtml, 'text/html');
        const imgNodes = Array.from(artDoc.querySelectorAll('.entry-content img'));
        if (!imgNodes.length) return null;
        const gallery = [];
        imgNodes.forEach(function (im) {
          const s = im.getAttribute('src') || '';
          if (s && !/avatar|logo|banner/i.test(s)) {
            const clean = toAbsUrl(s, href).replace(/t(\d+)\.pixhost\.to\/thumbs/, 'img$1.pixhost.to/images').replace(/^http:/, 'https:');
            if (clean && gallery.indexOf(clean) === -1) gallery.push(clean);
          }
        });
        return gallery.length ? { img: gallery[0], gallery: gallery } : null;
      },

      async _fetchProjectjav(code, signal, siteCfg, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        const uInfo = buildPreviewSearchUrl(siteCfg, 'https://projectjav.com/?searchTerm={code}', code);
        let html = '';
        try {
          html = await gmHttp.request({ url: uInfo.searchUrl, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!html) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const candidates = Array.from(doc.querySelectorAll('a[href*="/movie/"]'));
        let targetHref = null;
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const href = cand.getAttribute('href') || '';
          let decodedHref = href;
          try { decodedHref = decodeURIComponent(href); } catch (e) {}
          const img = cand.querySelector('img');
          const title = (img ? (img.getAttribute('alt') || img.getAttribute('title') || '') : '') + ' ' + (cand.textContent || '');
          if (matchPreviewCode(decodedHref, code) || matchPreviewCode(title, code)) {
            targetHref = href;
            break;
          }
        }
        if (!targetHref) return null;
        targetHref = toAbsUrl(targetHref, uInfo.searchUrl);
        if (!targetHref) return null;
        let artHtml = '';
        try {
          artHtml = await gmHttp.request({ url: targetHref, method: 'GET', anonymous: true, timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!artHtml) return null;
        const artDoc = new DOMParser().parseFromString(artHtml, 'text/html');
        const gallery = [];

        function addClean(u) {
          if (!u) return;
          let s = String(u).trim();
          s = s.replace(/^https?:\/\/images\.projectjav\.comhttps?:\/\//i, 'https://');
          s = toAbsUrl(s, targetHref);
          if (!s || !/^https?:\/\//i.test(s)) return;
          s = s.replace(/^http:/, 'https:');
          try {
            const uObj = new URL(s);
            uObj.searchParams.delete('width');
            uObj.searchParams.delete('height');
            s = uObj.toString();
          } catch (e) {
            s = s.replace(/([?&])(?:width|height)=\d+/ig, '').replace(/\?&/, '?').replace(/[?&]$/, '');
          }
          if (!/avatar|logo|icon|banner|favicon|actress/i.test(s) && gallery.indexOf(s) === -1) {
            gallery.push(s);
          }
        }

        artDoc.querySelectorAll('a[data-featherlight="image"], a[href*="/screenshots/"]').forEach(function (node) {
          addClean(node.getAttribute('href'));
        });

        artDoc.querySelectorAll('img[src*="/screenshots/"]').forEach(function (node) {
          addClean(node.getAttribute('src'));
        });

        if (!gallery.length) {
          const coverNode = artDoc.querySelector('img[src*="/data/covers/"], .thumbnail img, img.mw-100');
          if (coverNode) {
            addClean(coverNode.getAttribute('src'));
          }
        }

        if (!gallery.length) return null;
        return { img: gallery[0], gallery: gallery };
      },

      async _fetchLocal(code, signal, siteCfg, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        // 优化：若当前正是详情页且存在预览图，直接从页面 DOM 秒提，无需重复发请求 (#159, #160)
        const pageCode = (typeof currentPageCode === 'function' ? currentPageCode() : '') || '';
        if (pageCode && pageCode.trim().toUpperCase() === String(code || '').trim().toUpperCase()) {
          const localGallery = collectJavdbPreviewGallery(document, location.href);
          if (localGallery.length) {
            return { img: localGallery[0], gallery: localGallery };
          }
        }

        let detailUrl = '';
        let sHtml = '';
        try {
          sHtml = await gmHttp.request({ url: '/search?q=' + encodeURIComponent(code) + '&f=all', method: 'GET', timeout: stepTimeout(8000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!sHtml) return null;
        const sDoc = new DOMParser().parseFromString(sHtml, 'text/html');
        const candidates = Array.from(sDoc.querySelectorAll('.movie-list .item a.box'));
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const itemEl = cand.closest ? cand.closest('.item') : cand;
          const strongEl = (itemEl && itemEl.querySelector('.video-title strong')) || cand.querySelector('.video-title strong');
          const titleEl = (itemEl && itemEl.querySelector('.video-title')) || cand.querySelector('.video-title');
          const candText = (strongEl ? strongEl.textContent : '') || (titleEl ? titleEl.textContent : '') || (cand.textContent || '');
          if (matchPreviewCode(candText, code)) {
            detailUrl = cand.getAttribute('href') || '';
            break;
          }
        }
        if (!detailUrl) return null;
        const fullDetailUrl = toAbsUrl(detailUrl);
        let dHtml = '';
        try {
          dHtml = await gmHttp.request({ url: fullDetailUrl, method: 'GET', timeout: stepTimeout(8000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!dHtml) return null;
        const dDoc = new DOMParser().parseFromString(dHtml, 'text/html');
        const gallery = collectJavdbPreviewGallery(dDoc, fullDetailUrl);
        if (!gallery.length) {
          const mainCover = dDoc.querySelector('.video-meta-panel .video-cover, .video-cover img');
          if (mainCover) {
            const src = mainCover.getAttribute('src');
            if (src) gallery.push(toAbsUrl(src, fullDetailUrl));
          }
        }
        return gallery.length ? { img: gallery[0], gallery: gallery } : null;
      },

      async _fetchCustom(tpl, code, signal, budgetMs) {
        const siteDeadline = Date.now() + (budgetMs || 10000);
        const stepTimeout = function (maxMs) { return Math.max(1200, Math.min(maxMs, siteDeadline - Date.now())); };
        const isSameOriginUrl = function (u) {
          try {
            return typeof location !== 'undefined' && location && location.origin
              ? new URL(u, location.href).origin === location.origin
              : false;
          } catch (e) { return false; }
        };
        const rawUrl = String(tpl || '').trim().replace(/\{code\}/g, encodeURIComponent(code));
        const url = toAbsUrl(rawUrl);
        if (!url || !/^https?:\/\//i.test(url)) return null;

        let html = '';
        try {
          html = await gmHttp.request({ url: url, method: 'GET', anonymous: !isSameOriginUrl(url), timeout: stepTimeout(10000), signal: signal });
        } catch (e) {
          if (isPreviewHttp404(e)) return null;
          throw e;
        }
        if (!html) return null;
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const isSearchPage = function (pageUrl, pageDoc) {
          if (/[?&](?:q|s|search|keyword|searchTerm)=/i.test(pageUrl) || /\/search(?:[/?#]|$)/i.test(pageUrl)) return true;
          const headEl = pageDoc.querySelector('title, h1, .entry-title');
          const headText = headEl ? (headEl.textContent || '') : '';
          return /search\s*results?|搜索结果|搜尋結果|検索結果/i.test(headText);
        };

        const findMatchingArticleUrl = function (pageDoc, baseUrl) {
          const linkNodes = pageDoc.querySelectorAll('article a[href], .entry-title a[href], .movie-list a[href], .grid a[href], main a[href], a[href]');
          const baseNoHash = String(baseUrl || '').split('#')[0];
          for (let i = 0; i < linkNodes.length; i++) {
            const a = linkNodes[i];
            const rawHref = (a.getAttribute('href') || '').trim();
            if (!rawHref || rawHref.charAt(0) === '#' || /^\s*(?:javascript|mailto|magnet):/i.test(rawHref)) continue;
            const abs = toAbsUrl(rawHref, baseUrl);
            if (!abs || !/^https?:\/\//i.test(abs)) continue;
            if (abs.split('#')[0] === baseNoHash) continue;
            if (/\.(?:jpg|jpeg|png|webp|gif|bmp|svg|mp4|m3u8)(?:[?#]|$)/i.test(abs)) continue;
            if (/\/(?:search|tag|tags|category|categories|login|register)(?:[/?#]|$)/i.test(abs)) continue;
            let pathPart = abs;
            try { pathPart = decodeURIComponent(new URL(abs).pathname); } catch (e) {}
            const img = a.querySelector ? a.querySelector('img') : null;
            const imgText = img ? ((img.getAttribute('alt') || '') + ' ' + (img.getAttribute('title') || '')) : '';
            const candText = [a.textContent || '', a.getAttribute('title') || '', imgText, pathPart].join(' ');
            if (matchPreviewCode(candText, code)) return abs;
          }
          return '';
        };

        const pageMatchesCode = function (pageDoc, pageUrl) {
          const parts = [];
          const titleEl = pageDoc.querySelector('title');
          if (titleEl) parts.push(titleEl.textContent || '');
          pageDoc.querySelectorAll('h1, h2, .entry-title').forEach(function (el) {
            parts.push(el.textContent || '');
          });
          if (parts.some(function (t) { return matchPreviewCode(t, code); })) return true;
          if (pageUrl !== url) {
            let pathStr = '';
            try { pathStr = decodeURIComponent(new URL(pageUrl).pathname); } catch (e) { pathStr = String(pageUrl || ''); }
            if (matchPreviewCode(pathStr, code)) return true;
          }
          const mainNode = pageDoc.querySelector('.entry-content, .prose, article, main');
          return !!(mainNode && matchPreviewCode(mainNode.textContent || '', code));
        };

        let targetDoc = doc;
        let targetUrl = url;
        if (isSearchPage(url, doc)) {
          const artUrl = findMatchingArticleUrl(doc, url);
          if (!artUrl) return null;
          let artHtml = '';
          try {
            artHtml = await gmHttp.request({ url: artUrl, method: 'GET', anonymous: !isSameOriginUrl(artUrl), timeout: stepTimeout(10000), signal: signal });
          } catch (e) {
            if (isPreviewHttp404(e)) return null;
            throw e;
          }
          if (!artHtml) return null;
          targetDoc = new DOMParser().parseFromString(artHtml, 'text/html');
          targetUrl = artUrl;
        } else if (!pageMatchesCode(doc, url)) {
          const artUrl = findMatchingArticleUrl(doc, url);
          if (!artUrl) return null;
          let artHtml = '';
          try {
            artHtml = await gmHttp.request({ url: artUrl, method: 'GET', anonymous: !isSameOriginUrl(artUrl), timeout: stepTimeout(10000), signal: signal });
          } catch (e) {
            if (isPreviewHttp404(e)) return null;
            throw e;
          }
          if (!artHtml) return null;
          targetDoc = new DOMParser().parseFromString(artHtml, 'text/html');
          targetUrl = artUrl;
          if (!pageMatchesCode(targetDoc, targetUrl)) return null;
        }

        const EXCLUDE_ANCESTOR = 'nav, header, footer, aside, .sidebar, .related, .recommend, .recommendations, .widget, .movie-list, .grid, .preview-video-container';
        const IGNORE_IMG_RE = /avatar|logo|icon|banner|(?:^|[^a-z0-9])ads(?=$|[^a-z0-9])|favicon|emoji|spinner|loading|\.svg(?:[?#]|$)/i;
        const gallery = [];
        const pushImg = function (rawSrc) {
          if (!rawSrc || typeof rawSrc !== 'string') return;
          const trimmed = rawSrc.trim();
          if (!trimmed || trimmed.charAt(0) === '#' || /^\s*(?:javascript|data):/i.test(trimmed)) return;
          const abs = toAbsUrl(trimmed, targetUrl);
          if (!abs || !/^https?:\/\//i.test(abs)) return;
          if (IGNORE_IMG_RE.test(abs)) return;
          if (gallery.indexOf(abs) === -1) gallery.push(abs);
        };

        targetDoc.querySelectorAll('.preview-images .tile-item[href], .preview-images img').forEach(function (el) {
          if (el.closest && el.closest('.preview-video-container')) return;
          const raw = el.tagName === 'IMG'
            ? (el.getAttribute('data-src') || el.getAttribute('data-original') || el.getAttribute('src'))
            : (el.getAttribute('href') || el.getAttribute('data-fancybox-href') || el.getAttribute('data-src'));
          pushImg(raw);
        });
        if (!gallery.length) {
          targetDoc.querySelectorAll('.entry-content img, .prose img, article img, main img, .gallery img, .screenshots img').forEach(function (im) {
            if (im.closest && im.closest(EXCLUDE_ANCESTOR)) return;
            pushImg(im.getAttribute('data-src') || im.getAttribute('data-original') || im.getAttribute('src'));
          });
        }
        if (!gallery.length && !isSearchPage(targetUrl, targetDoc)) {
          const heading = targetDoc.querySelector('title, h1, h2, .entry-title');
          if (heading && matchPreviewCode(heading.textContent || '', code)) {
            targetDoc.querySelectorAll('img').forEach(function (im) {
              if (im.closest && im.closest(EXCLUDE_ANCESTOR)) return;
              pushImg(im.getAttribute('data-src') || im.getAttribute('data-original') || im.getAttribute('src'));
            });
          }
        }
        return gallery.length ? { img: gallery[0], gallery: gallery } : null;
      }
    };
    return PreviewSys;
  }

  function createModalView(ctx) {
    const {
      resetImgFallbackState,
      log,
      escapeHtml,
      escapeAttr,
      LiquidGlass,
      getPreviewSiteConfigs,
      renderSiteLogoHtml,
      PreviewSys,
      showToast
    } = ctx;
    const ModalView = {
      modalEl: null,
      keyHandler: null,
      mouseMoveHandler: null,
      mouseUpHandler: null,
      _sessionSeq: 0,
      _unbindWindowListeners: function () {
        if (this.mouseMoveHandler) {
          window.removeEventListener('mousemove', this.mouseMoveHandler);
          this.mouseMoveHandler = null;
        }
        if (this.mouseUpHandler) {
          window.removeEventListener('mouseup', this.mouseUpHandler);
          this.mouseUpHandler = null;
        }
        if (this.keyHandler) {
          window.removeEventListener('keydown', this.keyHandler);
          this.keyHandler = null;
        }
      },
      open: function (code, initialImg, gallery, activeSiteId) {
        if (document.getElementById('jdbe-preview-modal')) return;
        this._unbindWindowListeners();
        const openSessionSeq = ++this._sessionSeq;
        let switchSeq = 0;

        const m = document.createElement('div');
        m.id = 'jdbe-preview-modal';
        m.className = 'jdbe-modal-v2';
        m.setAttribute('aria-modal', 'true');

        let images = Array.isArray(gallery) && gallery.length ? gallery : [initialImg];
        let activeIdx = 0;

        const allSites = getPreviewSiteConfigs();
        const enabledSites = allSites.filter(function (s) { return s.enabled !== false; });
        if (!activeSiteId && enabledSites.length > 0) {
          activeSiteId = enabledSites[0].id;
        }

        // 缩放与平移状态
        let scale = 1.0;
        let panX = 0;
        let panY = 0;
        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;

        m.innerHTML =
          '<div class="pm-backdrop"></div>' +
          '<div id="pm-main-view">' +
            '<div class="pm-top-bar">' +
              '<div class="pm-title">' +
                '<span>' + escapeAttr(code || '预览图') + '</span>' +
                '<span class="pm-badge pm-count-badge">1 / ' + images.length + '</span>' +
              '</div>' +
              '<div class="pm-zoom-controls">' +
                '<button type="button" class="pm-tool-btn pm-btn-zoom-out" title="缩小 (-)">−</button>' +
                '<span class="pm-zoom-level">100%</span>' +
                '<button type="button" class="pm-tool-btn pm-btn-zoom-in" title="放大 (+)">+</button>' +
                '<button type="button" class="pm-tool-btn pm-btn-zoom-reset" title="重置缩放 (0)">↺</button>' +
                '<button type="button" class="pm-tool-btn pm-btn-original" title="100% 原始比例">1:1</button>' +
                '<button type="button" class="pm-tool-btn pm-btn-refresh" title="清除该番号缓存并重新嗅探预览图"><span class="material-symbols-outlined" style="font-size:15px;">refresh</span><span class="pm-refresh-txt">重新嗅探</span></button>' +
              '</div>' +
              '<button type="button" class="pm-close-btn" title="关闭 (Esc)">✕</button>' +
            '</div>' +
            (enabledSites.length > 0 ? (
              '<div class="pm-sites-bar">' +
                '<span class="pm-sites-label">预览图源：</span>' +
                '<div class="pm-site-switchers">' +
                  enabledSites.map(function (s) {
                    const isActive = (s.id === activeSiteId);
                    return '<button type="button" class="pm-site-btn' + (isActive ? ' is-active' : '') + '" data-site-id="' + escapeAttr(s.id) + '" title="' + escapeAttr(s.name) + '">' +
                      renderSiteLogoHtml(s.icon, s.name, s.id) +
                      '<span class="pm-site-name">' + escapeHtml(s.name) + '</span>' +
                    '</button>';
                  }).join('') +
                '</div>' +
              '</div>'
            ) : '') +
            '<div class="pm-viewport" id="pm-viewport">' +
              '<img id="pm-main-image" referrerpolicy="no-referrer" src="' + escapeAttr(initialImg) + '" alt="' + escapeAttr(code) + '" draggable="false">' +
            '</div>' +
            '<div id="pm-gallery-strip">' +
              images.map(function (src, i) {
                return '<img class="pm-gallery-thumb' + (i === 0 ? ' is-active' : '') + '" referrerpolicy="no-referrer" src="' + escapeAttr(src) + '" data-idx="' + i + '" draggable="false">';
              }).join('') +
            '</div>' +
          '</div>';

        document.body.appendChild(m);
        this.modalEl = m;
        if (typeof LiquidGlass !== 'undefined') {
          const topBarEl = m.querySelector('.pm-top-bar');
          const sitesBarEl = m.querySelector('.pm-sites-bar');
          if (topBarEl) LiquidGlass.ensureApplied(topBarEl);
          if (sitesBarEl) LiquidGlass.ensureApplied(sitesBarEl);
        }

        const viewport = m.querySelector('#pm-viewport');
        const mainImg = m.querySelector('#pm-main-image');
        const zoomLevelEl = m.querySelector('.pm-zoom-level');
        const countBadge = m.querySelector('.pm-count-badge');
        const btnZoomIn = m.querySelector('.pm-btn-zoom-in');
        const btnZoomOut = m.querySelector('.pm-btn-zoom-out');
        const btnZoomReset = m.querySelector('.pm-btn-zoom-reset');
        const btnOriginal = m.querySelector('.pm-btn-original');
        const btnRefresh = m.querySelector('.pm-btn-refresh');

        function updateTransform(animate) {
          if (!mainImg) return;
          mainImg.style.transition = animate ? 'transform 0.18s cubic-bezier(0.2, 0, 0.2, 1)' : 'none';
          mainImg.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + scale + ')';
          if (zoomLevelEl) zoomLevelEl.textContent = Math.round(scale * 100) + '%';
          if (viewport) {
            viewport.classList.toggle('is-zoomable', scale > 1.02);
            viewport.classList.toggle('is-dragging', isDragging);
          }
        }

        function zoom(delta, targetX, targetY) {
          const oldScale = scale;
          let newScale = Math.round((scale + delta) * 100) / 100;
          newScale = Math.min(5.0, Math.max(0.5, newScale));
          if (Math.abs(newScale - 1.0) < 0.04) newScale = 1.0;

          if (newScale === 1.0) {
            panX = 0;
            panY = 0;
          } else if (targetX != null && targetY != null) {
            const ratio = newScale / oldScale;
            panX = targetX - (targetX - panX) * ratio;
            panY = targetY - (targetY - panY) * ratio;
          }
          scale = newScale;
          updateTransform(true);
        }

        function resetZoom() {
          scale = 1.0;
          panX = 0;
          panY = 0;
          updateTransform(true);
        }

        function switchImage(idx) {
          if (idx < 0 || idx >= images.length) return;
          activeIdx = idx;
          resetImgFallbackState(mainImg);
          mainImg.src = images[idx];
          const curThumbs = m.querySelectorAll('.pm-gallery-thumb');
          curThumbs.forEach(function (t, i) { t.classList.toggle('is-active', i === idx); });
          if (countBadge) countBadge.textContent = (idx + 1) + ' / ' + images.length;
          resetZoom();
        }

        function bindThumbnailClicks() {
          m.querySelectorAll('.pm-gallery-thumb').forEach(function (th) {
            th.addEventListener('click', function (e) {
              e.stopPropagation();
              const idx = parseInt(th.getAttribute('data-idx'), 10);
              switchImage(idx);
            });
          });
        }
        bindThumbnailClicks();

        function applyGalleryResult(res, targetBtn) {
          if (targetBtn) {
            siteBtns.forEach(function (b) { b.classList.remove('is-active'); });
            targetBtn.classList.add('is-active');
          } else if (res && res.siteId) {
            siteBtns.forEach(function (b) {
              b.classList.toggle('is-active', b.getAttribute('data-site-id') === res.siteId);
            });
          }
          images = Array.isArray(res.gallery) && res.gallery.length ? res.gallery : [res.img];
          activeIdx = 0;
          const strip = m.querySelector('#pm-gallery-strip');
          if (strip) {
            strip.innerHTML = images.map(function (src, i) {
              return '<img class="pm-gallery-thumb' + (i === 0 ? ' is-active' : '') + '" referrerpolicy="no-referrer" src="' + escapeAttr(src) + '" data-idx="' + i + '" draggable="false">';
            }).join('');
            bindThumbnailClicks();
          }
          resetImgFallbackState(mainImg);
          mainImg.src = images[0];
          if (countBadge) countBadge.textContent = '1 / ' + images.length;
          resetZoom();
        }

        // 外部预览站点切换事件（带代数守卫防止慢源迟到回包覆盖最新选择）
        const siteBtns = m.querySelectorAll('.pm-site-btn');
        siteBtns.forEach(function (btn) {
          btn.addEventListener('click', async function (e) {
            e.stopPropagation();
            const targetSiteId = btn.getAttribute('data-site-id');
            if (!targetSiteId) return;
            if (btn.classList.contains('is-loading')) return;

            const mySwitchSeq = ++switchSeq;
            siteBtns.forEach(function (b) { b.classList.remove('is-loading'); });
            if (btnRefresh) btnRefresh.classList.remove('is-loading');
            btn.classList.add('is-loading');

            try {
              const res = await PreviewSys.fetchFromSite(targetSiteId, code);
              btn.classList.remove('is-loading');
              if (mySwitchSeq !== switchSeq || ModalView._sessionSeq !== openSessionSeq || ModalView.modalEl !== m || !document.body.contains(m)) {
                return;
              }
              if (res && res.status === 'success' && res.img) {
                applyGalleryResult(res, btn);
                if (typeof showToast === 'function') {
                  showToast('已切换至 ' + (res.source || targetSiteId) + ' 预览图（共 ' + images.length + ' 张）');
                }
              } else {
                if (typeof showToast === 'function') {
                  showToast('从 ' + (btn.getAttribute('title') || targetSiteId) + ' 未能获取到预览图');
                } else {
                  alert('从该站点未能获取到预览图');
                }
              }
            } catch (err) {
              btn.classList.remove('is-loading');
              if (mySwitchSeq !== switchSeq || ModalView._sessionSeq !== openSessionSeq || ModalView.modalEl !== m || !document.body.contains(m)) {
                return;
              }
              log('切换预览站点异常: ' + (err && err.message ? err.message : err));
            }
          });
        });

        // 手动重新嗅探：主动清除 L1/L2 旧缓存并强制重新拉取当前图源（无选中图源时按顺序重嗅全部启用站点） (#118)
        if (btnRefresh) {
          btnRefresh.addEventListener('click', async function (e) {
            e.stopPropagation();
            if (btnRefresh.classList.contains('is-loading')) return;
            const mySwitchSeq = ++switchSeq;
            siteBtns.forEach(function (b) { b.classList.remove('is-loading'); });
            btnRefresh.classList.add('is-loading');
            btnRefresh.disabled = true;
            const txtEl = btnRefresh.querySelector('.pm-refresh-txt');
            if (txtEl) txtEl.textContent = '嗅探中…';

            const activeBtn = m.querySelector('.pm-site-btn.is-active');
            const curSiteId = activeBtn ? activeBtn.getAttribute('data-site-id') : '';
            try {
              const res = curSiteId
                ? await PreviewSys.fetchFromSite(curSiteId, code, true)
                : await PreviewSys.fetch(code, true);
              if (mySwitchSeq !== switchSeq || ModalView._sessionSeq !== openSessionSeq || ModalView.modalEl !== m || !document.body.contains(m)) {
                return;
              }
              if (res && res.status === 'success' && res.img) {
                applyGalleryResult(res, curSiteId ? activeBtn : null);
                if (typeof showToast === 'function') {
                  showToast('已重新嗅探 ' + (res.source || curSiteId || '预览图') + '（共 ' + images.length + ' 张）');
                }
              } else {
                if (typeof showToast === 'function') {
                  showToast('重新嗅探未能获取到预览图（已清除旧缓存）');
                }
              }
            } catch (err) {
              if (mySwitchSeq === switchSeq && ModalView._sessionSeq === openSessionSeq && ModalView.modalEl === m && document.body.contains(m)) {
                log('重新嗅探预览图异常: ' + (err && err.message ? err.message : err));
                if (typeof showToast === 'function') showToast('重新嗅探失败，请稍后重试');
              }
            } finally {
              btnRefresh.classList.remove('is-loading');
              btnRefresh.disabled = false;
              if (txtEl) txtEl.textContent = '重新嗅探';
            }
          });
        }

        // 滚轮缩放：以鼠标位置为中心平滑缩放
        viewport.addEventListener('wheel', function (e) {
          e.preventDefault();
          e.stopPropagation();
          const rect = viewport.getBoundingClientRect();
          const targetX = e.clientX - (rect.left + rect.width / 2);
          const targetY = e.clientY - (rect.top + rect.height / 2);
          const step = e.deltaY < 0 ? 0.25 : -0.25;
          zoom(step, targetX, targetY);
        }, { passive: false });

        // 双击缩放切换 (1x <-> 2.2x)
        viewport.addEventListener('dblclick', function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (scale > 1.2) {
            resetZoom();
          } else {
            const rect = viewport.getBoundingClientRect();
            const targetX = e.clientX - (rect.left + rect.width / 2);
            const targetY = e.clientY - (rect.top + rect.height / 2);
            scale = 2.2;
            panX = -targetX * 0.7;
            panY = -targetY * 0.7;
            updateTransform(true);
          }
        });

        // 拖拽平移
        viewport.addEventListener('mousedown', function (e) {
          if (e.button !== 0 || scale <= 1.02) return;
          e.preventDefault();
          isDragging = true;
          dragStartX = e.clientX - panX;
          dragStartY = e.clientY - panY;
          updateTransform(false);
        });

        const onMouseMove = function (e) {
          if (!document.body.contains(m)) { ModalView.close(); return; }
          if (!isDragging) return;
          e.preventDefault();
          panX = e.clientX - dragStartX;
          panY = e.clientY - dragStartY;
          updateTransform(false);
        };

        const onMouseUp = function () {
          if (!document.body.contains(m)) { ModalView.close(); return; }
          if (isDragging) {
            isDragging = false;
            updateTransform(false);
          }
        };

        this.mouseMoveHandler = onMouseMove;
        this.mouseUpHandler = onMouseUp;
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        // 工具栏按钮事件
        btnZoomIn.addEventListener('click', function (e) { e.stopPropagation(); zoom(0.3); });
        btnZoomOut.addEventListener('click', function (e) { e.stopPropagation(); zoom(-0.3); });
        btnZoomReset.addEventListener('click', function (e) { e.stopPropagation(); resetZoom(); });
        btnOriginal.addEventListener('click', function (e) { e.stopPropagation(); scale = 1.0; panX = 0; panY = 0; updateTransform(true); });

        const closeHandler = function () {
          ModalView.close();
        };

        m.querySelector('.pm-backdrop').addEventListener('click', closeHandler);
        m.querySelector('.pm-close-btn').addEventListener('click', closeHandler);

        const keyHandler = function (e) {
          if (!document.body.contains(m)) { ModalView.close(); return; }
          if (e.key === 'Escape') {
            closeHandler();
          } else if (e.key === 'ArrowRight') {
            if (activeIdx < images.length - 1) switchImage(activeIdx + 1);
          } else if (e.key === 'ArrowLeft') {
            if (activeIdx > 0) switchImage(activeIdx - 1);
          } else if (e.key === '+' || e.key === '=') {
            zoom(0.25);
          } else if (e.key === '-' || e.key === '_') {
            zoom(-0.25);
          } else if (e.key === '0') {
            resetZoom();
          }
        };
        this.keyHandler = keyHandler;
        window.addEventListener('keydown', keyHandler);
      },

      close: function () {
        this._sessionSeq++;
        this._unbindWindowListeners();
        const el = document.getElementById('jdbe-preview-modal');
        if (el) el.remove();
        this.modalEl = null;
      }
    };
    return ModalView;
  }

  return {
    createLiquidGlass: createLiquidGlass,
    createReviewListInfiniteManager: createReviewListInfiniteManager,
    createLtxIndexManager: createLtxIndexManager,
    createLtxViewManager: createLtxViewManager,
    createTop250ViewManager: createTop250ViewManager,
    createStatisticsCenter: createStatisticsCenter,
    createActressService: createActressService,
    createFavoriteActressManager: createFavoriteActressManager,
    createJavdbAppCoverService: createJavdbAppCoverService,
    createHdTrailerService: createHdTrailerService,
    createPreviewSys: createPreviewSys,
    createModalView: createModalView
  };
})();
