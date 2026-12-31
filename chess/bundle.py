#!/usr/bin/env python3
"""Packs the game into one HTML file that opens straight from disk (no server, no install).
Usage: python3 chess/bundle.py [output.html]"""
import os
import re
import sys

assets = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app/src/main/assets')


def read(name):
    with open(os.path.join(assets, name), encoding='utf-8') as f:
        return f.read()


def script(code):
    return '<script>\n' + code.replace('</script', '<\\/script') + '\n</script>'


# Shows what went wrong instead of leaving a dead page (old browser, blocked script...).
REPORT = """window.onerror = function (message, source, line) {
  var box = document.createElement('p');
  box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;margin:0;padding:10px;background:#c0392b;color:#fff;z-index:99;font:13px sans-serif';
  box.textContent = '오류: ' + message + ' (줄 ' + line + ') — 이 문구를 그대로 알려 주세요.';
  document.body.appendChild(box);
};"""

page = read('index.html')
page = re.sub(r'<meta http-equiv[^\n]*\n', '', page)  # the app's policy forbids inline scripts
page = page.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + read('style.css') + '</style>')
page = page.replace('<body>', '<body>\n<noscript><p>자바스크립트를 켜 주세요. 파일 미리보기가 아니라 크롬으로 열어야 합니다.</p></noscript>\n' + script(REPORT))
page = re.sub(r'<script src="([^"]+)"></script>', lambda m: script(read(m.group(1))), page)
page = page.replace('</body>', '<!-- three.js licence:\n' + read('three.LICENSE.txt') + '-->\n</body>')
assert 'src="' not in page.split('<script>')[0] and '<script src=' not in page

out = sys.argv[1] if len(sys.argv) > 1 else 'chess-academy.html'
with open(out, 'w', encoding='utf-8') as f:
    f.write(page)
print(out, len(page.encode()), 'bytes')
