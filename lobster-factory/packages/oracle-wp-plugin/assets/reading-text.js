/**
 * A saved reading laid out the way the engine shows it: a line-for-line port of the engine's
 * lib/ai/readingMarkdown.ts (parseReading, parseInline) and components/ReadingText.tsx. Change both together.
 *
 * Safety: the reading is data. Every piece of it becomes a text node (textContent); no innerHTML, no attribute,
 * link or address comes from it; the one attribute taken from it is <ol start>, which can only be 1–3 digits.
 * So "<script>" or "javascript:" in a reading are only ever shown as those characters.
 *
 * window.awOracleReadingText(text) -> a <div class="ai-reading"> element.
 */
(function () {
  'use strict';

  var HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/;
  var HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  var BULLET = /^[ \t]*([-*+])[ \t]+(.*)$/;
  var ORDERED = /^[ \t]*(\d{1,3})[.)][ \t]+(.*)$/;
  var QUOTE = /^ {0,3}>[ \t]?(.*)$/;
  var FENCE = /^ {0,3}(```|~~~)/;

  function parseReading(src) {
    var lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (line.trim() === '') {
        i++;
        continue;
      }
      var fence = FENCE.exec(line);
      var close = -1;
      if (fence) {
        for (var k = i + 1; k < lines.length; k++) {
          if (lines[k].trim() === fence[1]) {
            close = k;
            break;
          }
        }
      }
      if (close > i) {
        out.push({ t: 'code', lines: lines.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
      var h = HEADING.exec(line);
      if (h) {
        out.push({ t: 'heading', level: h[1].length <= 2 ? 1 : 2, c: parseInline(h[2]) });
        i++;
        continue;
      }
      if (HR.test(line)) {
        out.push({ t: 'hr' });
        i++;
        continue;
      }
      if (QUOTE.test(line)) {
        var q = [];
        while (i < lines.length && QUOTE.test(lines[i])) q.push(parseInline(QUOTE.exec(lines[i++])[1]));
        out.push({ t: 'quote', lines: q });
        continue;
      }
      var bullet = BULLET.exec(line);
      var ordered = bullet ? null : ORDERED.exec(line);
      if (bullet || ordered) {
        var isOrdered = !bullet;
        var start = ordered ? Number(ordered[1]) : 1;
        var items = [];
        while (i < lines.length) {
          var l = lines[i];
          var m = isOrdered ? ORDERED.exec(l) : BULLET.exec(l);
          if (m) {
            items.push([parseInline(m[2])]);
            i++;
          } else if (/^[ \t]+\S/.test(l) && !HR.test(l) && !(isOrdered ? BULLET : ORDERED).test(l)) {
            items[items.length - 1].push(parseInline(l.trim()));
            i++;
          } else break;
        }
        out.push({ t: 'list', ordered: isOrdered, start: start, items: items });
        continue;
      }
      var para = [parseInline(lines[i++].trim())];
      while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i])) para.push(parseInline(lines[i++].trim()));
      out.push({ t: 'para', lines: para });
    }
    return out;
  }

  function startsBlock(l) {
    return HEADING.test(l) || HR.test(l) || QUOTE.test(l) || BULLET.test(l) || ORDERED.test(l) || FENCE.test(l);
  }

  function parseInline(s) {
    var out = [];
    var buf = '';
    function flush() {
      if (buf) out.push({ t: 'text', v: buf });
      buf = '';
    }
    var i = 0;
    while (i < s.length) {
      var two = s.slice(i, i + 2);
      var end;
      if (s.slice(i, i + 3) === '***') {
        end = s.indexOf('***', i + 3);
        if (end > i + 3) {
          flush();
          out.push({ t: 'strong', c: [{ t: 'em', c: parseInline(s.slice(i + 3, end)) }] });
          i = end + 3;
          continue;
        }
      }
      if (two === '**' || two === '__') {
        end = s.indexOf(two, i + 2);
        if (end > i + 2) {
          flush();
          out.push({ t: 'strong', c: parseInline(s.slice(i + 2, end)) });
          i = end + 2;
          continue;
        }
      } else if (s[i] === '*' && s[i + 1] !== ' ' && s[i + 1] !== undefined) {
        end = findSingle(s, i + 1);
        if (end > i + 1) {
          flush();
          out.push({ t: 'em', c: parseInline(s.slice(i + 1, end)) });
          i = end + 1;
          continue;
        }
      } else if (s[i] === '`') {
        end = s.indexOf('`', i + 1);
        if (end > i + 1) {
          buf += s.slice(i + 1, end);
          i = end + 1;
          continue;
        }
      } else if (s[i] === '[') {
        var m = /^\[([^\]\n]+)\]\((?:[^()\s]|\([^()\s]*\))*\)/.exec(s.slice(i));
        if (m) {
          buf += m[1];
          i += m[0].length;
          continue;
        }
      }
      buf += s[i++];
    }
    flush();
    return out;
  }

  function findSingle(s, from) {
    for (var j = from; j < s.length; j++) {
      if (s[j] === '*' && s[j + 1] !== '*' && s[j - 1] !== ' ' && s[j - 1] !== '*') return j;
    }
    return -1;
  }

  function el(tag, kids) {
    var node = document.createElement(tag);
    (kids || []).forEach(function (k) {
      node.appendChild(k);
    });
    return node;
  }

  function inline(parts) {
    return parts.map(function (p) {
      if (p.t === 'text') return document.createTextNode(p.v);
      return el(p.t === 'strong' ? 'strong' : 'em', inline(p.c));
    });
  }

  function lines(ls) {
    var nodes = [];
    ls.forEach(function (l, i) {
      if (i > 0) nodes.push(document.createElement('br'));
      nodes = nodes.concat(inline(l));
    });
    return nodes;
  }

  function render(text) {
    var root = el('div');
    root.className = 'ai-reading';
    parseReading(text).forEach(function (b) {
      if (b.t === 'heading') root.appendChild(el(b.level === 1 ? 'h3' : 'h4', inline(b.c)));
      else if (b.t === 'para') root.appendChild(el('p', lines(b.lines)));
      else if (b.t === 'quote') root.appendChild(el('blockquote', lines(b.lines)));
      else if (b.t === 'code') {
        var pre = document.createElement('pre');
        pre.textContent = b.lines.join('\n');
        root.appendChild(pre);
      } else if (b.t === 'hr') root.appendChild(document.createElement('hr'));
      else if (b.t === 'list') {
        var list = el(
          b.ordered ? 'ol' : 'ul',
          b.items.map(function (item) {
            return el('li', lines(item));
          })
        );
        if (b.ordered && b.start !== 1) list.setAttribute('start', String(b.start));
        root.appendChild(list);
      }
    });
    return root;
  }

  window.awOracleReadingText = render;
  window.awOracleParseReading = parseReading; // for the parity check with the engine's parser
})();
