import { describe, expect, it } from 'vitest';

import { escapeHtmlAttribute, isAllowedInlineNavigation, safeCameraOrbit, safeCssColor, safeInlineJson } from './webViewSecurity';

describe('3D WebView HTML güvenliği', () => {
  it('script kapanışını gömülü JSON içinde etkisizleştirir', () => {
    const encoded = safeInlineJson({ name: '</script><script>alert(1)</script>' });
    expect(encoded).not.toContain('</script>');
    expect(encoded).toContain('\\u003c/script\\u003e');
  });

  it('HTML özellik değerlerini kaçırır ve güvenli görünüm değerlerini sınırlar', () => {
    expect(escapeHtmlAttribute('x" onload="alert(1)')).toBe('x&quot; onload=&quot;alert(1)');
    expect(safeCssColor('red;position:fixed', '#ffffff')).toBe('#ffffff');
    expect(safeCameraOrbit('" onload="alert(1)')).toBe('-35deg 78deg auto');
  });

  it('gömülü belgenin dışına yönlenmeyi engeller', () => {
    expect(isAllowedInlineNavigation('about:blank')).toBe(true);
    expect(isAllowedInlineNavigation('https://example.com')).toBe(false);
  });
});
